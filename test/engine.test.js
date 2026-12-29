const test = require('node:test');
const assert = require('node:assert/strict');
const { extractClaims, splitSentences, keywords, claimStatus, searchLinks, webAddress, toMarkdown, MAX_CLAIMS } = require('../engine.js');

const claimWith = (...relationships) => ({ text: 'x', flags: [], evidence: relationships.map(relationship => ({ title: 't', relationship })) });

test('splits sentences but keeps decimals, web addresses and quotes whole', () => {
  assert.deepEqual(splitSentences('It rose 3.5 percent. See example.com for more!'), ['It rose 3.5 percent.', 'See example.com for more!']);
  assert.deepEqual(splitSentences('He said "prices will rise." People were surprised.'), ['He said "prices will rise."', 'People were surprised.']);
  assert.deepEqual(splitSentences('First line\nSecond line'), ['First line', 'Second line']);
});

test('a Unicode ellipsis ends a sentence unless followed by lowercase text', () => {
  assert.deepEqual(splitSentences('Prices rose sharply… The bank acted quickly.'), ['Prices rose sharply…', 'The bank acted quickly.']);
  assert.deepEqual(splitSentences('He waited… and then left.'), ['He waited… and then left.']);
  assert.deepEqual(splitSentences('She said "prices rose…" The bank acted quickly.'), ['She said "prices rose…"', 'The bank acted quickly.']);
  assert.deepEqual(extractClaims('Prices rose sharply… The bank acted quickly.').claims.map(claim => claim.text), ['Prices rose sharply', 'The bank acted quickly']);
});

test('abbreviations do not end a sentence', () => {
  assert.deepEqual(splitSentences('Dr. Smith said it is safe. It is not.'), ['Dr. Smith said it is safe.', 'It is not.']);
  assert.deepEqual(splitSentences('The U.S. economy grew. It began on Jan. 5 last year.'), ['The U.S. economy grew.', 'It began on Jan. 5 last year.']);
  assert.deepEqual(splitSentences('She lives in the U.S. The house is big.'), ['She lives in the U.S.', 'The house is big.']);
});

test('splits after capitalized letter labels', () => {
  assert.deepEqual(splitSentences('She takes Vitamin C. It helps with colds.'), ['She takes Vitamin C.', 'It helps with colds.']);
  assert.deepEqual(splitSentences('He caught Hepatitis B. The virus spread.'), ['He caught Hepatitis B.', 'The virus spread.']);
  assert.deepEqual(splitSentences('It began after World War I. Many countries joined.'), ['It began after World War I.', 'Many countries joined.']);
  assert.deepEqual(splitSentences('She tested positive for Influenza A. She recovered.'), ['She tested positive for Influenza A.', 'She recovered.']);
  assert.deepEqual(splitSentences('Patients were in Group B. They got a placebo.'), ['Patients were in Group B.', 'They got a placebo.']);
  assert.deepEqual(splitSentences('He has Type A. The hospital agreed.'), ['He has Type A.', 'The hospital agreed.']);
  assert.deepEqual(splitSentences('They chose Plan B. We agreed.'), ['They chose Plan B.', 'We agreed.']);
});

test('name initials stay together without swallowing a following sentence', () => {
  assert.deepEqual(splitSentences('Leah W. Marsh signed it. It passed.'), ['Leah W. Marsh signed it.', 'It passed.']);
  assert.deepEqual(splitSentences('J. K. Rivera wrote it.'), ['J. K. Rivera wrote it.']);
  assert.deepEqual(splitSentences('He got vitamin C. It helped.'), ['He got vitamin C.', 'It helped.']);
});

test('skips questions, repeats and very short pieces', () => {
  const { claims } = extractClaims('Do you believe it? The Earth is flat. The Earth is flat. Wow.');
  assert.deepEqual(claims.map(claim => claim.text), ['The Earth is flat']);
});

test('skips standalone navigation prompts', () => {
  const { claims } = extractClaims('Read more at our site. Follow us for updates. Click here to subscribe.');
  assert.deepEqual(claims, []);
});

test('keeps a navigation phrase inside a claim', () => {
  const { claims } = extractClaims('CLICK HERE TO SUBSCRIBE!\nReaders click here to subscribe.');
  assert.deepEqual(claims.map(claim => claim.text), ['Readers click here to subscribe']);
});

test('keeps claims about following, clicking and subscribing', () => {
  const { claims } = extractClaims('Police follow new rules. Readers click 20 links a day. More people subscribe to the paper.');
  assert.deepEqual(claims.map(claim => claim.text), [
    'Police follow new rules',
    'Readers click 20 links a day',
    'More people subscribe to the paper'
  ]);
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

test('search words keep New in a name even after an ordinary new', () => {
  assert.equal(keywords('A new mayor took office in New York'), 'mayor office New York');
});

test('search words keep New at the start of a name', () => {
  assert.equal(keywords('New Zealand banned the drug'), 'New Zealand banned drug');
  assert.equal(keywords('New Delhi added bus routes'), 'New Delhi added bus');
});

test('search words still drop new when it describes a study', () => {
  assert.equal(keywords('A new study looked at tea'), 'looked tea');
  assert.equal(keywords('New research looked at tea'), 'looked tea');
  assert.equal(keywords('New Research looked at tea'), 'looked tea');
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
