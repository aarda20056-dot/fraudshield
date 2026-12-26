#!/usr/bin/env bash
# K4-12 (#48): docs/nosql/report.md → PDF.
#   bash docs/nosql/build-pdf.sh [çıktı.pdf]          # varsayılan docs/nosql/report.pdf
#
# 1) Markdown, GitHub'ın GFM işleyicisiyle HTML'e çevrilir (`gh api /markdown`, depo bağlamında; rapor zaten
#    bu depoda olduğu için dışarı yeni bir içerik gitmez). Yerelde ek paket gerekmez.
# 2) Mermaid bloğu tarayıcıda mermaid@11 ile çizilir (jsdelivr'den, yalnız sayfa açılırken).
# 3) Edge ya da Chrome headless ile A4 PDF'e basılır. Göreli görseller (../diagrams, ../evidence) docs/nosql'e
#    göre çözülür. Rapor başındaki HTML yorumu ("TESLİMDEN ÖNCE") PDF'e girmez.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SRC="$ROOT/docs/nosql/report.md"
OUT="${1:-$ROOT/docs/nosql/report.pdf}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

BROWSER=""
for candidate in \
  "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" \
  "/c/Program Files/Google/Chrome/Application/chrome.exe" \
  "$(command -v google-chrome || true)" "$(command -v chromium || true)" "$(command -v msedge || true)"; do
  if [[ -n "$candidate" && -x "$candidate" ]]; then BROWSER="$candidate"; break; fi
done
[[ -n "$BROWSER" ]] || { echo "Edge/Chrome bulunamadı" >&2; exit 1; }

gh api -X POST markdown -f mode=gfm -f context=aarda20056-dot/fraudshield -F "text=@$SRC" > "$WORK/body.html"
# Göreli bağlantılar GitHub'a çevrilir; yoksa <base> yüzünden PDF'e bu bilgisayarın dosya yolu girer. Görseller (src) yerelden okunur.
BLOB="https://github.com/aarda20056-dot/fraudshield/blob/main/docs"
sed -i -E "s#href=\"\.\./#href=\"$BLOB/#g; s#href=\"([A-Za-z0-9_-]+\.md)#href=\"$BLOB/nosql/\1#g" "$WORK/body.html"

DIR_URL="file:///$(cd "$ROOT/docs/nosql" && (pwd -W 2>/dev/null || pwd))/"
cat > "$WORK/report.html" <<EOF
<!DOCTYPE html>
<html lang="tr"><head><meta charset="utf-8">
<base href="$DIR_URL">
<title>Dolandırıcılık Kalkanı: NoSQL Proje Raporu</title>
<style>
  @page { size: A4; margin: 18mm 16mm; }
  body { font-family: "Segoe UI", Arial, sans-serif; font-size: 10.5pt; line-height: 1.45; color: #1a1a1a; }
  h1 { font-size: 20pt; margin: 0 0 6pt; } h2 { font-size: 14pt; margin-top: 18pt; border-bottom: 1px solid #ccc; padding-bottom: 2pt; }
  h3 { font-size: 12pt; margin-top: 12pt; } h2, h3 { page-break-after: avoid; }
  table { border-collapse: collapse; margin: 6pt 0; width: 100%; font-size: 9pt; page-break-inside: avoid; }
  th, td { border: 1px solid #bbb; padding: 3pt 5pt; vertical-align: top; text-align: left; } th { background: #f0f0f0; }
  /* Çok sütunlu tablolar (Ek C, Ek D) sayfa genişliğini aşmasın: küçük yazı, hücre içinde satır kırma. */
  table.wide { font-size: 6pt; } table.wide, table.long { page-break-inside: auto; } table.wide th, table.wide td { padding: 2pt 2pt; overflow-wrap: anywhere; } table.wide code { font-size: 5.8pt; }
  code { font-family: Consolas, monospace; font-size: 8.8pt; background: #f4f4f4; padding: 0 2pt; }
  pre { background: #f6f8fa; padding: 6pt; font-size: 8.3pt; white-space: pre-wrap; word-break: break-word; page-break-inside: avoid; }
  pre code { background: none; padding: 0; }
  img { max-width: 100%; } a { color: #0b4f8a; text-decoration: none; }
  .anchor, .octicon { display: none; }
</style></head><body>
$(cat "$WORK/body.html")
<script type="module">
  import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs';
  // GitHub mermaid bloğunu yükleme göstergeli bir <section> içinde verir; bölümün tamamı çizimle değiştirilir.
  const blocks = [...document.querySelectorAll('pre[lang="mermaid"], div.highlight-source-mermaid pre, pre > code.language-mermaid')];
  for (const el of blocks) {
    const pre = el.closest('pre') || el;
    const div = document.createElement('div'); div.className = 'mermaid'; div.textContent = pre.textContent;
    (pre.closest('section.js-render-needs-enrichment') || pre.closest('div.highlight') || pre).replaceWith(div);
  }
  for (const t of document.querySelectorAll('table')) {
    if (t.rows[0]?.cells.length > 8) t.classList.add('wide');
    if (t.rows.length > 20) t.classList.add('long'); // uzun tablo sayfa arasında bölünebilir
  }
  mermaid.initialize({ startOnLoad: false, theme: 'neutral' });
  await mermaid.run();
  document.body.dataset.ready = '1';
</script>
</body></html>
EOF

WIN_HTML="$(cd "$WORK" && (pwd -W 2>/dev/null || pwd))/report.html"
WIN_OUT="$OUT"; command -v cygpath >/dev/null && WIN_OUT="$(cygpath -w "$OUT")"
"$BROWSER" --headless=new --disable-gpu --no-pdf-header-footer --allow-file-access-from-files \
  --virtual-time-budget=15000 --print-to-pdf="$WIN_OUT" "file:///$WIN_HTML" 2>/dev/null
[[ -s "$OUT" ]] || { echo "PDF üretilemedi" >&2; exit 1; }
echo "PDF: $OUT"
