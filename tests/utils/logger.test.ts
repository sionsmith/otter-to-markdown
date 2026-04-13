import { afterEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '../../src/utils/logger.js';

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.OTTER_EMAIL;
  delete process.env.OTTER_PASSWORD;
  delete process.env.GITHUB_ACTIONS;
});

describe('Logger', () => {
  it('redacts configured credentials from structured data', () => {
    process.env.OTTER_EMAIL = 'user@example.com';
    process.env.OTTER_PASSWORD = 'secret-password';
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    new Logger().info('Loaded user@example.com', {
      email: 'user@example.com',
      password: 'secret-password',
    });

    const output = log.mock.calls.flat().join('\n');
    expect(output).not.toContain('user@example.com');
    expect(output).not.toContain('secret-password');
    expect(output).toContain('***');
  });

  it('redacts configured credentials from GitHub annotation messages and details', () => {
    process.env.GITHUB_ACTIONS = 'true';
    process.env.OTTER_EMAIL = 'user@example.com';
    process.env.OTTER_PASSWORD = 'secret-password';
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    new Logger().error('Failed for user@example.com', new Error('secret-password was rejected'));

    const output = log.mock.calls.flat().join('\n');
    expect(output).not.toContain('user@example.com');
    expect(output).not.toContain('secret-password');
    expect(output).toContain('***');
  });
});
