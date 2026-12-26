#!/usr/bin/env bash
# K2-12 (#24): docs/soa-report.md → PDF.
#   bash docs/report/build-pdf.sh [output.pdf]        # default: docs/report/soa-report.pdf
#
# Same method as docs/nosql/build-pdf.sh: GitHub's own GFM renderer (`gh api /markdown`), then headless Edge or
# Chrome prints A4. Differences: images are resolved from docs/, and links to repository files point to GitHub,
# so the PDF never contains a path of the machine that built it.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SRC="$ROOT/docs/soa-report.md"
OUT="${1:-$ROOT/docs/report/soa-report.pdf}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

BROWSER=""
for candidate in \
  "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" \
  "/c/Program Files/Google/Chrome/Application/chrome.exe" \
  "$(command -v google-chrome || true)" "$(command -v chromium || true)" "$(command -v msedge || true)"; do
  if [[ -n "$candidate" && -x "$candidate" ]]; then BROWSER="$candidate"; break; fi
done
[[ -n "$BROWSER" ]] || { echo "Edge/Chrome not found" >&2; exit 1; }

gh api -X POST markdown -f mode=gfm -f context=aarda20056-dot/fraudshield -F "text=@$SRC" > "$WORK/body.html"

DOCS_URL="file:///$(cd "$ROOT/docs" && (pwd -W 2>/dev/null || pwd))/"
cat > "$WORK/report.html" <<EOF
<!DOCTYPE html>
<html lang="tr"><head><meta charset="utf-8">
<title>Dolandırıcılık Kalkanı: SOA Proje Raporu</title>
<style>
  @page { size: A4; margin: 18mm 16mm; }
  body { font-family: "Segoe UI", Arial, sans-serif; font-size: 10.5pt; line-height: 1.45; color: #1a1a1a; }
  h1 { font-size: 20pt; margin: 0 0 6pt; } h2 { font-size: 14pt; margin-top: 18pt; border-bottom: 1px solid #ccc; padding-bottom: 2pt; }
  h3 { font-size: 12pt; margin-top: 12pt; } h2, h3 { page-break-after: avoid; }
  table { border-collapse: collapse; margin: 6pt 0; width: 100%; font-size: 9pt; } tr { page-break-inside: avoid; }
  th, td { border: 1px solid #bbb; padding: 3pt 5pt; vertical-align: top; text-align: left; overflow-wrap: break-word; } th { background: #f0f0f0; }
  code { font-family: Consolas, monospace; font-size: 8.8pt; background: #f4f4f4; padding: 0 2pt; }
  pre { background: #f6f8fa; padding: 6pt; font-size: 8.3pt; white-space: pre-wrap; word-break: break-word; page-break-inside: avoid; }
  pre code { background: none; padding: 0; }
  blockquote { margin: 6pt 0; padding: 2pt 10pt; border-left: 3px solid #bbb; color: #444; }
  img { display: block; max-width: 100%; max-height: 225mm; margin: 6pt auto; } a { color: #0b4f8a; text-decoration: none; }
  .anchor, .octicon { display: none; }
</style></head><body>
$(cat "$WORK/body.html")
<script>
  const repoDocs = 'https://github.com/aarda20056-dot/fraudshield/blob/main/docs/';
  const relative = (v) => v && !/^([a-z]+:|#|\/)/i.test(v);
  for (const img of document.images) {
    const src = img.getAttribute('src');
    if (relative(src)) img.src = new URL(src, '$DOCS_URL').href;
  }
  for (const a of document.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href');
    if (relative(href)) a.href = new URL(href, repoDocs).href;
    else if (href.startsWith('#')) {
      const id = 'user-content-' + decodeURIComponent(href.slice(1));
      if (document.getElementById(id)) a.setAttribute('href', '#' + id);
    }
  }
  // The cover tables have an empty header row in Markdown.
  for (const head of document.querySelectorAll('thead')) if (!head.textContent.trim()) head.remove();
  // An <a> wrapped around an image points at the image file; the picture itself is enough in print.
  for (const a of document.querySelectorAll('a > img')) a.parentElement.replaceWith(a);
</script>
</body></html>
EOF

WIN_HTML="$(cd "$WORK" && (pwd -W 2>/dev/null || pwd))/report.html"
WIN_OUT="$OUT"; command -v cygpath >/dev/null && WIN_OUT="$(cygpath -w "$OUT")"
"$BROWSER" --headless=new --disable-gpu --no-pdf-header-footer --allow-file-access-from-files \
  --virtual-time-budget=15000 --print-to-pdf="$WIN_OUT" "file:///$WIN_HTML" 2>/dev/null
[[ -s "$OUT" ]] || { echo "PDF was not produced" >&2; exit 1; }
echo "PDF: $OUT"
