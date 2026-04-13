import matter from 'gray-matter';
import type { MeetingNote } from '../types/index.js';

/**
 * Generate a Markdown file (with YAML frontmatter) from a MeetingNote.
 */
export function generateMarkdown(note: MeetingNote, includeTimestamps = true): string {
  const { metadata, transcript, actionItems } = note;

  const startDate = new Date(metadata.startTime);
  const endDate = new Date(metadata.endTime);
  const durationMinutes = Math.round(metadata.duration / 60);

  // ─── YAML frontmatter ─────────────────────────────────────────────────────
  const frontmatter: Record<string, unknown> = {
    title: metadata.title,
    speech_id: metadata.speechId,
    source: 'otter.ai',
    start_time: metadata.startTime,
    end_time: metadata.endTime,
    duration: metadata.duration,
    speakers: metadata.speakers,
  };

  if (metadata.keywords.length > 0) {
    frontmatter.keywords = metadata.keywords;
  }
  if (metadata.folder) {
    frontmatter.folder = metadata.folder;
  }

  // ─── Markdown body ────────────────────────────────────────────────────────
  const lines: string[] = [];

  lines.push(`# ${metadata.title}`, '');
  lines.push(`**Date:** ${formatUtcDate(startDate)}`);
  lines.push(`**Time:** ${formatUtcTime(startDate)} – ${formatUtcTime(endDate)} UTC`);
  lines.push(`**Duration:** ${durationMinutes} minute${durationMinutes !== 1 ? 's' : ''}`);
  lines.push(`**Source:** Otter.ai`, '');

  // Speakers section
  if (metadata.speakers.length > 0) {
    lines.push('## Speakers');
    for (const speaker of metadata.speakers) {
      lines.push(`- ${speaker}`);
    }
    lines.push('');
  }

  // Keywords section
  if (metadata.keywords.length > 0) {
    lines.push('## Keywords');
    lines.push(metadata.keywords.join(', '), '');
  }

  // Action items section
  if (actionItems.length > 0) {
    lines.push('## Action Items');
    lines.push('> Note: Action items are automatically extracted and may require verification.');
    lines.push('');

    const sorted = [...actionItems].sort((a, b) => b.confidence - a.confidence);
    for (const item of sorted) {
      const assigneePart = item.assignee ? ` *(${item.assignee})*` : '';
      lines.push(`- [ ] ${item.text}${assigneePart}`);
    }
    lines.push('');
  }

  // Transcript section
  if (transcript.segments.length > 0) {
    lines.push('## Transcript', '');

    let lastSpeaker = '';
    for (const segment of transcript.segments) {
      if (segment.speaker !== lastSpeaker) {
        if (lastSpeaker !== '') lines.push('');
        const timestampPart = includeTimestamps ? `[${segment.timestamp}] ` : '';
        lines.push(`**${timestampPart}${segment.speaker}:**`);
        lastSpeaker = segment.speaker;
      }
      lines.push(segment.text);
    }
    lines.push('');
  }

  // Footer
  lines.push('---', '');
  lines.push('*This meeting note was automatically generated from Otter.ai.*');
  lines.push(`*Speech ID: ${metadata.speechId}*`);

  return matter.stringify(lines.join('\n'), frontmatter);
}

function formatUtcDate(date: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

function formatUtcTime(date: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

/**
 * Parse an existing Markdown file back to frontmatter + body (useful for update checks).
 */
export function parseMarkdown(content: string): {
  frontmatter: Record<string, unknown>;
  body: string;
} {
  const { data, content: body } = matter(content);
  return { frontmatter: data as Record<string, unknown>, body };
}
