const { extractClaims, claimStatus, searchLinks, webAddress, toMarkdown, RULES, RELATIONSHIPS } = ClaimLensEngine;

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];

const HISTORY_KEY = 'claimlens-local-history';
const THEME_KEY = 'claimlens-local-theme';
const HISTORY_LIMIT = 12;

const DEMO_TEXT = 'New research proves that two cups of coffee a day improve memory by 40%, and it works for people of every age!';
const DEMO_CLAIMS = [
  {
    text: 'New research proves that two cups of coffee a day improve memory by 40%', flags: ['number', 'vague-source', 'cause', 'recency'], query: 'coffee memory',
    evidence: [
      { title: 'Example: original study', relationship: 'context', excerpt: 'Some participants improved on one memory test. The study does not report a 40% overall improvement.' },
      { title: 'Example: university press release', relationship: 'context', excerpt: 'It says coffee "may help" and that more research is needed.' }
    ]
  },
  {
    text: 'A study looked at coffee and memory', flags: [], query: 'coffee memory study',
    evidence: [{ title: 'Example: journal page', relationship: 'supports', excerpt: 'The study was published. It describes clear limits on who took part and what was measured.' }]
  },
  { text: 'It works for people of every age', flags: ['absolute'], query: 'coffee memory age', evidence: [] }
];

let current = null;

// ---------- Helpers ----------

function escapeHTML(value) {
  return String(value).replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
}

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('show'), 2600);
}

function loadHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; } catch { return []; }
}

function saveReport(report) {
  try {
    const others = loadHistory().filter(item => item.id !== report.id);
    localStorage.setItem(HISTORY_KEY, JSON.stringify([report, ...others].slice(0, HISTORY_LIMIT)));
    return true;
  } catch {
    showToast('Report not saved. You can still edit and copy it.');
    return false;
  }
}

function countStatuses(claims) {
  const counts = { supported: 0, misleading: 0, unverified: 0 };
  for (const claim of claims) {
    const { status } = claimStatus(claim);
    if (status === 'SUPPORTED') counts.supported++;
    else if (status === 'UNVERIFIED') counts.unverified++;
    else if (status !== 'OPINION') counts.misleading++;
  }
  return counts;
}

// ---------- Views ----------

let pageLoaded = false;

