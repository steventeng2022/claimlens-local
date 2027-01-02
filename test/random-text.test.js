const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { isMainThread, parentPort, Worker } = require('node:worker_threads');
const { compareTexts, extractClaims, findFlags, findMatches, newClaim, toLinkData, fromLinkData, toBackup, fromBackup } = require('../engine.js');

const pieces = [
  'Experts say', 'always', 'cures', 'share now!', '100%', 'no evidence', 'studies show',
  'Dr.', 'U.S.', 'e.g.', 'May', '3.14', '9'.repeat(120), 'https://example.org/a(b)',
  '“', '”', '‘', '’', '"', '…', '?', '.', '(', ')', '[', ']', '🧑‍🔬', '🇲🇦',
  'خبر عاجل', 'שלום', '\u200f', '\u200b', '\ud800', '\udfff', '\u2028', '\u2029', '\r\n'
];

function generator(seed) {
  let state = seed;
  function pick(items) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return items[Math.floor(state / 2 ** 32 * items.length)];
  }
  return () => Array.from({ length: pick([3, 8, 16, 32]) }, () => pick(pieces) + pick(['', ' ', '  '])).join('');
}

function check(text) {
  for (const claim of extractClaims(text).claims) assert.ok(claim.text.trim(), 'empty claim');
  const ends = new Map();
  for (const { id, start, end } of findMatches(text)) {
    assert.ok(0 <= start && start < end && end <= text.length, 'mark outside text');
    assert.ok(start >= (ends.get(id) ?? 0), 'overlapping marks for ' + id);
    ends.set(id, end);
  }
  assert.deepEqual(new Set(findFlags(text)), new Set(ends.keys()));
  assert.deepEqual(compareTexts(text, text), { removed: [], added: [], numbers: [], careful: [], negations: [], signs: [] });

  // Restoring a report folds whitespace. Use single-line fields for an exact round trip.
  const line = text.replace(/\s+/g, ' ').trim();
  const claim = newClaim(line || 'A short claim');
  claim.evidence.push({ title: 'Example', relationship: 'context', url: 'https://example.org/', excerpt: line });
  const report = {
    date: '2026-01-01T00:00:00.000Z', sourceUrl: '', isDemo: false, notEnglish: false,
    pressure: false, skipped: 0, claims: [claim], title: claim.text.slice(0, 80)
  };
  const link = toLinkData(report);
  assert.deepEqual(fromLinkData(link), report);
  const saved = [{ ...report, id: 'sample', title: claim.text, more: [] }];
  const bytes = Buffer.from(toBackup(saved));
  assert.deepEqual(fromBackup(bytes), saved);
  // Truncation must damage the JSON itself, not just remove optional base64 padding.
  assert.equal(fromLinkData(link.slice(0, -2)), null);
  assert.equal(fromBackup(bytes.subarray(0, -1)), null);
  const invalid = { ...report, claims: [text] };
  assert.equal(fromLinkData(Buffer.from(JSON.stringify({ v: 1, ...invalid })).toString('base64url')), null);
  assert.equal(fromBackup(Buffer.from(toBackup([{ ...invalid, id: 'sample' }]))), null);
}

// Delete chunks, down to single UTF-16 units, keeping only failures at the same check.
function shrink(text, error) {
  const location = err => err.stack.split('\n').find(line => line.includes('at check ('));
  for (let size = text.length; size > 0; size = Math.floor(size / 2)) {
    for (let i = 0; i + size <= text.length;) {
      const shorter = text.slice(0, i) + text.slice(i + size);
      try {
        check(shorter);
      } catch (err) {
        if (location(err) === location(error)) {
          text = shorter;
          i = 0;
          continue;
        }
      }
      i += size;
    }
  }
  return text;
}

const seed = Number(process.env.CLAIMLENS_SEED ?? 122);
const cases = Number(process.env.CLAIMLENS_CASES ?? 100);
function checkSeed() {
  assert.ok(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff);
  assert.ok(Number.isSafeInteger(cases) && cases > 0);
  const next = generator(seed);
  for (let i = 1; i <= cases; i++) {
    const text = next();
    try {
      check(text);
    } catch (error) {
      const small = shrink(text, error);
      error.message = 'Seed ' + seed + ', case ' + i + ', reduced input: ' + JSON.stringify(small) + '\n' + error.message;
      throw error;
    }
  }
}

// Keep synchronous work off the test runner so a stalled pattern can be stopped.
function timeScans() {
  const sample = 'Dr. Á says 99% always works! خبر عاجل 🧑‍🔬 “https://example.org/(news)”\n';
  const short = sample.repeat(40);
  const long = short + short;
  function measure(text) {
    const start = performance.now();
    extractClaims(text);
    findMatches(text);
    findFlags(text);
    return performance.now() - start;
  }
  // Warm both paths and interleave samples to reduce clock and scheduling noise.
  measure(short);
  measure(long);
  const times = Array.from({ length: 5 }, () => [measure(short), measure(long)]);
  const median = i => times.map(pair => pair[i]).sort((a, b) => a - b)[2];
  return [median(0), median(1)];
}

if (isMainThread) {
  test('engine properties on random text (seed ' + seed + ')', checkSeed);

  test('doubling the text keeps scan time roughly linear', { timeout: 5000 }, async t => {
    const worker = new Worker(__filename);
    t.after(() => worker.terminate());
    const [[short, long]] = await once(worker, 'message');
    assert.ok(long < 3.5 * short + 5, `Median scan times were ${short} ms and ${long} ms`);
  });
} else {
  parentPort.postMessage(timeScans());
}
