const test = require('node:test');
const assert = require('node:assert/strict');
const { findFlags, extractClaims, claimStatus, RULES } = require('../engine.js');

// For each rule: sentences that should show the sign, and sentences that should not.
const CASES = {
  number: {
    yes: [
      'Memory improved by 40%', 'Prices doubled', 'It affects 2 million people', 'The plan cost $5',
      'The soldiers march 20 miles', 'They march 10,000 steps',
      'Three people died after the storm', 'A third of adults skip breakfast',
      'Sales fell by a third.', 'One-quarter of the sample responded',
      'One third voted no', 'Two-thirds of the survey participants agreed',
      'The town planted twenty-five trees', 'They served NINETY meals',
      ...'two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
        .map(word => `The survey included ${word} people`)
    ],
    no: [
      'The law starts on October 1', 'It opened in 2019', 'COVID-19 is a disease', 'Vitamin B12 is a vitamin',
      'One of the players scored', 'It was the second time', 'A third party joined the discussion',
      'She worked on the fifth floor', 'The committee appointed a third member',
      'It was the twenty-first time', 'She lives on the twenty-fourth floor', 'Someone walked alone',
      'It passed in September 2024', 'It passed in Sept. 2024', 'The shop opened in the 1990s'
    ]
  },
  'vague-source': {
    yes: [
      'New research proves it works', 'Experts warn against it', 'According to health experts, it is safe', 'It is scientifically proven',
      'According to sources, the deal is done', 'According to officials, the bridge is safe',
      'Critics say the plan will fail', 'Some say the moon is hollow', 'Many believe the moon is hollow',
      'Local critics said the plan was too costly', 'SOME BELIEVED the bridge would close',
      'Sources say the deal is done', 'Officials said the bridge is safe', 'A source told the paper that the shop will close',
      'Sources close to the company say it will close', 'City officials have confirmed the plan', 'Local sources reported delays'
    ],
    no: [
      'She studies law', 'The Earth is flat', 'He wrote a report on Monday',
      'Critics praised the film', 'Some people are affected', 'Many believers attended the event',
      'Some people affected by delays say the line is slow', 'Many sayings are passed down',
      'Residents have some say in local spending', 'The board had some say over the budget',
      'The river has two sources', 'The river has two sources and visitors say it is cold', 'Officials opened the bridge',
      'The official language is French', 'Open source claims a large share of the market'
    ]
  },
  cause: {
    yes: [
      'Turmeric cures cancer', 'Phones cause headaches', 'Tea makes you live longer',
      'Coffee is linked to cancer', 'Screen time is associated with poor sleep', 'Smoking is tied to heart disease',
      'Delays ARE LINKED TO traffic', 'Rain was associated with lower turnout', 'Closures were tied to flooding',
      'Noise may be linked to stress', 'Long commutes have been associated with fatigue',
      'Coffee is strongly linked to cancer', 'Sleep is closely tied to memory',
      'Headaches are often linked to stress', 'Diet is directly associated with health',
      'Smoking kills people', 'Wind turbines kill birds', 'Cold showers trigger headaches', 'Heat waves still kill people'
    ],
    no: [
      'The shop is in Paris', 'She works at the clinic',
      'The page linked to the report', 'She tied the boat to the dock', 'They associated the song with summer',
      'This linked to the report', 'The bundle is tied together',
      'Coffee is loosely linked to cancer', 'Coffee is not linked to cancer',
      'The price increase was small', 'The lower floor is closed', 'He pulled the trigger', 'They raise money for charity',
      'The lions kill was found', 'This trigger warning is new', 'The guns trigger is stiff', 'The games kill time'
    ]
  },
  date: {
    yes: [
      'The law starts on October 1', 'It opened in 2019', 'Published 2026-05-01', 'It ends 3 March 2027',
      'It starts on March 20', 'It starts on march 20', 'It ended on March 20,2026', 'It ends 20 March 2026',
      'The shop opened in March', 'It passed in September 2024', 'It passed in Sept. 2024',
      'The shop opened in the 1990s'
    ],
    no: ['It affects 2 million people', 'You may win a prize', 'The soldiers march 20 miles', 'They march 10,000 steps']
  },
  absolute: {
    yes: [
      'It is safe for everyone', 'Prices will never rise', 'All vaccines are tested', 'It is 100% safe',
      'It is not safe, and everyone knows it', 'It is not safe and everyone knows it',
      'It is not surprising that all vaccines are tested', 'It is not only safe for all adults',
      'Not everyone agrees, but it never fails', 'Not all roads are open, but all bridges are'
    ],
    no: [
      'Some people are affected', 'It was fine after all', 'They were not there at all',
      'Not all vaccines are tested', 'Not everyone knows the timetable', 'Not every road is open',
      'The vaccine was not tested on everyone', "It doesn't work for everybody", 'It hasn’t been tested on everyone',
      'The shop cannot repair everything'
    ]
  },
  'common-knowledge': {
    yes: [
      'It is common knowledge that the river floods in May', "It's no secret that rents rose",
      'It’s common knowledge that the bridge is closed', 'As we all know, the town is growing',
      'Everyone knows the train runs late', 'EVERYBODY KNOWS the park is closing'
    ],
    no: [
      'It is not common knowledge that the river floods', 'It is a secret',
      'As we all learned, the bus is late',
      'Not everyone knows the timetable', 'Everyone knew the answer'
    ]
  },
  comparison: {
    yes: ['It is the largest economy in Europe', 'This is the most dangerous road', 'Tea is healthier than coffee', 'Unemployment hit a record high'],
    no: ['The mountain is high', 'At least five people came', 'It cost more than 200 dollars']
  },
  recency: {
    yes: [
      'The latest rules are strict',
      'It was announced yesterday',
      'A new study was published',
      'The war started on Monday',
      'The library opened this Tuesday',
      'It happened last Wednesday',
      'The train arrives next Thursday',
      'The shop closed last Friday',
      'On Saturday the market opened',
      'The bridge closed on SUNDAY',
      'The bridge closed this afternoon',
      'It was announced this morning',
      'The event ended this evening',
      'The shop opened a few hours ago',
      'It happened three days ago',
      'The train left five minutes ago',
      'The library opened two weeks ago',
      'The project started six months ago',
      'The bridge opened ten years ago',
      'The shop closed an hour ago',
      'The event happened one year ago'
    ],
    no: [
      'It opened in 2019',
      'She bought new shoes',
      'The shop is closed on Mondays',
      'The class meets every Friday',
      'The shop closed on Monday, May 4',
      'The bus runs on Sunday mornings',
      'The morning was cold',
      'She lived there long ago'
    ]
  },
  sensational: {
    yes: [
      "You won't believe what the park found", 'YOU WON’T BELIEVE how the garden changed', 'You will not believe this discovery',
      'The shocking truth about the old bridge', 'Doctors hate this simple trick',
      'This one trick melts fat', 'SHOCKING footage shows the truth', 'You need to see this'
    ],
    no: [
      'A shocked witness described the fire', 'The doctor was shocked by the result', 'Doctors hate delayed paperwork',
      'The truth emerged during the hearing', "I won't believe the rumor without evidence",
      'The magician learned one trick', 'The loss was a shock to the town', 'You need to see a doctor'
    ]
  },
  pressure: {
    yes: ['Share this with your family', 'Read it before it gets deleted', "They don't want you to know", 'They don’t want you to know'],
    no: ['The shop is in Paris', 'They share a house']
  }
};

