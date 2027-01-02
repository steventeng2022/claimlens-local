// Warning signs ClaimLens looks for in a sentence. To add one, add an entry here
// and a matching case in test/rules.test.js.
//
//   id        stable name, saved in reports
//   label     short text shown on the claim card
//   ask       what the reader should check when this sign appears
//   patterns  the sign is present if any pattern matches
//   ignore    optional: text removed before matching, to avoid false hits
//   weight    how strongly this sign suggests the sentence is worth checking
(function (root) {
  const MONTH = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?';
  const YEAR = '(?:19|20)\\d{2}';
  // "They march 20 miles" and "march 10,000 steps" are amounts, not days in March.
  const AMOUNT = ',\\d{3}\\b| (?:miles?|mi|km|kilomet(?:er|re)s?|met(?:er|re)s?|yards?|feet|blocks?|laps?|steps?|times?|hours?|minutes?|days?|weeks?)\\b';
  const DATE = new RegExp([
    `\\b${MONTH} \\d{1,2}(?:st|nd|rd|th)?\\b(?!${AMOUNT})(?:,? ${YEAR}\\b)?`,
    `\\b\\d{1,2}(?:st|nd|rd|th)?(?: of)? ${MONTH}(?: ${YEAR})?\\b`,
    `\\b${MONTH} ${YEAR}\\b`,
    // Match at the month/year itself so a longer date alternative above can win.
    `(?<=\\b(?:in|since|by|until|before|after|from|during) )(?:${MONTH}(?:,? ${YEAR})?|${YEAR})(?![\\w%]|,\\d| (?:people|cases|deaths))`,
    `\\b(?:19|20)\\d0s\\b`,
    `\\b${YEAR}-\\d{1,2}(?:-\\d{1,2})?\\b`,
    '\\b\\d{1,2}/\\d{1,2}/\\d{2,4}\\b'
  ].join('|'), 'gi');

  // "Not all" and "not tested on everyone" admit exceptions. The "not" has to be close by and in the
  // same part of the sentence, so "it is not safe, and everyone knows it" still counts as absolute.
  const NOT_NEGATED = "(?<!(?:\\b(?:not|cannot)|n't) (?!(?:only|just)\\b)(?:(?!(?:and|but|or|so|as|because|that|what|if)\\b)\\w[\\w'-]* ){0,3})";

  const RULES = [
    {
      id: 'number', label: 'Specific number', weight: 3,
      ask: 'Where does this number come from? What was counted, and over what period?',
      // Dates have their own sign. Names such as COVID-19 and B12 are not amounts.
      ignore: new RegExp(`${DATE.source}|\\b[a-z]+-?\\d+\\b`, 'gi'),
      patterns: [
        // The whole amount, such as "$5", "40%" and "2 million", so that all of it can be marked.
        /[$€£¥]?\d+(?:[.,:]\d+)*(?: ?%| (?:percent|hundred|thousand|million|billion|trillion)\b)?/i,
        /\b(?:half|double[sd]?|triple[sd]?|twice|dozens|hundreds|thousands|millions|billions|percent)\b/i,
        /\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b(?![ -](?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)\b)/i,
        // "One third" is an amount; an article plus ordinal needs a fraction context.
        /\bone[ -](?:third|quarter|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\b(?!-)/i,
        /\ba[ -](?:third|quarter|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\b(?=\s+(?:of|hundred|thousand|million|billion)\b|\s*(?:[.,;:!?)]|$))/i
      ]
    },
    {
      id: 'vague-source', label: 'Unnamed source', weight: 3,
      ask: 'Which study or expert is this? Can you find the original?',
      patterns: [
        /\b(?:stud(?:y|ies)|research(?:ers)?|scientists?|experts?|doctors?|reports?|insiders?)\b[^.,;]{0,20}\b(?:sa(?:y|ys|id)|show(?:s|ed|n)?|pro(?:ve|ves|ved|ven)|f(?:ind|inds|ound)|confirm(?:s|ed)?|claim(?:s|ed)?|warn(?:s|ed)?|suggest(?:s|ed)?|reveal(?:s|ed)?|agree[sd]?|discover(?:s|ed)?)\b/i,
        // Require an adjacent verb and leave "have some say" (a degree of influence) alone.
        /\b(?:critics|many|(?<!\b(?:has|have|had)\s+)some)\s+(?:say|said|believed?)\b/i,
        // Rivers have sources and officials do many things, so these need a verb of speaking right after them,
        // or after a few words such as "close to the company".
        /\b(?:(?<!\bopen[ -])sources?|officials?)(?: (?:close to|familiar with|inside|within|in|at|from)(?: [\w'’-]+){1,5}?)?(?: (?:have|has|had|also|now|later))? (?:sa(?:y|ys|id)|t(?:ell|ells|old)|report(?:s|ed)?|claim(?:s|ed)?|confirm(?:s|ed)?|warn(?:s|ed)?|suggest(?:s|ed)?|reveal(?:s|ed)?)\b/i,
        /\baccording to (?:\w+ )?(?:experts|sources|officials|studies|scientists|research|reports|doctors)\b/i,
        /\b(?:scientifically proven|reportedly|allegedly|it is said|people are saying|I heard)\b/i
      ]
    },
    {
      id: 'cause', label: 'Cause and effect', weight: 2,
      ask: 'Does the source show that one thing causes the other, or only that they happen together?',
      patterns: [
        /\b(?:caus(?:es?|ed|ing)|leads? to|led to|results? in|resulted in|makes? (?:you|people|us|them)|prevent(?:s|ed)?|cure[sd]?|improve[sd]?|boost(?:s|ed)?|reduce[sd]?|increases|raises|lowers|triggers|kills|due to|because of|thanks to)\b/i,
        // "Kill" and "trigger" are also nouns ("pulled the trigger"), so they need a plural before them and
        // an object after them.
        /\b(?!(?:this|always|perhaps|besides|sometimes|towards|across|unless|whereas)\b)[a-z]{3,}s (?:(?:often|also|still|sometimes) )?(?:kill|trigger)\b(?= (?!(?:is|was|were|are|has|had|will|can|of|in|on|at|by|for|from|and|or|switch(?:es)?|warnings?|points?|fingers?|words?|time)\b)\w)/i,
        // Require a form of "be" so "the page linked to the report" stays unflagged.
        /\b(?:is|are|was|were|be|been)\s+(?:(?:strongly|closely|often|directly)\s+)?(?:(?:linked|tied)\s+to|associated\s+with)\b/i
      ]
    },
    {
      id: 'date', label: 'Date', weight: 2,
      ask: 'Is the date right? Has it been updated, delayed or cancelled since?',
      patterns: [new RegExp(DATE.source, 'i')]
    },
    {
      id: 'absolute', label: 'Absolute wording', weight: 2,
      ask: 'Are there exceptions? Does the source really cover every case?',
      patterns: [
        new RegExp(`${NOT_NEGATED}(?<!\\b(?:after|at|over) )\\ball\\b(?! (?:right|over)\\b)`, 'i'),
        new RegExp(`${NOT_NEGATED}\\b(?:every|everyone|everybody|everything)\\b`, 'i'),
        /\b(?:always|never|nobody|no one|completely|totally|entirely|guaranteed?|the only|zero risk|risk-free|impossible)\b/i,
        /\b100 ?(?:%|percent)/i
      ]
    },
    {
      id: 'common-knowledge', label: 'Assumed agreement', weight: 1,
      ask: 'What evidence supports this claim besides people agreeing with it?',
      patterns: [
        /\bit(?: is|'s) (?:common knowledge|no secret)\b/i,
        /\bas we all know\b/i,
        /(?<!\bnot )\b(?:everyone|everybody) knows\b/i
      ]
    },
    {
      id: 'comparison', label: 'Ranking or comparison', weight: 2,
      ask: 'Compared with what? Is it the same measure over the same period?',
      patterns: [
        /\b(?:best|worst|biggest|largest|smallest|highest|lowest|fastest|slowest|safest|deadliest|greatest|richest|poorest|tallest|longest|strongest|cheapest)\b/i,
        /(?<!\bat )\b(?:most|least) (?!people\b|of\b|\d)[a-z]+/i,
        /\b(?:first ever|for the first time|record (?:high|low)|number one|no\. ?1)\b/i,
        /\b(?:more|less|fewer) (?!than \d)[^.,;]{0,30}\bthan\b|\b[a-z]{2,}er than\b/i
      ]
    },
    {
      id: 'recency', label: 'Vague timing', weight: 1,
      ask: 'When was this, exactly? Could it be old news?',
      patterns: [
        /\b(?:latest|recent(?:ly)?|just (?:announced|released|confirmed|banned|approved)|today|yesterday|tonight|coming soon|(?:this|last|next) (?:week|month|year)|this (?:morning|afternoon|evening)|(?:minutes?|hours?|days?|weeks?|months?|years?) ago|last night|new (?:study|studies|research|report|evidence|law|laws|rules?))\b/i,
        /\bbreaking(?=\s+news\b|\s*[:–—]|\s+-\s)/i,
        // A date after the weekday anchors it. Plural days and times describe a regular schedule.
        new RegExp(`\\b(?:on|last|this|next) (?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\\b` +
          `(?! (?:mornings|afternoons|evenings|nights)\\b|,? (?:${DATE.source}))`, 'i')
      ]
    },
    {
      id: 'sensational', label: 'Sensational wording', weight: 1,
      ask: 'What facts and sources support this claim apart from the dramatic wording?',
      patterns: [/\b(?:you (?:won't|will not) believe|the shocking truth|doctors hate this|this one trick|shocking (?:footage|video|new proof)|you need to see this)\b/i]
    },
    {
      id: 'pressure', label: 'Pressure to share', weight: 0,
      ask: 'This pushes you to pass it on. Check it first.',
      patterns: [/\b(?:share (?:this|it|now|before|widely)|forward this|pass (?:it|this) on|spread the word|repost|retweet|before (?:it gets|it's|it is|they) (?:deleted?|removed?|taken down|take it down)|(?:don't|do not) want you to (?:know|see)|media (?:won't|will not) (?:tell|show|report))\b/i]
    }
  ];

  // A sentence with one of these, and none of the signs in HARD_SIGNS, is treated as an opinion.
  const OPINION = /\b(?:I (?:think|feel|believe|like|love|hate|prefer|hope|wish)|in my (?:opinion|view)|should|beautiful|delicious|awesome|boring|ugly)\b/i;
  const HARD_SIGNS = ['number', 'vague-source', 'cause', 'date'];

  const NAVIGATION = /^(?:read more (?:at|on) |follow us (?:for|on) |click here to |share (?:on|via) (?:facebook|twitter|x|linkedin|whatsapp|reddit|pinterest|telegram|email)\b|sign up for (?:our |the )?(?:newsletter|updates|emails)\b|all rights reserved\b)/i;

  // Lines around an article that name who made it, or when. The whole line must look like one,
  // so "By 2030 the city will ban cars" and "Published December 30, 2026, the report was wrong" stay claims.
  const NAME = String.raw`\p{Lu}[\p{L}\p{M}'’.-]*(?: (?:(?:de|da|del|di|la|van|von|der|den|bin|al) )*\p{Lu}[\p{L}\p{M}'’.-]*){0,3}`;
  const NAMES = String.raw`${NAME}(?:(?:, | and | & |, and )${NAME}){0,5}`;
  const DAY = String.raw`(?:${MONTH} \d{1,2},? \d{4}|\d{1,2} ${MONTH} \d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}[\/.]\d{1,2}[\/.]\d{2,4})`;
  // A plain "Photo:" or "Video:" can also start a headline, so it needs one of these at the end.
  const AGENCY = String.raw`(?:AP|AFP|EPA|UPI|PA(?: Media)?|(?:The )?Associated Press|Reuters|Bloomberg|Xinhua|NASA|Getty(?: Images)?|Shutterstock|iStock|Alamy|Unsplash|Pexels|Pixabay|Flickr|Wikimedia Commons)`;
  const CREDITS = [
    new RegExp(String.raw`^(?:By|BY) (?!\p{L}+ing\b|(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b|${MONTH}(?: |$))${NAMES}(?:,? (?:[\p{L}-]+ ){0,3}(?:[Ww]riter|[Rr]eporter|[Ee]ditor|[Cc]orrespondent|[Cc]olumnist|[Cc]ontributor|[Jj]ournalist))?(?: ?[|•·] ?.*)?$`, 'u'),
    new RegExp(String.raw`^(?:Photo(?:graph|s)?|Image|Picture|Illustration|Video)(?: [Cc]redits?| [Bb]y| [Cc]ourtesy(?: of)?): ?${NAME}(?:(?: ?[\/|,&] ?| and | via )${NAME}){0,5}$`, 'u'),
    new RegExp(String.raw`^(?:Photo(?:graph|s)?|Image|Picture|Illustration|Video): ?(?:${NAME}(?: ?[\/|] ?| via )){0,3}${AGENCY}$`, 'u'),
    new RegExp(String.raw`^(?:(?:First |Last )?(?:Published|Updated|Posted)|(?:First|Last) (?:published|updated|posted))(?: on|:)? ${DAY}(?:,?(?: at)? \d{1,2}:\d{2}.{0,12})?$`, 'u')
  ];

  const api = { RULES, OPINION, HARD_SIGNS, NAVIGATION, CREDITS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ClaimLensRules = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
