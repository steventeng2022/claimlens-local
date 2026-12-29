const test = require('node:test');
const assert = require('node:assert/strict');
const { extractClaims, splitSentences, keywords, claimStatus, searchLinks, webAddress, toMarkdown, MAX_CLAIMS } = require('../engine.js');

const claimWith = (...relationships) => ({ text: 'x', flags: [], evidence: relationships.map(relationship => ({ title: 't', relationship })) });

test('splits sentences but keeps decimals, web addresses and quotes whole', () => {
  assert.deepEqual(splitSentences('It rose 3.5 percent. See example.com for more!'), ['It rose 3.5 percent.', 'See example.com for more!']);
  assert.deepEqual(splitSentences('He said "prices will rise." People were surprised.'), ['He said "prices will rise."', 'People were surprised.']);
  assert.deepEqual(splitSentences('First line\nSecond line'), ['First line', 'Second line']);
});

test('abbreviations do not end a sentence', () => {
  assert.deepEqual(splitSentences('Dr. Smith said it is safe. It is not.'), ['Dr. Smith said it is safe.', 'It is not.']);
  assert.deepEqual(splitSentences('The U.S. economy grew. It began on Jan. 5 last year.'), ['The U.S. economy grew.', 'It began on Jan. 5 last year.']);
  assert.deepEqual(splitSentences('She lives in the U.S. The house is big.'), ['She lives in the U.S.', 'The house is big.']);
});

test('skips questions, repeats and very short pieces', () => {
  const { claims } = extractClaims('Do you believe it? The Earth is flat. The Earth is flat. Wow.');
  assert.deepEqual(claims.map(claim => claim.text), ['The Earth is flat']);
});

test('marks opinions, unless the sentence also states something checkable', () => {
  const [opinion, mixed] = extractClaims('I think this movie is beautiful. I think rents rose 20% last year.').claims;
  assert.equal(opinion.opinion, true);
  assert.equal(mixed.opinion, false);
});

test('reports sharing pressure without listing it as a claim', () => {
  const result = extractClaims('The Earth is flat. Share this before it gets deleted!');
  assert.equal(result.pressure, true);
  assert.deepEqual(result.claims.map(claim => claim.text), ['The Earth is flat']);
});

test('keeps the most checkable sentences in their original order and counts the rest', () => {
  const plain = Array.from({ length: MAX_CLAIMS }, (_, i) => `Shop ${'ABCDEFGH'[i]} is in town. `).join('');
  const { claims, skipped } = extractClaims(plain + 'Studies show tea adds 10 years to your life.');
  assert.equal(claims.length, MAX_CLAIMS);
  assert.equal(skipped, 1);
  assert.match(claims.at(-1).text, /^Studies show/);
});

test('search words keep the topic and drop filler', () => {
  assert.equal(keywords('Studies prove that coffee always improves memory by 40%'), 'coffee memory');
});

test('status comes only from the sources added', () => {
  const status = (...relationships) => claimStatus(claimWith(...relationships)).status;
  assert.equal(status(), 'UNVERIFIED');
  assert.equal(status('supports'), 'SUPPORTED');
  assert.equal(status('contradicts', 'context'), 'CONTRADICTED');
  assert.equal(status('supports', 'context'), 'MISLEADING');
  assert.equal(status('outdated'), 'OUTDATED');
  assert.equal(status('supports', 'outdated'), 'SUPPORTED');
  assert.equal(claimStatus(claimWith('supports', 'contradicts')).label, 'Sources disagree');
  assert.equal(claimStatus({ ...claimWith(), opinion: true }).status, 'OPINION');
});

test('search links encode the query', () => {
  for (const { url } of searchLinks('coffee & tea')) {
    assert.ok(url.startsWith('https://'));
    assert.ok(url.includes(encodeURIComponent('coffee & tea')));
  }
});

test('only web addresses are accepted as sources', () => {
  assert.equal(webAddress(' https://example.com/a '), 'https://example.com/a');
  assert.equal(webAddress('javascript:alert(1)'), '');
  assert.equal(webAddress('not a url'), '');
});

test('the copied report lists each claim, its status and its sources', () => {
  const text = toMarkdown({ sourceUrl: 'https://example.com/post', claims: [
    { text: 'The Earth is flat', flags: [], evidence: [{ title: 'Space agency', url: 'https://example.com/earth', relationship: 'contradicts', excerpt: 'The Earth is round' }] }
  ] });
  assert.match(text, /Original post: https:\/\/example\.com\/post/);
  assert.match(text, /The Earth is flat[\s\S]*Status: Contradicted[\s\S]*Space agency https:\/\/example\.com\/earth[\s\S]*The Earth is round/);
});

test('only copied examples warn about made-up sources immediately below the heading', () => {
  const report = { sourceUrl: 'https://example.com/post', claims: [claimWith()] };
  const note = 'This is an example. The sources are made up to show how a report works.';
  const normal = toMarkdown(report);
  assert.ok(normal.startsWith('# ClaimLens report\n\nOriginal post:'));
  assert.ok(!normal.includes(note));
  assert.equal(toMarkdown({ ...report, isDemo: false }), normal);
  assert.equal(toMarkdown({ ...report, isDemo: true }), normal.replace('Original post:', `${note}\n\nOriginal post:`));
});
