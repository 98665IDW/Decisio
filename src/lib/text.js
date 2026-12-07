// Pure text utilities for Decisio. No Forge imports — this module is
// unit-tested with plain Node (see test/).

export const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with',
  'we', 'our', 'this', 'that', 'it', 'is', 'are', 'was', 'were', 'be',
  'been', 'being', 'should', 'would', 'could', 'can', 'will', 'shall',
  'please', 'from', 'by', 'at', 'as', 'not', 'no', 'do', 'does', 'did',
  'have', 'has', 'had', 'if', 'then', 'than', 'so', 'such', 'into',
  'about', 'after', 'before', 'when', 'what', 'which', 'who', 'how',
  'all', 'any', 'each', 'per', 'via', 'etc', 'one', 'two', 'new',
]);

/**
 * Light stemmer: just enough normalisation so "migrating" and "migration"
 * compare equal in overlap scoring. Not linguistically perfect — the
 * scoring layer only needs consistency, not correctness.
 */
export function stem(word) {
  let w = word;
  if (w.length > 6 && w.endsWith('tion')) w = w.slice(0, -3); // migration -> migrat
  else if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith('ies')) w = `${w.slice(0, -3)}y`;
  else if (w.length > 4 && w.endsWith('es')) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  if (w.length > 4 && w.endsWith('e')) w = w.slice(0, -1); // migrate -> migrat
  // Collapse a doubled final consonant left by suffix stripping ("stopp" -> "stop").
  if (w.length > 3 && w[w.length - 1] === w[w.length - 2] && !'aeiou'.includes(w[w.length - 1])) {
    w = w.slice(0, -1);
  }
  return w;
}

/** Split text into lowercase word tokens (letters, digits, apostrophes kept). */
export function tokenize(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9'\s-]/g, ' ')
    .split(/[\s-]+/)
    .filter(Boolean);
}

/**
 * Map of stem -> first surface form for the meaningful (non-stopword)
 * words in a text. Used for overlap scoring and for showing the user
 * which terms matched, in their original spelling.
 */
export function contentWordMap(text) {
  const map = new Map();
  for (const token of tokenize(text)) {
    const bare = token.replace(/^'+|'+$/g, '');
    if (bare.length < 3 || STOPWORDS.has(bare)) continue;
    const s = stem(bare);
    if (!map.has(s)) map.set(s, bare);
  }
  return map;
}

/** Set of stems of the meaningful words in a text. */
export function contentWords(text) {
  return new Set(contentWordMap(text).keys());
}

/**
 * Ordered, de-duplicated search keywords for a topic string. Output is
 * restricted to [a-z0-9] words, which makes the result safe to embed in
 * JQL/CQL quoted phrases.
 */
export function keywords(text, max = 6) {
  const seen = new Set();
  const out = [];
  for (const token of tokenize(text)) {
    const bare = token.replace(/^'+|'+$/g, '');
    if (bare.length < 3 || STOPWORDS.has(bare) || seen.has(bare)) continue;
    seen.add(bare);
    out.push(bare);
    if (out.length >= max) break;
  }
  return out;
}

/** Recursively extract plain text from an Atlassian Document Format node. */
export function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(adfToText).join(' ');
  const parts = [];
  if (typeof node.text === 'string') parts.push(node.text);
  if (Array.isArray(node.content)) parts.push(adfToText(node.content));
  const text = parts.join(' ');
  // Block-level nodes read better with a sentence break between them.
  const blockTypes = new Set([
    'paragraph', 'heading', 'listItem', 'blockquote', 'codeBlock',
    'tableCell', 'tableHeader', 'panel', 'expand',
  ]);
  return blockTypes.has(node.type) ? `${text} ` : text;
}

/** Strip Confluence storage-format HTML down to readable plain text. */
export function stripHtml(html) {
  return (html || '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '. ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .replace(/(\.\s*){2,}/g, '. ')
    .trim();
}

/**
 * A short excerpt of `text`, centred on the first occurrence of any of
 * `terms` when possible, so the snippet shows *why* the item matched.
 */
export function excerpt(text, terms = [], maxLen = 180) {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  const lower = clean.toLowerCase();
  let anchor = -1;
  for (const term of terms) {
    const idx = lower.indexOf(String(term).toLowerCase());
    if (idx >= 0 && (anchor < 0 || idx < anchor)) anchor = idx;
  }
  if (anchor < 0) anchor = 0;
  const start = Math.max(0, anchor - Math.floor(maxLen / 3));
  const end = Math.min(clean.length, start + maxLen);
  let out = clean.slice(start, end).trim();
  if (start > 0) out = `…${out}`;
  if (end < clean.length) out = `${out}…`;
  return out;
}

/** Escape a string for safe embedding in Confluence storage-format HTML. */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** "2026-11-04T10:20:30.000Z" -> "4 Nov 2026". Falls back to the raw value. */
export function formatDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}
