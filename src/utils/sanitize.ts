/**
 * Sanitize a speech title for use as a filename.
 * - Lowercase, trim
 * - Remove special characters (keep alphanumeric, spaces, hyphens)
 * - Collapse whitespace to hyphens
 * - Truncate to maxLength
 */
export function sanitizeTitle(title: string, maxLength = 50): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, maxLength);
}

/**
 * Return a short, filesystem-safe version of a speech ID.
 *
 * Otter speech IDs can share a long account-level prefix, so use the tail of the
 * ID for better filename uniqueness.
 */
export function extractShortId(speechId: string, length = 10): string {
  const normalized = speechId.replace(/[^a-zA-Z0-9]/g, '');
  return normalized.slice(-length);
}

/**
 * Build a full filename from a speech title and ID.
 * Example: "sprint-retro-77NXWSP.md"
 */
export function createFilename(title: string, speechId: string): string {
  const sanitized = sanitizeTitle(title) || 'untitled';
  const shortId = extractShortId(speechId);
  return `${sanitized}-${shortId}.md`;
}
