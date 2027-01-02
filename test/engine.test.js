const test = require('node:test');
const assert = require('node:assert/strict');
const { compareTexts, extractClaims, notEnglish, findMatches, findFlags, splitSentences, keywords, claimStatus, searchLinks, webAddress, toMarkdown, toLinkData, fromLinkData, toBackup, fromBackup, reportsToAdd, MAX_CLAIMS, MAX_MORE, MAX_LINK_DATA, MAX_BACKUP } = require('../engine.js');

const claimWith = (...relationships) => ({ text: 'x', flags: [], evidence: relationships.map(relationship => ({ title: 't', relationship })) });

test('keeps titles and institutions with their abbreviations', () => {
  for (const text of [
    'He met the U.S. President.',
    'The U.S. Senate passed the bill.',
    'The U.K. Government cut 500 jobs.',
    'The firm Acme Inc. Chief John Smith resigned.',
    'The U.S. House voted today.',
    'The U.N. Secretary General arrived.',
    'She joined the U.S. Navy.',
    'The U.S. Supreme Court heard the appeal.',
    'The U.K. Parliament met yesterday.',
    'The U.S. Department of Labor issued a report.'
  ]) {
    assert.deepEqual(splitSentences(text), [text]);
    assert.deepEqual(extractClaims(text).claims.map(claim => claim.text), [text.slice(0, -1)]);
  }
});

test('the words before "the U.S." decide whether an institution belongs to it', () => {
  for (const text of [
    'Yesterday the U.S. Senate passed the bill.',
    'He criticized the U.S. Government over the plan.',
    'In 2020 the U.K. Parliament met.',
    'Yesterday, the U.S. Senate passed the bill.',
    'On Monday morning the U.S. House cut the budget.',
    'On March 3, 2021 the U.S. House cut the budget.',
    'In the 1990s the U.S. Navy closed ten bases.',
    'In late 2020 the U.K. Government closed schools.',
    'Last week the U.S. Supreme Court heard the case.',
    'Two years ago the U.K. Government sold the land.',
    'After long talks, the U.S. Senate agreed.',
    'She said the U.S. Government owes them money.',
    'Prices fell because the U.K. Government cut the tax.',
    'The case was heard by the U.S. Supreme Court behind closed doors.',
    'Farmers lobbied the U.S. Government for years.',
    'The group sued the U.S. Department of Labor over unpaid wages.',
    'He lied to the U.S. Senate.',
    'She spoke to the U.K. Parliament, then went home.',
    'She works for the U.S. Department of Labor.',
    'She gave a speech in the U.S. Senate on Monday.',
    'He was elected to the U.S. House in 2020.',
    'She ran against the U.S. President twice.',
    'He wrote to the U.S. Department of Labor about it two years ago.'
  ]) {
    assert.deepEqual(splitSentences(text), [text]);
    assert.deepEqual(extractClaims(text).claims.map(claim => claim.text), [text.slice(0, -1)]);
    assert.deepEqual(splitSentences(`“${text}” Nobody answered.`), [`“${text}”`, 'Nobody answered.']);
  }
  for (const [first, next] of [
    ['We flew to the U.S.', 'President Jones stayed home.'],
    ['They live in the U.S.', 'Government spending rose.'],
    ['She visited the U.S.', 'President Jones was away.'],
    ['They left the U.K.', 'Parliament was closed.'],
    ['Yesterday we flew to the U.S.', 'President Jones stayed home.'],
    ['In 2020 they moved to the U.K.', 'Government rules had changed.'],
    ['Last week she returned from the U.S.', 'House prices had doubled.'],
    ['He grew up in Canada and the U.S.', 'House prices were low then.'],
    ['After the war, he came to the U.S.', 'Navy jobs were easy to find.'],
    ['When he was ten, they left the U.S.', 'President Jones had just won.'],
    ['The storm crossed the U.S.', 'House repairs will take months.'],
    ['They drove across the U.S.', 'Department stores were closed.'],
    ['He said nothing about the U.S.', 'Government spending rose anyway.'],
    ['He moved to the U.S.', 'Doctors there earn more money.'],
    ['He moved to the U.S.', 'House prices in 2020 were low.'],
    ['They live in the U.K.', 'Parliament on Monday voted to leave.'],
    ['He asked in the U.S.', 'Senate leaders agreed.']
  ]) {
    assert.deepEqual(splitSentences(first + ' ' + next), [first, next]);
  }
});

test('a capital after an abbreviation can still start a sentence', () => {
  for (const [first, next] of [
    ['She moved to the U.S.', 'People were surprised.'],
    ['The shop closes at 5 p.m.', 'Nobody came to the sale.'],
    ['They left the U.K.', 'London was quiet.'],
    ['We flew to the U.S.', 'President Jones stayed home.'],
    ['They live in the U.S.', 'Government spending rose.'],
    ['She called Acme Inc.', 'Nobody answered.'],
    ['He joined the U.N.', 'His family moved.'],
    ['She visited the U.S.', 'Monday was sunny.'],
    ['The vote ended at 9 a.m.', 'Senate leaders left.'],
    ['We sold the firm to Elm Ltd.', 'It closed soon after.']
  ]) {
    assert.deepEqual(splitSentences(first + ' ' + next), [first, next]);
  }
});

test('splits sentences but keeps decimals, web addresses and quotes whole', () => {
  assert.deepEqual(splitSentences('It rose 3.5 percent. See example.com for more!'), ['It rose 3.5 percent.', 'See example.com for more!']);
  assert.deepEqual(splitSentences('He said "prices will rise." People were surprised.'), ['He said "prices will rise."', 'People were surprised.']);
  assert.deepEqual(splitSentences('First line\nSecond line'), ['First line', 'Second line']);
  for (const separator of ['\r', '\r\n', '\u2028', '\u2029']) {
    assert.deepEqual(splitSentences('First line' + separator + 'Second line'), ['First line', 'Second line']);
  }
});

