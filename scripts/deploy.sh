#!/bin/sh
# Build the app and publish dist/ to the gh-pages branch (GitHub Pages).
# Pushes with the personal GitHub account, leaving the work account active.
set -e
cd "$(dirname "$0")/.."
npm run build
PAGES="$HOME/personal/.cache/hyrox-pages"
if [ ! -d "$PAGES/.git" ]; then
  mkdir -p "$PAGES"
  git -C "$PAGES" init -q -b gh-pages
  git -C "$PAGES" remote add origin "$(git remote get-url origin)"
fi
rsync -a --delete --exclude .git dist/ "$PAGES/"
cd "$PAGES"
git add -A
git -c user.name="Punya Jain" -c user.email="punyajain312@users.noreply.github.com" commit -q -m "Deploy $(date '+%Y-%m-%d %H:%M')" || echo "Nothing new to deploy"
GH_TOKEN=$(gh auth token --user punyajain312) git -c credential.helper= -c credential.helper='!gh auth git-credential' push -q origin gh-pages
echo "Deployed: https://punyajain312.github.io/hyrox-tracker/"
