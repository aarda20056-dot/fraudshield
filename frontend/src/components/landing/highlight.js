// Metni, tetikleyici ifadelere göre parçalara böler: [{ text, hit }]. Arama Türkçe küçük harfe
// çevrilerek yapılır (İ/I ayrımı için), çakışan eşleşmelerden ilki alınır.
export function highlightSegments(text, triggers = []) {
  const lower = text.toLocaleLowerCase('tr-TR')
  const ranges = []
  for (const trigger of triggers) {
    const needle = (trigger.term || '').toLocaleLowerCase('tr-TR')
    if (!needle) continue
    let at = lower.indexOf(needle)
    while (at > -1) {
      ranges.push([at, at + needle.length])
      at = lower.indexOf(needle, at + needle.length)
    }
  }
  ranges.sort((a, b) => a[0] - b[0])

  const segments = []
  let cursor = 0
  for (const [start, end] of ranges) {
    if (start < cursor) continue
    if (start > cursor) segments.push({ text: text.slice(cursor, start), hit: false })
    segments.push({ text: text.slice(start, end), hit: true })
    cursor = end
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), hit: false })
  return segments
}
