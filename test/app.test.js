const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const ClaimLensEngine = require('../engine.js');

// Run the actual page script with minimal DOM and storage stand-ins. The engine
// is real; no browser dependency or external network is required by npm test.
function loadApp({ writeFails = false, readFails = false } = {}) {
  const elements = new Map();
  const storage = new Map();
  const copied = [];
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
        querySelector: () => null,
        focus() { document.activeElement = this; },
        scrollIntoView() {}
      });
    }
    return elements.get(selector);
  }
  const document = {
    querySelector: element, getElementById: id => element('#' + id),
    querySelectorAll: selector => selector === '.view' ? ['#home', '#report', '#history', '#about'].map(element) : [],
    body: element('body')
  };
  const localStorage = {
    getItem(key) { if (readFails) throw new Error('Storage disabled'); return storage.get(key) ?? null; },
    setItem(key, value) { if (writeFails) throw new Error('QuotaExceededError'); storage.set(key, value); }
  };
  const context = vm.createContext({
    ClaimLensEngine, document, localStorage, location: { hash: '' },
    history: { replaceState() {} }, window: { scrollTo() {} },
    navigator: { clipboard: { async writeText(value) { copied.push(value); } } },
    FormData: class { constructor(form) { return form.fields; } },
    clearTimeout() {}, setTimeout() {}, structuredClone, URL
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8'), context);
  return { element, document, storage, copied };
}

const example = 'The imaginary library opened a new reading room.';

function submitSource(app) {
  app.element('#claimsList').listeners.submit({
    preventDefault() {},
    target: {
      fields: Object.entries({ title: 'Sample source', url: '', relationship: 'supports', excerpt: '' }),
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
