import test from 'node:test';
import assert from 'node:assert/strict';
import {
  correlateObservations,
  distanceKm,
  normalizeObservation,
} from './fusion.js';

const at = Date.parse('2026-12-05T10:00:00.000Z');
const observation = (overrides = {}) => ({
  id: 'report-1',
  sourceId: 'publisher-a',
  sourceLabel: 'Publisher A',
  category: 'infrastructure',
  title: 'Public infrastructure disruption reported',
  summary: 'A public report describing a disruption.',
  observedAt: at,
  sourceUrl: 'https://example.com/report-1',
  lat: 28.6139,
  lon: 77.209,
  confidence: 0.8,
  severity: 2,
  ...overrides,
});

test('normalizes a valid attributed observation', () => {
  const result = normalizeObservation(observation());
  assert.equal(result.sourceId, 'publisher-a');
  assert.equal(result.category, 'infrastructure');
  assert.equal(result.observedAt, at);
  assert.equal(result.confidence, 0.8);
  assert.ok(Object.isFrozen(result));
});

test('rejects missing attribution, unsafe URLs and partial coordinates', () => {
  assert.equal(normalizeObservation(observation({ sourceId: '' })), null);
  assert.equal(
    normalizeObservation(observation({ sourceUrl: 'javascript:alert(1)' })),
    null,
  );
  assert.equal(normalizeObservation(observation({ lon: null })), null);
});

test('correlates nearby same-category reports within the time window', () => {
  const result = correlateObservations([
    observation(),
    observation({
      id: 'report-2',
      sourceId: 'publisher-b',
      sourceLabel: 'Publisher B',
      title: 'A second outlet reports the same disruption',
      observedAt: at + 30 * 60 * 1000,
      lat: 28.62,
      lon: 77.21,
      sourceUrl: 'https://example.org/report-2',
    }),
  ]);

  assert.equal(result.length, 1);
  assert.equal(result[0].sourceCount, 2);
  assert.equal(result[0].corroborated, true);
  assert.deepEqual(result[0].sources, ['publisher-a', 'publisher-b']);
  assert.equal(result[0].observations.length, 2);
});

test('does not correlate distant, stale or different-category observations', () => {
  const result = correlateObservations([
    observation(),
    observation({
      id: 'far-away',
      sourceId: 'publisher-b',
      lat: 19.076,
      lon: 72.8777,
      sourceUrl: 'https://example.org/far-away',
    }),
    observation({
      id: 'different-category',
      sourceId: 'publisher-c',
      category: 'weather',
      sourceUrl: 'https://example.net/weather',
    }),
    observation({
      id: 'too-old',
      sourceId: 'publisher-d',
      observedAt: at + 12 * 60 * 60 * 1000,
      sourceUrl: 'https://example.net/old',
    }),
  ]);

  assert.equal(result.length, 4);
  assert.ok(result.every((candidate) => !candidate.corroborated));
});

test('uses a shared explicit event key when coordinates are unavailable', () => {
  const result = correlateObservations([
    observation({ lat: null, lon: null, eventKey: 'public-event-42' }),
    observation({
      id: 'report-2',
      sourceId: 'publisher-b',
      lat: null,
      lon: null,
      eventKey: 'public-event-42',
      sourceUrl: 'https://example.org/report-2',
    }),
  ]);

  assert.equal(result.length, 1);
  assert.equal(result[0].corroborated, true);
  assert.equal(result[0].location, null);
});

test('counts distinct publishers rather than duplicate reports as corroboration', () => {
  const result = correlateObservations([
    observation(),
    observation({
      id: 'report-1-copy',
      sourceUrl: 'https://example.com/report-1-copy',
    }),
  ]);

  assert.equal(result.length, 1);
  assert.equal(result[0].observations.length, 2);
  assert.equal(result[0].sourceCount, 1);
  assert.equal(result[0].corroborated, false);
});

test('calculates short distances across the antimeridian', () => {
  const distance = distanceKm(
    { lat: 0, lon: 179.9 },
    { lat: 0, lon: -179.9 },
  );
  assert.ok(distance > 20 && distance < 23);
});

test('rejects invalid correlation options', () => {
  assert.throws(() => correlateObservations({}), /array/);
  assert.throws(
    () => correlateObservations([], { timeWindowMs: -1 }),
    /timeWindowMs/,
  );
  assert.throws(
    () => correlateObservations([], { distanceKm: -1 }),
    /distanceKm/,
  );
  assert.throws(
    () => correlateObservations([], { minimumSources: 0 }),
    /minimumSources/,
  );
});
