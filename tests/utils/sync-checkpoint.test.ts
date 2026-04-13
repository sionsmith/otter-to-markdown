import { describe, expect, it } from 'vitest';
import { calculateNextFetchTimestamp } from '../../src/utils/sync-checkpoint.js';
import type { OtterSpeech } from '../../src/types/index.js';

function makeSpeech(id: string, modifiedTime: number): OtterSpeech {
  return {
    speech_id: id,
    title: id,
    summary: '',
    start_time: modifiedTime,
    end_time: modifiedTime + 60,
    modified_time: modifiedTime,
    duration: 60,
    folder: null,
    created_at: modifiedTime,
    download_url: '',
    transcript_updated_at: modifiedTime,
    speakers: [],
    word_clouds: [],
    live_status: 'finished',
    public_share_url: null,
    deleted: false,
    from_shared: false,
  };
}

describe('calculateNextFetchTimestamp', () => {
  it('keeps the previous timestamp when no speeches were processed', () => {
    expect(calculateNextFetchTimestamp(100, [], [])).toBe(100);
  });

  it('advances to the newest safely processed speech', () => {
    expect(
      calculateNextFetchTimestamp(100, [makeSpeech('old', 120), makeSpeech('new', 180)], []),
    ).toBe(180);
  });

  it('does not advance past the earliest failed speech', () => {
    expect(calculateNextFetchTimestamp(100, [makeSpeech('ok', 180)], [150, 220])).toBe(149);
  });
});
