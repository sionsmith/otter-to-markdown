# Quick Start

> **This action uses unofficial, undocumented Otter.ai APIs.** It is not affiliated with or endorsed by Otter.ai. Use at your own risk. The APIs may change or break at any time. We recommend using a dedicated Otter.ai account. Do not use this action if it violates your Otter.ai terms of service.

## 1. Add Secrets

In your GitHub repository, add:

- `OTTER_EMAIL`
- `OTTER_PASSWORD`

## 2. Add The Workflow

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

      - name: Commit and push new notes
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "github-actions[bot]@users.noreply.github.com"
          git add -A
          if [ -n "$(git status --porcelain)" ]; then
            git commit -m "chore: sync Otter.ai meeting notes"
            git push
          else
            echo "No new meeting notes to commit"
          fi
```

## 3. Run It

Open the Actions tab and run **Sync Otter.ai Meeting Notes** with `workflow_dispatch`.

The first run uses `lookback-days` to decide how far back to sync. Later runs use `.otter-state.json` to process only new or changed speeches.
