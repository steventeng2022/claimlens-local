// ClaimLens analysis. Runs in the browser, makes no network requests and never decides
// whether a claim is true: a claim's status comes only from the sources the reader adds.
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const { RULES, OPINION, HARD_SIGNS, NAVIGATION_PROMPT } = isNode ? require('./rules.js') : root.ClaimLensRules;

  const MAX_CLAIMS = 8;
  const MIN_WORDS = 3;
  const MAX_KEYWORDS = 4;

  // Words that say little about the topic, so they make poor search terms.
  const STOPWORDS = new Set(('a an the and or but nor so if then than that this these those there here it its he she they them their his her our your my we you i me us ' +
    'is are was were be been being am do does did done has have had having will would can could should shall may might must not no yes ' +
    'in on at to of for from by with without about into over under after before during since until between through as up down out off ' +
    'all every everyone everybody everything always never nobody none any some many most more less least few much very really just only also even still already ' +
    'new latest recent recently today yesterday breaking now soon week month year years day days time ' +
    'study studies research researchers scientist scientists expert experts doctor doctors report reports according source sources article post news ' +
    'say says said show shows showed shown prove proves proved proven find finds found confirm confirms confirmed claim claims claimed warn warns warned suggest suggests suggested reveal reveals revealed ' +
    'cause causes caused causing lead leads led result results make makes made making prevent prevents improve improves improved boost boosts boosted reduce reduces reduced increase increases increased raise raises lower lowers ' +
    'percent half double twice first best worst what when where which who whom whose why how because due thanks think believe feel heard people get gets got go goes went come comes came take takes took works dr mr mrs ms prof one two').split(' '));

  const SEARCH_SITES = [
    { name: 'Google Fact Check', url: q => `https://toolbox.google.com/factcheck/explorer/search/${q};hl=en` },
    { name: 'Snopes', url: q => `https://www.snopes.com/search/?q=${q}` },
    { name: 'Full Fact', url: q => `https://fullfact.org/search/?q=${q}` },
    { name: 'Google Scholar', url: q => `https://scholar.google.com/scholar?hl=en&q=${q}` },
    { name: 'Wikipedia', url: q => `https://en.wikipedia.org/w/index.php?search=${q}` }
  ];

  const RELATIONSHIPS = {
    supports: 'Supports the claim',
    contradicts: 'Contradicts the claim',
    context: 'Adds missing context',
    outdated: 'Shows it is out of date'
  };

  // A full stop after these does not end the sentence.
  const TITLE = /\b(?:Dr|Mr|Mrs|Ms|Prof|St|vs|Gen|Sen|Rep|Gov)\.$/;
  // After these, the sentence goes on only if the next word starts in lower case or is a number.
  const ABBREVIATION = /(?:\b(?:[A-Za-z]\.){2,}|\b(?:etc|approx|est|Inc|Ltd|Co|Corp|No|Jan|Feb|Mar|Apr|Aug|Sept?|Oct|Nov|Dec)\.)$/;
  // Keep initials at the start or after a name with the capitalized word that follows.
  const NAME_INITIAL = /(?:^|(?:\p{Lu}[\p{L}'’-]+|\p{Lu}\.)\s)\p{Lu}\.$/u;

  // These labels end in a letter that looks like a name initial.
  const LETTER_LABEL = /\b(?:vitamin|hepatitis|influenza|flu|strep|world war|type|group|grade|class|plan|team|phase|stage|part|section|appendix)\s+[A-Z]\.$/i;

  function splitSentences(text) {
    const sentences = [];
    for (const line of text.split(/\r?\n/)) {
      let current = '';
      // A sentence ends at . ! ? or … followed by a space, so 3.5 and example.com stay whole.
      for (const piece of line.split(/(?<=[.!?…]["”’')\]]*)\s+/)) {
        const carriesOn = TITLE.test(current) ||
          (/…["”’')\]]*$/.test(current) && /^\p{Ll}/u.test(piece)) ||
          (ABBREVIATION.test(current) && /^[a-z\d]/.test(piece)) ||
          (NAME_INITIAL.test(current) && !LETTER_LABEL.test(current) && /^\p{Lu}/u.test(piece));
        if (current && !carriesOn) { sentences.push(current); current = ''; }
        current = current ? `${current} ${piece}` : piece;
      }
      sentences.push(current);
    }
    return sentences.map(sentence => sentence.trim()).filter(Boolean);
  }

  function cleanClaim(sentence) {
    const text = sentence.replace(/^[\s"“‘'(\[•*-]+/, '').replace(/[\s"”’')\]]+$/, '');
    return ABBREVIATION.test(text) ? text : text.replace(/[.…]+$/, '');
  }

  function findFlags(text) {
    const plain = text.replace(/[‘’]/g, "'");
    return RULES.filter(rule => {
      const target = rule.ignore ? plain.replace(rule.ignore, ' ') : plain;
      return rule.patterns.some(pattern => pattern.test(target));
    }).map(rule => rule.id);
  }

  function isOpinion(text, flags) {
    return OPINION.test(text) && !flags.some(id => HARD_SIGNS.includes(id));
  }

  function wordsIn(text) {
    return text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || [];
  }

  function keywords(text) {
    const words = wordsIn(text);
    const topic = new Map();
    for (const [i, word] of words.entries()) {
      const key = word.toLowerCase();
      if (key.length < 2 || /^\d+$/.test(key) || /['’]/.test(key) || STOPWORDS.has(key) || topic.has(key)) continue;
      // Keep "New" only with a capitalized search word and room for both.
      if (words[i - 1] === 'New' && /^\p{Lu}/u.test(word) && topic.size + 1 < MAX_KEYWORDS) {
        topic.set('new', 'New');
      }
      topic.set(key, word);
      if (topic.size === MAX_KEYWORDS) break;
    }
    return topic.size ? [...topic.values()].join(' ') : words.slice(0, 6).join(' ');
  }

  function extractClaims(text) {
    const seen = new Set();
    const candidates = splitSentences(text)
      .filter(sentence => !/\?["”’')\]]*$/.test(sentence))
      .map(cleanClaim)
      .filter(sentence => !NAVIGATION_PROMPT.test(sentence))
      .filter(sentence => wordsIn(sentence).length >= MIN_WORDS && !seen.has(sentence) && seen.add(sentence))
      .map((sentence, order) => {
        const flags = findFlags(sentence);
        const weight = RULES.filter(rule => flags.includes(rule.id)).reduce((sum, rule) => sum + rule.weight, 0);
        return { order, weight, text: sentence, flags, opinion: isOpinion(sentence, flags), query: keywords(sentence), evidence: [] };
      });
    // "Share this now!" is pressure, not a claim. Report it, but don't ask for evidence.
    const pressure = candidates.some(claim => claim.flags.includes('pressure'));
    const checkable = candidates.filter(claim => claim.flags.join() !== 'pressure');
    const kept = [...checkable]
      .sort((a, b) => b.weight - a.weight || a.order - b.order)
      .slice(0, MAX_CLAIMS)
      .sort((a, b) => a.order - b.order)
      .map(({ order, weight, ...claim }) => claim);
    return { claims: kept, skipped: checkable.length - kept.length, pressure };
  }

  function claimStatus(claim) {
    if (claim.opinion) return { status: 'OPINION', label: 'Opinion' };
    const found = new Set(claim.evidence.map(item => item.relationship));
    if (!found.size) return { status: 'UNVERIFIED', label: 'No evidence yet' };
    if (found.has('supports') && found.has('contradicts')) return { status: 'MISLEADING', label: 'Sources disagree' };
    if (found.has('contradicts')) return { status: 'CONTRADICTED', label: 'Contradicted' };
    if (found.has('context')) return { status: 'MISLEADING', label: 'Missing context' };
    if (found.has('supports')) return { status: 'SUPPORTED', label: 'Supported' };
    return { status: 'OUTDATED', label: 'Out of date' };
  }

  function searchLinks(query) {
    const q = encodeURIComponent(query.trim());
    return SEARCH_SITES.map(site => ({ name: site.name, url: site.url(q) }));
  }

  // Returns a normalized http(s) address, or '' if the text is not one.
  function webAddress(value) {
    try {
      const url = new URL(value.trim());
      return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
    } catch { return ''; }
  }

  function toMarkdown(report) {
    const lines = ['# ClaimLens report', ''];
    if (report.isDemo) lines.push('This is an example. The sources are made up to show how a report works.', '');
    if (report.sourceUrl) lines.push(`Original post: ${report.sourceUrl}`, '');
    report.claims.forEach((claim, index) => {
      lines.push(`## ${index + 1}. ${claim.text}`, '', `Status: ${claimStatus(claim).label}`, '');
      for (const item of claim.evidence) {
        lines.push(`- [${RELATIONSHIPS[item.relationship]}] ${item.title}${item.url ? ` ${item.url}` : ''}`);
        if (item.excerpt) lines.push(`  ${item.excerpt}`);
      }
      if (claim.evidence.length) lines.push('');
    });
    lines.push('Each status comes from the sources the reader added. It is not a verdict.');
    return lines.join('\n');
  }

  const api = { extractClaims, splitSentences, findFlags, keywords, claimStatus, searchLinks, webAddress, toMarkdown, RULES, RELATIONSHIPS, MAX_CLAIMS };
  if (isNode) module.exports = api;
  else root.ClaimLensEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
