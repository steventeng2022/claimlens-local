const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const ClaimLensEngine = require('../engine.js');
const ClaimLensPosts = require('../posts.js');

// Run the actual page script with minimal DOM and storage stand-ins. The engine
// is real; no browser dependency or external network is required by npm test.
function loadApp({ writeFails = false, readFails = false, initialTheme = null, prefersDark = false, initialHash = '', protocol = 'https:', copyFails = false, confirms = true, posts = ClaimLensPosts } = {}) {
  const questions = [];
  const downloads = [];
  const elements = new Map();
  const storage = new Map();
  if (initialTheme !== null) storage.set('claimlens-local-theme', initialTheme);
  const copied = [];
  let mediaListener = null;
  let hashListener = null;
  const location = { hash: initialHash, protocol, origin: 'https://claims.example', pathname: '/app/' };
  const historyEntries = [initialHash];
  const history = {
    pushState(_state, _title, url) {
      location.hash = url;
      historyEntries.push(url);
    },
    replaceState(_state, _title, url) {
      location.hash = url;
      historyEntries[historyEntries.length - 1] = url;
    }
  };
  function element(selector) {
    if (!elements.has(selector)) {
      const classes = new Set();
      elements.set(selector, {
        id: selector.slice(1), value: '', innerHTML: '', textContent: '', style: {}, listeners: {},
        classList: {
          add: name => classes.add(name), remove: name => classes.delete(name),
          contains: name => classes.has(name),
          toggle(name, force = !classes.has(name)) {
            if (force) classes.add(name); else classes.delete(name);
            return force;
          }
        },
        addEventListener(name, handler) { this.listeners[name] = handler; },
        dispatchEvent(event) { this.listeners[event.type]?.({ target: this }); },
        querySelector: () => null,
        showModal() { this.open = true; },
        close() { this.open = false; this.listeners.close?.(); },
        focus() { document.activeElement = this; },
        select() { this.selected = true; },
        scrollIntoView() {}
      });
    }
    return elements.get(selector);
  }
  const document = {
    querySelector: element, getElementById: id => element('#' + id),
    querySelectorAll: selector => selector === '.view' ? ['#home', '#report', '#compare', '#practice', '#history', '#about'].map(element) : [],
    body: element('body')
  };
  element('#home').classList.add('active-view');
  const localStorage = {
    getItem(key) { if (readFails) throw new Error('Storage disabled'); return storage.get(key) ?? null; },
    setItem(key, value) { if (writeFails) throw new Error('QuotaExceededError'); storage.set(key, value); }
  };
  const context = vm.createContext({
    ClaimLensEngine, ClaimLensPosts: posts, document, localStorage, location,
    history,
    window: {
      scrollTo() {},
      addEventListener(name, handler) { if (name === 'hashchange') hashListener = handler; },
      matchMedia: () => ({
        matches: prefersDark,
        addEventListener(name, handler) { if (name === 'change') mediaListener = handler; }
      })
    },
    navigator: { clipboard: { async writeText(value) { if (copyFails) throw new Error('NotAllowedError'); copied.push(value); } } },
    FormData: class { constructor(form) { return form.fields; } },
    confirm(question) { questions.push(question); return confirms; },
    downloads, Blob, clearTimeout() {}, setTimeout() {}, structuredClone, URL, Event
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8'), context);
  return {
    element, document, storage, copied, location, historyEntries, questions, downloads,
    evaluate: script => vm.runInContext(script, context),
    triggerColorSchemeChange: matches => mediaListener?.({ matches }),
    navigateToHash(hash) {
      location.hash = hash;
      hashListener?.();
    }
  };
}

const example = 'The imaginary library opened a new reading room.';

function submitSource(app, fields = { title: 'Sample source', url: '', relationship: 'supports', excerpt: '' }) {
  app.element('#claimsList').listeners.submit({
    preventDefault() {},
    target: {
      fields: Object.entries(fields),
      closest: () => ({ dataset: { claim: '0' } })
    }
  });
}

for (const readFails of [false, true]) {
  test(`report opens, edits and copies when storage ${readFails ? 'is disabled' : 'is full'}`, async () => {
    const app = loadApp({ writeFails: true, readFails });
    app.element('#claimInput').value = example;
    app.element('#analyzeBtn').listeners.click();
    assert.equal(app.element('#report').classList.contains('active-view'), true);
    assert.match(app.element('#claimsList').innerHTML, /reading room/);
    assert.match(app.element('#toast').textContent, /not saved/i);

    submitSource(app);
    assert.match(app.element('#claimsList').innerHTML, /Sample source/);
    assert.match(app.element('#toast').textContent, /not saved/i);
    await app.element('#copyBtn').listeners.click();
    assert.match(app.copied[0], /Sample source/);
    assert.equal(app.storage.size, 0);

    assert.doesNotThrow(() => app.element('#themeBtn').listeners.click());
    assert.equal(app.document.body.classList.contains('dark'), true);
    assert.doesNotThrow(() => app.element('#themeBtn').listeners.click());
    assert.equal(app.document.body.classList.contains('dark'), false);
  });
}

test('healthy storage still saves new reports, edits and theme preference', () => {
  const app = loadApp();
  app.element('#claimInput').value = example;
  app.element('#analyzeBtn').listeners.click();
  const key = 'claimlens-local-history';
  assert.equal(JSON.parse(app.storage.get(key)).length, 1);
  submitSource(app);
  assert.equal(app.element('#toast').textContent, 'Source added');
  const saved = JSON.parse(app.storage.get(key));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].claims[0].evidence[0].title, 'Sample source');
  app.element('#themeBtn').listeners.click();
  assert.equal(app.storage.get('claimlens-local-theme'), 'dark');
});

for (const writeFails of [false, true]) {
  test(`claim actions restore focus when saving ${writeFails ? 'fails' : 'succeeds'}`, () => {
    const app = loadApp({ writeFails });
    app.element('#claimInput').value = example;
    app.element('#analyzeBtn').listeners.click();
    submitSource(app);

    function click(action, selector, message) {
      const button = { dataset: { action, source: '0' }, closest: () => ({ dataset: { claim: '0' } }) };
      app.document.activeElement = button;
      app.element('#toast').textContent = '';
      app.element('#claimsList').listeners.click({ target: { closest: () => button } });
      assert.equal(app.document.activeElement, app.element(selector));
      if (writeFails) assert.match(app.element('#toast').textContent, /not saved/i);
      else assert.equal(app.element('#toast').textContent, message);
    }

    click('remove-source', '[data-claim="0"] summary', 'Source removed');
    click('toggle-opinion', '[data-claim="0"] [data-action="toggle-opinion"]', '');
    click('remove-claim', '#claimsList .empty', 'Claim removed');
    assert.equal(app.document.activeElement.tabIndex, -1);
  });
}

