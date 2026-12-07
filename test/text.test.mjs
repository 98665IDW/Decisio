import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  tokenize, stem, contentWords, keywords, adfToText, stripHtml,
  excerpt, escapeHtml, formatDate,
} from '../src/lib/text.js';

test('stem converges common variants', () => {
  assert.equal(stem('migrating'), stem('migration'));
  assert.equal(stem('migrating'), stem('migrate'));
  assert.equal(stem('decided'), stem('deciding'));
  assert.equal(stem('refunds'), stem('refund'));
});

test('contentWords drops stopwords and short tokens', () => {
  const words = contentWords('The team will decide on the refund policy');
  assert.ok(words.has(stem('refund')));
  assert.ok(words.has(stem('policy')));
  assert.ok(!words.has('the'));
  assert.ok(!words.has('will'));
});

test('keywords are deduplicated, capped and query-safe', () => {
  const words = keywords('Refund policy: refunds, REFUND! policy days days days extra words here now', 4);
  assert.equal(words.length, 4);
  assert.ok(words.every((w) => /^[a-z0-9]+$/.test(w)));
  assert.equal(new Set(words).size, words.length);
});

test('adfToText flattens a nested document', () => {
  const doc = {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'We decided' }] },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'to keep ' },
          { type: 'text', text: 'the current billing provider.' },
        ],
      },
    ],
  };
  const text = adfToText(doc);
  assert.match(text, /We decided/);
  assert.match(text, /current billing provider/);
});

test('adfToText handles null and plain values', () => {
  assert.equal(adfToText(null), '');
  assert.equal(adfToText(undefined), '');
});

test('stripHtml removes tags and decodes entities', () => {
  const text = stripHtml('<p>Refunds &amp; exchanges</p><p>See <strong>policy</strong></p>');
  assert.match(text, /Refunds & exchanges/);
  assert.match(text, /policy/);
  assert.ok(!text.includes('<'));
});

test('excerpt centres on the first matching term', () => {
  const long = `${'filler words here '.repeat(30)}the refund window is thirty days ${'more filler '.repeat(30)}`;
  const out = excerpt(long, ['refund'], 80);
  assert.ok(out.includes('refund'));
  assert.ok(out.length <= 84);
});

test('excerpt returns short text untouched', () => {
  assert.equal(excerpt('short text', ['x']), 'short text');
  assert.equal(excerpt('', ['x']), '');
});

test('escapeHtml escapes markup characters', () => {
  assert.equal(escapeHtml('<a href="x">&'), '&lt;a href=&quot;x&quot;&gt;&amp;');
});

test('formatDate renders a stable UTC date', () => {
  assert.equal(formatDate('2026-11-04T10:20:30.000Z'), '4 Nov 2026');
  assert.equal(formatDate(null), null);
  assert.equal(formatDate('not-a-date'), 'not-a-date');
});

test('tokenize keeps contractions and splits punctuation', () => {
  assert.deepEqual(tokenize("We won't migrate, ever."), ['we', "won't", 'migrate', 'ever']);
});