for (const rule of RULES) {
  test(`rule: ${rule.id}`, () => {
    const cases = CASES[rule.id];
    assert.ok(cases, `add test cases for the rule "${rule.id}"`);
    assert.ok(rule.label && rule.ask, 'a rule needs a label and a question');
    for (const text of cases.yes) assert.ok(findFlags(text).includes(rule.id), `should flag: ${text}`);
    for (const text of cases.no) assert.ok(!findFlags(text).includes(rule.id), `should not flag: ${text}`);
  });
}

test('sensational wording asks for evidence rather than deciding truth', () => {
  const rule = RULES.find(rule => rule.id === 'sensational');
  assert.ok(rule && rule.label && rule.ask && rule.weight > 0);
  const { claims } = extractClaims('The shocking truth about the old bridge.');
  assert.deepEqual(claims[0].flags, ['sensational']);
  assert.equal(claimStatus(claims[0]).status, 'UNVERIFIED');
});


test('written amounts are checkable without deciding truth', () => {
  const { claims } = extractClaims('A third of adult volunteers arrived early.');
  assert.ok(claims[0].flags.includes('number'));
  assert.equal(claimStatus(claims[0]).status, 'UNVERIFIED');
});

test('prefixed month-day dates do not leave the day as a separate number', () => {
  for (const text of [
    'The bank is closed until March 20',
    'Send the form by October 1, 2026',
    'It rained from March 20 to April 5',
    'It opened in March',
    'It passed in September 2024',
    'It opens after Nov. 3rd',
    'It begins during July 5, 2027',
  ]) {
    assert.deepEqual(findFlags(text), ['date'], text);
  }
  assert.deepEqual(findFlags('The soldiers march 20 miles'), ['number']);
  assert.deepEqual(findFlags('The bank paid 20 people by March 20'), ['number', 'date']);
});
