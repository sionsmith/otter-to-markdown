import { z } from 'zod';
import type { Config } from '../types/index.js';

const ConfigSchema = z.object({
  otter: z.object({
    email: z.string().email('OTTER_EMAIL must be a valid email address'),
    password: z.string().min(1, 'OTTER_PASSWORD is required'),
  }),
  workspaceDir: z.string().default(process.cwd()),
  outputDir: z.string().default('meeting-notes'),
  enableActionItems: z.boolean().default(true),
  lookbackDays: z.number().int().min(1).max(365).default(90),
  folderFilter: z.number().int().min(0).default(0),
  includeTimestamps: z.boolean().default(true),
});

export function loadConfig(): Config {
  const raw: Config = {
    otter: {
      email: process.env.OTTER_EMAIL ?? '',
      password: process.env.OTTER_PASSWORD ?? '',
    },
    workspaceDir: process.env.WORKSPACE_DIR ?? process.cwd(),
    outputDir: process.env.OUTPUT_DIR ?? 'meeting-notes',
    enableActionItems: process.env.ENABLE_ACTION_ITEMS !== 'false',
    lookbackDays: parseInt(process.env.LOOKBACK_DAYS ?? '90', 10),
    folderFilter: parseInt(process.env.FOLDER_FILTER ?? '0', 10),
    includeTimestamps: process.env.INCLUDE_TIMESTAMPS !== 'false',
  };

  try {
    return ConfigSchema.parse(raw);
  } catch (error) {
    if (error instanceof z.ZodError) {
      const fields = error.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join('\n  ');
      throw new Error(`Configuration validation failed:\n  ${fields}`);
    }
    throw error;
  }
}
