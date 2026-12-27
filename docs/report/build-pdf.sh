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
  @page { size: A4; margin: 18mm 16mm; @bottom-center { content: counter(page) " / " counter(pages); font: 8.5pt "Segoe UI", Arial, sans-serif; color: #666; } }
  body { font-family: "Segoe UI", Arial, sans-serif; font-size: 10.5pt; line-height: 1.45; color: #1a1a1a; }
  h1 { font-size: 20pt; margin: 0 0 6pt; } h2 { font-size: 14pt; margin-top: 18pt; border-bottom: 1px solid #ccc; padding-bottom: 2pt; }
  h3 { font-size: 12pt; margin-top: 12pt; } h2, h3 { page-break-after: avoid; }
  table { border-collapse: collapse; margin: 6pt 0; width: 100%; font-size: 9pt; } tr { page-break-inside: avoid; }
  th, td { border: 1px solid #bbb; padding: 3pt 5pt; vertical-align: top; text-align: left; overflow-wrap: break-word; } th { background: #f0f0f0; }
  code { font-family: Consolas, monospace; font-size: 8.8pt; background: #f4f4f4; padding: 0 2pt; }
  pre { background: #f6f8fa; padding: 6pt; font-size: 8.3pt; white-space: pre-wrap; word-break: break-word; page-break-inside: avoid; }
  pre code { background: none; padding: 0; }
  blockquote { margin: 6pt 0; padding: 2pt 10pt; border-left: 3px solid #bbb; color: #444; }
  img { display: block; max-width: 100%; max-height: 225mm; margin: 6pt auto; }
  /* Screenshots stay below half a page, so they do not leave large gaps; the diagrams keep the full height. */
  img[src*="evidence/frontend/"] { max-height: 108mm; } img[src*="screenshots/"] { max-height: 94mm; }
  img[src*="swagger-ui/"] { max-height: 150mm; }
  .figure { break-inside: avoid; } .lead-in { break-after: avoid; }
  a { color: #0b4f8a; text-decoration: none; }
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
  // The API returns headings without ids, so links to a section need a target: the number ("s3-1") or the title.
  const slug = (text) => text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
  const targets = new Map();
  const sections = new Map();
  for (const heading of document.querySelectorAll('h2, h3')) {
    const number = heading.textContent.match(/^(\d+(?:\.\d+)?)\.? /)?.[1];
    heading.id = number ? 's' + number.replace('.', '-') : 's-' + targets.size;
    targets.set(slug(heading.textContent), heading.id);
    if (number) sections.set(number, heading.id);
  }
  for (const a of document.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href');
    if (relative(href)) a.href = new URL(href, repoDocs).href;
    else if (href.startsWith('#')) {
      const id = targets.get(decodeURIComponent(href.slice(1)));
      if (!id) document.title = 'BROKEN LINK ' + href;
      else a.setAttribute('href', '#' + id);
    }
  }
  // Plain "§3.1" becomes a link too, except right after a link: there it is a section of that other document.
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const texts = [];
  while (walker.nextNode()) texts.push(walker.currentNode);
  for (const node of texts) {
    if (!node.data.includes('§') || node.parentElement.closest('a, code, pre, script')) continue;
    if (node.previousSibling?.nodeName === 'A' && /^\s*§/.test(node.data)) continue;
    const parts = node.data.split(/(§\d+(?:\.\d+)?)/);
    node.replaceWith(...parts.map((part) => {
      const id = part.startsWith('§') && sections.get(part.slice(1));
      if (!id) return part;
      const a = document.createElement('a');
      a.href = '#' + id;
      a.textContent = part;
      return a;
    }));
  }
  // The cover tables have an empty header row in Markdown.
  for (const head of document.querySelectorAll('thead')) if (!head.textContent.trim()) head.remove();
  // An <a> wrapped around an image points at the image file; the picture itself is enough in print.
  for (const a of document.querySelectorAll('a > img')) a.parentElement.replaceWith(a);
  // Keep a picture on the same page as its caption (the italic paragraph after it), and "...:" with what it introduces.
  for (const img of document.images) {
    const picture = img.closest('p');
    const caption = picture?.nextElementSibling;
    if (caption?.tagName !== 'P' || caption.firstElementChild?.tagName !== 'EM') continue;
    const figure = document.createElement('div');
    figure.className = 'figure';
    picture.before(figure);
    figure.append(picture, caption);
  }
  for (const p of document.querySelectorAll('p')) if (p.textContent.trim().endsWith(':')) p.className = 'lead-in';
</script>
</body></html>
EOF

WIN_HTML="$(cd "$WORK" && (pwd -W 2>/dev/null || pwd))/report.html"
WIN_OUT="$OUT"; command -v cygpath >/dev/null && WIN_OUT="$(cygpath -w "$OUT")"
"$BROWSER" --headless=new --disable-gpu --no-pdf-header-footer --generate-pdf-document-outline --allow-file-access-from-files \
  --virtual-time-budget=15000 --print-to-pdf="$WIN_OUT" "file:///$WIN_HTML" 2>/dev/null
[[ -s "$OUT" ]] || { echo "PDF was not produced" >&2; exit 1; }
echo "PDF: $OUT"
