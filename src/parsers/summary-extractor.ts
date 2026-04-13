import type { ActionItem, ParsedTranscript } from '../types/index.js';

// ─── Keyword extraction ─────────────────────────────────────────────────────

/**
 * Parse keywords from the Otter summary field.
 * Otter stores these as a comma-separated string of tags/topics.
 */
export function extractKeywords(summary: string): string[] {
  if (!summary?.trim()) return [];

  return summary
    .split(/[,;]+/)
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);
}

// ─── Action item extraction ─────────────────────────────────────────────────

/** Patterns that strongly suggest an action item sentence. */
const ACTION_PATTERNS = [
  /\baction item\b/i,
  /\btodo\b/i,
  /\bneed to\b/i,
  /\bwill\b.{1,40}\bby\b/i,
  /\bshould\b.{1,40}\bby\b/i,
  /\bgoing to\b/i,
  /\btake care of\b/i,
  /\bfollow up\b/i,
  /\bfollow-up\b/i,
  /\bassigned to\b/i,
  /\bdeadline\b/i,
  /\bdue\b.{1,20}\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month)\b/i,
];

/** Patterns to extract an assignee from a sentence. */
const ASSIGNEE_PATTERNS = [
  /\bassigned to\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b/,
  /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+will\b/,
  /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+needs? to\b/,
  /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+is going to\b/,
];

/**
 * Extract likely action items from a parsed transcript.
 * Returns items sorted by confidence (highest first).
 */
export function extractActionItems(transcript: ParsedTranscript): ActionItem[] {
  const items: ActionItem[] = [];
  const seen = new Set<string>();

  for (const segment of transcript.segments) {
    const sentences = splitIntoSentences(segment.text);

    for (const sentence of sentences) {
      const trimmed = sentence.trim();
      if (trimmed.length < 10) continue;

      const confidence = scoreConfidence(trimmed);
      if (confidence === 0) continue;

      const key = trimmed.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      items.push({
        text: trimmed,
        assignee: extractAssignee(trimmed) ?? undefined,
        confidence,
      });
    }
  }

  return items.sort((a, b) => b.confidence - a.confidence);
}

// ─── Private helpers ────────────────────────────────────────────────────────

function splitIntoSentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+/).filter(Boolean);
}

function scoreConfidence(sentence: string): number {
  let score = 0;

  for (const pattern of ACTION_PATTERNS) {
    if (pattern.test(sentence)) {
      score += 0.25;
    }
  }

  // Cap at 1.0
  return Math.min(score, 1.0);
}

function extractAssignee(sentence: string): string | null {
  for (const pattern of ASSIGNEE_PATTERNS) {
    const match = pattern.exec(sentence);
    if (match?.[1]) {
      return match[1];
    }
  }
  return null;
}