test('follows prefers-color-scheme when no theme is saved, including when storage fails', () => {
  for (const readFails of [false, true]) {
    const darkApp = loadApp({ readFails, prefersDark: true });
    assert.equal(darkApp.document.body.classList.contains('dark'), true);

    const lightApp = loadApp({ readFails, prefersDark: false });
    assert.equal(lightApp.document.body.classList.contains('dark'), false);

    lightApp.triggerColorSchemeChange(true);
    assert.equal(lightApp.document.body.classList.contains('dark'), true);

    lightApp.element('#themeBtn').listeners.click();
    assert.equal(lightApp.document.body.classList.contains('dark'), false);
    lightApp.triggerColorSchemeChange(true);
    assert.equal(lightApp.document.body.classList.contains('dark'), false);
  }
});

test('saved theme choice always overrides prefers-color-scheme', () => {
  const lightSaved = loadApp({ initialTheme: 'light', prefersDark: true });
  assert.equal(lightSaved.document.body.classList.contains('dark'), false);

  const darkSaved = loadApp({ initialTheme: 'dark', prefersDark: false });
  assert.equal(darkSaved.document.body.classList.contains('dark'), true);
});

test('opening a report adds one history entry and hashchange opens the right page', () => {
  const app = loadApp();
  app.element('#claimInput').value = example;
  app.element('#analyzeBtn').listeners.click();
  assert.equal(app.historyEntries.length, 2);
  assert.match(app.historyEntries[1], /^#report=/);
  const reportHash = app.location.hash;

  app.navigateToHash('#about');
  assert.equal(app.element('#about').classList.contains('active-view'), true);
  assert.equal(app.historyEntries.length, 2);

  app.navigateToHash('#history');
  assert.equal(app.element('#history').classList.contains('active-view'), true);

  app.navigateToHash(reportHash);
  assert.equal(app.element('#report').classList.contains('active-view'), true);

  app.navigateToHash('');
  assert.equal(app.element('#home').classList.contains('active-view'), true);
});

function compare(app, original, post) {
  app.element('#originalText').value = original;
  app.element('#postText').value = post;
  app.element('#compareForm').listeners.submit({ preventDefault() {} });
}

test('the Compare page marks the differences and stores nothing', () => {
  const app = loadApp({ initialHash: '#compare' });
  assert.equal(app.element('#compare').classList.contains('active-view'), true);
  compare(app, 'Tea may help some people <b>.', 'Tea helps everyone by 40% <img src=x>.');
  const html = app.element('#compareOutput').innerHTML;
  assert.match(html, /<del>may help some people &lt;b<\/del>/);
  assert.match(html, /<ins>helps everyone by 40% &lt;img src=x<\/ins>/);
  assert.match(html, /<li>40%<\/li>/);
  assert.match(html, /<li>may<\/li><li>some<\/li>/);
  assert.doesNotMatch(html, /<img|<b>/);
  assert.equal(app.element('#compareResult').hidden, false);
  assert.equal(app.document.activeElement, app.element('#compareResult h2'));
  assert.equal(app.storage.size, 0);
});

test('comparing asks for a missing text and refuses one that is too long', () => {
  const app = loadApp();
  compare(app, 'Tea is hot.', ' ');
  assert.equal(app.document.activeElement, app.element('#postText'));
  assert.match(app.element('#toast').textContent, /both texts/);
  compare(app, 'a'.repeat(5001), 'Tea is hot.');
  assert.equal(app.document.activeElement, app.element('#originalText'));
  assert.match(app.element('#toast').textContent, /5,000/);
  assert.equal(app.element('#compareOutput').innerHTML, '');
});

const practice = app => app.element('#practiceRound').innerHTML;
const pressPractice = (app, action) => app.element('#practiceRound').listeners.click({ target: { closest: () => ({ dataset: { action } }) } });
const answerPost = (app, signs) => !signs.length ? pressPractice(app, 'nothing') : app.element('#practiceRound').listeners.submit({ preventDefault() {}, target: { fields: signs.map(id => ['sign', id]) } });
const shownPost = app => ClaimLensPosts.find(post => practice(app).includes(post.replaceAll("'", '&#39;')));

// Plays one round with the answers that pick(signs) returns, and returns the posts that were shown.
function playRound(app, pick) {
  const shown = [];
  pressPractice(app, 'start-round');
  while (!practice(app).includes('Round finished')) {
    const post = shownPost(app);
    shown.push(post);
    answerPost(app, pick(ClaimLensEngine.findFlags(post)));
    pressPractice(app, 'next-post');
  }
  return shown;
}

test('a practice round shows six posts, one of them without signs, and the next round shows the others', () => {
  const app = loadApp({ initialHash: '#practice' });
  assert.equal(app.element('#practice').classList.contains('active-view'), true);
  const rounds = [playRound(app, signs => signs), playRound(app, signs => signs)];
  for (const shown of rounds) {
    assert.equal(shown.length, 6);
    assert.equal(shown.filter(post => !ClaimLensEngine.findFlags(post).length).length, 1);
  }
  assert.equal(new Set(rounds.flat()).size, ClaimLensPosts.length);
  assert.equal(new Set(playRound(app, signs => signs)).size, 6);
});

test('no post comes twice in a round when the posts do not divide evenly', () => {
  const app = loadApp({ posts: ClaimLensPosts.slice(3) });
  for (let i = 0; i < 20; i++) assert.equal(new Set(playRound(app, () => [])).size, 6);
});

test('the answer marks the words and says which signs were spotted, missed or not found', () => {
  const app = loadApp();
  app.evaluate("round = { posts: ['Experts say the old mill is completely safe.', 'Bring a coat.'], step: 0, picked: null, points: 0, total: 0 }; showPractice()");
  assert.equal(app.document.activeElement, app.element('#practiceRound h2'));
  assert.doesNotMatch(practice(app), /<mark>|Which study/);

  answerPost(app, ['absolute', 'date']);
  assert.equal(app.document.activeElement, app.element('#practiceRound h3'));
  assert.match(practice(app), /You spotted 1 of 2 signs/);
  assert.match(practice(app), /<mark>Experts say<sup aria-hidden="true">1<\/sup><\/mark>/);
  assert.match(practice(app), /Unnamed source <small>You missed it<\/small><\/strong><span>Which study or expert is this\?/);
  assert.match(practice(app), /Absolute wording <small>You spotted it/);
  assert.match(practice(app), /You also ticked <strong>Date<\/strong>/);
  assert.match(practice(app), /does not prove the post false/);

  pressPractice(app, 'next-post');
  answerPost(app, []);
  assert.match(practice(app), /Right, ClaimLens found no warning signs either/);
  assert.match(practice(app), /is not proven true/);
  pressPractice(app, 'next-post');
  // One sign spotted and one extra tick is 0 of 2, and the post without signs is 1 of 1.
  assert.match(practice(app), /1 of 3 points \(33%\)/);
});

test('checking without a tick asks for one or for "Nothing stands out"', () => {
  const app = loadApp();
  pressPractice(app, 'start-round');
  const before = practice(app);
  app.element('#practiceRound').listeners.submit({ preventDefault() {}, target: { fields: [] } });
  assert.equal(practice(app), before);
  assert.match(app.element('#toast').textContent, /Nothing stands out/);
  assert.match(before, /data-action="nothing">Nothing stands out</);
});

test('ticking everything or nothing does not win, and only the best score is stored', () => {
  const app = loadApp();
  const everything = ClaimLensEngine.RULES.map(rule => rule.id);
  playRound(app, () => everything);
  assert.match(practice(app), /You got 0 of \d+ points \(0%\)/);
  playRound(app, signs => signs);
  assert.match(practice(app), /\(100%\).*\s.*best score so far/);
  playRound(app, () => []);
  assert.match(practice(app), /You got 1 of \d+ points.*\s.*Your best score is 100%/);
  assert.deepEqual([...app.storage], [['claimlens-local-practice-best', '100']]);
});

test('practice works without storage and ignores a damaged best score', () => {
  const blocked = loadApp({ writeFails: true, readFails: true });
  playRound(blocked, signs => signs);
  assert.match(practice(blocked), /\(100%\).*\s.*this score is not saved/);

  const app = loadApp();
  for (const saved of ['101', '-1', '', '<b>']) {
    app.storage.set('claimlens-local-practice-best', saved);
    app.evaluate('renderPractice()');
    assert.doesNotMatch(practice(app), /best score/);
  }
  app.storage.set('claimlens-local-practice-best', '64');
  app.evaluate('renderPractice()');
  assert.match(practice(app), /Your best score is 64%/);
});

test('missing report hash falls back to home and shows a clear message', () => {
  const app = loadApp({ initialHash: '#report=does-not-exist' });
  assert.equal(app.element('#home').classList.contains('active-view'), true);
  assert.equal(app.location.hash, '#home');
  assert.match(app.element('#toast').textContent, /no longer available/i);
});

// Run the bookmark's code on a made-up page and return what it opened and said.
function clickBookmark(app, selected) {
  const opened = [];
  const alerts = [];
  const code = decodeURIComponent(app.element('#bookmarkLink').href.replace(/^javascript:/, ''));
  const result = vm.runInNewContext(code, {
    window: { getSelection: () => ({ toString: () => selected }), open: (...args) => { opened.push(args); } },
    alert: message => alerts.push(message)
  });
  // A bookmark that returns a value replaces the page the reader is on.
  assert.equal(result, undefined);
  return { opened, alerts };
}

test('the bookmark opens ClaimLens with the selected text and waits for the reader', () => {
  const selected = 'It\'s "100%" true & café #1 😀 <b>bold</b>\nSecond line + more.';
  const { opened, alerts } = clickBookmark(loadApp(), `  ${selected}\n`);
  assert.deepEqual(alerts, []);
  assert.equal(opened.length, 1);
  const [address, , features] = opened[0];
  assert.equal(features, 'noopener');
  const url = new URL(address);
  assert.equal(url.origin + url.pathname, 'https://claims.example/app/');

  const app = loadApp({ initialHash: url.hash });
  assert.equal(app.element('#claimInput').value, selected);
  assert.equal(app.element('#charCount').textContent, `${selected.length} characters`);
  assert.deepEqual(app.historyEntries, ['#home']);
  assert.equal(app.element('#home').classList.contains('active-view'), true);
  assert.equal(app.element('#claimsList').innerHTML, '');
  assert.equal(app.storage.size, 0);

  app.element('#analyzeBtn').listeners.click();
  assert.equal(app.element('#report').classList.contains('active-view'), true);
});

test('the bookmark asks for a selection when there is none', () => {
  const { opened, alerts } = clickBookmark(loadApp(), ' \n ');
  assert.deepEqual(opened, []);
  assert.match(alerts[0], /select some text/i);
});

test('a copy opened from a file makes a bookmark for the live site', () => {
  const { opened } = clickBookmark(loadApp({ protocol: 'file:' }), example);
  assert.match(opened[0][0], /^https:\/\/steventeng2022\.github\.io\/claimlens-local\/#text=/);
});

test('text over the limit gets a message, and its address stays short', () => {
  // Emoji are two units long, so a cut in the wrong place would break one in half.
  const atLimit = '😀'.repeat(20000);
  const fits = loadApp({ initialHash: new URL(clickBookmark(loadApp(), atLimit).opened[0][0]).hash });
  assert.equal(fits.element('#claimInput').value, atLimit);

  const [address] = clickBookmark(loadApp(), '😀'.repeat(90000)).opened[0];
  assert.ok(address.length < 250000);
  const app = loadApp({ initialHash: new URL(address).hash });
  assert.equal(app.element('#claimInput').value, '');
  assert.match(app.element('#toast').textContent, /over 20,000 characters/);
  assert.deepEqual(app.historyEntries, ['#home']);
});

test('a badly encoded text link gets a message and keeps what is in the box', () => {
  const app = loadApp();
  app.element('#claimInput').value = example;
  app.navigateToHash('#text=100%');
  assert.match(app.element('#toast').textContent, /damaged/);
  assert.equal(app.element('#claimInput').value, example);
  assert.equal(app.location.hash, '#home');
});

test('text in another writing system gets a message and no report', () => {
  for (const text of ['新研究證明咖啡有效。', 'Новое исследование доказало пользу кофе. Врачи это подтвердили.']) {
    const app = loadApp();
    app.element('#claimInput').value = text;
    app.element('#analyzeBtn').listeners.click();
    assert.match(app.element('#toast').textContent, /only works with English/);
    assert.equal(app.element('#report').classList.contains('active-view'), false);
    assert.equal(app.storage.size, 0);
    assert.equal(app.document.activeElement, app.element('#claimInput'));
  }
});

test('another language in Latin letters opens with a note that is still there when the report is reopened', () => {
  const app = loadApp();
  app.element('#claimInput').value = 'Los precios subieron. El banco actuó ayer.';
  app.element('#analyzeBtn').listeners.click();
  assert.equal(app.element('#report').classList.contains('active-view'), true);
  assert.match(app.element('#reportNotes').innerHTML, /only work for English/);

  const [saved] = JSON.parse(app.storage.get('claimlens-local-history'));
  const later = loadApp();
  later.storage.set('claimlens-local-history', JSON.stringify([saved]));
  later.navigateToHash(`#report=${saved.id}`);
  assert.match(later.element('#reportNotes').innerHTML, /only work for English/);
});

test('a report saved before the language check still opens', () => {
  const app = loadApp();
  app.element('#claimInput').value = example;
  app.element('#analyzeBtn').listeners.click();
  const [{ notEnglish, ...older }] = JSON.parse(app.storage.get('claimlens-local-history'));
  const later = loadApp();
  later.storage.set('claimlens-local-history', JSON.stringify([older]));
  later.navigateToHash(`#report=${older.id}`);
  assert.match(later.element('#claimsList').innerHTML, /reading room/);
  assert.doesNotMatch(later.element('#reportNotes').innerHTML, /English/);
});

test('English text gets no language note', () => {
  const app = loadApp();
  for (const text of [example, 'José García said the café in São Paulo is closed.']) {
    app.element('#claimInput').value = text;
    app.element('#analyzeBtn').listeners.click();
    assert.doesNotMatch(app.element('#reportNotes').innerHTML, /English/);
  }
});

function headingOf(text, change = report => report) {
  const app = loadApp();
  app.element('#claimInput').value = text;
  app.element('#analyzeBtn').listeners.click();
  const [report] = JSON.parse(app.storage.get('claimlens-local-history'));
  const later = loadApp();
  later.storage.set('claimlens-local-history', JSON.stringify([change(report)]));
  later.navigateToHash(`#report=${report.id}`);
  const html = later.element('#claimsList').innerHTML;
  return { html, heading: html.match(/<h3>(.*?)<\/h3>/s)[1] };
}

test('the words behind each sign are marked with the number of the sign', () => {
  const { html, heading } = headingOf('New research proves that coffee improves memory by 40%.');
  assert.equal(heading, '<mark>New research<sup aria-hidden="true">4</sup> proves<sup aria-hidden="true">2</sup></mark> that coffee ' +
    '<mark>improves<sup aria-hidden="true">3</sup></mark> memory by <mark>40%<sup aria-hidden="true">1</sup></mark>');
  assert.match(html, /<strong>2\. Unnamed source<\/strong><span>[^<]* <span class="found">Found: “research proves”<\/span>/);
});

test('a sign that matches twice marks both places with the same number', () => {
  const { html, heading } = headingOf('It rose 40% and then 2 million left');
  assert.equal(heading, 'It rose <mark>40%<sup aria-hidden="true">1</sup></mark> and then <mark>2 million<sup aria-hidden="true">1</sup></mark> left');
  assert.match(html, /Found: “40%”, “2 million”</);
});

test('two signs on the same words share one mark', () => {
  const { heading } = headingOf('He said everyone knows it');
  assert.equal(heading, 'He said <mark>everyone<sup aria-hidden="true">1</sup> knows<sup aria-hidden="true">2</sup></mark> it');
});

test('pasted HTML stays text around and inside the marks', () => {
  const { html, heading } = headingOf('More <img src=x onerror=alert(1)> cures than <b>40%</b> of "drugs" & pills');
  assert.doesNotMatch(html, /<img|<b>40/);
  assert.equal(heading.replace(/<sup.*?<\/sup>|<\/?mark>/g, ''), 'More &lt;img src=x onerror=alert(1)&gt; cures than &lt;b&gt;40%&lt;/b&gt; of &quot;drugs&quot; &amp; pills');
  assert.match(heading, /<mark>/);
});

test('an opinion has no marks, and a sign saved without a match still shows', () => {
  assert.doesNotMatch(headingOf('I think it is the best film').html, /<mark>|class="found"/);
  const { html, heading } = headingOf('It has 40 rooms', report => ({ ...report, claims: [{ ...report.claims[0], flags: ['cause'] }] }));
  assert.equal(heading, 'It has 40 rooms');
  assert.match(html, /1\. Cause and effect/);
  assert.doesNotMatch(html, /class="found"/);
});

function openEditor(app, index = 0) {
  const button = { focus() {}, dataset: { action: 'edit-claim' }, closest: () => ({ dataset: { claim: String(index) } }) };
  app.element('#claimsList').listeners.click({ target: { closest: () => button } });
}

function saveEdit(app) {
  app.element('#editForm').listeners.submit({ preventDefault() {} });
}

test('a joined list claim says it was joined on the card and image text, until edited', () => {
  const app = loadApp();
  app.element('#claimInput').value = 'The new drug:\n- cures asthma\n- prevents cancer';
  app.element('#analyzeBtn').listeners.click();

  assert.match(app.element('#claimsList').innerHTML,
    /class="list-join-note">List heading and item joined \(not written together in the post\): “The new drug:”<\/p>/);
  assert.match(app.evaluate('imageDescription(current.claims[0], current.isDemo)'), /List heading joined with item: The new drug:/);
  const [saved] = JSON.parse(app.storage.get('claimlens-local-history'));
  assert.equal(saved.claims[0].heading, 'The new drug:');

  openEditor(app);
  app.element('#firstClaim').value = 'The new drug cures asthma';
  saveEdit(app);
  assert.equal(app.element('#claimsList').innerHTML.match(/list-join-note/g).length, 1);
  const [edited] = JSON.parse(app.storage.get('claimlens-local-history'));
  assert.equal('heading' in edited.claims[0], false);
  assert.equal(edited.claims[1].heading, 'The new drug:');
  assert.equal('heading' in edited.claims[0], false);
});

test('standalone list sentences do not get a joined-heading note', () => {
  const app = loadApp();
  app.element('#claimInput').value = 'Three things changed:\n1. Fares doubled\n2. Buses stopped\n3. The station closed';
  app.element('#analyzeBtn').listeners.click();
  assert.doesNotMatch(app.element('#claimsList').innerHTML, /list-join-note/);
});

const numbered = count => Array.from({ length: count }, (_, i) => `The town built library number ${i + 1}.`).join(' ');
function openLongText(app, count) {
  app.element('#claimInput').value = numbered(count);
  app.element('#analyzeBtn').listeners.click();
}
function addMore(app, index) {
  app.element('#moreList').listeners.click({ target: { closest: () => ({ dataset: { more: String(index) } }) } });
}

test('sentences left out of a long text are listed and can be added', () => {
  const app = loadApp();
  openLongText(app, 10);
  const section = app.element('#moreSentences');
  assert.equal(section.hidden, false);
  assert.equal(app.element('#moreSentences summary').textContent, '2 more sentences');
  assert.match(app.element('#moreList').innerHTML, /library number 9<.*library number 10</s);
  assert.match(app.element('#reportNotes').innerHTML, /2 more sentences are not in the report/);

  addMore(app, 0);
  assert.equal(app.document.activeElement, app.element('#add-more-0'));
  assert.match(app.element('#reportNotes').innerHTML, /1 more sentence is not in the report/);
  const [saved] = JSON.parse(app.storage.get('claimlens-local-history'));
  assert.equal(saved.claims.length, 9);
  assert.deepEqual(saved.claims[8], extractOne('The town built library number 9.'));
  assert.deepEqual(saved.more, ['The town built library number 10']);
  assert.equal(saved.skipped, 1);

  addMore(app, 0);
  assert.equal(section.hidden, true);
  assert.equal(app.document.activeElement, app.element('[data-claim="9"] h3'));
  assert.doesNotMatch(app.element('#reportNotes').innerHTML, /long text/);
});

function extractOne(text) { return JSON.parse(JSON.stringify(ClaimLensEngine.extractClaims(text).claims[0])); }

test('a very long text keeps 100 of the sentences left out and says so', () => {
  const app = loadApp();
  openLongText(app, 120);
  assert.match(app.element('#reportNotes').innerHTML, /112 more sentences are not in the report.*Only the first 100/);
  assert.equal(JSON.parse(app.storage.get('claimlens-local-history'))[0].more.length, 100);
});

test('sentences left out are shown as text and are not put in a report link', () => {
  const app = loadApp();
  openLongText(app, 8);
  app.element('#claimInput').value = numbered(8) + ' The sign <img src=x> fell on Main Street.';
  app.element('#analyzeBtn').listeners.click();
  assert.doesNotMatch(app.element('#moreList').innerHTML + app.element('#claimsList').innerHTML, /<img/);
  const report = app.evaluate('current');
  assert.equal(report.more.length, 1);
  assert.equal('more' in ClaimLensEngine.fromLinkData(ClaimLensEngine.toLinkData(report)), false);
});

test('a long report saved before the list existed still opens with the old advice', () => {
  const app = loadApp();
  openLongText(app, 10);
  const key = 'claimlens-local-history';
  const [{ more, ...old }] = JSON.parse(app.storage.get(key));
  app.storage.set(key, JSON.stringify([{ ...old, id: 'old1' }]));
  app.navigateToHash('#report=old1');
  assert.equal(app.element('#moreSentences').hidden, true);
  assert.match(app.element('#reportNotes').innerHTML, /2 more sentences are not in the report\. Paste it in parts/);
});

test('editing a claim refreshes the checks, search and saved report while keeping its sources', async () => {
  const app = loadApp();
  app.element('#claimInput').value = example;
  app.element('#analyzeBtn').listeners.click();
  submitSource(app);
  openEditor(app);
  assert.equal(app.element('#firstClaim').value, example.slice(0, -1));
  app.element('#firstClaim').value = '  The library sold 40 tickets  ';
  saveEdit(app);

  const [report] = JSON.parse(app.storage.get('claimlens-local-history'));
  assert.equal(report.claims.length, 1);
  const [claim] = report.claims;
  assert.equal(claim.text, 'The library sold 40 tickets');
  assert.deepEqual(claim.flags, ['number']);
  assert.equal(claim.query, 'library sold tickets');
  assert.equal(claim.evidence[0].title, 'Sample source');
  assert.match(app.element('#claimsList').innerHTML, /Specific number/);
  assert.equal(app.document.activeElement, app.element('[data-claim="0"] h3'));
  await app.element('#copyBtn').listeners.click();
  assert.match(app.copied[0], /The library sold 40 tickets/);
});

test('splitting inserts a claim in place without duplicating evidence or losing the next claim', () => {
  const app = loadApp();
  app.element('#claimInput').value = 'The library sold 40 tickets and is always open. The library closed last March.';
  app.element('#analyzeBtn').listeners.click();
  submitSource(app);
  openEditor(app);
  const first = app.element('#firstClaim');
  first.selectionStart = first.value.indexOf('and');
  app.element('#splitClaim').listeners.click();
  assert.equal(first.value, 'The library sold 40 tickets');
  assert.equal(app.element('#secondClaim').value, 'and is always open');
  app.element('#secondClaim').value = 'The library is always open';
  saveEdit(app);

  const [{ claims }] = JSON.parse(app.storage.get('claimlens-local-history'));
  assert.deepEqual(claims.map(c => c.text), ['The library sold 40 tickets', 'The library is always open', 'The library closed last March']);
  assert.deepEqual(claims.map(c => c.evidence.length), [1, 0, 0]);
  assert.deepEqual(claims[0].flags, ['number']);
  assert.deepEqual(claims[1].flags, ['absolute']);
  assert.equal(claims[1].query, 'library open');
  assert.equal(app.element('#sourcedCount').textContent, '1 / 3');
  openEditor(app, 1);
  assert.equal(app.element('#firstClaim').value, claims[1].text);
  assert.equal(app.element('#secondClaim').disabled, true);
});

test('line breaks in both edited parts stay inside the copied headings', async () => {
  const app = loadApp();
  app.element('#claimInput').value = example;
  app.element('#analyzeBtn').listeners.click();
  openEditor(app);
  const first = app.element('#firstClaim');
  first.value = '  The library\nsold 40 tickets  and is\r\nalways open ';
  first.selectionStart = first.value.indexOf('and');
  app.element('#splitClaim').listeners.click();
  saveEdit(app);
  await app.element('#copyBtn').listeners.click();
  assert.match(app.copied[0], /^## 1\. The library sold 40 tickets$/m);
  assert.match(app.copied[0], /^## 2\. and is always open$/m);
});

test('an edit is still copyable when storage is blocked', async () => {
  const app = loadApp({ writeFails: true });
  app.element('#claimInput').value = example;
  app.element('#analyzeBtn').listeners.click();
  openEditor(app);
  app.element('#firstClaim').value = 'Local <edition>';
  saveEdit(app);
  assert.match(app.element('#toast').textContent, /not saved/i);
  assert.match(app.element('#claimsList').innerHTML, /Local &lt;edition&gt;/);
  await app.element('#copyBtn').listeners.click();
  assert.match(app.copied[0], /Local <edition>/);
});

test('a claim offers image export and a description limited to the first three source names', async () => {
  const app = loadApp();
  app.element('#claimInput').value = example;
  app.element('#analyzeBtn').listeners.click();
  for (const [title, relationship] of [
    ['Sample A', 'supports'], ['Sample B', 'context'], ['Sample C', 'outdated'],
    ['Sample D', 'contradicts']
  ]) {
    submitSource(app, { title, relationship, url: '', excerpt: '' });
  }
  const html = app.element('#claimsList').innerHTML;
  assert.match(html, /data-action="save-image">Save image<\/button>/);
  const description = html.match(/<textarea[^>]*id="image-description-0"[^>]*>([\s\S]*?)<\/textarea>/)?.[1];
  assert.ok(description);
  assert.match(description, /imaginary library opened a new reading room/);
  assert.match(description, /Sources disagree/);
  for (const title of ['Sample A', 'Sample B', 'Sample C']) assert.match(description, new RegExp(title));
  assert.doesNotMatch(description, /Sample D/);
  assert.match(description, /Each status comes from the sources the reader added\. It is not a verdict\./);
  assert.doesNotMatch(description, /EXAMPLE REPORT/);

  const button = { dataset: { action: 'copy-image-description' }, closest: () => ({ dataset: { claim: '0' } }) };
  await app.element('#claimsList').listeners.click({ target: { closest: () => button } });
  assert.match(app.copied[0], /Each status comes from the sources the reader added/);
  assert.doesNotMatch(app.copied[0], /Sample D/);
});

test('example image descriptions mark the report as an example', () => {
  const app = loadApp();
  app.element('#claimInput').value = app.evaluate('DEMO_TEXT');
  app.element('#analyzeBtn').listeners.click();
  const html = app.element('#claimsList').innerHTML;
  const description = html.match(/<textarea[^>]*id="image-description-0"[^>]*>([\s\S]*?)<\/textarea>/)?.[1];
  assert.ok(description);
  assert.match(description, /EXAMPLE REPORT/);
  assert.match(description, /Each status comes from the sources the reader added\. It is not a verdict\./);
});

test('long words wrap without losing characters', () => {
  const app = loadApp();
  const word = 'abcdefghijklmno'.repeat(4);
  const lines = Array.from(app.evaluate(`wrapImageText({ measureText: text => ({ width: [...text].length * 10 }) }, ${JSON.stringify(word)}, 100)`));
  assert.equal(lines.join(''), word);
  assert.ok(lines.every(line => [...line].length <= 10));
  assert.ok(lines.length > 1);
});

test('image description identifies automatic opinions without attributing them to sources', () => {
  const app = loadApp();
  app.element('#claimInput').value = 'I think this imaginary reading room is beautiful.';
  app.element('#analyzeBtn').listeners.click();
  assert.equal(app.evaluate('current.claims[0].opinion'), true);
  const description = app.evaluate('imageDescription(current.claims[0], current.isDemo)');
  assert.match(description, /Status: Opinion \(not counted as a claim\)/);
  assert.doesNotMatch(description, /Status from reader-added sources: Opinion/);
  assert.match(description, /Source names: none added\./);
  assert.match(description, /Each status comes from the sources the reader added\. It is not a verdict\./);
});

test('manually marked opinions preserve sources without attributing opinion status to them', () => {
  const app = loadApp();
  app.element('#claimInput').value = example;
  app.element('#analyzeBtn').listeners.click();
  submitSource(app);
  const button = { dataset: { action: 'toggle-opinion' }, closest: () => ({ dataset: { claim: '0' } }) };
  function toggleOpinion() {
    app.element('#claimsList').listeners.click({ target: { closest: () => button } });
  }
  const description = () => app.evaluate('imageDescription(current.claims[0], current.isDemo)');
  assert.match(description(), /Status from reader-added sources: Supported/);
  toggleOpinion();
  assert.match(description(), /Status: Opinion \(not counted as a claim\)/);
  assert.doesNotMatch(description(), /Status from reader-added sources: Opinion/);
  assert.match(description(), /Sample source/);
  toggleOpinion();
  assert.match(description(), /Status from reader-added sources: Supported/);
});

test('edited and split claims export their current text and only their own sources', async () => {
  const app = loadApp();
  app.element('#claimInput').value = example;
  app.element('#analyzeBtn').listeners.click();
  submitSource(app);
  openEditor(app);
  const first = app.element('#firstClaim');
  first.value = 'The imaginary library sold 40 tickets and is always open';
  first.selectionStart = first.value.indexOf('and');
  app.element('#splitClaim').listeners.click();
  app.element('#secondClaim').value = 'The imaginary library is always open';
  saveEdit(app);

  const firstDescription = app.evaluate('imageDescription(current.claims[0], current.isDemo)');
  const secondDescription = app.evaluate('imageDescription(current.claims[1], current.isDemo)');
  assert.match(firstDescription, /Claim: The imaginary library sold 40 tickets/);
  assert.match(firstDescription, /Sample source/);
  assert.doesNotMatch(firstDescription, /reading room|always open/);
  assert.match(secondDescription, /Claim: The imaginary library is always open/);
  assert.match(secondDescription, /Source names: none added/);
  assert.doesNotMatch(secondDescription, /Sample source|40 tickets/);
  assert.match(app.element('#claimsList').innerHTML, /<mark>40 tickets|<mark>40<sup/);
  assert.match(app.element('#claimsList').innerHTML, /<mark>always<sup/);

  const [saved] = JSON.parse(app.storage.get('claimlens-local-history'));
  const later = loadApp();
  later.storage.set('claimlens-local-history', JSON.stringify([saved]));
  later.navigateToHash(`#report=${saved.id}`);
  const button = { dataset: { action: 'copy-image-description' }, closest: () => ({ dataset: { claim: '1' } }) };
  await later.element('#claimsList').listeners.click({ target: { closest: () => button } });
  assert.equal(later.copied[0], secondDescription);
});

const HISTORY = 'claimlens-local-history';

// Makes a report with one source and returns the app and the hash of its link.
async function shareReport(options) {
  const app = loadApp(options);
  app.element('#claimInput').value = example;
  app.element('#sourceUrl').value = 'https://posts.example/1';
  app.element('#analyzeBtn').listeners.click();
  submitSource(app);
  app.element('#shareBtn').listeners.click();
  assert.equal(app.element('#shareDialog').open, true);
  assert.deepEqual(app.copied, []);
  await app.element('#shareForm').listeners.submit({ preventDefault() {} });
  return { app, hash: new URL(app.element('#shareLink').value).hash };
}

function saveShared(app) {
  app.element('#reportNotes').listeners.click({ target: { closest: selector => selector === '#saveShared' } });
}

test('a copied link opens the same report in another browser without saving it', async () => {
  const { app: sender, hash } = await shareReport();
  assert.deepEqual(sender.copied, ['https://claims.example/app/' + hash]);
  assert.equal(sender.element('#shareDialog').open, false);
  assert.equal(sender.element('#longLink').hidden, true);

  const reader = loadApp({ initialHash: hash });
  assert.equal(reader.element('#report').classList.contains('active-view'), true);
  // The image description differs on purpose: it says whose report it is.
  const shown = (app, id) => (app.element(id).innerHTML + app.element(id).textContent).replace(/<textarea[\s\S]*?<\/textarea>/g, '');
  for (const id of ['#claimsList', '#reportDate', '#supportedCount', '#sourcedCount']) {
    assert.equal(shown(reader, id), shown(sender, id));
  }
  assert.equal(reader.element('#report h2').textContent, "Someone else's report");
  assert.match(reader.element('#reportNotes').innerHTML, /person who made this link/);
  assert.match(reader.element('#reportNotes').innerHTML, /https:\/\/posts\.example\/1/);
  assert.equal(sender.element('#report h2').textContent, 'Your report');
  assert.equal(reader.storage.size, 0);
});

test('a shared report is stored only after Save a copy, and stays marked', async () => {
  const { hash } = await shareReport();
  const app = loadApp({ initialHash: hash });
  submitSource(app);
  assert.equal(app.storage.size, 0);

  // Looking at another page and coming back keeps the added source.
  app.navigateToHash('#about');
  app.navigateToHash(hash);
  assert.match(app.element('#claimsList').innerHTML, /Sources \(2\)/);

  saveShared(app);
  const [saved] = JSON.parse(app.storage.get(HISTORY));
  assert.equal(saved.claims[0].evidence.length, 2);
  assert.equal(saved.unsavedLink, undefined);
  assert.equal(app.location.hash, '#report=' + saved.id);
  assert.equal(app.element('#report h2').textContent, "Someone else's report");
  assert.doesNotMatch(app.element('#reportNotes').innerHTML, /saveShared/);

  submitSource(app);
  assert.equal(JSON.parse(app.storage.get(HISTORY))[0].claims[0].evidence.length, 3);
});

test('no change to a shared report is stored before Save a copy', async () => {
  const { hash } = await shareReport();
  const app = loadApp({ initialHash: hash });
  const click = action => {
    const button = { dataset: { action, source: '0' }, focus() {}, closest: () => ({ dataset: { claim: '0' } }) };
    app.element('#claimsList').listeners.click({ target: { closest: () => button } });
  };
  submitSource(app);
  click('remove-source');
  click('toggle-opinion');
  click('toggle-opinion');
  app.element('#claimsList').listeners.input({
    target: { value: 'library rooms', matches: () => true, closest: () => ({ dataset: { claim: '0' }, querySelector: () => ({}) }) }
  });
  click('edit-claim');
  app.element('#firstClaim').value = 'The library opened two rooms.';
  app.element('#secondClaim').disabled = true;
  app.element('#editForm').listeners.submit({ preventDefault() {} });
  assert.match(app.element('#claimsList').innerHTML, /The library opened/);
  assert.equal(app.storage.size, 0);

  saveShared(app);
  const [saved] = JSON.parse(app.storage.get(HISTORY));
  assert.equal(saved.claims[0].text, 'The library opened two rooms.');
});

test('a saved copy gets its own id and leaves the original in History', async () => {
  const { app, hash } = await shareReport();
  const [original] = JSON.parse(app.storage.get(HISTORY));
  // Even a link made by hand can't choose the id.
  const data = JSON.parse(Buffer.from(hash.slice('#shared='.length), 'base64url'));
  const forged = '#shared=' + Buffer.from(JSON.stringify({ ...data, id: original.id })).toString('base64url');
  await new Promise(resolve => setTimeout(resolve, 2));
  app.navigateToHash(forged);
  saveShared(app);
  const reports = JSON.parse(app.storage.get(HISTORY));
  assert.equal(reports.length, 2);
  assert.notEqual(reports[0].id, original.id);
  assert.deepEqual(reports[1], original);
});

test("a copied report and an image description say that it is someone else's", async () => {
  const { app: sender, hash } = await shareReport();
  const app = loadApp({ initialHash: hash });
  for (const [page, expected] of [[sender, false], [app, true]]) {
    await page.element('#copyBtn').listeners.click();
    assert.equal(/someone else's report/.test(page.copied.at(-1)), expected);
    assert.equal(/SOMEONE ELSE’S REPORT/.test(page.evaluate('imageDescription(current.claims[0], current.isDemo)')), expected);
  }
});

test('a shared report can be saved again after storage was full', async () => {
  const { hash } = await shareReport();
  const app = loadApp({ initialHash: hash, writeFails: true });
  saveShared(app);
  assert.match(app.element('#toast').textContent, /not saved/i);
  assert.match(app.element('#reportNotes').innerHTML, /saveShared/);
  assert.equal(app.location.hash, hash);
});

test('a damaged report link shows a message on the home page', async () => {
  const { hash } = await shareReport();
  for (const bad of ['#shared=', '#shared=%%%', hash.slice(0, -20)]) {
    const app = loadApp({ initialHash: bad });
    assert.equal(app.element('#home').classList.contains('active-view'), true);
    assert.match(app.element('#toast').textContent, /damaged/);
    assert.deepEqual(app.historyEntries, ['#home']);
  }
});

test('the link stays in the dialog when the browser blocks copying', async () => {
  const { app } = await shareReport({ copyFails: true });
  assert.equal(app.element('#shareDialog').open, true);
  assert.equal(app.element('#shareError').hidden, false);
  assert.equal(app.element('#shareLink').selected, true);
  app.element('#cancelShare').listeners.click();
  assert.equal(app.element('#shareError').hidden, true);
});

test('a long link gets a warning, and a report that does not fit points to Copy report', () => {
  const words = count => `The library opened ${'very '.repeat(count)}big rooms in 2026.`;
  const long = loadApp();
  long.element('#claimInput').value = words(400);
  long.element('#analyzeBtn').listeners.click();
  long.element('#shareBtn').listeners.click();
  assert.equal(long.element('#longLink').hidden, false);
  assert.match(long.element('#longLink').textContent, /Some apps cut long links/);

  const tooLong = loadApp();
  tooLong.element('#claimInput').value = words(6000);
  tooLong.element('#analyzeBtn').listeners.click();
  tooLong.element('#shareBtn').listeners.click();
  assert.notEqual(tooLong.element('#shareDialog').open, true);
  assert.match(tooLong.element('#toast').textContent, /Copy report/);
});

// Saves the given texts as reports, the last one on top, like a reader would.
function appWithReports(texts, options) {
  const app = loadApp(options);
  app.evaluate('downloadFile = (blob, name) => downloads.push({ blob, name })');
  app.evaluate('Date.now = (now => () => now++)(Date.now())');
  for (const text of texts) {
    app.element('#claimInput').value = text;
    app.element('#analyzeBtn').listeners.click();
  }
  app.navigateToHash('#history');
  return app;
}

const roomsText = number => `The library opened ${number} rooms in 2026.`;
const numbers = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => roomsText(from + i));
const savedTitles = app => JSON.parse(app.storage.get(HISTORY) || '[]').map(report => report.title);

async function backupFrom(app) {
  app.element('#backupBtn').listeners.click();
  const { blob, name } = app.downloads.at(-1);
  assert.match(name, /^claimlens-backup-\d{4}-\d\d-\d\d\.json$/);
  return blob;
}

async function restore(app, file) {
  const input = app.element('#backupFile');
  input.files = [file];
  input.value = 'chosen';
  await input.listeners.change({ target: input });
  assert.equal(input.value, '');
  return app.element('#restoreNote').textContent;
}

test('a backup brings the same reports to another browser, and a second time adds nothing', async () => {
  const sender = appWithReports([example, roomsText(1)]);
  sender.evaluate('openReport(loadHistory()[1])');
  submitSource(sender, { title: 'Library news', url: 'https://news.example/1', relationship: 'supports', excerpt: 'It opened <today>' });
  sender.navigateToHash('#history');
  const file = await backupFrom(sender);

  const reader = appWithReports([]);
  assert.equal(reader.element('#backupBtn').hidden, true);
  assert.equal(await restore(reader, file), '2 reports restored.');
  assert.deepEqual(JSON.parse(reader.storage.get(HISTORY)), JSON.parse(sender.storage.get(HISTORY)));
  assert.equal(reader.element('#historyList').innerHTML, sender.element('#historyList').innerHTML);
  assert.equal(reader.element('#backupBtn').hidden, false);
  assert.equal(await restore(reader, file), 'Every report in this backup is already in your History.');
  assert.equal(savedTitles(reader).length, 2);
  assert.deepEqual(reader.questions, []);
});

test('sentences left out of a long text can still be added after a restore', async () => {
  const sender = appWithReports([numbers(1, 10).join(' ')]);
  const app = appWithReports([]);
  assert.equal(await restore(app, await backupFrom(sender)), '1 report restored.');
  app.evaluate('openReport(loadHistory()[0])');
  assert.equal(app.element('#moreList').innerHTML, sender.element('#moreList').innerHTML);
  assert.match(app.element('#moreList').innerHTML, /opened 9 rooms/);
  app.element('#moreList').listeners.click({ target: { closest: () => ({ dataset: { more: '0' } }) } });
  const [report] = JSON.parse(app.storage.get(HISTORY));
  assert.deepEqual([report.claims.length, report.more.length, report.skipped], [9, 1, 1]);
});

test('restoring keeps a report that was changed after the backup, next to the older version', async () => {
  const app = appWithReports([example, roomsText(1)]);
  const file = await backupFrom(app);
  app.evaluate('openReport(loadHistory()[0])');
  submitSource(app);
  const before = JSON.parse(app.storage.get(HISTORY));
  assert.equal(await restore(app, file), '1 report restored. 1 already in your History.');
  const after = JSON.parse(app.storage.get(HISTORY));
  assert.deepEqual(after.slice(0, 2), before);
  assert.equal(after[2].title, before[0].title);
  assert.equal(after[2].claims[0].evidence.length, 0);
  assert.notEqual(after[2].id, before[0].id);
});

test('when a backup does not fit, the page asks first and never removes a report', async () => {
  const file = await backupFrom(appWithReports(numbers(1, 7)));
  for (const confirms of [false, true]) {
    const app = appWithReports(numbers(11, 19), { confirms });
    const before = savedTitles(app);
    const note = await restore(app, file);
    assert.deepEqual(app.questions, ['There is room for 3 reports, and this backup has 7 that are not in your History. Restore the 3 most recent? The reports you have now stay.']);
    assert.equal(note, confirms ? '3 reports restored. 4 did not fit.' : 'Nothing was restored.');
    assert.deepEqual(savedTitles(app), confirms ? [...before, roomsText(7), roomsText(6), roomsText(5)] : before);
  }

  const last = appWithReports(numbers(11, 21));
  assert.equal(await restore(last, file), '1 report restored. 6 did not fit.');
  assert.match(last.questions[0], /room for 1 report, .* Restore the most recent one\?/);

  const full = appWithReports(numbers(11, 22));
  const before = savedTitles(full);
  assert.match(await restore(full, file), /^Your History is full, so nothing was restored\. It keeps 12 reports\./);
  assert.deepEqual(savedTitles(full), before);
  assert.deepEqual(full.questions, []);
});

test('a damaged, large or unreadable file shows a message and changes nothing', async () => {
  const file = await backupFrom(appWithReports([roomsText(1)]));
  const app = appWithReports([example]);
  const before = app.storage.get(HISTORY);
  let wasRead = false;
  const files = {
    cut: file.slice(0, -20),
    'not a backup': new Blob(['{"reports":[]}']),
    large: { size: ClaimLensEngine.MAX_BACKUP + 1, async arrayBuffer() { wasRead = true; return file.arrayBuffer(); } },
    unreadable: { size: 5, async arrayBuffer() { throw new Error('NotReadableError'); } }
  };
  for (const [name, bad] of Object.entries(files)) {
    assert.match(await restore(app, bad), /damaged, too large or not a ClaimLens backup\. Nothing was restored/, name);
    assert.equal(app.storage.get(HISTORY), before, name);
  }
  assert.equal(wasRead, false);
});

test('a backup made by hand can add no script, address or HTML to the page', async () => {
  const data = JSON.parse(await (await backupFrom(appWithReports([example]))).text());
  Object.assign(data.reports[0], { title: '<img src=x onerror=alert(1)>', sourceUrl: 'javascript:alert(1)' });
  data.reports[0].more = ['<img src=x onerror=alert(2)> was left out.'];
  data.reports[0].claims[0].text = 'The <script>alert(1)</script> library opened.';
  data.reports[0].claims[0].evidence = [{ title: '<b>Study</b>', url: 'javascript:alert(1)', relationship: 'supports', excerpt: '<i>x</i>' }];
  const app = appWithReports([]);
  assert.equal(await restore(app, new Blob([JSON.stringify(data)])), '1 report restored.');
  app.evaluate('openReport(loadHistory()[0])');
  const html = ['#historyList', '#claimsList', '#moreList', '#reportNotes'].map(id => app.element(id).innerHTML).join('');
  assert.doesNotMatch(html, /<(?:img|script|b|i)\b|javascript:/);
  assert.match(html, /&lt;img src=x/);
});

test('restoring says so when storage is full, and closing the file dialog does nothing', async () => {
  const file = await backupFrom(appWithReports([roomsText(1)]));
  const app = appWithReports([], { writeFails: true });
  assert.equal(await restore(app, file), 'Your browser storage is full or blocked. Nothing was restored.');
  const input = app.element('#backupFile');
  input.files = [];
  await input.listeners.change({ target: input });
  assert.equal(app.element('#restoreNote').textContent, 'Your browser storage is full or blocked. Nothing was restored.');
  app.navigateToHash('#history');
  assert.equal(app.element('#restoreNote').textContent, '');
});

test('a quote added from the extra sentences after a restore keeps its speaker', async () => {
  const sender = appWithReports(['Mira said, “' + numbers(1, 10).join(' ') + '”']);
  const app = appWithReports([]);
  assert.equal(await restore(app, await backupFrom(sender)), '1 report restored.');
  app.evaluate('openReport(loadHistory()[0])');
  app.element('#moreList').listeners.click({ target: { closest: () => ({ dataset: { more: '1' } }) } });
  const [report] = JSON.parse(app.storage.get(HISTORY));
  assert.equal(report.claims.at(-1).speaker, 'Mira');
  assert.deepEqual(report.moreSpeakers, ['Mira']);
});

for (const [tail, named] of [
  ['said Mira Lopez, the mayor of Springfield', true],
  ['Mira Lopez told reporters on Tuesday', false],
]) {
  test('quotation followed by ' + tail, () => {
    const app = loadApp();
    app.element('#claimInput').value = '“The garden has three paths. Two gates face east,” ' + tail + '. The library has six shelves.';
    app.element('#analyzeBtn').listeners.click();
    const [report] = JSON.parse(app.storage.get(HISTORY));
    assert.equal(report.claims.length, 3, 'the reporting clause is not a fourth claim');
    assert.equal(report.claims[2].text, 'The library has six shelves');
    assert.ok(report.claims.every(claim => ClaimLensEngine.claimStatus(claim).status === 'UNVERIFIED'));
    const html = app.element('#claimsList').innerHTML;
    const markdown = ClaimLensEngine.toMarkdown(report);
    assert.doesNotMatch(html + markdown, /speaker not identified/);
    if (named) {
      assert.deepEqual(report.claims.slice(0, 2).map(c => [c.text, c.speaker]), [
        ['The garden has three paths', 'Mira Lopez'],
        ['Two gates face east', 'Mira Lopez'],
      ]);
      assert.equal((html.match(/attributed to Mira Lopez/g) || []).length, 2);
      assert.equal((markdown.match(/Quoted statement: Mira Lopez/g) || []).length, 2);
    } else {
      assert.match(report.claims[1].text, /Two gates face east.*Mira Lopez told reporters on Tuesday/);
    }
  });
}
