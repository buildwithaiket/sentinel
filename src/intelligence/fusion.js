/**
 * Source-neutral event correlation for SENTINEL Intelligence Fusion.
 *
 * This module groups public, attributed observations into candidate events.
 * Correlation is evidence of proximity and timing, not proof that reports
 * describe the same real-world cause. Callers must retain the observations.
 */

const MAX_ID_LENGTH = 160;
const MAX_TEXT_LENGTH = 240;
const EARTH_RADIUS_KM = 6371.0088;
const DEFAULT_TIME_WINDOW_MS = 6 * 60 * 60 * 1000;
const DEFAULT_DISTANCE_KM = 25;

function boundedText(value, max = MAX_TEXT_LENGTH) {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/g, ' ').trim();
  return text && text.length <= max ? text : null;
}

function timestamp(value) {
  const parsed = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function coordinate(value, min, max) {
  return Number.isFinite(value) && value >= min && value <= max
    ? value
    : null;
}

function httpUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:'
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/**
 * Validate and normalize one public-source observation.
 *
 * Required: stable id, sourceId, category, title, observedAt and sourceUrl.
 * Coordinates are optional but must be supplied as a valid lat/lon pair.
 * confidence is source/data quality metadata, not probability that a claim
 * is true. Unknown confidence remains null.
 */
export function normalizeObservation(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const id = boundedText(raw.id, MAX_ID_LENGTH);
  const sourceId = boundedText(raw.sourceId, 80);
  const category = boundedText(raw.category, 48)?.toLowerCase();
  const title = boundedText(raw.title);
  const observedAt = timestamp(raw.observedAt);
  const sourceUrl = httpUrl(raw.sourceUrl);

  if (!id || !sourceId || !category || !title || !observedAt || !sourceUrl)
    return null;

  const lat = coordinate(raw.lat, -90, 90);
  const lon = coordinate(raw.lon, -180, 180);
  if ((lat === null) !== (lon === null)) return null;

  const confidence =
    Number.isFinite(raw.confidence) &&
    raw.confidence >= 0 &&
    raw.confidence <= 1
      ? raw.confidence
      : null;
  const severity =
    Number.isInteger(raw.severity) && raw.severity >= 0 && raw.severity <= 3
      ? raw.severity
      : null;

  return Object.freeze({
    id,
    sourceId,
    sourceLabel: boundedText(raw.sourceLabel, 80) || sourceId,
    category,
    title,
    summary: boundedText(raw.summary, 500),
    observedAt,
    sourceUrl,
    lat,
    lon,
    confidence,
    severity,
    eventKey: boundedText(raw.eventKey, MAX_ID_LENGTH),
  });
}

/** Great-circle distance in kilometres, including across the antimeridian. */
export function distanceKm(a, b) {
  if (
    !Number.isFinite(a?.lat) ||
    !Number.isFinite(a?.lon) ||
    !Number.isFinite(b?.lat) ||
    !Number.isFinite(b?.lon)
  )
    return null;

  const radians = (degrees) => (degrees * Math.PI) / 180;
  const dLat = radians(b.lat - a.lat);
  const dLon = radians(b.lon - a.lon);
  const latA = radians(a.lat);
  const latB = radians(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(latA) * Math.cos(latB) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(Math.min(1, h)));
}

function sameCandidateEvent(a, b, { timeWindowMs, distanceKm: maxDistanceKm }) {
  if (a.eventKey && b.eventKey && a.eventKey === b.eventKey) return true;
  if (a.category !== b.category) return false;
  if (Math.abs(a.observedAt - b.observedAt) > timeWindowMs) return false;
  const distance = distanceKm(a, b);
  return distance !== null && distance <= maxDistanceKm;
}

function centroid(observations) {
  const located = observations.filter(
    (item) => Number.isFinite(item.lat) && Number.isFinite(item.lon),
  );
  if (!located.length) return null;

  let x = 0;
  let y = 0;
  let z = 0;
  for (const item of located) {
    const lat = (item.lat * Math.PI) / 180;
    const lon = (item.lon * Math.PI) / 180;
    x += Math.cos(lat) * Math.cos(lon);
    y += Math.cos(lat) * Math.sin(lon);
    z += Math.sin(lat);
  }
  const count = located.length;
  x /= count;
  y /= count;
  z /= count;
  return Object.freeze({
    lat: (Math.atan2(z, Math.sqrt(x * x + y * y)) * 180) / Math.PI,
    lon: (Math.atan2(y, x) * 180) / Math.PI,
    observationCount: count,
  });
}

function buildCandidate(observations, minimumSources) {
  const ordered = [...observations].sort(
    (a, b) =>
      a.observedAt - b.observedAt ||
      a.sourceId.localeCompare(b.sourceId) ||
      a.id.localeCompare(b.id),
  );
  const sources = [...new Set(ordered.map((item) => item.sourceId))].sort();
  const first = ordered[0];
  const last = ordered.at(-1);
  return Object.freeze({
    id:
      'fusion:' +
      encodeURIComponent(first.sourceId) +
      ':' +
      encodeURIComponent(first.id),
    category: first.category,
    title: first.title,
    firstObservedAt: first.observedAt,
    lastObservedAt: last.observedAt,
    location: centroid(ordered),
    sourceCount: sources.length,
    corroborated: sources.length >= minimumSources,
    sources: Object.freeze(sources),
    observations: Object.freeze(ordered),
  });
}

/**
 * Group observations into conservative candidate events.
 *
 * Spatial correlation requires matching categories, timestamps within the
 * configured window, and coordinates within the configured radius. Records
 * without coordinates can correlate only through a shared explicit eventKey.
 * A candidate accepts a new observation only when it matches every existing
 * member, preventing long chains of unrelated events from collapsing together.
 */
export function correlateObservations(
  input,
  {
    timeWindowMs = DEFAULT_TIME_WINDOW_MS,
    distanceKm: maxDistanceKm = DEFAULT_DISTANCE_KM,
    minimumSources = 2,
  } = {},
) {
  if (!Array.isArray(input))
    throw new TypeError('Observations must be an array');
  if (!Number.isFinite(timeWindowMs) || timeWindowMs < 0)
    throw new RangeError('timeWindowMs must be a non-negative number');
  if (!Number.isFinite(maxDistanceKm) || maxDistanceKm < 0)
    throw new RangeError('distanceKm must be a non-negative number');
  if (!Number.isInteger(minimumSources) || minimumSources < 1)
    throw new RangeError('minimumSources must be a positive integer');

  const unique = new Map();
  for (const raw of input) {
    const item = normalizeObservation(raw);
    if (item) unique.set(item.sourceId + '\u0000' + item.id, item);
  }
  const ordered = [...unique.values()].sort(
    (a, b) =>
      a.observedAt - b.observedAt ||
      a.sourceId.localeCompare(b.sourceId) ||
      a.id.localeCompare(b.id),
  );
  const clusters = [];

  for (const item of ordered) {
    const cluster = clusters.find((candidate) =>
      candidate.every((member) =>
        sameCandidateEvent(member, item, {
          timeWindowMs,
          distanceKm: maxDistanceKm,
        }),
      ),
    );
    if (cluster) cluster.push(item);
    else clusters.push([item]);
  }

  return Object.freeze(
    clusters
      .map((cluster) => buildCandidate(cluster, minimumSources))
      .sort(
        (a, b) =>
          b.lastObservedAt - a.lastObservedAt || a.id.localeCompare(b.id),
      ),
  );
}
