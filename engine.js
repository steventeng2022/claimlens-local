// ClaimLens analysis. Runs in the browser, makes no network requests and never decides
// whether a claim is true: a claim's status comes only from the sources the reader adds.
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const { RULES, OPINION, HARD_SIGNS, NAVIGATION } = isNode ? require('./rules.js') : root.ClaimLensRules;

  const MAX_CLAIMS = 8;
  // Sentences kept for the reader to add. More than this could fill the browser's storage.
  const MAX_MORE = 100;
  // The longest report that fits in a link, in characters.
  const MAX_LINK_DATA = 30000;
  // The largest backup file that is read, in bytes. A browser keeps about half of this per site.
  const MAX_BACKUP = 10000000;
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
  // After a time such as "5 p.m.", a weekday or a date belongs to the same sentence.
  const CLOCK = /\b[ap]\.m\.$/i;
  const DAY = /^(?:(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)days?\b|(?:January|February|March|April|May|June|July|August|September|October|November|December) \d|(?:Jan|Feb|Mar|Apr|Aug|Sept?|Oct|Nov|Dec)\.$)/;
  // Keep initials at the start or after a name with the capitalized word that follows.
  const NAME_INITIAL = /(?:^|(?:\p{Lu}[\p{L}'’-]+|\p{Lu}\.)\s)\p{Lu}\.$/u;

  // These labels end in a letter that looks like a name initial.
  const LETTER_LABEL = /\b(?:vitamin|hepatitis|influenza|flu|strep|world war|type|group|grade|class|plan|team|phase|stage|part|section|appendix)\s+[A-Z]\.$/i;

  // Keep the engine usable in browsers that don't support Unicode sets.
  let emojiRun, emoji;
  try {
    emoji = new RegExp(String.raw`\p{RGI_Emoji}`, 'gv');
    emojiRun = new RegExp(String.raw`(?:${emoji.source}\uFE0F?[\p{Zs}\t]*)+`, 'gv');
  } catch { /* Fall back to punctuation and line breaks. */ }

  // Flags and hearts often precede a name. Check the first character of each whole emoji.
  const FLAG_OR_HEART = /^[\p{Regional_Indicator}🏳🏴🏁🚩🎌❤♥❣💕💞💓💗💖💘💝💟💔🩷🧡💛💚💙🩵💜🤎🖤🩶🤍]/u;

  function splitSentences(text) {
    const sentences = [];
    if (emojiRun) {
      text = text.replace(emojiRun, (run, start) => {
        if (!/^\p{Lu}/u.test(text.slice(start + run.length))) return run;
        return run.match(emoji).every(symbol => FLAG_OR_HEART.test(symbol)) ? run : '\n';
      });
    }
    for (const line of text.split(/\r\n|[\r\n\u2028\u2029]/)) {
      let current = '';
      // A sentence ends at . ! ? or … followed by a space, so 3.5 and example.com stay whole.
      for (const piece of line.split(/(?<=[.!?…]["”’')\]]*)\s+/)) {
        const carriesOn = TITLE.test(current) ||
          (/…["”’')\]]*$/.test(current) && /^\p{Ll}/u.test(piece)) ||
          (ABBREVIATION.test(current) && /^[a-z\d]/.test(piece)) ||
          (CLOCK.test(current) && DAY.test(piece)) ||
          (NAME_INITIAL.test(current) && !LETTER_LABEL.test(current) && /^\p{Lu}/u.test(piece));
        if (current && !carriesOn) { sentences.push(current); current = ''; }
        current = current ? `${current} ${piece}` : piece;
      }
      sentences.push(current);
    }
    return sentences.map(sentence => sentence.trim()).filter(Boolean);
  }

  // A web link without the punctuation after it. Brackets inside the link belong to it.
  // Each character can match in only one way, or a link with many brackets would hang the page.
  const WEB_LINK = String.raw`\b(?:https?:\/\/|www\.)(?:\([^\s()]*\)|\((?![^\s()]*\))|[^\s(])*?(?=[)\]"”’'.,;:!?…]*(?:\s|$))`;
  // A link goes together with the brackets around it and the space or comma before it.
  const LINK = new RegExp(String.raw`[\s,]{0,3}(?:\(${WEB_LINK}\)|\[${WEB_LINK}\]|${WEB_LINK})`, 'gi');
  // An @name or a hashtag. "#1" is a number, not a hashtag.
  const TAG = String.raw`(?:@[\p{L}\p{N}_]+(?:[.@-][\p{L}\p{N}_]+)*|#(?=[\p{N}_]*\p{L})[\p{L}\p{N}_]+)`;
  // Opening quotes, brackets and bullets, together with any tags among them.
  const LEADING = new RegExp(String.raw`^(?:[\s"“‘'(\[•*-]|${TAG}[,:]?(?=\s|$))+`, 'u');
  const TRAILING_TAGS = new RegExp(String.raw`(?:[\s,;:–—-]{1,5}${TAG})+(?=[.!?…"”’']*$)`, 'u');
  const INNER_HASHTAG = /(^|[\s"“‘'(\[])#(?=[\p{N}_]*\p{L})/gu;

  // The quote marks in the text that have no partner: those closed but not opened, and those opened but not closed.
  // A straight mark opens after a space and closes before one. An apostrophe, as in "workers' pay", is not a quote mark.
  function unpairedQuotes(text) {
    const open = [];
    const closed = [];
    for (const { 0: mark, index } of text.matchAll(/["“”'‘’]/g)) {
      const before = text[index - 1] || ' ';
      const after = text[index + 1] || ' ';
      const single = /['‘’]/.test(mark);
      const kind = single ? "'" : '"';
      if (/[“‘]/.test(mark) || (/["']/.test(mark) && /[\s(\[—–-]/.test(before) && /\S/.test(after))) {
        if (!(single && /\d/.test(after))) open.push(kind);
      } else if (/[^\p{L}\p{N}]/u.test(after) && !(single && /s/i.test(before))) {
        const at = open.lastIndexOf(kind);
        if (at < 0) closed.push(kind); else open.splice(at);
      }
    }
    return { open, closed };
  }

  function cleanClaim(sentence) {
    const linkless = sentence.replace(LINK, '');
    const start = linkless.replace(LEADING, '');
    const main = start.replace(TRAILING_TAGS, '');
    const inside = main.replace(/(?:[\s"”’')\]]+|["”’']+[.…]+)$/, '');
    const words = inside.replace(INNER_HASHTAG, '$1');
    const text = ABBREVIATION.test(words) ? words : words.replace(/[.…]+$/, '');
    // Keep an outer quote mark when its partner is still in the text.
    const { open, closed } = unpairedQuotes(inside);
    const keep = (marks, partners) => [...marks].filter(mark => partners.includes(/['‘’]/.test(mark) ? "'" : '"')).join('');
    const opening = linkless.slice(0, linkless.length - start.length).match(/["“‘']*$/)[0];
    const closing = main.slice(inside.length).match(/^["”’']*/)[0];
    return keep(opening, closed) + text + keep(closing, open);
  }

  const SEARCHES = new Map(RULES.map(rule => [rule, rule.patterns.map(pattern => new RegExp(pattern.source, pattern.flags + 'g'))]));

  // Each part of the text that caused a warning sign: [{ id, start, end }], in the order of the text.
  // Matches of the same sign that overlap or touch become one.
  function findMatches(text) {
    const plain = text.replace(/[‘’]/g, "'");
    const found = [];
    for (const [rule, patterns] of SEARCHES) {
      // Ignored text becomes one space, so remember where each part of the rest came from.
      const parts = [];
      let target = '';
      let from = 0;
      const keep = to => { parts.push({ at: target.length, from }); target += plain.slice(from, to); };
      for (const skipped of rule.ignore ? plain.matchAll(rule.ignore) : []) {
        keep(skipped.index);
        target += ' ';
        from = skipped.index + skipped[0].length;
      }
      keep(plain.length);
      const original = index => {
        const part = parts.findLast(item => item.at <= index);
        return part.from + index - part.at;
      };

      const matches = patterns.flatMap(pattern => [...target.matchAll(pattern)])
        .map(match => ({ id: rule.id, start: original(match.index), end: original(match.index + match[0].length - 1) + 1 }))
        .sort((a, b) => a.start - b.start);
      for (const match of matches) {
        const last = found.at(-1);
        if (last?.id === rule.id && match.start <= last.end) last.end = Math.max(last.end, match.end);
        else found.push(match);
      }
    }
    return found.sort((a, b) => a.start - b.start || a.end - b.end);
  }

  function findFlags(text) {
    const found = new Set(findMatches(text).map(match => match.id));
    return RULES.map(rule => rule.id).filter(id => found.has(id));
  }

  function isOpinion(text, flags) {
    return OPINION.test(text) && !flags.some(id => HARD_SIGNS.includes(id));
  }

  // Dotted abbreviations such as "U.S." stay one word, so they can be search words.
  // The lookbehind keeps the tail of a longer word, such as "example.com", out of it,
  // and the lookahead stops the abbreviation eating the first letter of a longer
  // component, as in "I.B.Market" or "a.bread".
  function wordsIn(text) {
    return text.match(/(?<![\p{L}\p{N}])\p{L}(?:\.\p{L})+\.?(?![\p{L}\p{N}]|\.[\p{L}\p{N}]{2,})|[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || [];
  }

  // Dotted abbreviations that say nothing about the topic.
  const NOT_SEARCH_WORDS = new Set(['a.m', 'p.m', 'e.g', 'i.e']);

  function keywords(text) {
    const words = wordsIn(text);
    const topic = new Map();
    for (const [i, word] of words.entries()) {
      const key = word.toLowerCase();
      if (key.length < 2 || /^\d+$/.test(key) || /['’]/.test(key) || STOPWORDS.has(key) || NOT_SEARCH_WORDS.has(key.replace(/\.$/, '')) || topic.has(key)) continue;
      // Keep "New" only with a capitalized search word and room for both.
      if (words[i - 1] === 'New' && /^\p{Lu}/u.test(word) && topic.size + 1 < MAX_KEYWORDS) {
        topic.set('new', 'New');
      }
      topic.set(key, word);
      if (topic.size === MAX_KEYWORDS) break;
    }
    return topic.size ? [...topic.values()].join(' ') : words.slice(0, 6).join(' ');
  }

  const toSet = words => new Set(words.split(' '));

  // Common English words that few other languages use.
  const ENGLISH = toSet('the and of to with that this it are be been have has you they we his her their our will would can could should not but if from by or what when who how why your about after more than because says said');

  // A few very common words of other languages, one line each. Words that are also English, such as "die" and "son", are left out.
  const NOT_ENGLISH = toSet([
    'el los las del una que por para como pero está fue y', // Spanish
    'os da dos uma não ao pelo foi são também', // Portuguese
    'le les des une et est dans qui sur avec pas', // French
    'il gli di che della sono più è', // Italian
    'der das dem ein eine und ist sind nicht mit auf von wird', // German
    'het een en zijn niet voor op ook heeft', // Dutch
    'och att det som är av inte ikke og er', // Swedish, Danish and Norwegian
    'yang dan di dengan untuk ini itu tidak akan', // Indonesian and Malay
    've bir bu için ile çok daha', // Turkish
    'na nie się że jest są jak', // Polish
    'la de un se' // Several
  ].join(' '));
  // English words that keep their accents.
  const ACCENTED_ENGLISH = toSet('café cafés résumé résumés naïve fiancé fiancée cliché clichés décor façade jalapeño jalapeños déjà à');

  // Small words inside a name, such as "Banco de la Nación" and "Ludwig van der Berg".
  const NAME_PARTICLES = /(?<=\p{Lu}[\p{L}'’-]{0,30})(?:\s(?:de|del|della|di|da|do|dos|das|du|des|la|las|los|el|le|van|von|der|den|y|e|et|und|en)){1,3}(?=\s\p{Lu})/gu;
  // From this many words on, English text has at least a few of the common words.
  const LONG_TEXT = 20;

  // Returns 'other-script' or 'other-language' when the text does not look like English, or '' when it does.
  // Short texts give few clues, so when in doubt the answer is ''.
  function notEnglish(text) {
    // Some posts use bold or italic look-alike letters. NFKC turns them back into plain ones.
    const plain = text.normalize('NFKC').replace(LINK, ' ').replace(new RegExp(TAG, 'gu'), ' ');
    const count = pattern => (plain.match(pattern) || []).length;
    const latin = count(/\p{Script=Latin}/gu);
    // One of these characters says about as much as three letters.
    const dense = count(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu);
    if (count(/\p{L}/gu) - latin + dense * 2 > latin) return 'other-script';

    const all = wordsIn(plain).filter(word => /\p{L}/u.test(word));
    const english = all.filter(word => ENGLISH.has(word.toLowerCase().replace(/['’].*$/, ''))).length;
    const other = wordsIn(plain.replace(NAME_PARTICLES, ' ')).filter((word, i, words) => {
      // A capital can start a name, such as "Los Angeles" or "El Niño", or be an abbreviation, such as "UN".
      if (/^\p{Lu}/u.test(word) && (/^\p{Lu}{2}/u.test(word) || !/^\p{Ll}/u.test(words[i + 1] || ''))) return false;
      const key = word.toLowerCase();
      return NOT_ENGLISH.has(key) || (word === key && /[^\p{ASCII}’]/u.test(word) && !ACCENTED_ENGLISH.has(key));
    }).length;
    // A post that is half English is not flagged, so the other words must clearly win.
    const looksOther = other >= 2 && other > english * 2;
    const lacksEnglish = all.length >= LONG_TEXT && english < all.length * 0.03;
    return looksOther || lacksEnglish ? 'other-language' : '';
  }

  // A few rhetorical question openers introduce a statement. For an omitted
  // "that", look for a likely finite verb after a subject; a noun phrase such
  // as "the mayor of this town" is not enough evidence of a claim.
  const QUESTION_OPENER = /^(?:did you know|can you believe)\s+(?:(that)\s+)?/i;
  const QUESTION_WORD = /^(?:who|whom|whose|what|where|when|why|how|whether|if)\b/i;
  const LIKELY_PREDICATE = /\s(?:is|are|was|were|has|have|had|will|would|can|could|does|do|did|cures?|skips?|causes?|prevents?|kills?|triggers?|boosts?|improves?|reduces?|makes?(?!\s+of\b)|[a-z]{3,}ed)\b/i;

  function claimFromSentence(sentence) {
    const cleaned = cleanClaim(sentence);
    if (!/\?["”’')\]]*$/.test(sentence)) return cleaned;
    const opener = cleaned.match(QUESTION_OPENER);
    if (!opener) return '';
    const embedded = cleaned.slice(opener[0].length).replace(/\?$/, '').trim();
    if (QUESTION_WORD.test(embedded) || (!opener[1] && !LIKELY_PREDICATE.test(embedded))) return '';
    return embedded.replace(/^\p{Ll}/u, letter => letter.toUpperCase());
  }

  function newClaim(text) {
    const flags = findFlags(text);
    return { text, flags, opinion: isOpinion(text, flags), query: keywords(text), evidence: [] };
  }

  function extractClaims(text) {
    const seen = new Set();
    const candidates = splitSentences(text)
      .map(claimFromSentence)
      .filter(sentence => !NAVIGATION.test(sentence))
      .filter(sentence => {
        if (wordsIn(sentence).length < MIN_WORDS) return false;
        const key = sentence.replace(/[.!…]+$/, '').toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((sentence, order) => {
        const claim = newClaim(sentence);
        const weight = RULES.filter(rule => claim.flags.includes(rule.id)).reduce((sum, rule) => sum + rule.weight, 0);
        return { order, weight, ...claim };
      });
    // "Share this now!" is pressure, not a claim. Report it, but don't ask for evidence.
    const pressure = candidates.some(claim => claim.flags.includes('pressure'));
    const checkable = candidates.filter(claim => claim.flags.join() !== 'pressure');
    const chosen = new Set([...checkable].sort((a, b) => b.weight - a.weight || a.order - b.order).slice(0, MAX_CLAIMS));
    const kept = checkable.filter(claim => chosen.has(claim)).map(({ order, weight, ...claim }) => claim);
    const more = checkable.filter(claim => !chosen.has(claim)).slice(0, MAX_MORE).map(claim => claim.text);
    return { claims: kept, skipped: checkable.length - kept.length, more, pressure };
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
    if (report.shared) lines.push("This is someone else's report, opened from a link. Check the claims and sources yourself.", '');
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

  // Packs what the report page shows into text for a link. Returns '' if it is too long.
  function toLinkData(report) {
    const data = {
      v: 1, date: report.date, sourceUrl: report.sourceUrl, isDemo: report.isDemo, notEnglish: report.notEnglish, pressure: report.pressure, skipped: report.skipped,
      claims: report.claims.map(({ text, opinion, query, evidence }) => ({ text, opinion, query, evidence }))
    };
    const bytes = new TextEncoder().encode(JSON.stringify(data));
    if (bytes.length > MAX_LINK_DATA) return '';
    const packed = btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join('')).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    return packed.length > MAX_LINK_DATA ? '' : packed;
  }

  function readJSON(bytes) {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  }

  function line(value = '') {
    if (typeof value !== 'string') throw new TypeError('Text expected');
    return value.replace(/\s+/g, ' ').trim();
  }

  function required(value) {
    if (!line(value)) throw new TypeError('Text missing');
    return line(value);
  }

  // Checks a report from a link or a file. Anyone can write one, so nothing in it is trusted.
  // Throws if a field has the wrong type.
  function checkReport(data) {
    return {
      date: new Date(line(data.date)).toISOString(), sourceUrl: webAddress(line(data.sourceUrl)),
      isDemo: data.isDemo === true, notEnglish: data.notEnglish === true, pressure: data.pressure === true,
      skipped: Number.isSafeInteger(data.skipped) && data.skipped > 0 ? data.skipped : 0,
      claims: data.claims.map(claim => {
        const text = required(claim.text);
        return {
          text, flags: findFlags(text), opinion: claim.opinion === true, query: line(claim.query),
          evidence: claim.evidence.map(item => {
            if (!Object.hasOwn(RELATIONSHIPS, item.relationship)) throw new TypeError('Unknown relationship');
            return { title: required(item.title), url: webAddress(line(item.url)), relationship: item.relationship, excerpt: line(item.excerpt) };
          })
        };
      })
    };
  }

  // Reads a report from a link. Returns null if it is damaged, too long or not a report.
  function fromLinkData(packed) {
    try {
      if (packed.length > MAX_LINK_DATA) return null;
      const data = readJSON(Uint8Array.from(atob(packed.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0)));
      if (data.v !== 1 || !data.claims.length) return null;
      const report = checkReport(data);
      return { title: report.claims[0].text.slice(0, 80), ...report };
    } catch { return null; }
  }

  // A saved report has more than a link: an id, a title, whose report it is, the signs from the day it was made,
  // and the sentences that were left out.
  function checkSavedReport(data) {
    const report = checkReport(data);
    if (!/^[\w-]{1,64}$/.test(required(data.id))) throw new TypeError('Unknown kind of id');
    report.claims.forEach((claim, i) => {
      const flags = new Set(data.claims[i].flags);
      claim.flags = [...flags].filter(flag => RULES.some(rule => rule.id === flag));
    });
    const saved = { id: data.id, title: line(data.title), ...(data.shared === true && { shared: true }), ...report };
    if (data.more !== undefined) {
      if (data.more.length > MAX_MORE) throw new RangeError('Too many sentences');
      saved.more = data.more.map(required);
      // Adding a sentence takes one off this number, so it can't be lower than the list is long.
      saved.skipped = Math.max(saved.skipped, saved.more.length);
    }
    return saved;
  }

  function toBackup(reports) {
    return JSON.stringify({ app: 'ClaimLens', v: 1, reports }, null, 2);
  }

  // Reads the bytes of a backup file. Returns null if any part is damaged, so a file is never half restored.
  function fromBackup(bytes) {
    try {
      if (bytes.length > MAX_BACKUP) return null;
      const data = readJSON(bytes);
      return data.app === 'ClaimLens' && data.v === 1 ? data.reports.map(checkSavedReport) : null;
    } catch { return null; }
  }

  // Finds the reports of a backup that are not saved yet. A report that was changed after the backup is
  // a different one, so it gets a new id and both versions can stay.
  function reportsToAdd(saved, restored) {
    const contentOf = report => {
      try {
        const { id, ...content } = checkSavedReport(report);
        return JSON.stringify(content);
      } catch { return null; }
    };
    const ids = new Set(saved.map(report => report.id));
    const known = new Set(saved.map(contentOf));
    let number = Date.now();
    const added = [];
    for (const report of restored) {
      const content = contentOf(report);
      if (known.has(content)) continue;
      let { id } = report;
      while (ids.has(id)) id = (number++).toString(36);
      ids.add(id);
      known.add(content);
      added.push({ ...report, id });
    }
    return added;
  }

  // ---------- Comparing a post with its source ----------

  const COMPARE_WORD = /\d[\d,]*(?:\.\d+)?%?|\p{L}[\p{L}\p{M}\p{N}]*(?:['’-][\p{L}\p{N}]+)*/gu;
  const CAREFUL = /\b(?:in (?:mice|rats|animals|a (?:lab|laboratory|dish))|(?:more|further) (?:research|studies) (?:is|are) needed|up to|perhaps|possibly|probably|likely|some|suggest(?:s|ed)?|appears? to|seems? to|preliminary|(?:early|limited|small) (?:study|studies|trial|trials|group|sample|results|research|evidence))\b|\b(?:may|might|could)\b(?! \d)/g;
  const SMALL_NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

  function compareWords(text) {
    return [...text.matchAll(COMPARE_WORD)].map(({ 0: word, index }) => ({
      start: index, end: index + word.length, key: word.toLowerCase().replaceAll('’', "'").replace(/,(?=\d)|,$/g, '')
    }));
  }

  // Normalize the spelling without rounding long IDs or precise percentages.
  function numberKey(digits) {
    const [whole, fraction = ''] = digits.replaceAll(',', '').split('.');
    const decimal = fraction.replace(/0+$/, '');
    return whole.replace(/^0+(?=\d)/, '') + (decimal ? '.' + decimal : '');
  }

  function numbersIn(text) {
    return [...text.matchAll(/(\d[\d,]*(?:\.\d+)?)(\s*%|\s+per ?cent\b)?/gi)].map(([, digits, percent]) =>
      ({ shown: digits.replace(/,$/, '') + (percent ? '%' : ''), key: numberKey(digits) + (percent ? '%' : '') }));
  }

  // A word that says "not", and the cases in which one of them doesn't.
  const NEGATION = /^(?:not|no|never|without|nobody|none|nothing|neither|nor|cannot|unable|fail(?:s|ed|ing)?|(?:do|does|did|is|are|was|were|has|have|had|could|would|should|must|need|ca|wo)n'?t)$/;
  const NOT_NEGATION = /^(?:not (?:only|just|merely) |no (?:doubt |wonder |[,\d]|$)|without (?:an? |any )?doubt |(?:fail(?:s|ed|ing)?|unable) (?!to ))/;
  // These words say little about what a sentence is about.
  const SMALL_WORDS = new Set(('a an the this these those there here it its he she they them their his her our your my we you i me us who which what when where how if then than as so too also just only even really ' +
    'is are was were be been being am do does did done doing has have had having will would can could should shall may might must to in on at of for from by with about into over under after before during any some ever yet at all').split(' '));

  // Lists the words of a sentence that carry its topic, and whether each one is negated: true, false, or null if that is unclear.
  function readNegations(sentence) {
    const tokens = [...sentence.matchAll(new RegExp(`${COMPARE_WORD.source}|[,;:()–—]`, 'gu'))]
      .map(({ 0: shown, index }) => ({ start: index, end: index + shown.length, word: shown.toLowerCase().replaceAll('’', "'").replace(/'(?:s|re|ve|ll|d|m)$/, '') }));
    const words = [];
    const cues = [];
    // What "no evidence that" says also counts for the words after "that".
    let around = false;
    let negated = false;
    tokens.forEach(({ start, end, word }, i) => {
      if (NEGATION.test(word) && !NOT_NEGATION.test(tokens.slice(i, i + 3).map(token => `${token.word} `).join(''))) {
        negated = !around;
        cues.push({ start, end, from: words.length });
      } else if (/^(?:[;:()–—]|but|however|although|though|because|while|whereas)$/.test(word)) around = negated = false;
      // In "does not cause cancer and lowers stress", only the reader can tell where the "not" ends.
      else if (word === ',' || word === 'and') { if (negated !== around) negated = null; }
      else if (word === 'that' || word === 'whether') around = negated ?? around;
      else if (word !== 'or' && !SMALL_WORDS.has(word)) {
        const stem = word.replace(/ies$/, 'y').replace(/(?<=.{3})(?:ing|ed|es|s|e)$/, '').replace(/(.)\1$/, '$1');
        words.push({ stem, negated });
      }
    });
    return { sentence, words, cues, stems: new Set(words.map(({ stem }) => stem)) };
  }

  // Whether something one sentence negates is there in the other sentence without the "not".
  function losesNegation(one, other) {
    return one.cues.some(({ from }, i) => {
      for (const { stem, negated } of one.words.slice(from, one.cues[i + 1]?.from)) {
        if (negated === null) return false;
        const same = other.words.filter(word => word.stem === stem);
        if (same.length) return same.every(word => word.negated === !negated);
      }
      return false;
    });
  }

  // Pairs each sentence that has a "not" with the closest one in the other text, and lists the pairs where a "not" was lost or added.
  function changedNegations(original, post) {
    const [before, after] = [original, post].map(text => splitSentences(text).map(readNegations));
    const closeness = (one, other) => {
      const shared = [...one.stems].filter(stem => other.stems.has(stem)).length;
      const score = 2 * shared / (one.stems.size + other.stems.size || 1);
      return score >= 0.5 || (shared >= 3 && shared / Math.min(one.stems.size, other.stems.size) >= 0.6) ? score : 0;
    };
    const closest = (one, others) => {
      const scores = others.map(other => closeness(one, other));
      const best = Math.max(0, ...scores);
      return best ? others.filter((_, i) => scores[i] === best) : [];
    };
    const pairs = [];
    const add = (one, others, pair) => {
      const close = one.cues.length ? closest(one, others) : [];
      if (!close.length || !close.every(other => losesNegation(one, other))) return;
      const [from, to] = pair(close[0]);
      if (!pairs.some(known => known.from === from && known.to === to)) pairs.push({ from, to });
    };
    before.forEach(sentence => add(sentence, after, other => [sentence, other]));
    after.forEach(sentence => add(sentence, before, other => [other, sentence]));
    const side = ({ sentence, cues }) => ({ text: sentence, negations: cues.map(({ start, end }) => ({ start, end })) });
    return pairs.map(({ from, to }) => ({ original: side(from), post: side(to) }));
  }

  // Describes how a post differs from its source: the words that are gone, new or moved, as places in the text,
  // numbers only in the post, careful words that are gone, sentences that lost or gained a "not", and new warning signs. It never says which one is right.
  function compareTexts(original, post) {
    const a = compareWords(original);
    const b = compareWords(post);
    // Longest common run of words, in order.
    const width = b.length + 1;
    const best = new Uint16Array((a.length + 1) * width);
    for (let i = a.length - 1; i >= 0; i--) {
      for (let j = b.length - 1; j >= 0; j--) {
        best[i * width + j] = a[i].key === b[j].key ? best[(i + 1) * width + j + 1] + 1 : Math.max(best[(i + 1) * width + j], best[i * width + j + 1]);
      }
    }
    const removed = [];
    const added = [];
    let i = 0;
    let j = 0;
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && a[i].key === b[j].key) { i++; j++; }
      else if (j === b.length || (i < a.length && best[(i + 1) * width + j] >= best[i * width + j + 1])) removed.push(a[i++]);
      else added.push(b[j++]);
    }
    // Changed words next to each other become one place.
    const places = (words, all) => {
      const joined = [];
      let last = -2;
      for (const word of words) {
        const at = all.indexOf(word, last < 0 ? 0 : last);
        if (at === last + 1) joined.at(-1).end = word.end; else joined.push({ start: word.start, end: word.end });
        last = at;
      }
      return joined;
    };

    const known = new Set([...numbersIn(original).map(number => number.key), ...a.map(word => SMALL_NUMBERS.indexOf(word.key)).filter(n => n >= 0).map(String)]);
    const numbers = [...new Map(numbersIn(post).filter(number => !known.has(number.key)).map(number => [number.key, number.shown])).values()];
    // The first word of a sentence is put in lower case, except "May", which is usually the month.
    const careful = text => new Set((text.replace(/(^|[.!?…]["”’']?\s+|\n\s*)(?!May\b)(\p{Lu})/gu, (all, before, letter) => before + letter.toLowerCase()).match(CAREFUL) || []));
    const still = careful(post);
    const before = findFlags(original);
    return {
      removed: places(removed, a), added: places(added, b), numbers,
      careful: [...careful(original)].filter(word => !still.has(word)),
      negations: changedNegations(original, post),
      signs: findFlags(post).filter(id => !before.includes(id))
    };
  }

  const api = { compareTexts, newClaim, extractClaims, notEnglish, splitSentences, findMatches, findFlags, keywords, claimStatus, searchLinks, webAddress, toMarkdown, toLinkData, fromLinkData, toBackup, fromBackup, reportsToAdd, RULES, RELATIONSHIPS, MAX_CLAIMS, MAX_MORE, MAX_LINK_DATA, MAX_BACKUP };
  if (isNode) module.exports = api;
  else root.ClaimLensEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
