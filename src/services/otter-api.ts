import axios from 'axios';
import type { OtterAuthClient } from './otter-auth.js';
import type {
  OtterSpeech,
  OtterSpeechDetail,
  OtterSpeaker,
  OtterFolder,
  OtterSearchResult,
  ExportFormat,
} from '../types/index.js';
import { logger } from '../utils/logger.js';

/** Milliseconds to wait between API calls — conservative for an unofficial API. */
const RATE_LIMIT_MS = 200;

/** Max page size supported by the Otter speeches endpoint. */
const PAGE_SIZE = 40;

/** Max retries on 429 (rate limit) with exponential backoff. */
const MAX_RETRIES = 3;

export class OtterApiClient {
  private readonly auth: OtterAuthClient;
  private readonly rateLimitMs: number;
  private lastRequestAt = 0;

  constructor(auth: OtterAuthClient, options: { rateLimitMs?: number } = {}) {
    this.auth = auth;
    this.rateLimitMs = options.rateLimitMs ?? RATE_LIMIT_MS;
  }

  // ─── Public API ────────────────────────────────────────────────────────────

  /**
   * Fetch all speeches for the authenticated user, optionally filtered by folder.
   * Paginates automatically until no more results are returned.
   */
  async getSpeeches(options: { folder?: number; source?: string } = {}): Promise<OtterSpeech[]> {
    const allSpeeches: OtterSpeech[] = [];
    let pageToken: string | undefined;

    do {
      const params: Record<string, unknown> = {
        userid: this.auth.getUserId(),
        page_size: PAGE_SIZE,
      };

      if (options.folder !== undefined && options.folder !== 0) {
        params.folder = options.folder;
      }
      if (options.source) {
        params.source = options.source;
      }
      if (pageToken) {
        params.page_token = pageToken;
      }

      const data = await this.get<{ speeches: OtterSpeech[]; next_page_token?: string }>(
        '/forward/api/v1/speeches',
        params,
      );

      const speeches = data.speeches ?? [];
      allSpeeches.push(...speeches);
      pageToken = data.next_page_token;

      logger.debug(`Fetched ${speeches.length} speeches (total so far: ${allSpeeches.length})`);
    } while (pageToken);

    return allSpeeches;
  }

  /**
   * Fetch a single speech with its full transcript segments.
   */
  async getSpeech(speechId: string): Promise<OtterSpeechDetail> {
    const data = await this.get<OtterSpeechDetail | { speech: OtterSpeechDetail }>(
      '/forward/api/v1/speech',
      {
        userid: this.auth.getUserId(),
        otid: speechId,
      },
    );

    return 'speech' in data ? data.speech : data;
  }

  /**
   * Fetch a single speech using the ID fields from a speeches-list result.
   */
  async getSpeechFromListItem(speech: OtterSpeech): Promise<OtterSpeechDetail> {
    return this.getSpeech(getOtterSpeechOtid(speech));
  }

  /**
   * Return the ID expected by Otter's detail/export endpoints.
   */
  getSpeechOtid(speech: OtterSpeech): string {
    return getOtterSpeechOtid(speech);
  }

  /**
   * Return the stable speech ID used for state and generated Markdown.
   */
  getStableSpeechId(speech: OtterSpeech): string {
    return getStableSpeechId(speech);
  }

  /**
   * Fetch the list of speakers on the account.
   */
  async getSpeakers(): Promise<OtterSpeaker[]> {
    const data = await this.get<{ speakers: OtterSpeaker[] }>('/forward/api/v1/speakers', {
      userid: this.auth.getUserId(),
    });

    return data.speakers ?? [];
  }

  /**
   * Fetch the list of folders on the account.
   */
  async getFolders(): Promise<OtterFolder[]> {
    const data = await this.get<{ folders: OtterFolder[] }>('/forward/api/v1/folders', {
      userid: this.auth.getUserId(),
    });

    return data.folders ?? [];
  }

  /**
   * Search across speeches for a query string.
   */
  async searchSpeeches(query: string, speechId?: string): Promise<OtterSearchResult[]> {
    const params: Record<string, unknown> = {
      query,
      size: 20,
    };
    if (speechId) {
      params.otid = speechId;
    }

    const data = await this.get<{ speeches: OtterSearchResult[] }>(
      '/forward/api/v1/advanced_search',
      params,
    );

    return data.speeches ?? [];
  }

  /**
   * Export a speech in the given format. Returns the raw response buffer.
   */
  async exportSpeech(speechId: string, format: ExportFormat): Promise<Buffer> {
    const session = this.auth.getSession();
    const csrfToken = this.auth.getCsrfToken();

    await this.rateLimit();
    const response = await session.post<Buffer>(
      '/forward/api/v1/bulk_export',
      { otid: speechId, format },
      {
        headers: csrfToken ? { 'x-csrftoken': csrfToken } : {},
        responseType: 'arraybuffer',
      },
    );

    this.lastRequestAt = Date.now();
    return Buffer.from(response.data);
  }

  // ─── Private helpers ───────────────────────────────────────────────────────

  private async get<T>(endpoint: string, params: Record<string, unknown> = {}): Promise<T> {
    const session = this.auth.getSession();
    let lastError: Error | undefined;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        await this.rateLimit();
        const response = await session.get<T>(endpoint, { params });
        this.lastRequestAt = Date.now();
        return response.data;
      } catch (error) {
        if (axios.isAxiosError(error)) {
          // Re-authenticate and retry once on session expiry
          if (error.response?.status === 401 && attempt === 0) {
            logger.warning('Session expired — re-authenticating...');
            await this.auth.reAuthenticate();
            continue;
          }

          // Exponential backoff on rate limit
          if (error.response?.status === 429 && attempt < MAX_RETRIES) {
            const backoffMs = Math.pow(2, attempt) * 1000;
            logger.warning(`Rate limited (429) — retrying in ${backoffMs}ms`, {
              attempt: attempt + 1,
              endpoint,
            });
            await this.sleep(backoffMs);
            continue;
          }
        }

        lastError = error instanceof Error ? error : new Error(String(error));
      }
    }

    throw lastError ?? new Error(`GET ${endpoint} failed after ${MAX_RETRIES} retries`);
  }

  private async rateLimit(): Promise<void> {
    if (this.rateLimitMs <= 0 || this.lastRequestAt === 0) {
      return;
    }

    const elapsedMs = Date.now() - this.lastRequestAt;
    const waitMs = this.rateLimitMs - elapsedMs;
    if (waitMs > 0) {
      await this.sleep(waitMs);
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

function getOtterSpeechOtid(speech: OtterSpeech): string {
  const speechId = speech.otid ?? speech.speech_id;
  if (!speechId) {
    throw new Error('Speech did not include an otid or speech_id');
  }
  return speechId;
}

function getStableSpeechId(speech: OtterSpeech): string {
  return speech.speech_id || speech.otid || getOtterSpeechOtid(speech);
}
