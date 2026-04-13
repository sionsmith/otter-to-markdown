import { describe, it, expect } from 'vitest';
import { generateMarkdown, parseMarkdown } from '../../src/generators/markdown.js';
import type { MeetingNote } from '../../src/types/index.js';

function makeNote(overrides: Partial<MeetingNote> = {}): MeetingNote {
  return {
    metadata: {
      title: 'Sprint Retrospective',
      speechId: '77NXWSPLSSXQ56JU',
      startTime: '2026-04-13T14:00:00Z',
      endTime: '2026-04-13T14:45:00Z',
      duration: 2700,
      speakers: ['Alice Johnson', 'Bob Smith'],
      keywords: ['sprint', 'retrospective', 'velocity'],
      folder: 'Engineering',
      source: 'otter.ai',
    },
    transcript: {
      segments: [
        {
          speaker: 'Alice Johnson',
          timestamp: '00:00:12',
          text: "Alright, let's kick off the sprint retrospective.",
          startOffset: 12000,
          endOffset: 16500,
        },
        {
          speaker: 'Bob Smith',
          timestamp: '00:00:25',
          text: 'We completed 34 story points this sprint.',
          startOffset: 25000,
          endOffset: 31000,
        },
      ],
      rawText: "Alright, let's kick off. We completed 34 story points.",
      wordCount: 12,
    },
    actionItems: [
      { text: 'Bob will update the velocity dashboard by Friday.', confidence: 0.5 },
      {
        text: 'Alice needs to follow up with the design team.',
        assignee: 'Alice',
        confidence: 0.25,
      },
    ],
    ...overrides,
  };
}

describe('generateMarkdown', () => {
  it('produces valid YAML frontmatter', () => {
    const content = generateMarkdown(makeNote());
    expect(content).toMatch(/^---\n/);
    expect(content).toMatch(/speech_id: '?77NXWSPLSSXQ56JU'?/);
    expect(content).toContain('source: otter.ai');
    expect(content).toContain('title: Sprint Retrospective');
  });

  it('includes speakers in frontmatter', () => {
    const content = generateMarkdown(makeNote());
    expect(content).toContain('Alice Johnson');
    expect(content).toContain('Bob Smith');
  });

  it('includes keywords section in body', () => {
    const content = generateMarkdown(makeNote());
    expect(content).toContain('## Keywords');
    expect(content).toContain('sprint, retrospective, velocity');
  });

  it('includes action items as checkboxes', () => {
    const content = generateMarkdown(makeNote());
    expect(content).toContain('## Action Items');
    expect(content).toContain('- [ ] Bob will update the velocity dashboard by Friday.');
    expect(content).toContain('*(Alice)*');
  });

  it('includes transcript with timestamps when includeTimestamps=true', () => {
    const content = generateMarkdown(makeNote(), true);
    expect(content).toContain('[00:00:12]');
    expect(content).toContain('[00:00:25]');
  });

  it('omits timestamps from transcript when includeTimestamps=false', () => {
    const content = generateMarkdown(makeNote(), false);
    expect(content).not.toContain('[00:00:12]');
    expect(content).toContain('Alice Johnson');
  });

  it('omits keywords section when keywords array is empty', () => {
    const note = makeNote();
    note.metadata.keywords = [];
    const content = generateMarkdown(note);
    expect(content).not.toContain('## Keywords');
  });

  it('omits action items section when none present', () => {
    const note = makeNote({ actionItems: [] });
    const content = generateMarkdown(note);
    expect(content).not.toContain('## Action Items');
  });

  it('includes footer with speech ID', () => {
    const content = generateMarkdown(makeNote());
    expect(content).toContain('Speech ID: 77NXWSPLSSXQ56JU');
    expect(content).toContain('Otter.ai');
  });

  it('includes folder in frontmatter when present', () => {
    const content = generateMarkdown(makeNote());
    expect(content).toContain('folder: Engineering');
  });

  it('omits folder from frontmatter when null', () => {
    const note = makeNote();
    note.metadata.folder = null;
    const content = generateMarkdown(note);
    expect(content).not.toContain('folder:');
  });

  it('renders body date and time in UTC', () => {
    const note = makeNote();
    note.metadata.startTime = '2026-04-13T23:30:00Z';
    note.metadata.endTime = '2026-04-14T00:15:00Z';

    const content = generateMarkdown(note);

    expect(content).toContain('**Date:** April 13, 2026');
    expect(content).toContain('**Time:** 11:30 PM – 12:15 AM UTC');
  });
});

describe('parseMarkdown (round-trip)', () => {
  it('round-trips frontmatter correctly', () => {
    const content = generateMarkdown(makeNote());
    const { frontmatter } = parseMarkdown(content);

    expect(frontmatter.speech_id).toBe('77NXWSPLSSXQ56JU');
    expect(frontmatter.source).toBe('otter.ai');
    expect(frontmatter.title).toBe('Sprint Retrospective');
  });
});