test('a claim keeps its outer quote mark when the partner is inside, and loses both when all of it is quoted', () => {
  const claim = text => extractClaims(text).claims.map(item => item.text);
  for (const [text, shown] of [
    ['"I never said that," the mayor told reporters.', '"I never said that," the mayor told reporters'],
    ['The mayor said "I never said that."', 'The mayor said "I never said that"'],
    ['“I never said that,” the mayor told reporters.', '“I never said that,” the mayor told reporters'],
    ['The mayor said “I never said that.”', 'The mayor said “I never said that”'],
    ["'I never said that,' the mayor told reporters.", "'I never said that,' the mayor told reporters"],
    ['The mayor said ‘I never said that.’', 'The mayor said ‘I never said that’'],
    ['"I never said that," he told us, "or did that."', '"I never said that," he told us, "or did that"'],
    ['The mayor said "The word \'never\' was wrong."', 'The mayor said "The word \'never\' was wrong"'],
    ['• "I never said that," the mayor told reporters.', '"I never said that," the mayor told reporters'],
    ['"The bridge closed today."', 'The bridge closed today'],
    ['“The bridge closed today.”', 'The bridge closed today'],
    ['"The bridge closed today".', 'The bridge closed today'],
    ['"The mayor called the bridge "unsafe" today."', 'The mayor called the bridge "unsafe" today'],
    ["'The workers' pay didn't rise.'", "The workers' pay didn't rise"]
  ]) assert.deepEqual(claim(text), [shown]);
});

test('a Unicode ellipsis ends a sentence unless followed by lowercase text', () => {
  assert.deepEqual(splitSentences('Prices rose sharply… The bank acted quickly.'), ['Prices rose sharply…', 'The bank acted quickly.']);
  assert.deepEqual(splitSentences('He waited… and then left.'), ['He waited… and then left.']);
  assert.deepEqual(splitSentences('She said "prices rose…" The bank acted quickly.'), ['She said "prices rose…"', 'The bank acted quickly.']);
  assert.deepEqual(extractClaims('Prices rose sharply… The bank acted quickly.').claims.map(claim => claim.text), ['Prices rose sharply', 'The bank acted quickly']);
});

test('keeps the day or date after a.m. and p.m. in the same sentence', () => {
  for (const sentence of [
    'The game starts at 5 p.m. Tuesday',
    'The meeting is at 9 a.m. Monday in the town hall.',
    'The shop opens at 9 a.m. Saturdays.',
    'The vote is at 5 p.m. March 3.',
    'The vote is at 5 P.M. Sept. 3 in the town hall.'
  ]) {
    assert.deepEqual(splitSentences(sentence), [sentence]);
  }
  assert.deepEqual(splitSentences('The shop closes at 5 p.m. Nobody came to the sale.'), ['The shop closes at 5 p.m.', 'Nobody came to the sale.']);
  assert.deepEqual(splitSentences('The shop closes at 5 p.m. May we come earlier?'), ['The shop closes at 5 p.m.', 'May we come earlier?']);
  assert.deepEqual(splitSentences('He moved to the U.S. Monday was his first day.'), ['He moved to the U.S.', 'Monday was his first day.']);
  assert.deepEqual(extractClaims('The game starts at 5 p.m. Tuesday').claims.map(claim => claim.text), ['The game starts at 5 p.m. Tuesday']);
});

test('splits claims at emoji before a capital letter, keeping complete sequences together', () => {
  const first = 'The bridge closed today';
  const second = 'The road opened today';
  for (const separator of ['😱', '😱🚧', '🇫🇷 👩🏽‍🔬', '🇫🇷🚧', '1️⃣', '☕️\u00a0']) {
    assert.deepEqual(splitSentences(`${first} ${separator} ${second}`), [first, second]);
  }
  assert.deepEqual(splitSentences('Les prix baissent📉Élodie le confirme.'), ['Les prix baissent', 'Élodie le confirme.']);
  const { claims } = extractClaims(`${first} 😱 ${second}`);
  assert.deepEqual(claims.map(claim => claim.text), [first, second]);
  assert.deepEqual(claims.map(claim => claim.query), ['bridge closed', 'road opened']);
});

test('keeps flags and hearts with the names that follow them', () => {
  for (const sentence of [
    'We flew from 🇫🇷 France to 🇮🇳 India',
    'Tourists ❤️ New York in spring',
    'Fans 🇨🇦 💙 Toronto in winter',
    'The parade 🏳️‍🌈 Starts at noon'
  ]) {
    assert.deepEqual(splitSentences(sentence), [sentence]);
  }
});

