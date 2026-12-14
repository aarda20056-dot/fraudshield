// Şablon doldurma (sözleşme §6). Şablonlar notification_templates koleksiyonundan okunur;
// metin mongosh ile değiştirilince kod değişmeden yeni metin gider.
//
// Şablon dili bilerek dar tutulur: yalnızca {{ad}} biçiminde yer tutucu vardır ve ad, olayın
// değişkenlerinden biriyle (variables) değiştirilir. Başka her süslü yapı ({{{html}}},
// {{#if}}, {{> parça}}, {{! yorum}}, {{a.b}}) şablonu geçersiz yapar: şablonu değiştiren biri
// şablona mantık ya da HTML sokamaz. Doldurma tek geçişliktir; değerin içindeki "{{x}}" ya da
// "$&" metin olarak kalır, yeniden işlenmez. Değişkenlerde olmayan ad boş metin olur.
//
// Kaçış: doldurma kaçış yapmaz; title ve body düz metindir ve kayda böyle yazılır. Uygulama
// içi bildirimi ön yüz metin olarak basar (kaçışı Vue yapar); e-postanın HTML gövdesi
// buildEmailHtml ile üretilirken bütün metin bir kez HTML kaçışından geçer. Böylece {{ad}}
// değeri hiçbir kanalda HTML olarak yorumlanmaz, kaçış iki kez yapılmaz ve düz metin
// e-postada "&amp;" gibi kaçış artıkları görünmez.

const ANY_MUSTACHE = /\{\{[^}]*\}*\}?/g;
const SIMPLE_PLACEHOLDER = /^\{\{\s*[A-Za-z][A-Za-z0-9]*\s*\}\}$/;
const PLACEHOLDER = /\{\{\s*([A-Za-z][A-Za-z0-9]*)\s*\}\}/g;

export class TemplateError extends Error {}

function fill(source, variables) {
  if (typeof source !== 'string') throw new TemplateError('şablon metni yok');
  for (const match of source.match(ANY_MUSTACHE) ?? []) {
    if (!SIMPLE_PLACEHOLDER.test(match)) throw new TemplateError(`izin verilmeyen yer tutucu: ${match}`);
  }
  // Yalnız değişkenlerin kendi alanları: {{constructor}} gibi adlar Object.prototype'a ulaşmaz.
  return source.replace(PLACEHOLDER, (_, name) => (Object.hasOwn(variables, name) ? String(variables[name] ?? '') : ''));
}

/**
 * @param {{subject?: string|null, body: string}} template
 * @param {Record<string, string|number>} variables
 * @returns {{title: string, body: string}}
 */
export function renderTemplate(template, variables) {
  return {
    title: template.subject ? fill(template.subject, variables).trim() : '',
    body: fill(template.body, variables).trim(),
  };
}

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);

/**
 * Düz metin gövdeden e-postanın HTML gövdesi: boş satırla ayrılan bölümler paragraf olur.
 * Yalnızca uygulamanın kendi adresiyle (appBaseUrl) başlayan bağlantılar tıklanabilir yapılır;
 * şüpheli mesajın bağlantısı zaten hiçbir şablona girmez (sözleşme §6).
 */
const toLink = (url) => `<a href="${url}">${url}</a>`;

export function buildEmailHtml(body, appBaseUrl) {
  const escapedBase = escapeHtml(appBaseUrl);
  const linkPattern = new RegExp(`${escapedBase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^\\s<]*`, 'g');
  const paragraphs = body
    .split(/\n\s*\n/)
    .map((part) => escapeHtml(part.trim()).replaceAll('\n', '<br>'))
    .filter(Boolean)
    .map((part) => `<p>${part.replace(linkPattern, toLink)}</p>`);
  return `<!DOCTYPE html>\n<html lang="tr"><body style="font-family: Arial, sans-serif; font-size: 16px; line-height: 1.5">\n${paragraphs.join('\n')}\n</body></html>`;
}
