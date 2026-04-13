# PRD: Otter.ai to Markdown — GitHub Action

> Automatically sync Otter.ai meeting transcripts and summaries into structured Markdown files committed to a GitHub repository. Mirrors the architecture and UX of [sionsmith/zoom-to-markdown](https://github.com/sionsmith/zoom-to-markdown).

---

## Document Metadata

| Field | Value |
|---|---|
| **Author** | bear@oso.sh |
| **Status** | Draft |
| **Created** | 2026-04-13 |
| **Target Repository** | `otter-to-markdown` |
| **Language** | TypeScript (Node 20+) |
| **Action Type** | Composite GitHub Action |
| **License** | MIT |

---

## Table of Contents

- [1. Problem Statement](#1-problem-statement)
- [2. Background & Research](#2-background--research)
- [3. Architecture Decision](#3-architecture-decision)
- [4. Solution Overview](#4-solution-overview)
- [5. Functional Requirements](#5-functional-requirements)
- [6. Non-Functional Requirements](#6-non-functional-requirements)
- [7. Technical Design](#7-technical-design)
- [8. API Client Design](#8-api-client-design)
- [9. Data Model & Types](#9-data-model--types)
- [10. Markdown Output Specification](#10-markdown-output-specification)
- [11. GitHub Action Interface](#11-github-action-interface)
- [12. Example Workflow](#12-example-workflow)
- [13. State Management](#13-state-management)
- [14. Error Handling & Resilience](#14-error-handling--resilience)
- [15. Security Considerations](#15-security-considerations)
- [16. Testing Strategy](#16-testing-strategy)
- [17. Project Structure](#17-project-structure)
- [18. Milestones & Delivery](#18-milestones--delivery)
- [19. Risks & Mitigations](#19-risks--mitigations)
- [20. Future Enhancements](#20-future-enhancements)
- [Appendix A: Otter.ai API Landscape](#appendix-a-otterai-api-landscape)
- [Appendix B: zoom-to-markdown Reference Architecture](#appendix-b-zoom-to-markdown-reference-architecture)
- [Sources](#sources)

---

## 1. Problem Statement

Otter.ai is a leading AI meeting transcription service used by 35M+ users globally. Meeting transcripts, summaries, and action items are locked inside the Otter.ai web app with no first-party automation hooks for non-enterprise users. This makes it difficult to:

- Build a searchable, version-controlled archive of meeting notes
- Integrate meeting context into developer workflows (Claude Desktop, Obsidian, Notion)
- Automatically extract and track action items in Git-native tooling
- Maintain institutional knowledge outside a single SaaS vendor

The [zoom-to-markdown](https://github.com/sionsmith/zoom-to-markdown) GitHub Action solves this problem elegantly for Zoom by pulling AI Companion summaries via Zoom's official Server-to-Server OAuth API and committing structured Markdown files. We need an equivalent for Otter.ai.

---

## 2. Background & Research

### 2.1 Otter.ai Official API Status

| Source | Finding |
|---|---|
| [Otter.ai Help Centre](https://help.otter.ai/hc/en-us/articles/4412365535895-Does-Otter-offer-an-open-API) | "Unfortunately at this time, Otter does not offer an open API." |
| [Otter.ai Blog — Dec 2025](https://otter.ai/blog/otter-ai-caps-transformational-2025-with-100m-arr-milestone-industry-first-ai-meeting-agents-and-global-enterprise-expansion) | Enterprise suite (Oct 2025) includes a "Public API" and "MCP Server" — but only for Enterprise customers via sales contact. No public docs, no self-serve access. |
| [Recall.ai — Jan 2024](https://www.recall.ai/blog/how-to-integrate-with-otter-ai) | Confirms no official public API. Recommends unofficial clients or integrating with meeting platforms directly. |
| [Otter.ai Integrations Page](https://otter.ai/integrations) | Pre-built integrations for Slack, HubSpot, Jira, Airtable, S3 — all require "Contact sales" for Enterprise plans. |

**Conclusion:** There is no publicly available, self-serve API for Otter.ai. The Enterprise API exists but is gated behind sales contracts with no public documentation.

### 2.2 Unofficial API Clients

#### [gmchad/otterai-api](https://github.com/gmchad/otterai-api) (Python)

| Attribute | Detail |
|---|---|
| Language | Python 3.14+ |
| Auth method | Email/password via `https://otter.ai/forward/api/v1/login` (HTTP Basic Auth) |
| Session management | Requests session with cookies (CSRF token for mutations) |
| Key endpoints | `login`, `user`, `speeches`, `speech`, `advanced_search`, `speech_upload_params`, `finish_speech_upload`, `bulk_export`, `move_to_trash_bin`, `create_speaker`, `get_notification_settings`, `list_groups`, `folders` |
| API base URL | `https://otter.ai/forward/api/v1/` |
| S3 upload URL | `https://s3.us-west-2.amazonaws.com/speech-upload-prod` |
| Export formats | txt, pdf, mp3, docx, srt (via `bulk_export`) |
| Maintenance | Single squashed commit; `requires-python >= 3.14`; 2 contributors |
| Tests | Basic test suite using pytest |
| Transcript data | Full transcript with per-segment timestamps, speaker IDs, and text available via `get_speech(speech_id)` |

#### [omerdn1/otter.ai-api](https://github.com/omerdn1/otter.ai-api) (JavaScript/Node)

| Attribute | Detail |
|---|---|
| Language | JavaScript (Node) |
| Auth method | Email/password login |
| Key methods | `getSpeeches()`, `getSpeech(id)`, `speechSearch(query)` |
| Maintenance | Last meaningful commit 2019; 44 stars; npm package `otter.ai-api` |
| Transcript data | Per-segment transcripts with `start_offset`, `end_offset`, `transcript` text, and `speaker_id` |

### 2.3 Zoom-to-Markdown Reference Implementation

The [sionsmith/zoom-to-markdown](https://github.com/sionsmith/zoom-to-markdown) action provides the reference architecture:

- **Language:** TypeScript, compiled to JS, run via `node dist/index.js`
- **Action type:** Composite action (`runs.using: composite`)
- **Auth:** Zoom Server-to-Server OAuth (Account ID + Client ID + Client Secret)
- **Pattern:** Fetch meetings → fetch AI summaries per meeting → convert to structured MeetingNote → generate Markdown with YAML frontmatter → write to date-organized directory → commit via Git
- **State management:** JSON file (`.state.json`) tracks processed meeting UUIDs, last fetch timestamp, run statistics
- **Key modules:** `zoom-api.ts` (API client), `zoom-auth.ts` (OAuth), `state-manager.ts`, `summary-converter.ts`, `markdown.ts` (generator), `config.ts`, `filesystem.ts`, `sanitize.ts`, `logger.ts`
- **Dependencies:** axios, date-fns, gray-matter, dotenv, zod, simple-git

---

## 3. Architecture Decision

### Decision: Single Repository — Inline TypeScript API Client (No Separate Project)

#### Options Evaluated

| Option | Pros | Cons | Verdict |
|---|---|---|---|
| **A. Reuse `gmchad/otterai-api` as-is** | Existing tested code; quick start | Python (action is TypeScript); `requires-python >= 3.14`; cookie/CSRF auth hard to manage in CI; unmaintained; would need Python runtime in action | **Rejected** |
| **B. Reuse `omerdn1/otter.ai-api`** | JavaScript/Node; npm package | Last updated 2019; only 3 methods; no export support; likely broken against current Otter endpoints | **Rejected** |
| **C. Separate TypeScript API client package** | Clean separation; reusable by others | Over-engineering for an action; doubles maintenance burden; unofficial API likely to break frequently; no external consumers yet | **Rejected** |
| **D. Inline TypeScript client within the action** | Single repo; mirrors zoom-to-markdown pattern exactly; fast iteration when Otter changes endpoints; no external dependency risk; TypeScript types shared between client and action | Larger single repo; API client not independently reusable | **Selected** |

#### Rationale

1. **No official API exists.** We are reverse-engineering undocumented internal endpoints. These will break. Having the client inline means we can fix breakages in a single PR without coordinating across repos.

2. **The zoom-to-markdown pattern works.** The `ZoomApiClient` class lives inline in `src/services/zoom-api.ts`. We replicate this with `src/services/otter-api.ts`. The architecture is proven.

3. **TypeScript consistency.** Both `gmchad/otterai-api` (Python) and `omerdn1/otter.ai-api` (stale JS) would require bridging. A clean TypeScript implementation shares types with the rest of the action.

4. **Future extraction.** If the client matures and demand exists, we can extract `src/services/otter-api.ts` and `src/services/otter-auth.ts` into a standalone npm package later. The module boundary is clean from day one.

5. **Port the known API surface.** The `gmchad/otterai-api` Python client has already mapped the internal endpoints (`/forward/api/v1/*`). We port these to TypeScript using the same base URL and auth flow — email/password → session cookie → CSRF token for mutations.

---

## 4. Solution Overview

```
┌─────────────┐     ┌──────────────────┐     ┌──────────────────┐
│  Otter.ai   │────▶│  GitHub Action   │────▶│  Your Repository │
│  Meetings   │     │ (otter-to-md)    │     │  /meetings/*.md  │
└─────────────┘     └──────────────────┘     └──────────────────┘
                            │
                            ▼
                    ┌───────────────┐
                    │ Transcripts   │
                    │ Summaries     │
                    │ Action Items  │
                    │ Speakers      │
                    └───────────────┘
```

1. **Schedule** — Action runs on a user-defined cron schedule (e.g. weekdays at 6 PM)
2. **Authenticate** — Logs into Otter.ai using email/password credentials stored in GitHub Secrets
3. **Fetch** — Retrieves the list of speeches (meetings) since last sync
4. **Extract** — For each new speech, fetches full transcript with speaker labels, timestamps, and summary/keywords
5. **Convert** — Transforms to structured Markdown with YAML frontmatter
6. **Write** — Saves to date-organized directory structure
7. **Commit** — Git commits and pushes new/updated files

---

## 5. Functional Requirements

### 5.1 Core Features

| ID | Requirement | Priority |
|---|---|---|
| FR-01 | Authenticate with Otter.ai using email/password credentials | P0 |
| FR-02 | List all speeches (meetings) from user's Otter.ai account | P0 |
| FR-03 | Fetch full transcript for each speech including per-segment speaker labels and timestamps | P0 |
| FR-04 | Generate structured Markdown files with YAML frontmatter | P0 |
| FR-05 | Organize output files by date: `YYYY/MM/DD/meeting-title-id.md` | P0 |
| FR-06 | Track processed speeches to avoid duplicates (state management) | P0 |
| FR-07 | Support incremental sync — only fetch new speeches since last run | P0 |
| FR-08 | Extract and format action items / next steps from transcript summaries | P1 |
| FR-09 | Extract speaker names and map to transcript segments | P1 |
| FR-10 | Support configurable output directory | P1 |
| FR-11 | Support filtering by folder (Otter.ai folders) | P2 |
| FR-12 | Support exporting speech audio as downloadable link or file reference | P2 |
| FR-13 | Historical sync — first run fetches configurable lookback window | P1 |
| FR-14 | Keyword/tag extraction from Otter.ai summary field | P2 |

### 5.2 Action Interface Features

| ID | Requirement | Priority |
|---|---|---|
| FR-20 | Expose `speeches-processed` and `files-created` as action outputs | P0 |
| FR-21 | Support `workflow_dispatch` for manual triggering | P0 |
| FR-22 | Configurable cron schedule examples in documentation | P0 |
| FR-23 | Concurrency control to prevent parallel runs | P1 |

---

## 6. Non-Functional Requirements

| ID | Requirement | Target |
|---|---|---|
| NFR-01 | Action execution time | < 5 minutes for typical sync (< 50 speeches) |
| NFR-02 | Rate limiting | Respect Otter.ai's implicit rate limits; 200ms delay between API calls |
| NFR-03 | Credential security | Email/password stored as GitHub Secrets only; never logged |
| NFR-04 | Idempotency | Re-running the action produces no duplicates |
| NFR-05 | Graceful degradation | Partial failures (e.g., one speech fails) do not halt the entire run |
| NFR-06 | Logging | Structured logs compatible with GitHub Actions annotation format |
| NFR-07 | Zero external runtime dependencies | Action installs its own Node.js deps; no Python/Docker required |

---

## 7. Technical Design

### 7.1 Module Architecture

```
src/
├── index.ts                      # Main orchestrator (entry point)
├── services/
│   ├── otter-api.ts              # Otter.ai API client (ported from gmchad/otterai-api)
│   ├── otter-auth.ts             # Authentication & session management
│   └── state-manager.ts          # State persistence (adapted from zoom-to-markdown)
├── parsers/
│   ├── transcript-parser.ts      # Parse raw Otter transcript segments
│   └── summary-extractor.ts      # Extract keywords, action items from summary
├── generators/
│   └── markdown.ts               # Markdown + YAML frontmatter generator
├── types/
│   └── index.ts                  # All TypeScript interfaces
└── utils/
    ├── config.ts                 # Environment variable loading & validation
    ├── filesystem.ts             # Directory creation, file writing
    ├── sanitize.ts               # Filename sanitization
    └── logger.ts                 # GitHub Actions-compatible logging
```

### 7.2 Data Flow

```
[GitHub Actions Scheduler]
        │
        ▼
[index.ts — Main Orchestrator]
        │
        ├── loadConfig()                    ← utils/config.ts
        ├── OtterAuthClient.login()         ← services/otter-auth.ts
        ├── stateManager.load()             ← services/state-manager.ts
        │
        ├── otterClient.getSpeeches()       ← services/otter-api.ts
        │       │
        │       ▼ (for each unprocessed speech)
        │   ├── otterClient.getSpeech(id)   ← full transcript + metadata
        │   ├── parseTranscript()           ← parsers/transcript-parser.ts
        │   ├── extractSummary()            ← parsers/summary-extractor.ts
        │   ├── generateMarkdown()          ← generators/markdown.ts
        │   └── writeFile()                 ← utils/filesystem.ts
        │
        ├── stateManager.save()
        └── setOutputs()
```

---

## 8. API Client Design

### 8.1 Authentication Flow

Based on reverse-engineering from [gmchad/otterai-api](https://github.com/gmchad/otterai-api):

```
POST https://otter.ai/forward/api/v1/login?username={email}
Authorization: Basic base64({email}:{password})

Response: { userid: string, ... }
Set-Cookie: csrftoken=...; sessionid=...;
```

The session is maintained via cookies. Mutations (export, delete, create) require the `csrftoken` cookie sent as `x-csrftoken` header.

### 8.2 OtterAuthClient

```typescript
class OtterAuthClient {
  private session: AxiosInstance;  // Cookie-jar enabled
  private userId: string | null;
  private csrfToken: string | null;

  async login(email: string, password: string): Promise<void>;
  getSession(): AxiosInstance;
  getUserId(): string;
  getCsrfToken(): string;
  isAuthenticated(): boolean;
}
```

### 8.3 OtterApiClient

```typescript
class OtterApiClient {
  constructor(auth: OtterAuthClient);

  // List speeches with pagination
  async getSpeeches(options?: {
    folder?: number;
    pageSize?: number;
    source?: string;
  }): Promise<OtterSpeech[]>;

  // Get full speech with transcript segments
  async getSpeech(speechId: string): Promise<OtterSpeechDetail>;

  // Search across speeches
  async searchSpeeches(query: string, speechId?: string): Promise<OtterSearchResult[]>;

  // Get available folders
  async getFolders(): Promise<OtterFolder[]>;

  // Get speakers
  async getSpeakers(): Promise<OtterSpeaker[]>;

  // Export speech in specified format
  async exportSpeech(speechId: string, format: ExportFormat): Promise<Buffer>;
}
```

### 8.4 Otter.ai Internal API Endpoints

Mapped from [gmchad/otterai-api source code](https://github.com/gmchad/otterai-api/blob/main/otterai/otterai.py):

| Method | Endpoint | Purpose | Auth |
|---|---|---|---|
| GET | `/forward/api/v1/login?username={email}` | Login (Basic Auth) | Basic |
| GET | `/forward/api/v1/user` | Get user profile | Session |
| GET | `/forward/api/v1/speeches?userid={id}&folder={f}&page_size={n}&source={s}` | List all speeches | Session |
| GET | `/forward/api/v1/speech?userid={id}&otid={speech_id}` | Get single speech with full transcript | Session |
| GET | `/forward/api/v1/advanced_search?query={q}&size={n}&otid={id}` | Search within speech | Session |
| GET | `/forward/api/v1/speakers?userid={id}` | List speakers | Session |
| GET | `/forward/api/v1/folders?userid={id}` | List folders | Session |
| GET | `/forward/api/v1/list_groups?userid={id}` | List groups | Session |
| POST | `/forward/api/v1/bulk_export` | Export speech (txt/pdf/mp3/docx/srt) | Session + CSRF |
| POST | `/forward/api/v1/create_speaker` | Create a speaker | Session + CSRF |
| POST | `/forward/api/v1/move_to_trash_bin` | Delete a speech | Session + CSRF |

---

## 9. Data Model & Types

```typescript
// ─── Otter.ai API Response Types ───

interface OtterSpeech {
  speech_id: string;           // e.g. "77NXWSPLSSXQ56JU"
  title: string;
  summary: string;             // Keywords/tags (e.g. "meeting, Q4, budget")
  start_time: number;          // Unix epoch seconds
  end_time: number;
  modified_time: number;
  duration: number;            // Seconds
  folder: number | null;
  created_at: number;
  download_url: string;
  transcript_updated_at: number;
  speakers: OtterSpeaker[];
  word_clouds: string[];
  live_status: string;
  public_share_url: string | null;
  deleted: boolean;
  from_shared: boolean;
}

interface OtterSpeechDetail extends OtterSpeech {
  transcripts: OtterTranscriptSegment[];
}

interface OtterTranscriptSegment {
  id: number;
  speech_id: string;
  transcript: string;          // The text content
  start_offset: number;        // Milliseconds from start
  end_offset: number;          // Milliseconds from start
  speaker_id: string | null;
  speaker_model_label: string | null;
  label: string | null;
  created_at: string;          // ISO datetime
}

interface OtterSpeaker {
  speaker_id: string;
  speaker_name: string;
}

interface OtterFolder {
  folder_id: number;
  folder_name: string;
}

interface OtterSearchResult {
  speech_id: string;
  title: string;
  matched_transcripts: Array<{
    transcript: string;
    start_offset: number;
    end_offset: number;
  }>;
}

// ─── Internal Types (Mirror zoom-to-markdown) ───

interface MeetingMetadata {
  title: string;
  speechId: string;
  startTime: string;           // ISO 8601
  endTime: string;
  duration: number;            // Seconds
  speakers: string[];
  keywords: string[];
  folder: string | null;
  source: 'otter.ai';
}

interface TranscriptSegment {
  speaker: string;
  timestamp: string;           // "HH:MM:SS"
  text: string;
  startOffset: number;         // ms
  endOffset: number;           // ms
}

interface ParsedTranscript {
  segments: TranscriptSegment[];
  rawText: string;
  wordCount: number;
}

interface ActionItem {
  text: string;
  assignee?: string;
  confidence: number;
}

interface MeetingNote {
  metadata: MeetingMetadata;
  transcript: ParsedTranscript;
  actionItems: ActionItem[];
  keyPoints?: string[];
}

interface ProcessedSpeech {
  speechId: string;
  processedAt: string;
  filePath: string;
  hash: string;
}

interface State {
  lastFetchTimestamp: number;  // Unix epoch of last successful fetch
  processedSpeeches: Record<string, ProcessedSpeech>;
  statistics: {
    totalSpeeches: number;
    lastRunStatus: 'success' | 'failure' | 'partial';
    lastRunAt: string;
    consecutiveFailures: number;
  };
}

type ExportFormat = 'txt' | 'pdf' | 'mp3' | 'docx' | 'srt';
```

---

## 10. Markdown Output Specification

### 10.1 File Structure

```
meeting-notes/
├── 2026/
│   └── 04/
│       ├── 13/
│       │   ├── sprint-retrospective-77NXWSP.md
│       │   └── client-onboarding-A3BKYZ9.md
│       └── 12/
│           └── product-review-X8MNTQR.md
```

### 10.2 Markdown Template

```markdown
---
title: Sprint Retrospective
speech_id: '77NXWSPLSSXQ56JU'
source: otter.ai
start_time: '2026-04-13T14:00:00Z'
end_time: '2026-04-13T14:45:00Z'
duration: 2700
speakers:
  - Alice Johnson
  - Bob Smith
  - Charlie Davis
keywords:
  - sprint
  - retrospective
  - velocity
folder: Engineering
---

# Sprint Retrospective

**Date:** April 13, 2026
**Time:** 2:00 PM UTC
**Duration:** 45 minutes
**Source:** Otter.ai

## Speakers
- Alice Johnson
- Bob Smith
- Charlie Davis

## Keywords
sprint, retrospective, velocity

## Action Items

> Note: Action items are automatically extracted and may require verification.

- [ ] Bob to update the velocity dashboard by Friday
- [ ] Charlie to schedule follow-up with design team
- [ ] Alice to draft the Q2 OKR proposal

## Transcript

**[00:00:12] Alice Johnson:**
Alright, let's kick off the sprint retrospective. Bob, do you want to start with the velocity numbers?

**[00:00:25] Bob Smith:**
Sure. We completed 34 story points this sprint, up from 28 last time...

**[00:15:42] Charlie Davis:**
I think the main blocker was the design handoff timing...

---

*This meeting note was automatically generated from Otter.ai.*
*Speech ID: 77NXWSPLSSXQ56JU*
```

### 10.3 Frontmatter Fields

| Field | Type | Source | Required |
|---|---|---|---|
| `title` | string | `OtterSpeech.title` | Yes |
| `speech_id` | string | `OtterSpeech.speech_id` | Yes |
| `source` | string | Hardcoded `'otter.ai'` | Yes |
| `start_time` | string (ISO 8601) | `OtterSpeech.start_time` (converted) | Yes |
| `end_time` | string (ISO 8601) | `OtterSpeech.end_time` (converted) | Yes |
| `duration` | number | `OtterSpeech.duration` | Yes |
| `speakers` | string[] | Resolved from speaker IDs | Yes |
| `keywords` | string[] | Parsed from `OtterSpeech.summary` | No |
| `folder` | string | Resolved folder name | No |

---

## 11. GitHub Action Interface

### 11.1 `action.yml`

```yaml
name: 'Otter.ai to Markdown'
description: 'Sync Otter.ai meeting transcripts and summaries as Markdown files to your repository.'
author: 'bear@oso.sh'

branding:
  icon: 'mic'
  color: 'purple'

inputs:
  otter-email:
    description: 'Otter.ai account email address'
    required: true
  otter-password:
    description: 'Otter.ai account password'
    required: true
  output-dir:
    description: 'Output directory for meeting notes (relative to repo root)'
    required: false
    default: 'meeting-notes'
  enable-action-items:
    description: 'Enable automatic action item extraction from transcripts'
    required: false
    default: 'true'
  lookback-days:
    description: 'Number of days to look back on first run (no state file)'
    required: false
    default: '90'
  folder-filter:
    description: 'Otter.ai folder ID to filter (0 = all folders)'
    required: false
    default: '0'
  include-timestamps:
    description: 'Include per-segment timestamps in transcript output'
    required: false
    default: 'true'

outputs:
  speeches-processed:
    description: 'Number of speeches successfully processed'
    value: ${{ steps.sync.outputs.speeches_processed }}
  files-created:
    description: 'Number of markdown files created'
    value: ${{ steps.sync.outputs.files_created }}

runs:
  using: 'composite'
  steps:
    - name: Setup Node.js
      uses: actions/setup-node@v4
      with:
        node-version: '20'

    - name: Install dependencies
      shell: bash
      run: |
        cd ${{ github.action_path }}
        npm ci

    - name: Build TypeScript
      shell: bash
      run: |
        cd ${{ github.action_path }}
        npm run build

    - name: Sync Otter.ai meetings
      id: sync
      shell: bash
      env:
        OTTER_EMAIL: ${{ inputs.otter-email }}
        OTTER_PASSWORD: ${{ inputs.otter-password }}
        OUTPUT_DIR: ${{ inputs.output-dir }}
        ENABLE_ACTION_ITEMS: ${{ inputs.enable-action-items }}
        LOOKBACK_DAYS: ${{ inputs.lookback-days }}
        FOLDER_FILTER: ${{ inputs.folder-filter }}
        INCLUDE_TIMESTAMPS: ${{ inputs.include-timestamps }}
        WORKSPACE_DIR: ${{ github.workspace }}
      run: |
        cd ${{ github.action_path }}
        node dist/index.js

        if [ -f "${{ github.workspace }}/.otter-state.json" ]; then
          SPEECHES_PROCESSED=$(cat ${{ github.workspace }}/.otter-state.json | jq '.statistics.totalSpeeches // 0')
          echo "speeches_processed=$SPEECHES_PROCESSED" >> $GITHUB_OUTPUT
        fi

        FILES_CREATED=$(find ${{ github.workspace }}/${{ inputs.output-dir }} -name "*.md" -type f 2>/dev/null | wc -l | tr -d ' ')
        echo "files_created=$FILES_CREATED" >> $GITHUB_OUTPUT
```

---

## 12. Example Workflow

### 12.1 Basic Usage

Create `.github/workflows/sync-otter.yml` in your repository:

```yaml
name: Sync Otter.ai Meeting Notes

on:
  schedule:
    - cron: '0 18 * * 1-5'  # 6 PM UTC, Monday-Friday
  workflow_dispatch:

concurrency:
  group: otter-sync
  cancel-in-progress: false

jobs:
  sync:
    runs-on: ubuntu-latest
    permissions:
      contents: write

    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Sync Otter.ai Meetings
        uses: sionsmith/otter-to-markdown@v1
        with:
          otter-email: ${{ secrets.OTTER_EMAIL }}
          otter-password: ${{ secrets.OTTER_PASSWORD }}
          output-dir: 'meeting-notes'
          enable-action-items: 'true'

      - name: Commit and push
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "github-actions[bot]@users.noreply.github.com"
          git add -A
          if [ -n "$(git status --porcelain)" ]; then
            NEW_FILES=$(git status --porcelain | grep "^??" | grep "\.md$" | wc -l | tr -d ' ')
            DATE=$(date -u +"%Y-%m-%d %H:%M UTC")
            git commit -m "chore: sync Otter.ai meeting notes - ${DATE}

            Added ${NEW_FILES} new meeting transcripts
            Automated by otter-to-markdown"
            git push
          else
            echo "No new meeting notes to commit"
          fi
```

### 12.2 GitHub Secrets Required

| Secret | Value |
|---|---|
| `OTTER_EMAIL` | Your Otter.ai account email |
| `OTTER_PASSWORD` | Your Otter.ai account password |

---

## 13. State Management

Adapted directly from the [zoom-to-markdown StateManager](https://github.com/sionsmith/zoom-to-markdown/blob/main/src/services/state-manager.ts) pattern.

### State File: `.otter-state.json`

```json
{
  "lastFetchTimestamp": 1712966400,
  "processedSpeeches": {
    "77NXWSPLSSXQ56JU": {
      "speechId": "77NXWSPLSSXQ56JU",
      "processedAt": "2026-04-13T18:00:00Z",
      "filePath": "meeting-notes/2026/04/13/sprint-retrospective-77NXWSP.md",
      "hash": "a1b2c3d4e5f6g7h8"
    }
  },
  "statistics": {
    "totalSpeeches": 42,
    "lastRunStatus": "success",
    "lastRunAt": "2026-04-13T18:00:00Z",
    "consecutiveFailures": 0
  }
}
```

### Behaviour

| Scenario | Behaviour |
|---|---|
| First run (no state file) | Fetch speeches from `lookback-days` ago (default: 90 days) |
| Subsequent run | Fetch speeches with `modified_time` after `lastFetchTimestamp` |
| Speech already processed (by ID) | Skip |
| Speech processed but content changed (hash mismatch) | Overwrite file, update state |
| Partial failure | Save state with `partial` status; successfully processed speeches are preserved |

---

## 14. Error Handling & Resilience

| Error | Handling |
|---|---|
| Login failure (401) | Fail fast with actionable error message; suggest checking credentials |
| Session expiry mid-run | Re-authenticate and retry the failed request (1 retry) |
| Rate limiting (429) | Exponential backoff: 1s → 2s → 4s → 8s; max 3 retries per request |
| Single speech fetch failure | Log error, skip speech, continue processing remaining; mark run as `partial` |
| Network timeout | 30-second timeout per request; retry once |
| Invalid transcript data | Log warning, write file with available data, note incomplete sections |
| File write failure | Fail the specific speech, continue processing; record in state |
| State file corruption | Fall back to default state (full lookback window) |

---

## 15. Security Considerations

### 15.1 Credential Handling

- Email and password are provided exclusively via GitHub Secrets
- Credentials are never logged — the logger masks any value matching the configured email/password patterns
- Session cookies are held in memory only and discarded after the action completes
- The CSRF token is used only for mutation endpoints (export); read-only operations use session cookies only

### 15.2 Risks of Unofficial API Usage

| Risk | Mitigation |
|---|---|
| Otter.ai could block or rate-limit automated access | Use conservative rate limiting (200ms between requests); user-agent mimicry |
| Endpoint breakage without notice | Pin to known endpoint versions; comprehensive error reporting; community issue tracking |
| Account suspension risk | Document risk prominently in README; recommend dedicated service account |
| Credential exposure | GitHub Secrets encryption; no credentials in logs; no credentials in state files |
| CSRF token changes | Abstract CSRF handling into auth module; easy to update |

### 15.3 README Disclaimers (Required)

The README must include a prominent disclaimer:

> **This action uses unofficial, undocumented Otter.ai APIs.** It is not affiliated with or endorsed by Otter.ai. Use at your own risk. The APIs may change or break at any time. We recommend using a dedicated Otter.ai account. Do not use this action if it violates your Otter.ai terms of service.

---

## 16. Testing Strategy

### 16.1 Unit Tests

| Module | Test Focus |
|---|---|
| `otter-auth.ts` | Login flow, session creation, CSRF extraction, re-auth |
| `otter-api.ts` | Request construction, pagination, error handling (mock axios) |
| `transcript-parser.ts` | Segment grouping, speaker resolution, timestamp formatting |
| `summary-extractor.ts` | Keyword parsing, action item extraction patterns |
| `markdown.ts` | Frontmatter generation, template correctness, edge cases (missing speakers, empty transcript) |
| `state-manager.ts` | Load/save, deduplication, timestamp tracking, corruption recovery |
| `sanitize.ts` | Filename edge cases (unicode, special chars, long titles) |

### 16.2 Integration Tests

- End-to-end test with recorded API responses (using fixtures/snapshots)
- Test full pipeline: auth → list → fetch → parse → generate → write
- Verify state persistence across simulated runs

### 16.3 Test Framework

- **vitest** — consistent with zoom-to-markdown
- Mock HTTP via **msw** (Mock Service Worker) or **nock**
- Snapshot tests for Markdown output

---

## 17. Project Structure

```
otter-to-markdown/
├── .github/
│   ├── README.md
│   └── workflows/
│       └── test.yml               # CI: lint, type-check, test
├── action.yml                     # GitHub Action definition
├── package.json
├── tsconfig.json
├── .prettierrc
├── .gitignore
├── .env.example                   # OTTER_EMAIL, OTTER_PASSWORD
├── LICENSE                        # MIT
├── README.md                      # Usage docs with disclaimer
├── QUICK_START.md                 # 5-minute setup guide
├── examples/
│   └── sync-otter.yml             # Copy-paste workflow example
├── src/
│   ├── index.ts
│   ├── services/
│   │   ├── otter-api.ts
│   │   ├── otter-auth.ts
│   │   └── state-manager.ts
│   ├── parsers/
│   │   ├── transcript-parser.ts
│   │   └── summary-extractor.ts
│   ├── generators/
│   │   └── markdown.ts
│   ├── types/
│   │   └── index.ts
│   └── utils/
│       ├── config.ts
│       ├── filesystem.ts
│       ├── sanitize.ts
│       └── logger.ts
├── tests/
│   ├── fixtures/                  # Recorded API responses
│   │   ├── speeches-list.json
│   │   ├── speech-detail.json
│   │   └── login-response.json
│   ├── services/
│   │   ├── otter-api.test.ts
│   │   ├── otter-auth.test.ts
│   │   └── state-manager.test.ts
│   ├── parsers/
│   │   ├── transcript-parser.test.ts
│   │   └── summary-extractor.test.ts
│   └── generators/
│       └── markdown.test.ts
└── docs/
    └── prd.md                     # This document
```

### Dependencies

```json
{
  "dependencies": {
    "axios": "^1.7.x",
    "axios-cookiejar-support": "^5.x",
    "tough-cookie": "^5.x",
    "date-fns": "^4.x",
    "gray-matter": "^4.x",
    "dotenv": "^17.x",
    "zod": "^3.x"
  },
  "devDependencies": {
    "typescript": "^5.x",
    "vitest": "^2.x",
    "tsx": "^4.x",
    "prettier": "^3.x",
    "@types/node": "^22.x",
    "@types/tough-cookie": "^4.x",
    "msw": "^2.x"
  }
}
```

Key addition vs zoom-to-markdown: `axios-cookiejar-support` and `tough-cookie` — needed because Otter.ai uses cookie-based session auth rather than Bearer token OAuth. The Zoom action uses Bearer tokens from Server-to-Server OAuth, but Otter.ai requires maintaining a cookie jar across requests.

---

## 18. Milestones & Delivery

| Milestone | Scope | Est. Effort |
|---|---|---|
| **M1: Scaffold & Auth** | Project setup, `action.yml`, config loading, `otter-auth.ts` with login flow, basic CI | 1 day |
| **M2: API Client** | `otter-api.ts` — `getSpeeches()`, `getSpeech()`, `getSpeakers()`, `getFolders()` with pagination and rate limiting | 1 day |
| **M3: Parser & Generator** | `transcript-parser.ts`, `summary-extractor.ts`, `markdown.ts` — full pipeline from API response to Markdown file | 1 day |
| **M4: Orchestrator & State** | `index.ts` main loop, `state-manager.ts`, incremental sync, duplicate detection, file organization | 0.5 day |
| **M5: Testing** | Unit tests for all modules, integration test with fixtures, snapshot tests for Markdown output | 1 day |
| **M6: Documentation & Release** | README, QUICK_START, example workflow, disclaimer, GitHub Marketplace listing, v1.0.0 tag | 0.5 day |

**Total estimated effort: 5 days**

---

## 19. Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Otter.ai changes or breaks internal API endpoints | High | High | Abstract API calls behind typed client; comprehensive error reporting; version-pin in state file for migration |
| Otter.ai blocks automated login attempts | Medium | High | Conservative rate limiting; user-agent rotation; document risk for users |
| Account suspension for ToS violation | Low-Medium | High | Prominent README disclaimer; recommend dedicated account; user assumes responsibility |
| Session cookies expire during long-running sync | Medium | Low | Re-auth retry logic on 401/403; session refresh mechanism |
| Transcript format changes | Medium | Medium | Flexible parser with graceful fallbacks; snapshot tests catch regressions |
| Otter.ai launches official public API | Low | Positive | Migration path: swap `otter-api.ts` internals to use official API while keeping the same action interface |
| Cookie jar library incompatibility in CI | Low | Medium | Test in GitHub Actions ubuntu-latest; `tough-cookie` is mature and widely used |

---

## 20. Future Enhancements

| Enhancement | Description | Trigger |
|---|---|---|
| **Official API migration** | Swap to Otter's Public API when/if it becomes publicly available | Otter.ai opens self-serve API access |
| **MCP Server integration** | Use Otter's MCP Server (announced Oct 2025 for Enterprise) as an alternative data source | Enterprise users request it |
| **LLM-enhanced summaries** | Post-process transcripts with an LLM to generate improved summaries, action items, and key decisions | User opt-in; configurable LLM provider |
| **Multi-user support** | Support multiple Otter.ai accounts in a single workflow | Team/org use cases |
| **Webhook trigger** | Listen for Otter.ai webhook events (if ever available) instead of polling | Otter.ai provides webhooks |
| **Obsidian plugin integration** | Direct integration with Obsidian vault sync | Community request |
| **Export audio reference** | Include link to or download of meeting audio alongside transcript | P2 feature request |
| **Notion/Linear integration** | Push action items to task management tools | Community request |
| **Pre-built `dist/` commit** | Commit compiled JS to avoid build step in action (faster execution) | Performance optimization |

---

## Appendix A: Otter.ai API Landscape

```
┌─────────────────────────────────────────────────────┐
│                  Otter.ai API Status                │
├─────────────────────┬───────────────────────────────┤
│ Official Public API │ Enterprise-only (Oct 2025)    │
│                     │ No public docs, gated by      │
│                     │ sales contract                 │
├─────────────────────┼───────────────────────────────┤
│ MCP Server          │ Enterprise-only (Oct 2025)    │
│                     │ Connects to Claude, etc.       │
├─────────────────────┼───────────────────────────────┤
│ Internal Web API    │ https://otter.ai/forward/     │
│ (what we use)       │ api/v1/*                       │
│                     │ Undocumented; cookie auth      │
│                     │ Reverse-engineered by          │
│                     │ gmchad/otterai-api             │
├─────────────────────┼───────────────────────────────┤
│ Zapier Integration  │ None                           │
├─────────────────────┼───────────────────────────────┤
│ Pre-built Integr.   │ Slack, HubSpot, Jira,         │
│                     │ Airtable, S3 — all Enterprise  │
└─────────────────────┴───────────────────────────────┘
```

---

## Appendix B: zoom-to-markdown Reference Architecture

The following table maps each zoom-to-markdown component to its otter-to-markdown equivalent:

| zoom-to-markdown | otter-to-markdown | Notes |
|---|---|---|
| `zoom-auth.ts` (OAuth S2S) | `otter-auth.ts` (email/password + cookies) | Different auth mechanism |
| `zoom-api.ts` (Bearer token) | `otter-api.ts` (session cookies + CSRF) | Different transport |
| `summary-converter.ts` | `transcript-parser.ts` + `summary-extractor.ts` | Otter provides raw transcript segments; Zoom provides pre-structured AI summaries |
| `markdown.ts` | `markdown.ts` | Nearly identical; different frontmatter fields |
| `state-manager.ts` | `state-manager.ts` | Identical pattern; different ID field (`uuid` → `speechId`) |
| `action-items.ts` | `summary-extractor.ts` | Zoom provides `next_steps[]` natively; Otter requires extraction from transcript |
| `config.ts` | `config.ts` | Different env vars (Zoom OAuth → Otter email/pass) |
| `filesystem.ts` | `filesystem.ts` | Identical |
| `sanitize.ts` | `sanitize.ts` | Identical |
| `logger.ts` | `logger.ts` | Identical |
| `.state.json` | `.otter-state.json` | Different filename to avoid collision |

---

## Sources

- [sionsmith/zoom-to-markdown — GitHub](https://github.com/sionsmith/zoom-to-markdown): Reference implementation reviewed in full (action.yml, src/, types, README)
- [gmchad/otterai-api — GitHub](https://github.com/gmchad/otterai-api): Unofficial Python API client; source of endpoint mapping and auth flow
- [omerdn1/otter.ai-api — GitHub](https://github.com/omerdn1/otter.ai-api): Unofficial JavaScript API client; transcript response structure reference
- [Otter.ai Help Centre — Does Otter offer an open API?](https://help.otter.ai/hc/en-us/articles/4412365535895-Does-Otter-offer-an-open-API): Official confirmation of no public API
- [Otter.ai Blog — Dec 2025 Milestones](https://otter.ai/blog/otter-ai-caps-transformational-2025-with-100m-arr-milestone-industry-first-ai-meeting-agents-and-global-enterprise-expansion): Enterprise API and MCP Server announcement
- [Recall.ai — How to integrate with Otter.ai](https://www.recall.ai/blog/how-to-integrate-with-otter-ai): Third-party analysis of Otter.ai integration options
- [Otter.ai Integrations Page](https://otter.ai/integrations): Pre-built Enterprise integration catalogue
