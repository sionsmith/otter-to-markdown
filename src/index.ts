#!/usr/bin/env node
/**
 * Otter.ai to Markdown — main orchestrator
 */

// Load .env when running locally (not in GitHub Actions)
if (!process.env.GITHUB_ACTIONS) {
  const dotenv = await import('dotenv');
  dotenv.config();
}

import path from 'path';
import * as core from '@actions/core';
import { OtterAuthClient } from './services/otter-auth.js';
import { OtterApiClient } from './services/otter-api.js';
import { StateManager } from './services/state-manager.js';
import { parseTranscript } from './parsers/transcript-parser.js';
import { extractKeywords, extractActionItems } from './parsers/summary-extractor.js';
import { generateMarkdown } from './generators/markdown.js';
import {
  createDatePath,
  writeFile,
  fileExists,
  countMarkdownFiles,
  readFile,
} from './utils/filesystem.js';
import { createFilename } from './utils/sanitize.js';
import { loadConfig } from './utils/config.js';
import { logger } from './utils/logger.js';
import { calculateNextFetchTimestamp } from './utils/sync-checkpoint.js';
import type { OtterSpeech, MeetingNote, ProcessedSpeech, OtterFolder } from './types/index.js';

async function main(): Promise<void> {
  logger.info('Otter.ai to Markdown — starting sync');

  const config = loadConfig();
  logger.info('Configuration loaded', {
    outputDir: config.outputDir,
    lookbackDays: config.lookbackDays,
    folderFilter: config.folderFilter,
    actionItems: config.enableActionItems,
  });

  // ─── Initialise services ──────────────────────────────────────────────────

  const auth = new OtterAuthClient(config.otter.email, config.otter.password);
  const client = new OtterApiClient(auth);
  const stateFilePath = path.join(config.workspaceDir, '.otter-state.json');
  const stateManager = new StateManager(stateFilePath, config.lookbackDays);

  // ─── Authenticate ─────────────────────────────────────────────────────────

  try {
    await auth.login();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error('Authentication failed', error as Error);
    if (process.env.GITHUB_ACTIONS) core.setFailed(message);
    process.exit(1);
  }

  // ─── Load state ───────────────────────────────────────────────────────────

  await stateManager.load();
  const lastFetchTimestamp = stateManager.getLastFetchTimestamp();

  logger.info('Fetching speeches', {
    since: new Date(lastFetchTimestamp * 1000).toISOString(),
    folderFilter: config.folderFilter,
  });

  // ─── Fetch speeches ───────────────────────────────────────────────────────

  let allSpeeches: OtterSpeech[];
  try {
    allSpeeches = await client.getSpeeches({
      folder: config.folderFilter === 0 ? undefined : config.folderFilter,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error('Failed to fetch speeches list', error as Error);
    if (process.env.GITHUB_ACTIONS) core.setFailed(message);
    process.exit(1);
  }

  // Filter to speeches modified since last fetch, excluding deleted ones
  const newSpeeches = allSpeeches.filter((s) => s.modified_time > lastFetchTimestamp && !s.deleted);

  logger.info(`Found ${allSpeeches.length} total speeches, ${newSpeeches.length} new/updated`);

  if (newSpeeches.length === 0) {
    logger.info('Nothing new to process');
    stateManager.updateStatistics('success');
    await stateManager.save();
    setOutputs(0, await countMarkdownFiles(path.join(config.workspaceDir, config.outputDir)));
    return;
  }

  // ─── Process each speech ──────────────────────────────────────────────────

  let successCount = 0;
  let skipCount = 0;
  let errorCount = 0;
  const failedModifiedTimes: number[] = [];
  const completedSpeeches: OtterSpeech[] = [];
  const folderNames = await loadFolderNames(client, newSpeeches);

  for (const speech of newSpeeches) {
    const speechId = client.getStableSpeechId(speech);
    logger.group(`Processing: ${speech.title || speechId}`);

    try {
      const result = await processSpeech(speech, client, config, stateManager, folderNames);
      if (result) {
        stateManager.addProcessedSpeech(result);
        successCount++;
        logger.info(`Saved: ${result.filePath}`);
      } else {
        skipCount++;
      }
      completedSpeeches.push(speech);
    } catch (error) {
      errorCount++;
      failedModifiedTimes.push(speech.modified_time);
      logger.error(`Failed to process speech: ${speech.title || speechId}`, error as Error);
    }

    logger.endGroup();
  }

  // ─── Finalise ─────────────────────────────────────────────────────────────

  stateManager.updateLastFetchTimestamp(
    calculateNextFetchTimestamp(lastFetchTimestamp, completedSpeeches, failedModifiedTimes),
  );
  const runStatus = errorCount === 0 ? 'success' : successCount > 0 ? 'partial' : 'failure';
  stateManager.updateStatistics(runStatus);

  await stateManager.save();

  logger.info('Sync complete', {
    total: newSpeeches.length,
    success: successCount,
    skipped: skipCount,
    errors: errorCount,
    status: runStatus,
  });

  const totalFiles = await countMarkdownFiles(path.join(config.workspaceDir, config.outputDir));
  setOutputs(successCount, totalFiles);

  if (runStatus === 'failure') {
    if (process.env.GITHUB_ACTIONS) core.setFailed('All speeches failed to process');
    process.exit(1);
  }
}

// ─── Per-speech processing ─────────────────────────────────────────────────

async function processSpeech(
  speech: OtterSpeech,
  client: OtterApiClient,
  config: ReturnType<typeof loadConfig>,
  stateManager: StateManager,
  folderNames: Map<number, string>,
): Promise<ProcessedSpeech | null> {
  const stableSpeechId = client.getStableSpeechId(speech);

  // Fetch full speech detail (includes transcript segments)
  const detail = await client.getSpeechFromListItem(speech);

  if (!detail.transcripts || detail.transcripts.length === 0) {
    logger.warning(`Speech has no transcript segments — writing metadata only`, {
      speechId: stableSpeechId,
    });
  }

  // Parse transcript
  const parsedTranscript = parseTranscript({ ...detail, transcripts: detail.transcripts ?? [] });

  // Extract keywords and action items
  const keywords = extractKeywords(detail.summary ?? speech.summary);
  const actionItems = config.enableActionItems ? extractActionItems(parsedTranscript) : [];
  const startTime = normalizeEpochSeconds(detail.start_time, speech.start_time);
  const duration = detail.duration || speech.duration || 0;
  const endTime = normalizeEpochSeconds(detail.end_time, speech.end_time);
  const effectiveEndTime = endTime > startTime ? endTime : startTime + duration;
  const speakers = Array.from(
    new Set(
      [
        ...detail.speakers.map((s) => s.speaker_name).filter(Boolean),
        ...parsedTranscript.segments.map((segment) => segment.speaker),
      ].filter(Boolean),
    ),
  );

  const note: MeetingNote = {
    metadata: {
      title:
        detail.title ||
        speech.title ||
        `Untitled — ${new Date(speech.start_time * 1000).toISOString()}`,
      speechId: detail.speech_id || stableSpeechId,
      startTime: new Date(startTime * 1000).toISOString(),
      endTime: new Date(effectiveEndTime * 1000).toISOString(),
      duration,
      speakers,
      keywords,
      folder: detail.folder === null ? null : (folderNames.get(detail.folder) ?? null),
      source: 'otter.ai',
    },
    transcript: parsedTranscript,
    actionItems,
  };

  const markdown = generateMarkdown(note, config.includeTimestamps);
  const hash = stateManager.createHash(markdown);

  // Determine file path
  const startDate = new Date(startTime * 1000);
  const outputDir = path.join(config.workspaceDir, config.outputDir);
  const datePath = createDatePath(startDate, outputDir);
  const filename = createFilename(note.metadata.title, note.metadata.speechId);
  const filePath = path.join(datePath, filename);
  const existing = stateManager.getProcessedSpeech(note.metadata.speechId);

  if (existing?.hash === hash && fileExists(existing.filePath)) {
    logger.debug(`File already exists and is unchanged — skipping: ${existing.filePath}`);
    return null;
  }

  if (fileExists(filePath)) {
    const existingHash = stateManager.createHash(await readFile(filePath));
    if (existingHash === hash) {
      logger.debug(`File content is unchanged — updating state only: ${filePath}`);
    } else {
      logger.info(`Speech content changed — overwriting: ${filePath}`);
      await writeFile(filePath, markdown);
    }
  } else {
    await writeFile(filePath, markdown);
  }

  return {
    speechId: note.metadata.speechId,
    processedAt: new Date().toISOString(),
    filePath,
    hash,
  };
}

function normalizeEpochSeconds(value: number | undefined, fallback: number): number {
  return value && value > 0 ? value : fallback;
}

async function loadFolderNames(
  client: OtterApiClient,
  speeches: OtterSpeech[],
): Promise<Map<number, string>> {
  if (!speeches.some((speech) => speech.folder !== null)) {
    return new Map();
  }

  try {
    const folders = await client.getFolders();
    return new Map(folders.map((folder: OtterFolder) => [folder.folder_id, folder.folder_name]));
  } catch (error) {
    logger.warning('Failed to fetch folder names — continuing without folder metadata', {
      message: error instanceof Error ? error.message : String(error),
    });
    return new Map();
  }
}

// ─── Outputs ───────────────────────────────────────────────────────────────

function setOutputs(speechesProcessed: number, filesCreated: number): void {
  if (process.env.GITHUB_ACTIONS) {
    core.setOutput('speeches_processed', speechesProcessed);
    core.setOutput('files_created', filesCreated);
  }
  logger.info('Action outputs', { speechesProcessed, filesCreated });
}

// ─── Entry point ───────────────────────────────────────────────────────────

main().catch((error) => {
  logger.error('Unhandled error', error instanceof Error ? error : undefined);
  if (process.env.GITHUB_ACTIONS) {
    core.setFailed(error instanceof Error ? error.message : String(error));
  }
  process.exit(1);
});