test('keeps punctuation splitting when the browser cannot compile emoji sequences', () => {
  const vm = require('node:vm');
  const fs = require('node:fs');
  const context = {
    ClaimLensRules: require('../rules.js'),
    RegExp: class extends RegExp {
      constructor(pattern, flags) {
        if (flags?.includes('v')) throw new SyntaxError('Unsupported flag');
        super(pattern, flags);
      }
    }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../engine.js'), 'utf8'), context);
  const first = 'The bridge closed today 😱 The road opened today.';
  const sentences = context.ClaimLensEngine.splitSentences(first + ' Shops stayed open.');
  assert.deepEqual([...sentences], [first, 'Shops stayed open.']);
});

test('keeps emoji within a sentence and does not treat plain digits as emoji', () => {
  for (const sentence of ['I love 🍕 and pasta', 'A team of 👩‍🔬 researchers', 'We saw 🇮🇳 and 🇫🇷', 'About 30 London buses stopped.']) {
    assert.deepEqual(splitSentences(sentence), [sentence]);
  }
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

test('list items keep their subject from a heading and full sentences stand alone', () => {
  const texts = input => extractClaims(input).claims.map(claim => claim.text);

  assert.deepEqual(texts('The new drug:\n- cures asthma\n- prevents cancer\n- lowers blood pressure'),
    ['The new drug: cures asthma', 'The new drug: prevents cancer', 'The new drug: lowers blood pressure']);
  assert.deepEqual(texts('Three things changed:\n1. Fares doubled\n2. Buses stopped\n3. The station closed'),
    ['Fares doubled', 'Buses stopped', 'The station closed']);

  for (const marker of ['-', '*', '•']) {
    assert.deepEqual(texts(`The new drug:\n${marker} cures asthma\n${marker} prevents cancer\n${marker} lowers blood pressure`),
      ['The new drug: cures asthma', 'The new drug: prevents cancer', 'The new drug: lowers blood pressure'], marker);
  }
  assert.deepEqual(texts('The new drug:\n1) cures asthma\n2) prevents cancer\n3) lowers blood pressure'),
    ['The new drug: cures asthma', 'The new drug: prevents cancer', 'The new drug: lowers blood pressure']);

  for (const text of [
    'The new drug:\n- The new drug cures asthma.\n- Doctors tested it in trials.',
    'Three things changed:\n1. Fares doubled\n2. Buses stopped'
  ]) {
    const { claims } = extractClaims(text);
    assert.ok(claims.every(claim => !('heading' in claim)), text);
  }

  assert.deepEqual(texts('- Fares doubled\n- Buses stopped'), ['Fares doubled', 'Buses stopped']);
  assert.deepEqual(texts('- cures asthma\n- Tomato soup'), []);

  for (const nonClaimList of [
    'Menu:\n- Tomato soup\n- Garden salad\n- Grilled fish',
    'Our speakers tonight:\n- Alice Smith\n- Bob Jones\n- Carol White',
    '- Alice Smith\n- Bob Jones\n- Alexander Graham Bell'
  ]) assert.deepEqual(extractClaims(nonClaimList).claims, [], nonClaimList);

  for (const longMenuList of [
    'Menu:\n- Tomato soup\n- Soups of the day',
    'Our seasonal dinner menu:\n- Roasted squash soup\n- Garden salad with herbs'
  ]) {
    const { claims } = extractClaims(longMenuList);
    assert.ok(claims.length > 0, longMenuList);
    assert.ok(claims.every(claim => !('heading' in claim)), longMenuList);
  }
  assert.deepEqual(texts('Menu:\n- Tomato soup\n- Soups of the day'), ['Soups of the day']);
  assert.deepEqual(texts('Our seasonal dinner menu:\n- Roasted squash soup\n- Garden salad with herbs'),
    ['Roasted squash soup', 'Garden salad with herbs']);
});

test('long list items under a heading stay listed even when their verb is not recognized', () => {
  const { claims } = extractClaims('Facts about vaccines:\n- Vaccines contain tiny microchips\n- Most doctors own pharmacy shares');
  assert.deepEqual(claims.map(claim => claim.text), ['Vaccines contain tiny microchips', 'Most doctors own pharmacy shares']);
  assert.ok(claims.every(claim => !('heading' in claim)));
});

test('capitalized and headline-style list claims are kept while short names stay skipped', () => {
  const texts = input => extractClaims(input).claims.map(claim => claim.text);
  assert.deepEqual(texts('- VACCINES CAUSE AUTISM'), ['VACCINES CAUSE AUTISM']);
  assert.deepEqual(texts('- Mayor Bans Cars Downtown'), ['Mayor Bans Cars Downtown']);
  for (const list of [
    '- VACCINES CAUSE AUTISM\n- Mayor Bans Cars Downtown',
    'Claims:\n- VACCINES CAUSE AUTISM\n- Mayor Bans Cars Downtown'
  ]) {
    const { claims } = extractClaims(list);
    assert.deepEqual(claims.map(claim => claim.text), ['VACCINES CAUSE AUTISM', 'Mayor Bans Cars Downtown']);
    assert.ok(claims.every(claim => !('heading' in claim)));
  }
  assert.deepEqual(texts('Our speakers tonight:\n- Alice Smith\n- Alexander Graham Bell'), []);
});

test('long all-caps list items with a comma or digit do not stall name matching', { timeout: 5000 }, () => {
  const texts = input => extractClaims(input).claims.map(claim => claim.text);
  const start = Date.now();
  assert.deepEqual(texts('- THE GOVERNMENT IS HIDING THE TRUTH ABOUT VACCINES, DOCTORS SAY'),
    ['THE GOVERNMENT IS HIDING THE TRUTH ABOUT VACCINES, DOCTORS SAY']);
  assert.deepEqual(texts(`- ${'A'.repeat(40)}!`), []);
  assert.deepEqual(texts(`- ${'B'.repeat(40)}, 123`), []);
  assert.ok(Date.now() - start < 1000);
});

test('CRLF list lines with • bullets and a non-ASCII heading keep their characters', () => {
  const { claims } = extractClaims('Café trial’s outcome:\r\n• cures fatigue\r\n• lowers blood pressure\r\n');
  assert.deepEqual(claims.map(claim => claim.text), ['Café trial’s outcome: cures fatigue', 'Café trial’s outcome: lowers blood pressure']);
  assert.ok(claims.every(claim => claim.heading === 'Café trial’s outcome:' && !/[\r\n]/.test(claim.text)));
});

test('unwraps embedded claims in familiar question openers', () => {
  for (const [question, statement] of [
    ['Did you know that coffee cures cancer?', 'Coffee cures cancer'],
    ['Did you know 40% of teens skip breakfast?', '40% of teens skip breakfast'],
    ['Did you know coffee boosts memory?', 'Coffee boosts memory'],
    ['Did you know exercise improves sleep?', 'Exercise improves sleep'],
    ['Can you believe insulation reduces energy use?', 'Insulation reduces energy use'],
    ['Did you know this filter makes water clearer?', 'This filter makes water clearer'],
    ['Did you know these exercises improve balance?', 'These exercises improve balance'],
    ['Can you believe these filters make water clearer?', 'These filters make water clearer'],
    ['Can you believe the mayor banned all cars?', 'The mayor banned all cars'],
    ['CAN YOU BELIEVE THAT buses were cancelled?', 'Buses were cancelled'],
    ['"Did you know that the bridge is closed?"', 'The bridge is closed']
  ]) {
    assert.deepEqual(extractClaims(question).claims, extractClaims(statement).claims, question);
  }
});

test('still skips ordinary questions and does not count an embedded claim twice', () => {
  for (const question of [
    'Is coffee bad for you?',
    'Did you know him?',
    'Did you know the mayor of this town?',
    'Did you know where the mayor lives?',
    'Did you know how coffee boosts memory?',
    'Can you believe why exercise improves sleep?',
    'Does insulation reduce energy use?',
    'Did you know the makes of these cars?',
    'Can you believe this strange story?',
    'Can you believe what they did?',
    'Do you know that the bridge is closed?'
  ]) assert.deepEqual(extractClaims(question).claims, [], question);
  assert.deepEqual(
    extractClaims('Did you know that the bridge is closed? The bridge is closed.').claims.map(claim => claim.text),
    ['The bridge is closed']
  );
});

test('keeps the first wording when only case or sentence endings differ', () => {
  const { claims } = extractClaims('The bridge is closed. The bridge is closed! The bridge closed today. THE BRIDGE CLOSED TODAY.');
  assert.deepEqual(claims.map(claim => claim.text), ['The bridge is closed', 'The bridge closed today']);
});

test('keeps different words and numbers distinct when skipping repeats', () => {
  const { claims } = extractClaims('Fares rose 3.5%!! Fares rose 35%. Fares fell 3.5%. FARES ROSE 3.5%.');
  assert.deepEqual(claims.map(claim => claim.text), ['Fares rose 3.5%!!', 'Fares rose 35%', 'Fares fell 3.5%']);
});

test('leaves @names, hashtags and links out of claims and search words', () => {
  const claimsIn = text => extractClaims(text).claims.map(claim => claim.text);
  const [post] = extractClaims('@user The bridge closed today https://t.co/abc').claims;
  assert.equal(post.text, 'The bridge closed today');
  assert.equal(post.query, 'bridge closed');
  for (const text of [
    '#breaking #news The bridge closed today',
    'The bridge closed today #news @city_news.',
    '@user: "The bridge closed today" #news https://t.co/abc',
    'The bridge closed today (https://example.com/a_(b)).',
    'The bridge https://example.com/a?b=c#d closed today. https://t.co/abc',
    '"The bridge closed today #news."',
    'The bridge closed today. #breaking #news #city'
  ]) assert.deepEqual(claimsIn(text), ['The bridge closed today'], text);
  assert.deepEqual(claimsIn('The bridge closed, https://example.com, on Monday'), ['The bridge closed, on Monday']);
});

// Each pair of brackets used to double the time, so 40 of them would never finish.
test('reads a link with many brackets without hanging', () => {
  const { claims } = extractClaims(`(https://a.com/${'()'.repeat(40)}x The bridge closed today.`);
  assert.deepEqual(claims.map(claim => claim.text), ['The bridge closed today']);
});

test('keeps the word of a hashtag inside a sentence', () => {
  const [claim] = extractClaims('The #vaccine was approved').claims;
  assert.equal(claim.text, 'The vaccine was approved');
  assert.equal(claim.query, 'vaccine approved');
});

test('leaves email addresses, numbers with # and names inside a sentence alone', () => {
  for (const text of ['Email info@example.com for help', 'She is ranked #1', '#1 is the red team', 'Police said @user was arrested', 'He writes C# code', 'The main() function is slow', 'See example.com for more']) {
    assert.deepEqual(extractClaims(text).claims.map(claim => claim.text), [text]);
  }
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

test('comparing a post with its source finds changed words, new numbers, lost limits and new signs', () => {
  const cut = (text, places) => places.map(({ start, end }) => text.slice(start, end));
  const original = 'Some participants may have improved on one memory test in mice.';
  const post = 'Participants improved on one memory test by 40%, experts say!';
  const result = compareTexts(original, post);
  assert.deepEqual(cut(original, result.removed), ['Some', 'may have', 'in mice']);
  assert.deepEqual(cut(post, result.added), ['by 40%, experts say']);
  assert.deepEqual(result.numbers, ['40%']);
  assert.deepEqual(result.careful, ['some', 'may', 'in mice']);
  assert.deepEqual(result.signs, findFlags(post).filter(id => !findFlags(original).includes(id)));
  assert.ok(result.signs.includes('vague-source'));
});

test('comparison keeps changes beyond floating point precision visible', () => {
  assert.deepEqual(compareTexts('Code 9007199254740992', 'Code 9007199254740993').numbers, ['9007199254740993']);
  assert.deepEqual(compareTexts('1.0000000000000001%', '1.0000000000000002%').numbers, ['1.0000000000000002%']);
  assert.deepEqual(compareTexts('1,200.50 percent', '01200.500%').numbers, []);
});

test('comparison lists an amount when its size, unit, currency or minus sign changed', () => {
  for (const [original, post, ...numbers] of [
    ['It cost $5 million.', 'It cost $5 billion.', '$5 billion'],
    ['It weighs 5 kg.', 'It weighs 5 tons.', '5 tons'],
    ['Rent rose $5.', 'Rent rose €5.', '€5'],
    ['Rent rose $5.', 'Rent rose 5.', '5'],
    ['Rent rose 5.', 'Rent rose $5.', '$5'],
    ['Rent rose US$5.', 'Rent rose C$5.', 'C$5'],
    ['It fell to -5 degrees.', 'It fell to 5 degrees.', '5 degrees'],
    ['It fell to 5 degrees.', 'It fell to minus 5 degrees.', '-5 degrees'],
    ['They lost $5.', 'They lost -$5 and $-6.', '-$5', '-$6'],
    ['It was 5°C.', 'It was 5°F.', '5°F'],
    ['It rose 5 percent.', 'It rose 5 percentage points.', '5 percentage points'],
    ['The pipe is 5 m long.', 'The pipe is 5M long.', '5M'],
    ['It weighs 10-20 kg.', 'It weighs 10-20 tons.', '10 tons', '20 tons'],
    ['It costs $5-10.', 'It costs €5-10.', '€5', '€10'],
    ['Two million came.', '2 thousand came.', '2 thousand'],
    ['It took five days.', 'It took 5 weeks.', '5 weeks'],
    ['Twenty-five came.', '5 came.', '5'],
    ['Two came.', 'Three came.'],
    ['It rose 5 percent.', 'It rose 5.', '5'],
    ['It rose 4%.', 'It rose 5 percent.', '5%'],
    ['It weighs 4 kg.', 'It weighs 5\u00a0 kg.', '5 kg'],
    ['It weighs 5t.', 'It weighs 5 kg.', '5 kg'],
    ['It cost $5 and 10 people came.', '10 people came.'],
    ['Bring:\n- 5\n- 6 kg', 'Bring:\n- 4\n- 6 kg', '4']
  ]) assert.deepEqual(compareTexts(original, post).numbers, numbers, `${original} ${post}`);
});

test('comparison treats other ways to write the same amount as equal', () => {
  for (const group of [
    ['$5 million', '$5m', '$5 m', '$5M', '$5,000,000', 'US$5 million', '5 million dollars', '5,000,000 USD', 'a $5-million deal', 'five million dollars'],
    ['5 million', '5,000,000', '5M', '5m people'],
    ['$1.5bn', '$1,500 million', '$1,500,000,000'],
    ['-5 degrees', '−5 degrees', '–5°', 'minus 5 degrees', '-5°C'],
    ['-$5', '−$5', '$-5', 'minus 5 dollars'],
    ['10-20 kg', '10–20 kg', '10 to 20 kg', '10 kg to 20 kg', 'between 10 and 20 kg', '10-20 kilograms'],
    ['5 to 10 million', '5 million to 10 million', '5,000,000-10,000,000'],
    ['$5-10', '$5 to $10', 'between $5 and 10'],
    ['5 kg', '5kg', '5-kg', '5 kilos'],
    ['£5', '5 pounds', '5 GBP'], ['5 lb', '5 pounds'], ['¥5', '5 yen'], ['¥5', '5 yuan'], ['5 €', '€5', 'EUR 5'],
    ['5 m', '5m', '5 metres'],
    ['5 kg', '5'], ['5t', '5 tonnes'], ['Type 5T', 'Type 5'], ['5 km/h', '5 kilometres per hour'],
    ['On 2026-12-30', '30 12 2026'], ['COVID-19', 'Covid 19'], ['10 minus 5', '10 and 5'], ['The 1990s', '1990']
  ]) for (const original of group) for (const post of group) assert.deepEqual(compareTexts(original, post).numbers, [], `${original} / ${post}`);
});

test('comparing ignores case, number style and the month of May', () => {
  const same = compareTexts('The town of 2,000 people grew by 5 percent.', 'the town of 2000 people grew by 5%');
  assert.deepEqual(same.numbers, []);
  assert.deepEqual(compareTexts('Two dogs ran.', '2 dogs ran.').numbers, []);
  assert.deepEqual(compareTexts('The fair opened in May. May was warm.', 'The fair opened.').careful, []);
  assert.deepEqual(compareTexts('A small study found it. A small dog ran.', 'It ran.').careful, ['small study']);
  assert.deepEqual(compareTexts('Tea is hot.', 'TEA is hot!'), { removed: [], added: [], numbers: [], careful: [], signs: [] });
  assert.deepEqual(compareTexts('Tea may help. It may not.', 'Tea may help.').careful, []);
});

test('search words still drop new when it describes a study', () => {
  assert.equal(keywords('A new study looked at tea'), 'looked tea');
  assert.equal(keywords('New research looked at tea'), 'looked tea');
  assert.equal(keywords('New Research looked at tea'), 'looked tea');
});

test('search words keep dotted abbreviations such as U.S. and U.N.', () => {
  assert.equal(keywords('The U.S. economy grew last year'), 'U.S. economy grew last');
  assert.equal(keywords('The U.N. sent food to the city'), 'U.N. sent food city');
  assert.equal(keywords('The U.S.A. economy grew'), 'U.S.A. economy grew');
});

test('search words do not eat the first letter of a longer dotted component', () => {
  assert.equal(keywords('The I.B.Market service failed'), 'Market service failed');
  assert.equal(keywords('Fresh a.bread daily'), 'Fresh bread daily');
});

test('search words drop a.m., p.m., e.g. and i.e.', () => {
  assert.equal(keywords('The shop opens at 9 a.m. daily'), 'shop opens daily');
  assert.equal(keywords('Fruit, e.g. apples, helps memory'), 'Fruit apples helps memory');
  assert.equal(keywords('It closed at 9 p.m. i.e. late'), 'closed late');
});

test('a dotted abbreviation still counts as a word in a short claim', () => {
  assert.deepEqual(extractClaims('U.S. economy grew.').claims.map(claim => claim.text), ['U.S. economy grew']);
  assert.equal(notEnglish('The U.S. economy grew last year and people said so'), '');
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

test('skips share buttons, newsletter prompts and copyright lines', () => {
  const copied = ['Share on Facebook', 'Sign up for our newsletter', 'All rights reserved', 'The bank closed today'].join('\n');
  assert.deepEqual(extractClaims(copied).claims.map(claim => claim.text), ['The bank closed today']);
  const facts = ['Share prices fell on Monday.', 'Sign language is taught at the school.'];
  assert.deepEqual(extractClaims(facts.join('\n')).claims.map(claim => claim.text), ['Share prices fell on Monday', 'Sign language is taught at the school']);
});

test('ignores navigation prompts without dropping claims about reader activity', () => {
  const prompts = ['Read more at our site.', 'Follow us for updates.', 'Click here to subscribe.'];
  const facts = ['Police follow new rules', 'Readers click 20 links a day', 'More people subscribe to the paper'];
  const result = extractClaims([...prompts, ...facts].join('\n'));
  assert.deepEqual(result.claims.map(claim => claim.text), facts);
  assert.equal(result.skipped, 0);
});

test('ignores bylines, photo credits and publication dates without dropping claims that start like them', () => {
  const credits = [
    'By John Smith | Dec 30, 2026', 'By Jane Doe, Staff Writer', 'By José de la Cruz and Mary-Jane O’Neil', 'By John Smith, Jane Doe and Ann Lee, senior health reporter',
    'Photo: John Smith/AP', 'Image: Getty Images', 'Photo credit: Jane Doe via Reuters', 'Photo: AFP via Getty Images', 'Video credit: Jane Doe',
    'Published December 30, 2026', 'Last updated: 30 Dec 2026, 10:15 GMT'
  ];
  const facts = [
    'By 2030 the city will ban cars', 'By Monday the city had banned cars', 'By January 2027 the bridge will close', 'By Friday, Paris had banned cars', 'By Friday Paris Banned Cars',
    'Video: Mayor Bans Cars', 'Photo: Bridge Collapses After Storm', 'Image: Mayor Sues Reuters', 'By Banning Cars, Paris Cut Smog',
    'Photo editing changes how people see news', 'Photo: The bridge collapsed after the storm',
    'Published December 30, 2026, the report says crime fell', 'Published studies link coffee to better sleep'
  ];
  for (const line of credits) assert.deepEqual(extractClaims(line).claims, [], line);
  for (const line of facts) assert.deepEqual(extractClaims(line).claims.map(claim => claim.text), [line]);
});

test('text mostly in another writing system is not English', () => {
  for (const text of [
    '新研究證明咖啡有效。', '新研究證明 iPhone 有效。', '新しい研究でコーヒーの効果が証明された。', '새로운 연구가 커피의 효과를 증명했다.',
    'Новое исследование доказало пользу кофе.', 'دراسة جديدة تثبت فائدة القهوة.', 'नई स्टडी ने साबित किया कि कॉफी असरदार है।',
    '新研究證明咖啡有效。 #coffee https://example.com/a-long-english-address'
  ]) assert.equal(notEnglish(text), 'other-script', text);
});

test('other languages in Latin letters are not English', () => {
  for (const text of [
    'Los precios subieron. El banco actuó ayer.', 'Os preços subiram. O banco agiu ontem.', 'Les prix ont augmenté. La banque a réagi hier.',
    'I prezzi sono aumentati. La banca ha agito ieri.', 'Die Preise sind wieder gestiegen. Die Bank hat nicht reagiert.',
    'De prijzen zijn gestegen. De bank heeft gisteren ingegrepen.', 'Fiyatlar arttı ve banka dün harekete geçti.',
    'Harga yang naik tidak akan turun.', 'Giá đã tăng. Ngân hàng đã hành động hôm qua.',
    // No word here is on a list, but English text this long would have some common words.
    'Bei ilipanda sana jana. Benki kuu ilichukua hatua haraka. Wananchi wengi walifurahi kusikia habari hizo. Serikali ilisema itasaidia wakulima wadogo wote nchini.'
  ]) assert.equal(notEnglish(text), 'other-language', text);
});

test('English with foreign names or words is still English', () => {
  for (const text of [
    'Bitcoin hits record high', 'Coffee prevents cancer', 'Real Madrid beat Paris Saint-Germain 3-1', 'Los Angeles and Las Vegas flood', 'El Niño hits Peru',
    'Banco de la Nación raised rates.', 'The restaurant La Casa de los Niños closed.', 'José García met François Müller in São Paulo.', 'Élodie said Émile agreed.',
    'The naïve café owner lost his résumé.', 'He said "no pasarán" and left.', 'It costs $5 per person per day.', 'The UN said the UN met.',
    'The word 新聞 means news in Chinese.', 'Tokyo (東京) is the capital of Japan.', '𝗕𝗿𝗲𝗮𝗸𝗶𝗻𝗴: 𝘁𝗵𝗲 𝗯𝗮𝗻𝗸 𝗵𝗮𝘀 𝗳𝗮𝗶𝗹𝗲𝗱.', '5,000 👍'
  ]) assert.equal(notEnglish(text), '', text);
});

test('a post that is half English gets no note', () => {
  for (const text of [
    'The bank raised rates today and people are angry. El banco subió las tasas hoy y la gente está enojada.',
    'Prices rose again and the bank did nothing. Les prix ont encore augmenté et la banque n\'a rien fait.',
    'The price of bread will go up. Der Preis für Brot wird steigen.',
    'Breaking news from the capital. 首都發生重大新聞。'
  ]) assert.equal(notEnglish(text), '', text);
});

test('the language check stays fast on long unusual text', () => {
  const start = Date.now();
  for (const text of [' '.repeat(50000), 'A'.repeat(50000), 'A de '.repeat(10000), 'é'.repeat(50000), "a'".repeat(25000), 'A' + ' de'.repeat(16000)]) notEnglish(`Word ${text} word`);
  assert.ok(Date.now() - start < 2000);
});

const found = text => findMatches(text).map(match => `${match.id}: ${text.slice(match.start, match.end)}`);

test('each sign knows which words caused it', () => {
  assert.deepEqual(found('New research proves that coffee improves memory by 40%'),
    ['recency: New research', 'vague-source: research proves', 'cause: improves', 'number: 40%']);
  assert.deepEqual(findMatches('It fell by 40% and 1.5 million'), [{ id: 'number', start: 11, end: 14 }, { id: 'number', start: 19, end: 30 }]);
  assert.deepEqual(found('The sky is blue'), []);
});

test('word positions are right after ignored text', () => {
  assert.deepEqual(found('On October 1, 2024 the B12 trial cost $5'), ['date: October 1, 2024', 'number: $5']);
  assert.deepEqual(found('In 2019 and in 2020, 30 people with COVID-19 left'), ['date: 2019', 'date: 2020', 'number: 30']);
});

test('matches of one sign that overlap or touch become one', () => {
  assert.deepEqual(found('Prices rose 40 percent'), ['number: 40 percent']);
  assert.deepEqual(found('Everyone knows it’s 100% safe').filter(item => /absolute|common/.test(item)),
    ['absolute: Everyone', 'common-knowledge: Everyone knows', 'absolute: 100%']);
});

test('curly quotes, emoji and accents do not move the positions', () => {
  assert.deepEqual(found('🔥 “Zoë” won’t say: it’s common knowledge that Café Nº 5 kills'), ['common-knowledge: it’s common knowledge', 'number: 5', 'cause: kills']);
});

test('the signs are the same as the marked words', () => {
  for (const text of ['Experts say it always works', 'Share this now!', 'It opened in 2019', 'A third of adults skip breakfast']) {
    assert.deepEqual([...new Set(findMatches(text).map(match => match.id))].sort(), findFlags(text).sort());
  }
});

// Packs any value the way toLinkData does, to play someone who writes a link by hand.
const pack = value => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');
const linkReport = (changes = {}, source = {}, claim = {}) => ({
  v: 1, date: '2026-12-30T10:00:00.000Z', sourceUrl: 'https://posts.example/1', isDemo: false, notEnglish: false, pressure: false, skipped: 0,
  claims: [{ text: 'Experts say it always works', opinion: false, query: 'works', evidence: [{ title: 'Study', url: 'https://a.example/', relationship: 'supports', excerpt: 'Café 😀', ...source }], ...claim }],
  ...changes
});

test('a report keeps its claims, sources and statuses through a link', () => {
  const report = { id: 'a1', title: 'A removed claim. The rest', ...linkReport({ skipped: 2, pressure: true }) };
  report.claims[0].flags = findFlags(report.claims[0].text);
  report.claims.push({ text: 'I love it', flags: [], opinion: true, query: '', evidence: [] });
  const packed = toLinkData(report);
  assert.match(packed, /^[\w-]+$/);
  // The title holds the first words of the pasted text, which may include a claim that was removed.
  assert.doesNotMatch(Buffer.from(packed, 'base64url').toString(), /removed/);
  const { id, v, title, ...shown } = report;
  assert.deepEqual(fromLinkData(packed), { ...shown, title: 'Experts say it always works' });
  assert.equal(toMarkdown(fromLinkData(packed)), toMarkdown(report));
});

test('an example stays an example through a link', () => {
  const report = fromLinkData(toLinkData(linkReport({ isDemo: true })));
  assert.equal(report.isDemo, true);
  assert.match(toMarkdown(report), /The sources are made up/);
});

test('a joined list claim keeps its heading through links, backups and Markdown', () => {
  const { claims } = extractClaims('The new drug:\n- cures asthma\n- prevents cancer');
  const linked = fromLinkData(toLinkData(linkReport({ claims })));
  assert.deepEqual(linked.claims.map(claim => [claim.text, claim.heading]),
    [['The new drug: cures asthma', 'The new drug:'], ['The new drug: prevents cancer', 'The new drug:']]);

  const saved = { id: 'list1', title: 'List', ...linkReport({ claims }) };
  const [restored] = fromBackup(new TextEncoder().encode(toBackup([saved])));
  assert.equal(restored.claims[0].heading, 'The new drug:');
  assert.match(toMarkdown(linked), /List heading and item joined \(not written together in the post\): “The new drug:”/);
});

test("someone else's report says so when it is copied again", () => {
  const report = fromLinkData(toLinkData(linkReport()));
  assert.doesNotMatch(toMarkdown(report), /someone else/i);
  assert.match(toMarkdown({ ...report, shared: true }), /^# ClaimLens report\n\nThis is someone else's report, opened from a link\./);
});

test('a report saved by an older version can be shared', () => {
  const packed = toLinkData({ date: '2026-12-01T10:00:00.000Z', claims: [{ text: 'It works', flags: [], evidence: [{ title: 't', relationship: 'supports' }] }] });
  assert.equal(claimStatus(fromLinkData(packed).claims[0]).status, 'SUPPORTED');
});

test('a link keeps only http and https addresses', () => {
  for (const url of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'file:///etc/passwd', 'nothing']) {
    const report = fromLinkData(pack(linkReport({ sourceUrl: url }, { url })));
    assert.equal(report.sourceUrl, '');
    assert.equal(report.claims[0].evidence[0].url, '');
  }
});

test('signs and statuses in a link are worked out again, and unknown fields are dropped', () => {
  const report = fromLinkData(pack(linkReport({ id: 'x', shared: false, unsavedLink: '', title: 'x', skipped: '<b>' }, { extra: 1 }, { flags: ['<img>'], status: 'CONTRADICTED', text: 'Experts say\n# it always works' })));
  assert.deepEqual(Object.keys(report).sort(), ['claims', 'date', 'isDemo', 'notEnglish', 'pressure', 'skipped', 'sourceUrl', 'title']);
  assert.deepEqual(Object.keys(report.claims[0]).sort(), ['evidence', 'flags', 'opinion', 'query', 'text']);
  assert.deepEqual(report.claims[0].flags, findFlags('Experts say # it always works'));
  assert.equal(report.claims[0].text, 'Experts say # it always works');
  assert.equal(report.skipped, 0);
  assert.equal(claimStatus(report.claims[0]).status, 'SUPPORTED');
});

test('a damaged link or one with the wrong shape gives null', () => {
  const good = pack(linkReport());
  assert.ok(fromLinkData(good));
  const bad = {
    empty: '', cut: good.slice(0, -9), 'not base64': '%%%', 'not UTF-8': Buffer.from([0xff, 0xfe]).toString('base64url'), 'not JSON': pack('hello'),
    null: pack('null'), number: pack('1'), 'newer version': pack(linkReport({ v: 2 })), 'no claims': pack(linkReport({ claims: [] })), 'claims as text': pack(linkReport({ claims: 'abc' })),
    'null claim': pack(linkReport({ claims: [null] })), 'no text': pack(linkReport({}, {}, { text: '  ' })), 'text as a list': pack(linkReport({}, {}, { text: ['a'] })),
    'no evidence list': pack(linkReport({}, {}, { evidence: undefined })), 'no source name': pack(linkReport({}, { title: '' })), 'key point as an object': pack(linkReport({}, { excerpt: {} })),
    'heading as a list': pack(linkReport({}, {}, { heading: ['The new drug:'] })),
    relationship: pack(linkReport({}, { relationship: 'proves' })), 'inherited relationship': pack(linkReport({}, { relationship: 'toString' })), date: pack(linkReport({ date: 'yesterday' }))
  };
  for (const [name, packed] of Object.entries(bad)) assert.equal(fromLinkData(packed), null, name);
});

test('a report over the limit gets no link, and a link over the limit is not read', () => {
  const sized = length => linkReport({}, { excerpt: 'a'.repeat(length) });
  let fits = 20000;
  while (toLinkData(sized(fits + 1))) fits++;
  assert.ok(toLinkData(sized(fits)).length <= MAX_LINK_DATA);
  assert.ok(fromLinkData(toLinkData(sized(fits))));
  assert.equal(fromLinkData(pack(sized(fits + 10))), null);
});

const bytesOf = value => new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value));
const backupOf = (...reports) => bytesOf({ app: 'ClaimLens', v: 1, reports });
const savedReport = (id, ...changes) => {
  const { v, ...report } = linkReport(...changes);
  report.claims.forEach(claim => { claim.flags ??= findFlags(claim.text); });
  return { id, title: 'A post. With more text', ...report };
};

test('a backup gives the same reports', () => {
  const reports = [
    savedReport('a1', { skipped: 2, pressure: true, notEnglish: true }),
    // The example has a sign that its text alone does not give.
    savedReport('a2', { isDemo: true }, {}, { flags: ['number', 'recency'] }),
    { ...savedReport('a3', { sourceUrl: '' }, { url: '', excerpt: '' }), shared: true },
    savedReport('a4', { claims: [] }),
    savedReport('a6', { skipped: 120, more: ['The bridge closed today.', 'A <b>second</b> sentence.'] }),
    savedReport('a5', {}, { title: '<b>"Quotes" & 😀</b>' }, { opinion: true })
  ];
  assert.deepEqual(fromBackup(bytesOf(toBackup(reports))), reports);
});

test('a report saved by an older version can be restored', () => {
  const old = { id: 'a1', title: 't', date: '2026-12-01T10:00:00.000Z', claims: [{ text: 'It works', flags: [], evidence: [{ title: 't', relationship: 'supports' }] }] };
  const [report] = fromBackup(bytesOf(toBackup([old])));
  assert.equal(claimStatus(report.claims[0]).status, 'SUPPORTED');
  assert.deepEqual(reportsToAdd([old], [report]), []);
});

test('a backup keeps only http and https addresses, known signs and known fields', () => {
  for (const url of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'file:///etc/passwd']) {
    const [report] = fromBackup(backupOf({ ...savedReport('a1', { sourceUrl: url, unsavedLink: 'x', extra: 1 }, { url, extra: 1 }, { flags: ['number', '<img>', 'number'], status: 'SUPPORTED' }) }));
    assert.equal(report.sourceUrl, '');
    assert.equal(report.claims[0].evidence[0].url, '');
    assert.deepEqual(report.claims[0].flags, ['number']);
    assert.deepEqual(Object.keys(report).sort(), ['claims', 'date', 'id', 'isDemo', 'notEnglish', 'pressure', 'skipped', 'sourceUrl', 'title']);
    assert.deepEqual(Object.keys(report.claims[0]).sort(), ['evidence', 'flags', 'opinion', 'query', 'text']);
    assert.deepEqual(Object.keys(report.claims[0].evidence[0]).sort(), ['excerpt', 'relationship', 'title', 'url']);
  }
});

test('a damaged backup gives null, even if only one report is damaged', () => {
  const good = savedReport('a1');
  assert.equal(fromBackup(backupOf(good, good)).length, 2);
  const bad = {
    empty: bytesOf(''), cut: backupOf(good).slice(0, -9), 'not UTF-8': new Uint8Array([0xff, 0xfe]), null: bytesOf('null'), list: bytesOf([good]),
    'another app': bytesOf({ app: 'Other', v: 1, reports: [good] }), 'newer version': bytesOf({ app: 'ClaimLens', v: 2, reports: [good] }), 'no list': bytesOf({ app: 'ClaimLens', v: 1, reports: 'abc' }),
    'null report': backupOf(good, null), 'no id': backupOf(savedReport(undefined)), 'number as id': backupOf(savedReport(5)), 'HTML in the id': backupOf(savedReport('"><img src=x>')), 'long id': backupOf(savedReport('a'.repeat(65))),
    'title as an object': backupOf({ ...good, title: {} }), date: backupOf(savedReport('a1', { date: 'yesterday' })), 'no claims list': backupOf(savedReport('a1', { claims: [] }), { ...good, claims: undefined }),
    'left-out sentences as text': backupOf(savedReport('a1', { more: 'abc' })), 'an empty left-out sentence': backupOf(savedReport('a1', { more: [' '] })), 'an object as left-out sentence': backupOf(savedReport('a1', { more: [{}] })),
    'too many left-out sentences': backupOf(savedReport('a1', { more: Array(MAX_MORE + 1).fill('One more.') })),
    'no text': backupOf(good, savedReport('a2', {}, {}, { text: ' ' })), 'signs as a number': backupOf(savedReport('a1', {}, {}, { flags: 5 })), relationship: backupOf(savedReport('a1', {}, { relationship: 'toString' }))
  };
  for (const [name, bytes] of Object.entries(bad)) assert.equal(fromBackup(bytes), null, name);
});

test('the number of left-out sentences in a backup is never lower than the list is long', () => {
  const [report] = fromBackup(backupOf(savedReport('a1', { skipped: 0, more: ['The bridge closed today.', 'It opened again.'] })));
  assert.equal(report.skipped, 2);
});

test('a backup over the limit is not read', () => {
  const empty = backupOf(savedReport('a1', {}, { excerpt: '' })).length;
  const sized = length => backupOf(savedReport('a1', {}, { excerpt: 'a'.repeat(length - empty) }));
  assert.equal(sized(MAX_BACKUP).length, MAX_BACKUP);
  assert.equal(fromBackup(sized(MAX_BACKUP)).length, 1);
  assert.equal(fromBackup(sized(MAX_BACKUP + 1)), null);
});

test('only reports that are not saved yet are added, and a changed one gets a new id', () => {
  const [one, two] = [savedReport('a1'), savedReport('a2', { skipped: 1 })];
  const changed = savedReport('a1', {}, { title: 'Another study' });
  assert.deepEqual(reportsToAdd([one], [one, two]), [two]);

  const [older] = reportsToAdd([changed], [one]);
  assert.notEqual(older.id, 'a1');
  assert.deepEqual({ ...older, id: 'a1' }, one);
  // The same backup again adds nothing, although the ids differ.
  assert.deepEqual(reportsToAdd([changed, older], [one]), []);

  // A file made by hand can use an id twice.
  const added = reportsToAdd([], [one, changed, savedReport('a1', { skipped: 3 }), one]);
  assert.equal(added.length, 3);
  assert.equal(new Set(added.map(report => report.id)).size, 3);
});

test('quote attribution survives links, backups and Markdown without changing the evidence status', () => {
  const report = savedReport('garden', {}, {}, { quoted: true, speaker: 'Mira' });
  const linked = fromLinkData(toLinkData(report));
  assert.equal(linked.claims[0].quoted, true);
  assert.equal(linked.claims[0].speaker, 'Mira');
  assert.deepEqual(claimStatus(linked.claims[0]), claimStatus(report.claims[0]));
  assert.deepEqual(fromBackup(bytesOf(toBackup([report]))), [report]);
  assert.match(toMarkdown(linked), /Quoted statement: Mira/);
});
