import fs from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';
import { logger } from './logger.js';

/**
 * Build a YYYY/MM/DD path under baseDir for the given date.
 */
export function createDatePath(date: Date, baseDir: string): string {
  return path.join(
    baseDir,
    String(date.getUTCFullYear()),
    String(date.getUTCMonth() + 1).padStart(2, '0'),
    String(date.getUTCDate()).padStart(2, '0'),
  );
}

/**
 * Ensure a directory exists, creating it (and all parents) if necessary.
 */
export async function ensureDirectory(dirPath: string): Promise<void> {
  if (!existsSync(dirPath)) {
    await fs.mkdir(dirPath, { recursive: true });
    logger.debug(`Created directory: ${dirPath}`);
  }
}

/**
 * Write content to a file, creating parent directories as needed.
 */
export async function writeFile(filePath: string, content: string): Promise<void> {
  await ensureDirectory(path.dirname(filePath));
  await fs.writeFile(filePath, content, 'utf-8');
  logger.debug(`Wrote file: ${filePath}`);
}

export function fileExists(filePath: string): boolean {
  return existsSync(filePath);
}

export async function readFile(filePath: string): Promise<string> {
  return fs.readFile(filePath, 'utf-8');
}

/**
 * Count Markdown files in a directory tree.
 */
export async function countMarkdownFiles(dirPath: string): Promise<number> {
  if (!existsSync(dirPath)) return 0;

  let count = 0;
  const entries = await fs.readdir(dirPath, { withFileTypes: true });

  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      count += await countMarkdownFiles(full);
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      count++;
    }
  }

  return count;
}
