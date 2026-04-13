import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import axios from 'axios';
import { OtterApiClient } from '../../src/services/otter-api.js';
import type { OtterAuthClient } from '../../src/services/otter-auth.js';
import speechesList from '../fixtures/speeches-list.json';
import speechDetail from '../fixtures/speech-detail.json';

// Minimal mock of OtterAuthClient — must return a real axios instance so MSW can intercept
function makeAuth(userId = 'USER123ABC'): OtterAuthClient {
  const session = axios.create({ baseURL: 'https://otter.ai' });
  return {
    getUserId: () => userId,
    getCsrfToken: () => null,
    isAuthenticated: () => true,
    reAuthenticate: vi.fn().mockResolvedValue(undefined),
    getSession: () => session,
    login: vi.fn(),
  } as unknown as OtterAuthClient;
}

const server = setupServer(
  http.get('https://otter.ai/forward/api/v1/speeches', () => {
    return HttpResponse.json(speechesList);
  }),
  http.get('https://otter.ai/forward/api/v1/speech', () => {
    return HttpResponse.json(speechDetail);
  }),
  http.get('https://otter.ai/forward/api/v1/speakers', () => {
    return HttpResponse.json({ speakers: speechesList.speeches[0].speakers });
  }),
  http.get('https://otter.ai/forward/api/v1/folders', () => {
    return HttpResponse.json({
      folders: [{ folder_id: 1, folder_name: 'Client Calls' }],
    });
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('OtterApiClient', () => {
  describe('getSpeeches', () => {
    it('returns a list of speeches', async () => {
      const auth = makeAuth();
      const client = new OtterApiClient(auth);
      const speeches = await client.getSpeeches();

      expect(speeches).toHaveLength(2);
      expect(speeches[0].speech_id).toBe('77NXWSPLSSXQ56JU');
      expect(speeches[0].title).toBe('Sprint Retrospective');
    });

    it('returns an empty array when no speeches returned', async () => {
      server.use(
        http.get('https://otter.ai/forward/api/v1/speeches', () => {
          return HttpResponse.json({ speeches: [] });
        }),
      );

      const auth = makeAuth();
      const client = new OtterApiClient(auth);
      const speeches = await client.getSpeeches();
      expect(speeches).toHaveLength(0);
    });
  });

  describe('getSpeech', () => {
    it('returns speech detail with transcript segments', async () => {
      const auth = makeAuth();
      const client = new OtterApiClient(auth);
      const detail = await client.getSpeech('77NXWSPLSSXQ56JU');

      expect(detail.speech_id).toBe('77NXWSPLSSXQ56JU');
      expect(detail.transcripts).toHaveLength(3);
      expect(detail.transcripts[0].transcript).toContain('sprint retrospective');
    });
  });

  describe('getSpeakers', () => {
    it('returns speaker list', async () => {
      const auth = makeAuth();
      const client = new OtterApiClient(auth);
      const speakers = await client.getSpeakers();

      expect(speakers).toHaveLength(2);
      expect(speakers[0].speaker_name).toBe('Alice Johnson');
    });
  });

  describe('getFolders', () => {
    it('returns folder list', async () => {
      const auth = makeAuth();
      const client = new OtterApiClient(auth);
      const folders = await client.getFolders();

      expect(folders).toHaveLength(1);
      expect(folders[0].folder_name).toBe('Client Calls');
    });
  });

  describe('error handling', () => {
    it('retries once on 401 after re-authenticating', async () => {
      let callCount = 0;
      server.use(
        http.get('https://otter.ai/forward/api/v1/speeches', () => {
          callCount++;
          if (callCount === 1) {
            return HttpResponse.json({ error: 'unauthorized' }, { status: 401 });
          }
          return HttpResponse.json(speechesList);
        }),
      );

      const auth = makeAuth();
      const client = new OtterApiClient(auth);
      const speeches = await client.getSpeeches();

      expect(auth.reAuthenticate).toHaveBeenCalledOnce();
      expect(speeches).toHaveLength(2);
    });
  });
});
