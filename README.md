# Otter.ai to Markdown

Sync Otter.ai meeting transcripts into date-organized Markdown files in a GitHub repository.

> **This action uses unofficial, undocumented Otter.ai APIs.** It is not affiliated with or endorsed by Otter.ai. Use at your own risk. The APIs may change or break at any time. We recommend using a dedicated Otter.ai account. Do not use this action if it violates your Otter.ai terms of service.

## What It Does

- Authenticates to Otter.ai with an email and password stored in GitHub Secrets.
- Lists speeches from your Otter.ai account, optionally filtered by folder ID.
- Fetches transcript segments with speaker labels and timestamps.
- Writes Markdown files under `YYYY/MM/DD/meeting-title-id.md`.
- Tracks processed speeches in `.otter-state.json` for incremental syncs.
- Updates existing files when Otter reports a changed transcript.
- Exposes `speeches-processed` and `files-created` action outputs.

## Usage

Create `.github/workflows/sync-otter.yml`:

```yaml
name: Sync Otter.ai Meeting Notes

on:
  schedule:
    - cron: '0 18 * * 1-5'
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
        id: otter
        uses: sionsmith/otter-to-markdown@v1
        with:
          otter-email: ${{ secrets.OTTER_EMAIL }}
          otter-password: ${{ secrets.OTTER_PASSWORD }}
          output-dir: meeting-notes
          enable-action-items: 'true'
          lookback-days: '90'
          include-timestamps: 'true'

      - name: Commit and push new notes
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "github-actions[bot]@users.noreply.github.com"
          git add -A
          if [ -n "$(git status --porcelain)" ]; then
            DATE=$(date -u +"%Y-%m-%d %H:%M UTC")
            git commit -m "chore: sync Otter.ai meeting notes - ${DATE}

            Speeches processed: ${{ steps.otter.outputs.speeches-processed }}
            Total files: ${{ steps.otter.outputs.files-created }}
            Automated by otter-to-markdown"
            git push
          else
            echo "No new meeting notes to commit"
          fi
```

## Secrets

Add these repository secrets:

| Secret | Description |
| --- | --- |
| `OTTER_EMAIL` | Otter.ai account email address |
| `OTTER_PASSWORD` | Otter.ai account password |

## Inputs

| Input | Required | Default | Description |
| --- | --- | --- | --- |
| `otter-email` | Yes | | Otter.ai account email address |
| `otter-password` | Yes | | Otter.ai account password |
| `output-dir` | No | `meeting-notes` | Output directory relative to the repository root |
| `enable-action-items` | No | `true` | Extract likely action items from transcript text |
| `lookback-days` | No | `90` | Number of days to fetch on the first run |
| `folder-filter` | No | `0` | Otter.ai folder ID, or `0` for all folders |
| `include-timestamps` | No | `true` | Include per-segment timestamps in transcript output |

## Outputs

| Output | Description |
| --- | --- |
| `speeches-processed` | Number of speeches successfully processed in this run |
| `files-created` | Total number of Markdown files in the output directory |

## Local Development

```bash
npm ci
cp .env.example .env
npm run typecheck
npm test
npm run dev
```

Set `WORKSPACE_DIR` in `.env` to the repository where Markdown files and `.otter-state.json` should be written.

## Publishing To GitHub Marketplace

1. Make the repository public.
2. Commit only the action source, metadata, docs, tests, and package files. Do not commit `.env`, `.otter-state.json`, `meeting-notes/`, `dist/`, or `node_modules/`.
3. Open `action.yml` on GitHub and use the Marketplace publishing banner to draft a release.
4. Select **Publish this Action to the GitHub Marketplace**.
5. Choose a category, create a version tag such as `v1.0.0`, and publish the release.

GitHub Marketplace requires a single root action metadata file and no workflow files in the action repository. This repo keeps validation in npm scripts rather than a committed workflow file for that reason.
