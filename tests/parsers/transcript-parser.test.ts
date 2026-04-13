import { describe, it, expect } from 'vitest';
import {
  parseTranscript,
  buildSpeakerMap,
  resolveSpeakerName,
  formatTimestamp,
} from '../../src/parsers/transcript-parser.js';
import type { OtterSpeechDetail, OtterTranscriptSegment } from '../../src/types/index.js';
import speechDetailFixture from '../fixtures/speech-detail.json';

const detail = speechDetailFixture.speech as OtterSpeechDetail;

describe('formatTimestamp', () => {
  it('formats zero ms as 00:00:00', () => {
    expect(formatTimestamp(0)).toBe('00:00:00');
  });

  it('formats 12000ms as 00:00:12', () => {
    expect(formatTimestamp(12000)).toBe('00:00:12');
  });

  it('formats 3661000ms as 01:01:01', () => {
    expect(formatTimestamp(3661000)).toBe('01:01:01');
  });

  it('formats 942000ms as 00:15:42', () => {
    expect(formatTimestamp(942000)).toBe('00:15:42');
  });
});

describe('buildSpeakerMap', () => {
  it('maps speaker_id to speaker_name', () => {
    const map = buildSpeakerMap(detail.speakers);
    expect(map.get('spk_001')).toBe('Alice Johnson');
    expect(map.get('spk_002')).toBe('Bob Smith');
  });

  it('returns empty map for empty speakers array', () => {
    const map = buildSpeakerMap([]);
    expect(map.size).toBe(0);
  });
});

describe('resolveSpeakerName', () => {
  const speakerMap = new Map([['spk_001', 'Alice Johnson']]);

  const baseSegment: OtterTranscriptSegment = {
    id: 1,
    speech_id: 'test',
    transcript: 'hello',
    start_offset: 0,
    end_offset: 1000,
    speaker_id: null,
    speaker_model_label: null,
    label: null,
    created_at: '2026-04-13T00:00:00Z',
  };

  it('prefers named speaker from map', () => {
    const seg = { ...baseSegment, speaker_id: 'spk_001' };
    expect(resolveSpeakerName(seg, speakerMap)).toBe('Alice Johnson');
  });

  it('falls back to speaker_model_label when no map entry', () => {
    const seg = { ...baseSegment, speaker_id: 'spk_999', speaker_model_label: 'Speaker 2' };
    expect(resolveSpeakerName(seg, speakerMap)).toBe('Speaker 2');
  });

  it('falls back to label when no model label', () => {
    const seg = { ...baseSegment, label: 'Host' };
    expect(resolveSpeakerName(seg, speakerMap)).toBe('Host');
  });

  it('returns Unknown Speaker as last resort', () => {
    expect(resolveSpeakerName(baseSegment, speakerMap)).toBe('Unknown Speaker');
  });
});

describe('parseTranscript', () => {
  it('returns correct number of segments', () => {
    const result = parseTranscript(detail);
    expect(result.segments).toHaveLength(3);
  });

  it('resolves speaker names correctly', () => {
    const result = parseTranscript(detail);
    expect(result.segments[0].speaker).toBe('Alice Johnson');
    expect(result.segments[1].speaker).toBe('Bob Smith');
    // segment 3 has null speaker_id, falls back to speaker_model_label "Speaker 1"
    expect(result.segments[2].speaker).toBe('Speaker 1');
  });

  it('formats timestamps from start_offset', () => {
    const result = parseTranscript(detail);
    expect(result.segments[0].timestamp).toBe('00:00:12');
    expect(result.segments[2].timestamp).toBe('00:15:42');
  });

  it('calculates rawText and wordCount', () => {
    const result = parseTranscript(detail);
    expect(result.rawText).toBeTruthy();
    expect(result.wordCount).toBeGreaterThan(0);
  });

  it('filters out empty transcript segments', () => {
    const detailWithEmpty: OtterSpeechDetail = {
      ...detail,
      transcripts: [
        ...detail.transcripts,
        {
          id: 99,
          speech_id: 'test',
          transcript: '   ',
          start_offset: 999000,
          end_offset: 1000000,
          speaker_id: null,
          speaker_model_label: null,
          label: null,
          created_at: '2026-04-13T00:00:00Z',
        },
      ],
    };
    const result = parseTranscript(detailWithEmpty);
    expect(result.segments).toHaveLength(3); // empty segment filtered out
  });
});
