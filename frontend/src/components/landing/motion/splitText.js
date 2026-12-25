// Bir öğenin metnini kelime <span>'lerine böler; boşluklar ve iç etiketler (em, mark) yerinde kalır.
// decorate(span, sıra) her kelime için çağrılır. Oluşturulan span'ler döner.
export function splitIntoWords(element, className, decorate) {
  const words = []
  const walk = (node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === Node.TEXT_NODE) {
        const fragment = document.createDocumentFragment()
        for (const token of child.textContent.split(/(\s+)/)) {
          if (!token) continue
          if (/^\s+$/.test(token)) {
            fragment.append(token)
            continue
          }
          const span = document.createElement('span')
          span.className = className
          span.textContent = token
          decorate?.(span, words.length)
          words.push(span)
          fragment.append(span)
        }
        child.replaceWith(fragment)
      } else if (child.nodeType === Node.ELEMENT_NODE && child.tagName !== 'BR') {
        walk(child)
      }
    }
  }
  walk(element)
  return words
}
