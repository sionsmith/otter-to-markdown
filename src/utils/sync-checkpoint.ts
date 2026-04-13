import type { OtterSpeech } from '../types/index.js';

export function calculateNextFetchTimestamp(
  previousTimestamp: number,
  processedSpeeches: OtterSpeech[],
  failedModifiedTimes: number[],
): number {
  if (failedModifiedTimes.length > 0) {
    return Math.max(0, Math.min(...failedModifiedTimes) - 1);
  }

  if (processedSpeeches.length === 0) {
    return previousTimestamp;
  }

  return Math.max(previousTimestamp, ...processedSpeeches.map((speech) => speech.modified_time));
}
