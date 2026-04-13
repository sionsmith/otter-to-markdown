import { describe, it, expect } from 'vitest';
import { extractKeywords, extractActionItems } from '../../src/parsers/summary-extractor.js';
import type { ParsedTranscript } from '../../src/types/index.js';

describe('extractKeywords', () => {
  it('splits comma-separated keywords', () => {
    const keywords = extractKeywords('sprint, retrospective, velocity');
    expect(keywords).toEqual(['sprint', 'retrospective', 'velocity']);
  });

  it('handles semicolons as separators', () => {
    const keywords = extractKeywords('Q4; budget; planning');
    expect(keywords).toEqual(['q4', 'budget', 'planning']);
  });

  it('lowercases all keywords', () => {
    const keywords = extractKeywords('Sprint, Retro, VELOCITY');
    expect(keywords).toEqual(['sprint', 'retro', 'velocity']);
  });

  it('filters out empty entries', () => {
    const keywords = extractKeywords('sprint,,velocity,');
    expect(keywords).not.toContain('');
    expect(keywords).toHaveLength(2);
  });

  it('returns empty array for empty input', () => {
    expect(extractKeywords('')).toEqual([]);
    expect(extractKeywords('  ')).toEqual([]);
  });
});

describe('extractActionItems', () => {
  function makeTranscript(text: string): ParsedTranscript {
    return {
      segments: [
        { speaker: 'Alice', timestamp: '00:00:00', text, startOffset: 0, endOffset: 1000 },
      ],
      rawText: text,
      wordCount: text.split(/\s+/).length,
    };
  }

  it('detects action item from "will ... by" pattern', () => {
    const transcript = makeTranscript('Bob will update the dashboard by Friday.');
    const items = extractActionItems(transcript);
    expect(items.length).toBeGreaterThan(0);
    expect(items[0].text).toContain('update the dashboard');
  });

  it('detects action item from "need to" pattern', () => {
    const transcript = makeTranscript('We need to follow up with the design team.');
    const items = extractActionItems(transcript);
    expect(items.length).toBeGreaterThan(0);
  });

  it('extracts assignee from "assigned to Name" pattern', () => {
    const transcript = makeTranscript('This task is assigned to Charlie. He will take care of it.');
    const items = extractActionItems(transcript);
    const withAssignee = items.find((i) => i.assignee);
    expect(withAssignee?.assignee).toBe('Charlie');
  });

  it('returns empty array for plain statements with no action indicators', () => {
    const transcript = makeTranscript('The weather was nice today.');
    const items = extractActionItems(transcript);
    expect(items).toHaveLength(0);
  });

  it('deduplicates identical sentences', () => {
    const text =
      'Bob will update the velocity dashboard by Friday. Bob will update the velocity dashboard by Friday.';
    const transcript = makeTranscript(text);
    const items = extractActionItems(transcript);
    const texts = items.map((i) => i.text.toLowerCase());
    const unique = new Set(texts);
    expect(unique.size).toBe(texts.length);
  });

  it('sorts items by confidence descending', () => {
    const text =
      'Alice assigned to review. Bob will submit the report by Monday and it is an action item.';
    const transcript = makeTranscript(text);
    const items = extractActionItems(transcript);
    for (let i = 1; i < items.length; i++) {
      expect(items[i - 1].confidence).toBeGreaterThanOrEqual(items[i].confidence);
    }
  });
});
