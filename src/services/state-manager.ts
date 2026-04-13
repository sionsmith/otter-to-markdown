import fs from 'fs/promises';
import { existsSync } from 'fs';
import crypto from 'crypto';
import { logger } from '../utils/logger.js';
import type { State, ProcessedSpeech } from '../types/index.js';

export class StateManager {
  private stateFilePath: string;
  private state: State;
  private readonly lookbackDays: number;

  constructor(stateFilePath: string, lookbackDays = 90) {
    this.stateFilePath = stateFilePath;
    this.lookbackDays = lookbackDays;
    this.state = this.defaultState();
  }

  // ─── Persistence ───────────────────────────────────────────────────────────

  async load(): Promise<void> {
    try {
      if (existsSync(this.stateFilePath)) {
        const content = await fs.readFile(this.stateFilePath, 'utf-8');
        this.state = JSON.parse(content) as State;
        logger.info('Loaded existing state', {
          totalSpeeches: this.state.statistics.totalSpeeches,
          lastRun: this.state.statistics.lastRunAt,
          lastFetch: new Date(this.state.lastFetchTimestamp * 1000).toISOString(),
        });
      } else {
        logger.info('No state file found — starting fresh', {
          lookbackDays: this.lookbackDays,
        });
        this.state = this.defaultState();
      }
    } catch (error) {
      logger.error('Failed to load state file — falling back to default state', error as Error);
      this.state = this.defaultState();
    }
  }

  async save(): Promise<void> {
    try {
      await fs.writeFile(this.stateFilePath, JSON.stringify(this.state, null, 2), 'utf-8');
      logger.debug('State saved to disk', { path: this.stateFilePath });
    } catch (error) {
      logger.error('Failed to save state file', error as Error);
      throw error;
    }
  }

  // ─── Query ─────────────────────────────────────────────────────────────────

  isProcessed(speechId: string): boolean {
    return speechId in this.state.processedSpeeches;
  }

  getProcessedSpeech(speechId: string): ProcessedSpeech | undefined {
    return this.state.processedSpeeches[speechId];
  }

  getLastFetchTimestamp(): number {
    return this.state.lastFetchTimestamp;
  }

  getState(): State {
    return { ...this.state };
  }

  // ─── Mutation ──────────────────────────────────────────────────────────────

  addProcessedSpeech(speech: ProcessedSpeech): void {
    const isNew = !(speech.speechId in this.state.processedSpeeches);
    this.state.processedSpeeches[speech.speechId] = speech;
    if (isNew) {
      this.state.statistics.totalSpeeches++;
    }
  }

  updateLastFetchTimestamp(epochSeconds: number): void {
    this.state.lastFetchTimestamp = epochSeconds;
  }

  updateStatistics(status: 'success' | 'failure' | 'partial'): void {
    this.state.statistics.lastRunStatus = status;
    this.state.statistics.lastRunAt = new Date().toISOString();

    if (status === 'failure') {
      this.state.statistics.consecutiveFailures++;
    } else {
      this.state.statistics.consecutiveFailures = 0;
    }
  }

  // ─── Utilities ─────────────────────────────────────────────────────────────

  createHash(content: string): string {
    return crypto.createHash('sha256').update(content).digest('hex').substring(0, 16);
  }

  // ─── Private ───────────────────────────────────────────────────────────────

  private defaultState(): State {
    const lookbackDate = new Date();
    lookbackDate.setDate(lookbackDate.getDate() - this.lookbackDays);
    lookbackDate.setHours(0, 0, 0, 0);

    return {
      lastFetchTimestamp: Math.floor(lookbackDate.getTime() / 1000),
      processedSpeeches: {},
      statistics: {
        totalSpeeches: 0,
        lastRunStatus: 'success',
        lastRunAt: new Date().toISOString(),
        consecutiveFailures: 0,
      },
    };
  }
}
