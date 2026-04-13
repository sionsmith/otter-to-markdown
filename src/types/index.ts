// ─── Otter.ai API Response Types ───────────────────────────────────────────

export interface OtterSpeech {
  speech_id: string;
  otid?: string;
  title: string;
  summary: string; // Comma-separated keywords/tags
  start_time: number; // Unix epoch seconds
  end_time: number; // Unix epoch seconds
  modified_time: number; // Unix epoch seconds
  duration: number; // Seconds
  folder: number | null;
  created_at: number; // Unix epoch seconds
  download_url: string;
  transcript_updated_at: number;
  speakers: OtterSpeaker[];
  word_clouds: string[];
  live_status: string;
  public_share_url: string | null;
  deleted: boolean;
  from_shared: boolean;
}

export interface OtterSpeechDetail extends OtterSpeech {
  transcripts: OtterTranscriptSegment[];
}

export interface OtterTranscriptSegment {
  id: number;
  speech_id: string;
  transcript: string;
  start_offset: number; // Milliseconds from start of recording
  end_offset: number; // Milliseconds from start of recording
  speaker_id: string | null;
  speaker_model_label: string | null;
  label: string | null;
  created_at: string; // ISO datetime
}

export interface OtterSpeaker {
  speaker_id: string;
  speaker_name: string;
}

export interface OtterFolder {
  folder_id: number;
  folder_name: string;
}

export interface OtterSearchResult {
  speech_id: string;
  title: string;
  matched_transcripts: Array<{
    transcript: string;
    start_offset: number;
    end_offset: number;
  }>;
}

// ─── Internal Types ─────────────────────────────────────────────────────────

export interface MeetingMetadata {
  title: string;
  speechId: string;
  startTime: string; // ISO 8601
  endTime: string; // ISO 8601
  duration: number; // Seconds
  speakers: string[];
  keywords: string[];
  folder: string | null;
  source: 'otter.ai';
}

export interface TranscriptSegment {
  speaker: string;
  timestamp: string; // "HH:MM:SS"
  text: string;
  startOffset: number; // ms
  endOffset: number; // ms
}

export interface ParsedTranscript {
  segments: TranscriptSegment[];
  rawText: string;
  wordCount: number;
}

export interface ActionItem {
  text: string;
  assignee?: string;
  confidence: number;
}

export interface MeetingNote {
  metadata: MeetingMetadata;
  transcript: ParsedTranscript;
  actionItems: ActionItem[];
}

export interface ProcessedSpeech {
  speechId: string;
  processedAt: string; // ISO 8601
  filePath: string;
  hash: string;
}

export interface State {
  lastFetchTimestamp: number; // Unix epoch seconds of last successful fetch
  processedSpeeches: Record<string, ProcessedSpeech>;
  statistics: {
    totalSpeeches: number;
    lastRunStatus: 'success' | 'failure' | 'partial';
    lastRunAt: string; // ISO 8601
    consecutiveFailures: number;
  };
}

export type ExportFormat = 'txt' | 'pdf' | 'mp3' | 'docx' | 'srt';

// ─── Config ─────────────────────────────────────────────────────────────────

export interface Config {
  otter: {
    email: string;
    password: string;
  };
  workspaceDir: string;
  outputDir: string;
  enableActionItems: boolean;
  lookbackDays: number;
  folderFilter: number;
  includeTimestamps: boolean;
}