function route(id) {
  const view = document.getElementById(id);
  const changed = !view?.classList.contains('active-view');
  $$('.view').forEach(item => item.classList.toggle('active-view', item.id === id));
  $$('.topbar nav a').forEach(link => {
    const isCurrent = link.hash === '#' + id;
    link.classList.toggle('active', isCurrent);
    if (isCurrent) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  window.scrollTo({ top: 0 });
  if (id === 'history') renderHistory();
  if (changed && pageLoaded) {
    const heading = view?.querySelector('h1, h2');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus({ preventScroll: true });
  }
}

function evidenceHTML(item, index) {
  const link = item.url
    ? `<a href="${escapeHTML(item.url)}" target="_blank" rel="noopener noreferrer">Open source ↗</a>`
    : `<span class="source-type">${current.isDemo ? 'Example source, no link' : 'No link'}</span>`;
  return `<article class="evidence-card">
    <header><h4>${escapeHTML(item.title)}</h4><span class="source-type">${RELATIONSHIPS[item.relationship]}</span></header>
    ${item.excerpt ? `<p>${escapeHTML(item.excerpt)}</p>` : ''}
    <div class="evidence-foot">${link}<button class="remove-source" type="button" data-action="remove-source" data-source="${index}">Remove source</button></div>
  </article>`;
}

function linksHTML(query) {
  return searchLinks(query).map(site => `<a href="${escapeHTML(site.url)}" target="_blank" rel="noopener noreferrer">${site.name} ↗</a>`).join('');
}

function toolsHTML(claim, index) {
  const checks = RULES.filter(rule => claim.flags.includes(rule.id));
  return `${checks.length ? `<div class="evidence-label">What to check</div><ul class="checks">${checks.map(rule => `<li><strong>${rule.label}</strong><span>${rule.ask}</span></li>`).join('')}</ul>` : ''}
    <div class="search-row">
      <label class="field-label" for="query-${index}">Search words</label>
      <input class="field" id="query-${index}" data-query value="${escapeHTML(claim.query)}">
      <div class="search-links">${linksHTML(claim.query)}</div>
    </div>`;
}

function formHTML(claim, index) {
  const options = Object.entries(RELATIONSHIPS).map(([value, label]) => `<option value="${value}">${label}</option>`).join('');
  return `<details class="add-source"><summary>Add a source</summary>
      <form novalidate>
        <div><label class="field-label" for="title-${index}">Source name</label><input class="field" id="title-${index}" name="title" maxlength="200"></div>
        <div><label class="field-label" for="url-${index}">Source link</label><input class="field" id="url-${index}" name="url" type="url" inputmode="url" placeholder="https://"></div>
        <div class="wide"><label class="field-label" for="rel-${index}">This source</label><select class="field" id="rel-${index}" name="relationship">${options}</select></div>
        <div class="wide"><label class="field-label" for="note-${index}">Key point (optional)</label><input class="field" id="note-${index}" name="excerpt" maxlength="500"></div>
        <button class="primary-btn" type="submit">Add source</button>
      </form>
    </details>
    <div class="claim-actions">
      <button class="text-btn" type="button" data-action="toggle-opinion">${claim.opinion ? 'Mark as a claim' : 'Mark as opinion'}</button>
      <button class="text-btn" type="button" data-action="remove-claim">Remove claim</button>
    </div>`;
}

function claimHTML(claim, index) {
  const { status, label } = claimStatus(claim);
  const tone = { SUPPORTED: 'supported', CONTRADICTED: 'contradicted', UNVERIFIED: 'unverified', OPINION: 'opinion' }[status] || 'misleading';
  const showEvidence = !claim.opinion || claim.evidence.length;
  return `<article class="claim-card" data-claim="${index}">
    <div class="claim-top"><span class="claim-num">Claim ${index + 1}</span><h3>${escapeHTML(claim.text)}</h3><span class="status ${tone}">${escapeHTML(label)}</span></div>
    <div class="claim-body">
      ${!claim.opinion ? toolsHTML(claim, index) : ''}
      ${showEvidence ? `<div class="evidence-label">Sources (${claim.evidence.length})</div>
      ${claim.evidence.length ? `<div class="evidence-grid">${claim.evidence.map((item, i) => evidenceHTML(item, i)).join('')}</div>` : '<p class="no-evidence">No sources yet. Add one and the status will update.</p>'}` : `<p class="no-evidence">Opinions don't need evidence, so this one isn't counted.</p>`}
      ${formHTML(claim, index)}
    </div>
  </article>`;
}

function renderReport() {
  const { claims } = current;
  const counts = countStatuses(claims);
  const checkable = claims.filter(claim => claimStatus(claim).status !== 'OPINION');
  $('#reportDate').textContent = `Created ${new Intl.DateTimeFormat('en', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(current.date))}`;
  $('#claimTotal').textContent = claims.length;
  $('#sourcedCount').textContent = `${checkable.filter(claim => claim.evidence.length).length} / ${checkable.length}`;
  $('#supportedCount').textContent = counts.supported;
  $('#misleadingCount').textContent = counts.misleading;
  $('#unverifiedCount').textContent = counts.unverified;

  const notes = [];
  if (current.isDemo) notes.push('This is an example. The sources are made up to show how a report works.');
  if (current.pressure) notes.push('This post pushes you to share it. Check it first.');
  if (current.skipped) notes.push(`This is a long text, so ${current.skipped} more ${current.skipped === 1 ? 'sentence is' : 'sentences are'} not listed. Paste it in parts to see the rest.`);
  $('#reportNotes').innerHTML = notes.map(note => `<div class="demo-flag">${note}</div>`).join('')
    + (current.sourceUrl ? `<div class="demo-flag">Original post: <a href="${escapeHTML(current.sourceUrl)}" target="_blank" rel="noopener noreferrer">${escapeHTML(current.sourceUrl)}</a></div>` : '');

  $('#claimsList').innerHTML = claims.length ? claims.map(claimHTML).join('') : '<div class="empty">There are no claims left in this report.</div>';
  $('#mutationSection').style.display = current.isDemo ? 'block' : 'none';
}

function openReport(report) {
  current = report;
  renderReport();
  history.replaceState(null, '', '#report=' + report.id);
  route('report');
}

function updateReport() {
  const saved = saveReport(current);
  renderReport();
  return saved;
}

function renderHistory() {
  const reports = loadHistory();
  const head = $('#history .simple-head');
  let clearBtn = $('#clearHistoryBtn');
  if (!clearBtn) {
    clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.id = 'clearHistoryBtn';
    clearBtn.className = 'history-clear-btn';
    clearBtn.textContent = 'Delete all';
    clearBtn.addEventListener('click', () => {
      if (!confirm('Delete all saved reports?')) return;
      try {
        localStorage.removeItem(HISTORY_KEY);
      } catch {
        showToast('Your browser blocked storage. History could not be cleared.');
        return;
      }
      current = null;
      renderHistory();
      $('#history .empty')?.focus();
      showToast('History cleared');
    });
    head.appendChild(clearBtn);
  }
  clearBtn.hidden = !reports.length;
  $('#historyList').innerHTML = reports.length
    ? reports.map(report => {
      const checkable = report.claims.filter(claim => claimStatus(claim).status !== 'OPINION');
      const sourced = checkable.filter(claim => claim.evidence.length).length;
      const dateLabel = new Date(report.date).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' });
      return `<div class="history-card" data-id="${escapeHTML(report.id)}"><button type="button" class="history-open" data-action="open-report"><h3>${escapeHTML(report.title)}</h3><p>${escapeHTML(dateLabel)} · ${report.claims.length} ${report.claims.length === 1 ? 'claim' : 'claims'}</p><span>${sourced} of ${checkable.length} have a source</span></button><button type="button" class="history-delete" data-action="delete-report" aria-label="Delete report from ${escapeHTML(dateLabel)}">Delete</button></div>`;
    }).join('')
    : '<div class="empty" tabindex="-1">No reports yet. Check a post and it will show up here.</div>';
}

// ---------- Actions ----------

function analyze() {
  const text = $('#claimInput').value.trim();
  const sourceUrl = $('#sourceUrl').value.trim();
  if (!text) { showToast('Paste some text first'); $('#claimInput').focus(); return; }
  if (webAddress(text) && !/\s/.test(text)) { showToast("ClaimLens can't open links. Paste the text of the post."); $('#claimInput').focus(); return; }
  if (sourceUrl && !webAddress(sourceUrl)) { showToast('The link must start with http:// or https://'); $('#sourceUrl').focus(); return; }

  const isDemo = text === DEMO_TEXT;
  const result = isDemo ? { claims: structuredClone(DEMO_CLAIMS), skipped: 0, pressure: false } : extractClaims(text);
  if (!result.claims.length) { showToast('No claims found. Paste at least one full sentence.'); return; }

  const report = { id: Date.now().toString(36), title: text.slice(0, 80), date: new Date().toISOString(), sourceUrl: webAddress(sourceUrl), isDemo, ...result };
  saveReport(report);
  openReport(report);
}

$('#analyzeBtn').addEventListener('click', analyze);
$('#claimInput').addEventListener('input', event => { $('#charCount').textContent = `${event.target.value.length.toLocaleString('en')} characters`; });

function setInput(text) {
  $('#claimInput').value = text;
  $('#sourceUrl').value = '';
  $('#claimInput').dispatchEvent(new Event('input'));
  $('#claimInput').focus();
}
$('#clearBtn').addEventListener('click', () => setInput(''));
$('#exampleBtn').addEventListener('click', () => { setInput(DEMO_TEXT); showToast('Example loaded'); });

$('#claimsList').addEventListener('input', event => {
  if (!event.target.matches('[data-query]')) return;
  const card = event.target.closest('[data-claim]');
  current.claims[card.dataset.claim].query = event.target.value;
  card.querySelector('.search-links').innerHTML = linksHTML(event.target.value);
  saveReport(current);
});

$('#claimsList').addEventListener('submit', event => {
  event.preventDefault();
  const index = event.target.closest('[data-claim]').dataset.claim;
  const data = Object.fromEntries(new FormData(event.target));
  const title = data.title.trim();
  const url = webAddress(data.url);
  if (data.url.trim() && !url) { showToast('The source link must start with http:// or https://'); event.target.url.focus(); return; }
  if (!title && !url) { showToast('Enter a source name or link'); event.target.title.focus(); return; }
  current.claims[index].evidence.push({ title: title || new URL(url).hostname, url, relationship: data.relationship, excerpt: data.excerpt.trim() });
  const saved = updateReport();
  $(`[data-claim="${index}"] summary`).focus();
  if (saved) showToast('Source added');
});

function restoreClaimFocus(target) {
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}

$('#claimsList').addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const index = Number(button.closest('[data-claim]').dataset.claim);
  const claim = current.claims[index];
  const { action, source } = button.dataset;
  if (action === 'remove-source') {
    claim.evidence.splice(source, 1);
    const saved = updateReport();
    restoreClaimFocus($(`[data-claim="${index}"] summary`));
    if (saved) showToast('Source removed');
  } else if (action === 'toggle-opinion') {
    claim.opinion = !claim.opinion;
    updateReport();
    restoreClaimFocus($(`[data-claim="${index}"] [data-action="toggle-opinion"]`));
  } else if (action === 'remove-claim') {
    current.claims.splice(index, 1);
    const saved = updateReport();
    const next = Math.min(index, current.claims.length - 1);
    const target = next < 0 ? $('#claimsList .empty') : $(`[data-claim="${next}"] h3`);
    target.tabIndex = -1;
    restoreClaimFocus(target);
    if (saved) showToast('Claim removed');
  }
});

