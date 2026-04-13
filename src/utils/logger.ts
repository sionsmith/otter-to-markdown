type LogLevel = 'debug' | 'info' | 'warning' | 'error';

export class Logger {
  private isGitHubActions: boolean;

  constructor() {
    this.isGitHubActions = process.env.GITHUB_ACTIONS === 'true';
  }

  private formatMessage(level: LogLevel, message: string, data?: Record<string, unknown>): string {
    const timestamp = new Date().toISOString();
    const dataStr = data ? ` ${this.maskSecrets(JSON.stringify(data))}` : '';
    return `[${timestamp}] [${level.toUpperCase()}] ${this.maskSecrets(message)}${dataStr}`;
  }

  private maskSecrets(value: string): string {
    let masked = value;
    for (const secret of [process.env.OTTER_EMAIL, process.env.OTTER_PASSWORD]) {
      if (secret) {
        masked = masked.split(secret).join('***');
      }
    }
    return masked;
  }

  debug(message: string, data?: Record<string, unknown>): void {
    console.log(this.formatMessage('debug', message, data));
  }

  info(message: string, data?: Record<string, unknown>): void {
    console.log(this.formatMessage('info', message, data));
  }

  warning(message: string, data?: Record<string, unknown>): void {
    if (this.isGitHubActions) {
      console.log(`::warning::${this.maskSecrets(message)}`);
    } else {
      console.warn(this.formatMessage('warning', message, data));
    }
  }

  error(message: string, error?: Error | Record<string, unknown>): void {
    const errorData =
      error instanceof Error ? { message: error.message, stack: error.stack } : error;

    if (this.isGitHubActions) {
      console.log(`::error::${this.maskSecrets(message)}`);
      if (errorData) {
        console.log(this.formatMessage('error', 'Error details', errorData));
      }
    } else {
      console.error(this.formatMessage('error', message, errorData));
    }
  }

  group(name: string): void {
    if (this.isGitHubActions) {
      console.log(`::group::${this.maskSecrets(name)}`);
    } else {
      console.log(`\n=== ${this.maskSecrets(name)} ===`);
    }
  }

  endGroup(): void {
    if (this.isGitHubActions) {
      console.log('::endgroup::');
    } else {
      console.log('');
    }
  }
}

export const logger = new Logger();
