const test = require('node:test');
const assert = require('node:assert/strict');
const { extractClaims, claimStatus } = require('../engine.js');

// All examples are invented garden descriptions. Attribution describes where
// words came from; it is neither part of the claim nor proof that it is true.
const first = 'The eastern courtyard contains twelve benches';
const second = 'The northern pond has six stone lilies';
const other = 'The central path has eight stepping stones';

function checkClaims(input, expected) {
  const { claims } = extractClaims(input);
  assert.deepEqual(claims.map(claim => claim.text), expected.map(item => item.text));
  for (const [claim, item] of claims.map((value, index) => [value, expected[index]])) {
    if (item.quoted) {
      assert.equal(claim.quoted, true, claim.text);
      if (item.speaker !== undefined) {
        assert.equal(claim.speaker, item.speaker, claim.text);
      } else {
        assert.ok(!claim.speaker, 'No speaker may be invented: ' + claim.text);
      }
      assert.deepEqual(claimStatus(claim), { status: 'UNVERIFIED', label: 'No evidence yet' });
    } else {
      assert.ok(!claim.quoted, 'An ordinary sentence is not a quote: ' + claim.text);
      assert.ok(!claim.speaker, 'An ordinary sentence has no quote attribution: ' + claim.text);
    }
  }
}

for (const [style, opening, closing] of [['straight', '"', '"'], ['curly', '“', '”']]) {
  const quoted = [
    { text: first, quoted: true, speaker: 'Mira' },
    { text: second, quoted: true, speaker: 'Mira' },
  ];
  for (const [name, sentence] of [
    ['speaker before said', `Mira said, ${opening}${first}. ${second}.${closing}`],
    ['said before speaker', `Said Mira, ${opening}${first}. ${second}.${closing}`],
    ['speaker after quote', `${opening}${first}. ${second},${closing} Mira said.`],
    ['said after quote before speaker', `${opening}${first}. ${second},${closing} said Mira.`],
  ]) {
    test(`multi-sentence ${style} quote carries speaker: ${name}`, () => {
      checkClaims(`${sentence} ${other}.`, [...quoted, { text: other }]);
    });
  }

  test(`multi-paragraph ${style} quote carries its speaker across repeated openings`, () => {
    const third = 'The café garden has 3.5 metres of new brick edging';
    const input = `Mira said, ${opening}${first}.\n\n${opening}${second}. ${third}.${closing}\n\n${other}.`;
    checkClaims(input, [
      ...quoted,
      { text: third, quoted: true, speaker: 'Mira' },
      { text: other },
    ]);
  });

  test(`later speaker identifies every paragraph of a ${style} quote`, () => {
    const third = 'The nursery contains four cedar tables';
    const input = `${opening}${first}.\n\n${opening}${second}. ${third},${closing} said Mira.\n\n${other}.`;
    checkClaims(input, [
      ...quoted,
      { text: third, quoted: true, speaker: 'Mira' },
      { text: other },
    ]);
  });

  test(`unattributed ${style} multi-sentence quote does not invent a speaker`, () => {
    checkClaims(`${opening}${first}. ${second}.${closing} ${other}.`, [
      { text: first, quoted: true },
      { text: second, quoted: true },
      { text: other },
    ]);
  });

  test(`missing closing ${style} quote does not absorb the next ordinary paragraph`, () => {
    const fourth = 'The nursery contains four cedar tables';
    const { claims } = extractClaims(`${opening}${first}. ${second}.\n\n${other}. ${fourth}.`);
    assert.deepEqual(claims.slice(-2).map(claim => claim.text), [other, fourth]);
    for (const claim of claims.slice(-2)) {
      assert.ok(!claim.quoted, claim.text);
      assert.ok(!claim.speaker, claim.text);
    }
  });
}

test('quote attribution preserves original sentence spelling and internal punctuation', () => {
  const text = [
    'The café path measures 3.5 metres, including its border',
    'The gardener’s log lists 12 planters and 6 pots',
  ];
  checkClaims(`“${text[0]}. ${text[1]},” said Mira.`, text.map(value => ({
    text: value, quoted: true, speaker: 'Mira',
  })));
});

test('ordinary multi-sentence descriptions do not acquire quotation metadata', () => {
  checkClaims(`${first}. ${second}. Mira said the central path has eight stepping stones.`, [
    { text: first },
    { text: second },
    { text: 'Mira said the central path has eight stepping stones' },
  ]);
});

test('an explicitly named role is carried to each sentence without becoming claim text', () => {
  checkClaims(`“${first}. ${second},” the gardener said.`, [
    { text: first, quoted: true, speaker: 'the gardener' },
    { text: second, quoted: true, speaker: 'the gardener' },
  ]);
});

test('an incomplete quotation before ordinary prose does not borrow a later speaker', () => {
  for (const newline of ['\n', '\r\n']) {
    const input = [`“${first}.`, `${other}.`, `“The garden has two gates. ${second},” Mira said.`].join(newline);
    const { claims } = extractClaims(input);
    assert.deepEqual(claims.map(c => c.speaker), [undefined, undefined, 'Mira', 'Mira']);
    assert.ok(!claims[1].quoted);
  }
});

test('embedded words stay with a negated reporting clause', () => {
  const { claims } = extractClaims('The sign did not say “The garden opens early. The path is wide,” it showed a different message.');
  assert.equal(claims[0].text, 'The sign did not say “The garden opens early');
  assert.ok(claims.every(claim => !claim.speaker));
});

test('a day after the speaker does not become part of the name', () => {
  for (const tail of ['said Mira Lopez on Tuesday', 'Mira Lopez said on Tuesday']) {
    checkClaims(`"${first}. ${second}," ${tail}. ${other}.`, [
      { text: first, quoted: true, speaker: 'Mira Lopez' },
      { text: second, quoted: true, speaker: 'Mira Lopez' },
      { text: other },
    ]);
  }
});
