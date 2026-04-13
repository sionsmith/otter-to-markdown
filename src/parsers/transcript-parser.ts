import type {
  OtterSpeechDetail,
  OtterTranscriptSegment,
  OtterSpeaker,
  ParsedTranscript,
  TranscriptSegment,
} from '../types/index.js';

const UNKNOWN_SPEAKER = 'Unknown Speaker';

/**
 * Parse a full OtterSpeechDetail into a structured ParsedTranscript.
 */
export function parseTranscript(speech: OtterSpeechDetail): ParsedTranscript {
  const speakerMap = buildSpeakerMap(speech.speakers);
  const segments = speech.transcripts
    .filter((seg) => seg.transcript.trim().length > 0)
    .map((seg) => toTranscriptSegment(seg, speakerMap));

  const rawText = segments.map((s) => s.text).join(' ');
  const wordCount = rawText.split(/\s+/).filter(Boolean).length;

  return { segments, rawText, wordCount };
}

/**
 * Build a map of speaker_id → display name.
 * Falls back to the model label ("Speaker 1") if no name is set,
 * and to UNKNOWN_SPEAKER if neither is available.
 */
export function buildSpeakerMap(speakers: OtterSpeaker[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const s of speakers) {
    if (s.speaker_name && s.speaker_name.trim()) {
      map.set(s.speaker_id, s.speaker_name.trim());
    }
  }
  return map;
}

/**
 * Resolve a speaker name from a transcript segment.
 * Priority: named speaker map → model label (e.g. "Speaker 1") → UNKNOWN_SPEAKER
 */
export function resolveSpeakerName(
  segment: OtterTranscriptSegment,
  speakerMap: Map<string, string>,
): string {
  if (segment.speaker_id && speakerMap.has(segment.speaker_id)) {
    return speakerMap.get(segment.speaker_id)!;
  }
  if (segment.speaker_model_label?.trim()) {
    return segment.speaker_model_label.trim();
  }
  if (segment.label?.trim()) {
    return segment.label.trim();
  }
  return UNKNOWN_SPEAKER;
}

/**
 * Convert milliseconds offset to "HH:MM:SS" timestamp string.
 */
export function formatTimestamp(milliseconds: number): string {
  const totalSeconds = Math.floor(milliseconds / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [
    String(hours).padStart(2, '0'),
    String(minutes).padStart(2, '0'),
    String(seconds).padStart(2, '0'),
  ].join(':');
}

function toTranscriptSegment(
  seg: OtterTranscriptSegment,
  speakerMap: Map<string, string>,
): TranscriptSegment {
  return {
    speaker: resolveSpeakerName(seg, speakerMap),
    timestamp: formatTimestamp(seg.start_offset),
    text: seg.transcript.trim(),
    startOffset: seg.start_offset,
    endOffset: seg.end_offset,
  };
}
