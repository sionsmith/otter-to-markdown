import axios from 'axios';
import { wrapper } from 'axios-cookiejar-support';
import { CookieJar } from 'tough-cookie';
import type { AxiosInstance } from 'axios';
import { logger } from '../utils/logger.js';

const OTTER_BASE_URL = 'https://otter.ai';

export class OtterAuthClient {
  private session: AxiosInstance;
  private jar: CookieJar;
  private userId: string | null = null;
  private csrfToken: string | null = null;
  private readonly email: string;
  private readonly password: string;

  constructor(email: string, password: string) {
    this.email = email;
    this.password = password;
    this.jar = new CookieJar();
    this.session = this.createSession();
  }

  private createSession(): AxiosInstance {
    return wrapper(
      axios.create({
        jar: this.jar,
        baseURL: OTTER_BASE_URL,
        timeout: 30_000,
        headers: {
          // Mimic a browser to reduce risk of automated-access blocks
          'User-Agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Accept: 'application/json, text/plain, */*',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      }),
    );
  }

  /**
   * Authenticate with Otter.ai using email/password.
   * Populates userId and csrfToken from the response and cookie jar.
   */
  async login(): Promise<void> {
    const credentials = Buffer.from(`${this.email}:${this.password}`).toString('base64');

    try {
      const response = await this.session.get('/forward/api/v1/login', {
        params: { username: this.email },
        headers: { Authorization: `Basic ${credentials}` },
      });

      // The API returns the user ID in different shapes across versions
      const data = response.data as Record<string, unknown>;
      const userId =
        (data.userid as string | undefined) ??
        ((data.user as Record<string, unknown> | undefined)?.id as string | undefined);

      if (!userId) {
        throw new Error('Login response did not include a user ID. Otter.ai API may have changed.');
      }

      this.userId = userId;

      // Extract CSRF token from the cookie jar — required for mutation endpoints
      const cookies = await this.jar.getCookies(OTTER_BASE_URL);
      const csrfCookie = cookies.find((c) => c.key === 'csrftoken');
      this.csrfToken = csrfCookie?.value ?? null;

      logger.info('Authenticated with Otter.ai', { userId: this.userId });
    } catch (error) {
      if (axios.isAxiosError(error)) {
        if (error.response?.status === 401) {
          throw new Error(
            'Otter.ai authentication failed: Invalid email or password. ' +
              'Check your OTTER_EMAIL and OTTER_PASSWORD secrets.',
          );
        }
        throw new Error(
          `Otter.ai login request failed (HTTP ${error.response?.status ?? 'unknown'}): ${error.message}`,
        );
      }
      throw error;
    }
  }

  /**
   * Re-authenticate, creating a fresh cookie jar and session.
   * Called automatically on 401 during a sync run.
   */
  async reAuthenticate(): Promise<void> {
    logger.info('Re-authenticating with Otter.ai...');
    this.userId = null;
    this.csrfToken = null;
    this.jar = new CookieJar();
    this.session = this.createSession();
    await this.login();
  }

  getSession(): AxiosInstance {
    return this.session;
  }

  getUserId(): string {
    if (!this.userId) {
      throw new Error('Not authenticated. Call login() first.');
    }
    return this.userId;
  }

  getCsrfToken(): string | null {
    return this.csrfToken;
  }

  isAuthenticated(): boolean {
    return this.userId !== null;
  }
}
