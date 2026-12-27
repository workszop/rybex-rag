#!/usr/bin/env bash
# Stamp a cache-busting version on every local CSS/JS file the app loads.
# The version is a hash of the staged blobs under css/ js/ rooms/ vendor/ i18n/, so it changes exactly when one of
# those files changes. It is written into each app page (PAGES below): as ?v=<hash> on each local <link>/<script> and as
# window.ASSET_V, which the runtime loaders (3D room, three.js, English strings) append to the files they add later.
# Run by .git/hooks/pre-commit (install with: tools/asset-version.sh --install); safe to run by hand any time.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
PAGES=(rybex-ai-workshop.html alternative_index.html)

if [[ "${1:-}" == "--install" ]]; then
  printf '#!/usr/bin/env bash\nexec tools/asset-version.sh --hook\n' > .git/hooks/pre-commit
  chmod +x .git/hooks/pre-commit
  echo "pre-commit hook installed"; exit 0
fi

V=$(git ls-files -s -- css js rooms vendor i18n | sha1sum | cut -c1-8)
for HTML in "${PAGES[@]}"; do
  [[ -f "$HTML" ]] || continue
  # local assets only: href/src starting with one of the asset folders, with or without an old ?v= (any word, not only a hash)
  sed -i -E \
    -e "s#((href|src)=\"(css|js|rooms|vendor|i18n)/[^\"?]+)(\?v=[0-9A-Za-z]+)?\"#\1?v=$V\"#g" \
    -e "s#window\.ASSET_V='[0-9A-Za-z]*'#window.ASSET_V='$V'#" \
    "$HTML"
  # A page git does not track yet is stamped but not slipped into someone's commit.
  if [[ "${1:-}" == "--hook" ]] && git ls-files --error-unmatch -- "$HTML" >/dev/null 2>&1; then git add -- "$HTML"; fi
done
[[ "${1:-}" == "--hook" ]] || echo "asset version $V"
