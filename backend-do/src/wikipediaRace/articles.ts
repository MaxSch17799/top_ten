import sanitizeHtml from 'sanitize-html';
import type { WikiArticle, WikiLanguage, WikiPage } from '../../../shared/wikipediaRace.js';

export class WikiError extends Error {
  constructor(message: string, public status = 400, public retryAfter = 0) { super(message); }
}
const USER_AGENT = 'PartyWikipediaRace/1.0 (https://top-ten.pages.dev/; private noncommercial game)';
const MAX_BYTES = 4_000_000;
const memory = new Map<string, { article: WikiArticle; expires: number }>();
const pending = new Map<string, Promise<WikiArticle>>();
let queue: Promise<unknown> = Promise.resolve();
let cooldownUntil = 0;
export function titleKey(title: string) { return title.replace(/_/g, ' ').normalize('NFC').trim(); }
export function checkTitle(title: unknown): string {
  if (typeof title !== 'string' || !title.trim() || title.length > 255 || /[\x00-\x1f\x7f#<>[\]{}|]/.test(title)) throw new WikiError('Enter a valid Wikipedia article title');
  return titleKey(title);
}
export function articleLink(href: string, language: WikiLanguage, current: string): { title: string; anchor: string } | null {
  try {
    const url = new URL(href, `https://${language}.wikipedia.org/wiki/${encodeURIComponent(current.replace(/ /g, '_'))}`);
    if (url.protocol !== 'https:' || url.hostname !== `${language}.wikipedia.org` || url.port || url.username || url.password || url.search || !url.pathname.startsWith('/wiki/')) return null;
    return { title: checkTitle(decodeURIComponent(url.pathname.slice(6))), anchor: url.hash };
  } catch { return null; }
}
interface ParseData { title: string; pageid: number; revid: number; text: string; links: { ns: number; title: string; exists?: boolean }[] }
export function cleanArticle(data: ParseData, language: WikiLanguage): WikiArticle {
  const allowed = new Set(data.links.filter(l => l.ns === 0 && l.exists).map(l => titleKey(l.title)));
  const links = new Set<string>();
  const mediaCredits = new Map<string, string>();
  const html = sanitizeHtml(data.text, {
    allowedTags: ['div', 'span', 'p', 'a', 'img', 'figure', 'figcaption', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'caption', 'b', 'i', 'strong', 'em', 'small', 'sup', 'sub', 'br', 'hr', 'blockquote', 'abbr', 'code', 'pre', 'math', 'semantics', 'annotation', 'mrow', 'mi', 'mo', 'mn', 'msup', 'msub', 'mfrac', 'msqrt', 'mtext'],
    allowedAttributes: { '*': ['class', 'id', 'lang', 'dir', 'title'], a: ['href', 'data-wiki-title'], img: ['src', 'alt', 'width', 'height', 'loading', 'decoding'], td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan', 'scope'], ol: ['start'], math: ['display', 'xmlns'], annotation: ['encoding'] },
    allowedSchemes: ['https'], allowProtocolRelative: false,
    nonTextTags: ['script', 'style', 'textarea', 'option', 'iframe', 'object', 'noscript'],
    exclusiveFilter: frame => (frame.attribs.class ?? '').split(/\s+/).some(c => ['mw-editsection', 'navbox', 'metadata', 'sistersitebox', 'noprint', 'mw-empty-elt', 'catlinks'].includes(c)),
    transformTags: {
      a: (_tag, attrs): sanitizeHtml.Tag => {
        const link = articleLink(attrs.href ?? '', language, data.title);
        if (link && /^(File|Datei):/.test(link.title)) mediaCredits.set(link.title, `https://${language}.wikipedia.org/wiki/${encodeURIComponent(link.title.replace(/ /g, '_'))}`);
        if (link?.title === data.title && link.anchor) return { tagName: 'a', attribs: { href: link.anchor } };
        if (link && allowed.has(link.title)) {
          links.add(link.title);
          return { tagName: 'a', attribs: { href: '#', 'data-wiki-title': link.title, title: link.title } };
        }
        return { tagName: 'span', attribs: {} };
      },
      img: (_tag, attrs) => {
        try {
          const url = new URL(attrs.src, `https://${language}.wikipedia.org`);
          if (url.protocol === 'https:' && ['upload.wikimedia.org', 'thumb.wikimedia.org'].includes(url.hostname) && !url.username && !url.password && !url.port) return { tagName: 'img', attribs: { src: url.href, alt: attrs.alt ?? '', loading: 'lazy', decoding: 'async', ...(attrs.width ? { width: attrs.width } : {}), ...(attrs.height ? { height: attrs.height } : {}) } };
        } catch { /* invalid media */ }
        return { tagName: 'span', attribs: {} };
      },
    },
  });
  links.clear();
  sanitizeHtml(html, { transformTags: { a: (tagName, attribs) => { if (attribs['data-wiki-title']) links.add(attribs['data-wiki-title']); return { tagName, attribs }; } } });
  return { pageId: data.pageid, revision: data.revid, title: data.title, language, html, links: [...links], mediaCredits: [...mediaCredits].map(([title, url]) => ({ title, url })), sourceUrl: `https://${language}.wikipedia.org/w/index.php?oldid=${data.revid}` };
}
async function boundedJson(response: Response): Promise<unknown> {
  if (Number(response.headers.get('Content-Length')) > MAX_BYTES) throw new WikiError('This article is too large for a race', 413);
  const reader = response.body!.getReader(); let size = 0; const chunks: Uint8Array[] = [];
  try { for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > MAX_BYTES) throw new WikiError('This article is too large for a race', 413); chunks.push(value); } }
  finally { await reader.cancel(); }
  const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  try { return JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new WikiError('Wikipedia returned an unreadable response. Please retry.', 502); }
}
async function retrieve(language: WikiLanguage, title: string, revision?: number): Promise<WikiArticle> {
  if (Date.now() < cooldownUntil) throw new WikiError('Wikipedia is busy. Please retry shortly.', 429, Math.ceil((cooldownUntil - Date.now()) / 1000));
  const url = new URL(`https://${language}.wikipedia.org/w/api.php`);
  url.search = new URLSearchParams({ action: 'parse', ...(revision ? { oldid: String(revision) } : { page: title, redirects: '1' }), prop: 'text|links|revid', format: 'json', formatversion: '2', maxlag: '5', disableeditsection: '1', disabletoc: '1' }).toString();
  let response: Response;
  try { response = await fetch(url.href, { headers: { 'User-Agent': USER_AGENT, 'Api-User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(15_000) }); }
  catch { throw new WikiError('Wikipedia could not be reached. Your move has not been counted; retry.', 503); }
  if (response.status === 429 || response.status === 503) {
    const raw = response.headers.get('Retry-After') ?? '5';
    const seconds = Number(raw) || Math.ceil((Date.parse(raw) - Date.now()) / 1000) || 5;
    cooldownUntil = Date.now() + Math.max(1, Math.min(seconds, 300)) * 1000;
    throw new WikiError('Wikipedia is busy. Please retry shortly.', 429, Math.ceil((cooldownUntil - Date.now()) / 1000));
  }
  if (!response.ok) throw new WikiError('Wikipedia could not load this article', 502);
  const body = await boundedJson(response) as { parse?: ParseData; error?: { code: string; info: string } };
  if (body.error) {
    if (['maxlag', 'ratelimited'].includes(body.error.code)) { cooldownUntil = Date.now() + 5000; throw new WikiError('Wikipedia is busy. Retry in a few seconds.', 429, 5); }
    throw new WikiError('That article does not exist or cannot be used in this language', 404);
  }
  const data = body.parse;
  if (!data || !data.pageid || !data.revid || typeof data.text !== 'string') throw new WikiError('Unexpected Wikipedia response', 502);
  // Namespace links are excluded by API metadata. These prefixes also reject manual non-article selections.
  if (/^(?:Special|Media|Talk|(?:User|Wikipedia|File|MediaWiki|Template|Help|Category|Portal|Draft|TimedText|Module)(?: talk)?|Spezial|Diskussion|(?:Benutzer|Datei|Vorlage|Hilfe|Kategorie|Portal|Modul|Wikipedia)(?: Diskussion)?):/i.test(data.title)) throw new WikiError('Choose an encyclopedia article, not a Wikipedia utility page');
  return cleanArticle(data, language);
}
export async function getArticle(language: WikiLanguage, rawTitle: string, revision?: number): Promise<WikiArticle> {
  if (language !== 'en' && language !== 'de') throw new WikiError('Unsupported Wikipedia language');
  const title = checkTitle(rawTitle), key = `${language}:${revision ?? title}`;
  const cached = memory.get(key);
  if (cached && cached.expires > Date.now()) { memory.delete(key); memory.set(key, cached); return cached.article; }
  if (pending.has(key)) return pending.get(key)!;
  if (pending.size >= 20) throw new WikiError('Too many articles are loading. Retry shortly.', 429, 2);
  const task = (async () => {
    const edgeKey = new Request(`https://wikipedia-race-cache.invalid/v1/${language}/${encodeURIComponent(String(revision ?? title))}`);
    const edge = typeof caches !== 'undefined' ? (caches as CacheStorage & { default: Cache }).default : null;
    const hit = await edge?.match(edgeKey);
    if (hit) return await hit.json() as WikiArticle;
    const work = queue.then(() => retrieve(language, title, revision)); queue = work.catch(() => undefined);
    const article = await work;
    if (edge) await edge.put(edgeKey, new Response(JSON.stringify(article), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public,max-age=3600' } }));
    return article;
  })();
  pending.set(key, task);
  try {
    const article = await task;
    for (const cacheKey of [key, `${language}:${article.revision}`]) memory.set(cacheKey, { article, expires: Date.now() + 3600_000 });
    const weight = () => [...memory.values()].reduce((bytes, item) => bytes + item.article.html.length * 2, 0);
    while (memory.size > 24 || weight() > 12_000_000) memory.delete(memory.keys().next().value!);
    return article;
  } finally { pending.delete(key); }
}
export const pageRef = (a: WikiPage): WikiPage => ({ pageId: a.pageId, revision: a.revision, title: a.title });
