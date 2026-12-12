// Şablon doldurma (sözleşme §6). Şablonlar notification_templates koleksiyonundan okunur;
// metin mongosh ile değiştirilince kod değişmeden yeni metin gider.
//
// Yalnızca çift süslü yer tutucu kabul edilir ({{ad}}). Üç süslü kaçışsız yer tutucu, blok
// yardımcısı ({{#if}}), kısmi şablon ya da yorum içeren şablon geçersiz sayılır: şablonu
// değiştiren biri şablona mantık ya da kaçışsız HTML sokamaz.
//
// Kaçış: title ve body düz metin olarak üretilir ve kayda böyle yazılır. Uygulama içi bildirimi
// ön yüz metin olarak basar (kaçışı Vue yapar); e-postanın HTML gövdesi buildEmailHtml ile
// üretilirken bütün metin HTML kaçışından geçer. Böylece {{ad}} değeri hiçbir kanalda HTML
// olarak yorumlanmaz ve düz metin e-postada "&amp;" gibi kaçış artıkları görünmez.
import Handlebars from 'handlebars';

const ANY_MUSTACHE = /\{\{[^}]*\}*\}?/g;
const SIMPLE_PLACEHOLDER = /^\{\{\s*[A-Za-z][A-Za-z0-9]*\s*\}\}$/;

export class TemplateError extends Error {}

const compiled = new Map();

function compile(source) {
  if (typeof source !== 'string') throw new TemplateError('şablon metni yok');
  if (!compiled.has(source)) {
    for (const match of source.match(ANY_MUSTACHE) ?? []) {
      if (!SIMPLE_PLACEHOLDER.test(match)) throw new TemplateError(`izin verilmeyen yer tutucu: ${match}`);
    }
    compiled.set(source, Handlebars.compile(source, { noEscape: true, strict: false, knownHelpersOnly: true }));
  }
  return compiled.get(source);
}

/**
 * @param {{subject?: string|null, body: string}} template
 * @param {Record<string, string|number>} variables
 * @returns {{title: string, body: string}}
 */
export function renderTemplate(template, variables) {
  return {
    title: template.subject ? compile(template.subject)(variables).trim() : '',
    body: compile(template.body)(variables).trim(),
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
