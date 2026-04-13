import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'fs';
import path from 'path';
import os from 'os';
import { StateManager } from '../../src/services/state-manager.js';

let tmpDir: string;
let stateFilePath: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'otter-test-'));
  stateFilePath = path.join(tmpDir, '.otter-state.json');
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('StateManager', () => {
  it('creates default state when no file exists', async () => {
    const sm = new StateManager(stateFilePath, 90);
    await sm.load();

    const state = sm.getState();
    expect(state.statistics.totalSpeeches).toBe(0);
    expect(state.lastFetchTimestamp).toBeLessThan(Date.now() / 1000);
  });

  it('sets lastFetchTimestamp to midnight 30 days ago on first run', async () => {
    const sm = new StateManager(stateFilePath, 30);
    await sm.load();

    // StateManager sets to midnight (00:00:00) on the lookback day, so match that
    const expected = new Date();
    expected.setDate(expected.getDate() - 30);
    expected.setHours(0, 0, 0, 0);
    const expectedEpoch = Math.floor(expected.getTime() / 1000);

    expect(sm.getLastFetchTimestamp()).toBe(expectedEpoch);
  });

  it('persists and reloads state correctly', async () => {
    const sm = new StateManager(stateFilePath, 90);
    await sm.load();

    sm.addProcessedSpeech({
      speechId: '77NXWSPLSSXQ56JU',
      processedAt: '2026-04-13T14:00:00Z',
      filePath: 'meeting-notes/2026/04/13/sprint-retro-77NXWSP.md',
      hash: 'abc123',
    });
    sm.updateLastFetchTimestamp(1744549000);
    sm.updateStatistics('success');
    await sm.save();

    const sm2 = new StateManager(stateFilePath, 90);
    await sm2.load();

    expect(sm2.isProcessed('77NXWSPLSSXQ56JU')).toBe(true);
    expect(sm2.getLastFetchTimestamp()).toBe(1744549000);
    expect(sm2.getState().statistics.totalSpeeches).toBe(1);
    expect(sm2.getState().statistics.lastRunStatus).toBe('success');
  });

  it('isProcessed returns false for unknown speech IDs', async () => {
    const sm = new StateManager(stateFilePath, 90);
    await sm.load();
    expect(sm.isProcessed('UNKNOWN_ID')).toBe(false);
  });

  it('updates an existing processed speech without increasing the total count', async () => {
    const sm = new StateManager(stateFilePath, 90);
    await sm.load();

    sm.addProcessedSpeech({
      speechId: '77NXWSPLSSXQ56JU',
      processedAt: '2026-04-13T14:00:00Z',
      filePath: 'meeting-notes/original.md',
      hash: 'old',
    });
    sm.addProcessedSpeech({
      speechId: '77NXWSPLSSXQ56JU',
      processedAt: '2026-04-13T15:00:00Z',
      filePath: 'meeting-notes/updated.md',
      hash: 'new',
    });

    expect(sm.getState().statistics.totalSpeeches).toBe(1);
    expect(sm.getProcessedSpeech('77NXWSPLSSXQ56JU')?.hash).toBe('new');
  });

  it('tracks consecutive failures correctly', async () => {
    const sm = new StateManager(stateFilePath, 90);
    await sm.load();

    sm.updateStatistics('failure');
    sm.updateStatistics('failure');
    expect(sm.getState().statistics.consecutiveFailures).toBe(2);

    sm.updateStatistics('success');
    expect(sm.getState().statistics.consecutiveFailures).toBe(0);
  });

  it('falls back to default state when state file is corrupt', async () => {
    await fs.writeFile(stateFilePath, 'not valid json', 'utf-8');

    const sm = new StateManager(stateFilePath, 90);
    await sm.load(); // should not throw

    expect(sm.getState().statistics.totalSpeeches).toBe(0);
  });

  it('createHash returns a 16-char hex string', async () => {
    const sm = new StateManager(stateFilePath, 90);
    await sm.load();
    const hash = sm.createHash('some content');
    expect(hash).toMatch(/^[a-f0-9]{16}$/);
  });
});
