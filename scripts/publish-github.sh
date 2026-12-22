#!/usr/bin/env bash
# Publish this repo to GitHub and turn on GitHub Pages for the single-file demo.
#
#   ./scripts/publish-github.sh              # repo: <your-login>/infinito (public)
#   ./scripts/publish-github.sh my-name      # repo: <your-login>/my-name
#   ./scripts/publish-github.sh my-name private
#
# Needs the GitHub CLI:  brew install gh  &&  gh auth login
set -euo pipefail
cd "$(dirname "$0")/.."

REPO="${1:-infinito}"
VISIBILITY="${2:-public}"
# gh is sometimes installed outside PATH (e.g. ~/.local/bin)
[ -x "$HOME/.local/bin/gh" ] && case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) PATH="$HOME/.local/bin:$PATH" ;; esac

if ! command -v gh >/dev/null; then
  echo "✗ gh not found — install the GitHub CLI:  https://github.com/cli/cli/releases/latest  (or: brew install gh)"
  exit 1
fi
if ! gh auth status >/dev/null 2>&1; then
  echo "✗ not logged in — run:  gh auth login"
  exit 1
fi

LOGIN="$(gh api user -q .login)"
echo "→ publishing to github.com/$LOGIN/$REPO ($VISIBILITY)"

if gh repo view "$LOGIN/$REPO" >/dev/null 2>&1; then
  echo "  repo exists — pushing current branch"
  git remote get-url origin >/dev/null 2>&1 || git remote add origin "https://github.com/$LOGIN/$REPO.git"
  git push -u origin HEAD
else
  gh repo create "$LOGIN/$REPO" "--$VISIBILITY" \
    --source=. --remote=origin --push \
    --description "The feed that is never fetched — always born. An open protocol and local-first engine for infinite, AI-generated, personally-tuned streams."
fi

# --- repo topics (helps people find it) ---
gh repo edit "$LOGIN/$REPO" \
  --add-topic ai \
  --add-topic generative \
  --add-topic feed \
  --add-topic protocol \
  --add-topic llm \
  --add-topic streaming \
  --add-topic local-first \
  --add-topic ssg 2>/dev/null || true

# --- GitHub Pages: serve docs/ (the demo) ---
if gh api -X POST "repos/$LOGIN/$REPO/pages" -f "source[branch]=main" -f "source[path]=/docs" >/dev/null 2>&1; then
  echo "✓ Pages enabled from main:/docs"
else
  echo "… Pages already on, or needs a click: Settings → Pages → Source: GitHub Actions (workflow pages.yml ships with the repo)"
fi

# --- a few starter issues: the challenge board + good first issues ---
if [ "${SKIP_ISSUES:-0}" != "1" ]; then
  gh label create challenge --color "8b7bff" --description "A row from the ROADMAP challenge board" >/dev/null 2>&1 || true
  gh label create "good first issue" --color "80ffdb" >/dev/null 2>&1 || true
  gh issue create --title "challenge: Video shards — turn visual into a 9:16 clip" \
    --label challenge --body "ROADMAP #1 · Size L · generation
Poster-first: stream the text while the clip renders, swap in place, fall back to canvas art. Any text-to-video API.
Plan: open an adapter seam in the engine (provider for media), keep the core zero-dependency.
See docs/PROTOCOL.md §4 and ROADMAP.md." >/dev/null && echo "✓ issue: video shards"
  gh issue create --title "challenge: Embedding interest vector" \
    --label challenge --body "ROADMAP #3 · Size M · personalisation
Replace per-tag weights with a small embedding model (hashed features → MiniLM in WebGPU) and measure time-to-understood against the tag baseline. Keep why truthful.
See public/muse.mjs (applyFeedback, explainWhy) and ROADMAP.md." >/dev/null && echo "✓ issue: embedding interest vector"
  gh issue create --title "good first issue: add a channel" \
    --label "good first issue" --body "Copy a channel in channels/, write 10–12 materials for a new kind/theme, make node --test pass. See CONTRIBUTING.md → 'Add a channel'." >/dev/null && echo "✓ issue: add a channel"
fi

echo "✓ done → https://github.com/$LOGIN/$REPO"
echo "  demo (after Pages finishes): https://$LOGIN.github.io/$REPO/demo.html"