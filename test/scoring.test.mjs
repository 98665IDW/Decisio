import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  relevanceScore, extractStances, negatedTerms, analyzeContradiction,
} from '../src/lib/scoring.js';
import { stem } from '../src/lib/text.js';

test('relevanceScore is high for an on-topic title and zero for unrelated text', () => {
  const high = relevanceScore('refund policy window', 'Refund policy window extended', 'Details of the decision');
  assert.ok(high > 0.5, `expected > 0.5, got ${high}`);
  const zero = relevanceScore('refund policy window', 'Office coffee machine rota', 'Who buys the beans');
  assert.equal(zero, 0);
});

test('extractStances reads opposing positions', () => {
  assert.equal(extractStances('We will adopt the new provider').get('adoption')?.side, 'a');
  assert.equal(extractStances('We rejected the new provider').get('adoption')?.side, 'b');
  assert.equal(extractStances('Public access will be blocked').get('access')?.side, 'b');
  assert.equal(extractStances('Customers may allow access').get('access')?.side, 'a');
});

test('negatedTerms finds words under a negator', () => {
  const negated = negatedTerms('We will not refund annual plans');
  assert.ok(negated.has(stem('refund')));
  const plain = negatedTerms('We will refund annual plans');
  assert.ok(!plain.has(stem('refund')));
});

test('analyzeContradiction flags an opposing past decision', () => {
  const result = analyzeContradiction(
    'We will migrate to ProviderX for billing and adopt usage-based pricing for all customers.',
    'Decision: we rejected migrating to ProviderX for billing. We keep the current billing setup and will not adopt usage-based pricing.',
  );
  assert.equal(result.verdict, 'potential-contradiction');
  assert.ok(result.score >= 35, `score ${result.score}`);
  assert.ok(result.stanceConflict.some((c) => c.dimension === 'adoption'));
  assert.ok(result.reasons.length >= 2);
});

test('analyzeContradiction treats a consistent decision as related, not a conflict', () => {
  const result = analyzeContradiction(
    'We should adopt the new refund policy and allow refunds within thirty days.',
    'We decided to adopt the new refund policy. Refunds are allowed within thirty days of purchase.',
  );
  assert.equal(result.verdict, 'related');
  assert.equal(result.stanceConflict.length, 0);
});

test('analyzeContradiction marks disjoint topics unrelated', () => {
  const result = analyzeContradiction(
    'Buy a new coffee machine for the office kitchen.',
    'The database migration to Postgres finishes in March.',
  );
  assert.equal(result.verdict, 'unrelated');
  assert.equal(result.score, 0);
});
