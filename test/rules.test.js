const test = require('node:test');
const assert = require('node:assert/strict');
const { findFlags, RULES } = require('../engine.js');

// For each rule: sentences that should show the sign, and sentences that should not.
const CASES = {
  number: {
    yes: ['Memory improved by 40%', 'Prices doubled', 'It affects 2 million people', 'The plan cost $5'],
    no: ['The law starts on October 1', 'It opened in 2019', 'COVID-19 is a disease', 'Vitamin B12 is a vitamin']
  },
  'vague-source': {
    yes: ['New research proves it works', 'Experts warn against it', 'According to health experts, it is safe', 'It is scientifically proven'],
    no: ['She studies law', 'The Earth is flat', 'He wrote a report on Monday']
  },
  cause: {
    yes: ['Turmeric cures cancer', 'Phones cause headaches', 'Tea makes you live longer'],
    no: ['The shop is in Paris', 'She works at the clinic']
  },
  date: {
    yes: ['The law starts on October 1', 'It opened in 2019', 'Published 2026-05-01', 'It ends 3 March 2027'],
    no: ['It affects 2 million people', 'You may win a prize']
  },
  absolute: {
    yes: ['It is safe for everyone', 'Prices will never rise', 'All vaccines are tested', 'It is 100% safe'],
    no: ['Some people are affected', 'It was fine after all', 'They were not there at all']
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
    yes: ['The latest rules are strict', 'It was announced yesterday', 'A new study was published'],
    no: ['It opened in 2019', 'She bought new shoes']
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
