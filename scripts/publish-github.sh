#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if git rev-parse --git-dir >/dev/null 2>&1; then
  repo_args=()
elif [ -f .repository/HEAD ]; then
  repo_args=(--git-dir=.repository --work-tree=.)
else
  git init -b main
  repo_args=()
fi
gh auth status
if ! git "${repo_args[@]}" diff --quiet || ! git "${repo_args[@]}" diff --cached --quiet || [ -n "$(git "${repo_args[@]}" ls-files --others --exclude-standard)" ]; then
  git "${repo_args[@]}" add .
  git "${repo_args[@]}" commit -m "Build Meme of the Week app"
fi
owner=$(gh api user --jq .login)
repo="$owner/memeoftheweek"
if ! gh repo view "$repo" >/dev/null 2>&1; then
  gh repo create "$repo" --public --description 'Nuxt/Vuetify Meme of the Week für kleine Teams'
fi
# Stop if an existing repository is private; never silently change its visibility.
visibility=$(gh repo view "$repo" --json visibility --jq .visibility)
if [ "$visibility" != PUBLIC ]; then
  printf '%s\n' "Repository $repo ist nicht öffentlich; bitte Ziel prüfen." >&2
  exit 1
fi
url="https://github.com/$repo.git"
if git "${repo_args[@]}" remote get-url origin >/dev/null 2>&1; then
  current=$(git "${repo_args[@]}" remote get-url origin)
  if [ "$current" != "$url" ]; then
    printf '%s\n' "origin zeigt bereits auf $current; Ziel bitte prüfen." >&2
    exit 1
  fi
else
  git "${repo_args[@]}" remote add origin "$url"
fi
git "${repo_args[@]}" push -u origin main
printf 'https://github.com/%s\n' "$repo"