$('#historyList').addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const card = button.closest('[data-id]');
  const id = card?.dataset.id;
  if (!id) return;
  if (button.dataset.action === 'delete-report') {
    const index = $$('#historyList .history-card').indexOf(card);
    const reports = loadHistory().filter(item => item.id !== id);
    try {
      if (reports.length) localStorage.setItem(HISTORY_KEY, JSON.stringify(reports));
      else localStorage.removeItem(HISTORY_KEY);
    } catch {
      showToast('Your browser blocked storage. Report could not be deleted.');
      return;
    }
    if (current?.id === id) current = null;
    renderHistory();
    const nextButtons = $$('#historyList .history-delete');
    if (nextButtons.length) nextButtons[Math.min(index, nextButtons.length - 1)].focus();
    else $('#history .empty')?.focus();
    showToast('Report deleted');
    return;
  }
  const report = loadHistory().find(item => item.id === id);
  if (report) openReport(report);
});

$('#copyBtn').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(toMarkdown(current)); showToast('Report copied'); }
  catch { showToast('Your browser blocked copying. Select the text instead.'); }
});

$$('.back-btn').forEach(button => button.addEventListener('click', () => route('home')));
$$('.topbar nav a, .topbar .brand').forEach(link => link.addEventListener('click', event => {
  event.preventDefault();
  history.replaceState(null, '', link.hash);
  route(link.hash.slice(1));
}));

let hasThemeChoice = false;
$('#themeBtn').addEventListener('click', () => {
  hasThemeChoice = true;
  const dark = document.body.classList.toggle('dark');
  try { localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light'); }
  catch { showToast('Theme changed, but the preference was not saved.'); }
});
let savedTheme = null;
try {
  savedTheme = localStorage.getItem(THEME_KEY);
} catch { /* Storage is unavailable; fall back to the system theme. */ }
if (savedTheme === 'dark' || savedTheme === 'light') {
  hasThemeChoice = true;
  document.body.classList.toggle('dark', savedTheme === 'dark');
} else if (typeof window.matchMedia === 'function') {
  const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
  if (colorScheme.matches) document.body.classList.add('dark');
  if (typeof colorScheme.addEventListener === 'function') {
    colorScheme.addEventListener('change', event => {
      if (!hasThemeChoice) document.body.classList.toggle('dark', event.matches);
    });
  }
}

const savedId = location.hash.match(/^#report=(.+)$/)?.[1];
const savedReport = savedId && loadHistory().find(item => item.id === savedId);
if (savedReport) openReport(savedReport);
else if (['#history', '#about'].includes(location.hash)) route(location.hash.slice(1));

pageLoaded = true;