const { extractClaims, notEnglish, findMatches, findFlags, claimStatus, searchLinks, webAddress, toMarkdown, toLinkData, fromLinkData, toBackup, fromBackup, reportsToAdd, RULES, RELATIONSHIPS, MAX_BACKUP } = ClaimLensEngine;

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];

const HISTORY_KEY = 'claimlens-local-history';
const THEME_KEY = 'claimlens-local-theme';
const PRACTICE_KEY = 'claimlens-local-practice-best';
const HISTORY_LIMIT = 12;
const LINK_TEXT_LIMIT = 20000;
const LONG_LINK = 2000;
const COMPARE_LIMIT = 5000;
const ROUND_SIZE = 6;
// A web page can't open a file on the computer, so links from a local copy go to the live site.
const SITE = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : 'https://steventeng2022.github.io/claimlens-local/';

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

const IMAGE_DISCLAIMER = 'Each status comes from the sources the reader added. It is not a verdict.';
const IMAGE_STYLES = {
  heading: { font: '700 32px sans-serif', lineHeight: 44, color: '#0e6b4f' },
  example: { font: '700 26px sans-serif', lineHeight: 36, color: '#845226' },
  claim: { font: '600 30px sans-serif', lineHeight: 42, color: '#13211d' },
  status: { font: '700 26px sans-serif', lineHeight: 36, color: '#13211d' },
  sources: { font: '600 24px sans-serif', lineHeight: 34, color: '#13211d' },
  source: { font: '400 24px sans-serif', lineHeight: 34, color: '#13211d' },
  disclaimer: { font: '600 24px sans-serif', lineHeight: 36, color: '#13211d' }
};

function imageCardSections(claim, isDemo) {
  const names = claim.evidence.slice(0, 3).map(item => item.title);
  const { status, label } = claimStatus(claim);
  const sections = [{ role: 'heading', text: 'ClaimLens — Reader’s report' }];
  if (current.shared) sections.push({ role: 'example', text: 'SOMEONE ELSE’S REPORT — opened from a link. Check the claims and sources yourself.' });
  if (isDemo) sections.push({ role: 'example', text: 'EXAMPLE REPORT — original example sources are made up.' });
  sections.push(
    { role: 'claim', text: `Claim: ${claim.text}` },
    { role: 'status', text: status === 'OPINION' ? 'Status: Opinion (not counted as a claim)' : `Status from reader-added sources: ${label}` },
    { role: 'sources', text: names.length ? `Source names (${names.length} of ${claim.evidence.length} shown):` : 'Source names: none added.' }
  );
  for (const name of names) sections.push({ role: 'source', text: `• ${name}` });
  sections.push({ role: 'disclaimer', text: IMAGE_DISCLAIMER });
  return sections;
}

function imageDescription(claim, isDemo) {
  return imageCardSections(claim, isDemo).map(section => section.text).join('\n');
}

// Wrap at word boundaries when possible; split a long word by whole
// graphemes (or code points on older browsers), never by UTF-16 units.
function wrapImageText(ctx, text, width) {
  const lines = [];
  const segmenter = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  for (const paragraph of text.split(/\r\n|\r|\n/)) {
    let line = '';
    for (const word of paragraph.match(/\S+/gu) || []) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width <= width) {
        line = next;
        continue;
      }
      if (line) { lines.push(line); line = ''; }
      const letters = segmenter ? segmenter.segment(word) : word;
      for (const item of letters) {
        const letter = typeof item === 'string' ? item : item.segment;
        if (line && ctx.measureText(line + letter).width > width) {
          lines.push(line);
          line = '';
        }
        if (ctx.measureText(letter).width > width) throw new RangeError('Image text does not fit');
        line += letter;
      }
    }
    lines.push(line);
  }
  return lines;
}

function renderClaimImage(claim, isDemo) {
  const sections = imageCardSections(claim, isDemo);
  // A single PNG has browser-dependent size limits. Keep the text
  // description complete and report oversized cards rather than clipping.
  if (sections.reduce((length, section) => length + section.text.length, 0) > 30000) {
    throw new RangeError('Image text does not fit');
  }
  const canvas = document.createElement('canvas');
  const padding = 56, gap = 14, maxHeight = 12000;
  canvas.width = 960;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  const blocks = sections.map(section => {
    const style = IMAGE_STYLES[section.role];
    ctx.font = style.font;
    return { style, lines: wrapImageText(ctx, section.text, canvas.width - 2 * padding) };
  });
  const height = padding * 2 + blocks.reduce((total, block) => total + block.lines.length * block.style.lineHeight + gap, 0) - gap;
  if (height > maxHeight) throw new RangeError('Image text does not fit');
  canvas.height = height;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#0e6b4f';
  ctx.fillRect(0, 0, canvas.width, 12);
  ctx.textBaseline = 'top';
  let y = padding;
  for (const { style, lines } of blocks) {
    ctx.font = style.font;
    ctx.fillStyle = style.color;
    for (const line of lines) {
      ctx.fillText(line, padding, y);
      y += style.lineHeight;
    }
    y += gap;
  }
  return canvas;
}

function downloadFile(blob, name) {
  let url;
  try {
    url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function saveClaimImage(claim, index, isDemo) {
  try {
    const canvas = renderClaimImage(claim, isDemo);
    canvas.toBlob(blob => {
      if (!blob) { showToast('Image unavailable. Copy the description instead.'); return; }
      try {
        downloadFile(blob, `claimlens-claim-${index + 1}.png`);
        showToast('Image ready to download');
      } catch {
        showToast('Image download unavailable. Copy the description instead.');
      }
    }, 'image/png');
  } catch (error) {
    showToast(error instanceof RangeError
      ? 'This claim is too long for one image. Copy the description or split the text.'
      : 'Image unavailable. Copy the description instead.');
  }
}

async function copyImageDescription(claim, index, isDemo) {
  try {
    await navigator.clipboard.writeText(imageDescription(claim, isDemo));
    showToast('Image description copied');
  } catch {
    const field = $(`#image-description-${index}`);
    field?.focus();
    field?.select();
    showToast('Your browser blocked copying. Select the description instead.');
  }
}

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
  // A report from a link is stored only when the reader asks for it.
  if (report.unsavedLink) return true;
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

function signsOf(claim) {
  return claim.opinion ? [] : RULES.filter(rule => claim.flags.includes(rule.id));
}

function matchesOf(claim) {
  const ids = signsOf(claim).map(rule => rule.id);
  return findMatches(claim.text).filter(match => ids.includes(match.id));
}

// Marks the words that caused each sign. The number after them is the number of the sign in the list below.
function claimTextHTML(claim) {
  const signs = signsOf(claim).map(rule => rule.id);
  const matches = matchesOf(claim);
  const cuts = [...new Set([0, claim.text.length, ...matches.flatMap(match => [match.start, match.end])])].sort((a, b) => a - b);
  let html = '';
  let open = false;
  cuts.forEach((cut, i) => {
    const ending = matches.filter(match => match.end === cut).map(match => signs.indexOf(match.id) + 1).sort((a, b) => a - b);
    // The list says the same in words, so a screen reader skips the number.
    if (ending.length) html += `<sup aria-hidden="true">${ending.join(',')}</sup>`;
    const marked = matches.some(match => match.start <= cut && cut < match.end);
    if (open && !marked) html += '</mark>';
    if (!open && marked) html += '<mark>';
    open = marked;
    html += escapeHTML(claim.text.slice(cut, cuts[i + 1] ?? cut));
  });
  return html;
}

// On the Practice page, picked holds the signs that the reader ticked.
function checksHTML(claim, picked) {
  const matches = matchesOf(claim);
  return signsOf(claim).map((rule, i) => {
    const words = [...new Set(matches.filter(match => match.id === rule.id).map(match => claim.text.slice(match.start, match.end)))];
    return `<li><strong>${i + 1}. ${rule.label}${picked ? ` <small>${picked.includes(rule.id) ? 'You spotted it' : 'You missed it'}</small>` : ''}</strong><span>${rule.ask}${words.length ? ` <span class="found">Found: ${words.map(word => `“${escapeHTML(word)}”`).join(', ')}</span>` : ''}</span></li>`;
  }).join('');
}

function toolsHTML(claim, index) {
  const checks = checksHTML(claim);
  return `${checks ? `<div class="evidence-label">What to check</div><ul class="checks">${checks}</ul>` : ''}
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
      <button class="share-btn" type="button" data-action="save-image">Save image</button>
      <button class="text-btn" type="button" data-action="toggle-opinion">${claim.opinion ? 'Mark as a claim' : 'Mark as opinion'}</button>
      <button class="text-btn" type="button" data-action="edit-claim">Edit or split</button>
      <button class="text-btn" type="button" data-action="remove-claim">Remove claim</button>
    </div>
    <details class="image-description">
      <summary>Image description</summary>
      <label class="field-label" for="image-description-${index}">Text description to copy with the image</label>
      <textarea class="field" id="image-description-${index}" rows="5" readonly>${escapeHTML(imageDescription(claim, current.isDemo))}</textarea>
      <button class="text-btn" type="button" data-action="copy-image-description">Copy image description</button>
    </details>`;
}

function claimHTML(claim, index) {
  const { status, label } = claimStatus(claim);
  const tone = { SUPPORTED: 'supported', CONTRADICTED: 'contradicted', UNVERIFIED: 'unverified', OPINION: 'opinion' }[status] || 'misleading';
  const showEvidence = !claim.opinion || claim.evidence.length;
  const attribution = claim.quoted === true
    ? `<p class="quote-attribution">Quoted statement — ${typeof claim.speaker === 'string' && claim.speaker.trim() ? `attributed to ${escapeHTML(claim.speaker)}` : 'speaker not identified'}. Who said it and whether it is true are separate questions.</p>`
    : '';
  return `<article class="claim-card" data-claim="${index}">
    <div class="claim-top"><span class="claim-num">Claim ${index + 1}</span><h3>${claimTextHTML(claim)}</h3><span class="status ${tone}">${escapeHTML(label)}</span></div>
    <div class="claim-body">
      ${attribution}
      ${!claim.opinion ? toolsHTML(claim, index) : ''}
      ${showEvidence ? `<div class="evidence-label">Sources (${claim.evidence.length})</div>
      ${claim.evidence.length ? `<div class="evidence-grid">${claim.evidence.map((item, i) => evidenceHTML(item, i)).join('')}</div>` : '<p class="no-evidence">No sources yet. Add one and the status will update.</p>'}` : `<p class="no-evidence">Opinions don't need evidence, so this one isn't counted.</p>`}
      ${formHTML(claim, index)}
    </div>
  </article>`;
}

function renderReport() {
  const { claims } = current;
  $('#report h2').textContent = current.shared ? "Someone else's report" : 'Your report';
  const counts = countStatuses(claims);
  const checkable = claims.filter(claim => claimStatus(claim).status !== 'OPINION');
  $('#reportDate').textContent = `Created ${new Intl.DateTimeFormat('en', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(current.date))}`;
  $('#claimTotal').textContent = claims.length;
  $('#sourcedCount').textContent = `${checkable.filter(claim => claim.evidence.length).length} / ${checkable.length}`;
  $('#supportedCount').textContent = counts.supported;
  $('#misleadingCount').textContent = counts.misleading;
  $('#unverifiedCount').textContent = counts.unverified;

  const notes = [];
  if (current.shared) {
    notes.push(`The claims, sources and key points come from the person who made this link. Check them yourself.${current.unsavedLink
      ? ' <strong>This report is not saved in your browser</strong>, and changes you make are lost when you leave. <button class="text-btn" type="button" id="saveShared">Save a copy</button>' : ''}`);
  }
  if (current.isDemo) notes.push('This is an example. The sources are made up to show how a report works.');
  if (current.notEnglish) notes.push('This text does not look like English. The warning signs only work for English, so a claim without one may still need checking.');
  if (current.pressure) notes.push('This post pushes you to share it. Check it first.');
  const more = current.more || [];
  if (current.skipped) {
    notes.push(`This is a long text, so ${current.skipped} more ${current.skipped === 1 ? 'sentence is' : 'sentences are'} not in the report. ${more.length
      ? `You can add ${more.length === 1 ? 'it' : 'them'} below the claims.${current.skipped > more.length ? ` Only the first ${more.length} are there, so paste the text in parts to see the rest.` : ''}`
      : 'Paste it in parts to see the rest.'}`);
  }
  $('#reportNotes').innerHTML = notes.map(note => `<div class="demo-flag">${note}</div>`).join('')
    + (current.sourceUrl ? `<div class="demo-flag">Original post: <a href="${escapeHTML(current.sourceUrl)}" target="_blank" rel="noopener noreferrer">${escapeHTML(current.sourceUrl)}</a></div>` : '');

  $('#claimsList').innerHTML = claims.length ? claims.map(claimHTML).join('') : '<div class="empty">There are no claims left in this report.</div>';
  $('#moreSentences').hidden = !more.length;
  $('#moreSentences summary').textContent = `${more.length} more ${more.length === 1 ? 'sentence' : 'sentences'}`;
  $('#moreList').innerHTML = more.map((text, i) => `<li><span id="more-${i}">${escapeHTML(text)}</span><button class="share-btn" type="button" id="add-more-${i}" data-more="${i}" aria-describedby="more-${i}">Add to report</button></li>`).join('');
  $('#mutationSection').style.display = current.isDemo ? 'block' : 'none';
}

function openReport(report, { push = true } = {}) {
  current = report;
  $('#moreSentences').open = false;
  renderReport();
  if (push) pushHash('#report=' + report.id);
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
  $('#backupBtn').hidden = !reports.length;
  $('#restoreNote').textContent = '';
  $('#historyList').innerHTML = reports.length
    ? reports.map(report => {
      const checkable = report.claims.filter(claim => claimStatus(claim).status !== 'OPINION');
      const sourced = checkable.filter(claim => claim.evidence.length).length;
      const dateLabel = new Date(report.date).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' });
      return `<div class="history-card" data-id="${escapeHTML(report.id)}"><button type="button" class="history-open" data-action="open-report"><h3>${escapeHTML(report.title)}</h3><p>${report.shared ? 'Made by someone else · ' : ''}${escapeHTML(dateLabel)} · ${report.claims.length} ${report.claims.length === 1 ? 'claim' : 'claims'}</p><span>${sourced} of ${checkable.length} have a source</span></button><button type="button" class="history-delete" data-action="delete-report" aria-label="Delete report from ${escapeHTML(dateLabel)}">Delete</button></div>`;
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

  const language = notEnglish(text);
  if (language === 'other-script') { showToast('ClaimLens only works with English text.'); $('#claimInput').focus(); return; }

  const isDemo = text === DEMO_TEXT;
  const result = isDemo ? { claims: structuredClone(DEMO_CLAIMS), skipped: 0, pressure: false } : extractClaims(text);
  if (!result.claims.length) { showToast('No claims found. Paste at least one full sentence.'); return; }

  const report = { id: Date.now().toString(36), title: text.slice(0, 80), date: new Date().toISOString(), sourceUrl: webAddress(sourceUrl), isDemo, notEnglish: Boolean(language), ...result };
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

// The code behind the bookmark. It runs on the page the reader is on, so it can't
// use anything from this file. It stops just past the limit to keep the address
// short; textFromLink then tells the reader.
function bookmarkCode(page) {
  return `(() => {
    const text = String(window.getSelection()).trim();
    if (!text) { alert('Select some text on a page first, then click this bookmark.'); return; }
    const part = [...text].slice(0, ${LINK_TEXT_LIMIT + 1}).join('');
    window.open(${JSON.stringify(page + '#text=')} + encodeURIComponent(part), '_blank', 'noopener');
  })()`;
}
$('#bookmarkLink').href = 'javascript:' + encodeURIComponent(bookmarkCode(SITE));

function textFromLink(encoded) {
  let text;
  try { text = decodeURIComponent(encoded); }
  catch { showToast('The text in that link is damaged. Paste it instead.'); return; }
  if ([...text].length > LINK_TEXT_LIMIT) { showToast(`That text is over ${LINK_TEXT_LIMIT.toLocaleString('en')} characters. Select a shorter part.`); return; }
  setInput(text);
}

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

const editor = $('#claimEditor');
const firstClaim = $('#firstClaim');
const secondClaim = $('#secondClaim');
let editingIndex;

function editClaim(index) {
  editingIndex = index;
  const claim = current.claims[index];
  firstClaim.value = claim.text;
  secondClaim.value = '';
  secondClaim.disabled = true;
  $('#secondPart').hidden = true;
  $('#splitOptions').hidden = false;
  $('#editSources').hidden = !claim.evidence.length;
  editor.showModal();
}

$('#cancelEdit').addEventListener('click', () => editor.close());
$('#splitClaim').addEventListener('click', () => {
  const at = firstClaim.selectionStart;
  // If the cursor is at either end, leave the first claim intact for editing.
  const before = firstClaim.value.slice(0, at).trim();
  const after = firstClaim.value.slice(at).trim();
  if (before && after) {
    firstClaim.value = before;
    secondClaim.value = after;
  }
  $('#splitOptions').hidden = true;
  $('#secondPart').hidden = false;
  secondClaim.disabled = false;
  secondClaim.focus();
});

$('#editForm').addEventListener('submit', event => {
  event.preventDefault();
  const original = current.claims[editingIndex];
  const fields = secondClaim.disabled ? [firstClaim] : [firstClaim, secondClaim];
  const empty = fields.find(field => !field.value.trim());
  if (empty) { empty.value = ''; empty.reportValidity(); return; }

  const claims = fields.map((field, i) => {
    const text = field.value.replace(/\s+/g, ' ').trim();
    // Preserve custom search words if the reader hasn't changed the text.
    if (i === 0 && text === original.text) return original;
    const base = i === 0 ? { ...original } : { evidence: [], opinion: false };
    // Edited text may no longer be a quote from the original speaker.
    delete base.quoted;
    delete base.speaker;
    return { ...base, text, flags: ClaimLensEngine.findFlags(text), query: ClaimLensEngine.keywords(text) };
  });
  current.claims.splice(editingIndex, 1, ...claims);
  editor.close();
  const saved = updateReport();
  const heading = $(`[data-claim="${editingIndex}"] h3`);
  heading.tabIndex = -1;
  restoreClaimFocus(heading);
  if (saved) showToast(claims.length === 2 ? 'Claim split' : 'Claim updated');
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
  if (action === 'save-image') {
    saveClaimImage(claim, index, current.isDemo);
  } else if (action === 'copy-image-description') {
    return copyImageDescription(claim, index, current.isDemo);
  } else if (action === 'remove-source') {
    claim.evidence.splice(source, 1);
    const saved = updateReport();
    restoreClaimFocus($(`[data-claim="${index}"] summary`));
    if (saved) showToast('Source removed');
  } else if (action === 'edit-claim') {
    // WebKit doesn't focus clicked buttons. Give the dialog a return target on cancel.
    button.focus({ preventScroll: true });
    editClaim(index);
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

$('#moreList').addEventListener('click', event => {
  const button = event.target.closest('[data-more]');
  if (!button) return;
  const index = Number(button.dataset.more);
  const [text] = current.more.splice(index, 1);
  const [speaker] = current.moreSpeakers?.splice(index, 1) || [];
  const added = ClaimLensEngine.newClaim(text);
  if (typeof speaker === 'string') Object.assign(added, { quoted: true, speaker });
  current.claims.push(added);
  current.skipped--;
  const saved = updateReport();
  // Stay in the list, so the reader can add several in a row.
  if (current.more.length) {
    restoreClaimFocus($(`#add-more-${Math.min(index, current.more.length - 1)}`));
  } else {
    const heading = $(`[data-claim="${current.claims.length - 1}"] h3`);
    heading.tabIndex = -1;
    restoreClaimFocus(heading);
  }
  if (saved) showToast(`Added as claim ${current.claims.length}`);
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

$('#backupBtn').addEventListener('click', () => {
  try {
    const day = new Date().toLocaleDateString('en-CA');
    downloadFile(new Blob([toBackup(loadHistory())], { type: 'application/json' }), `claimlens-backup-${day}.json`);
    showToast('Backup ready to download');
  } catch {
    showToast('Your browser blocked the download.');
  }
});

const countReports = count => `${count} ${count === 1 ? 'report' : 'reports'}`;

// Adds the reports of a backup file and returns what to tell the reader. Saved reports are never changed or removed.
async function restoreBackup(file) {
  let restored = null;
  try {
    if (file.size <= MAX_BACKUP) restored = fromBackup(new Uint8Array(await file.arrayBuffer()));
  } catch { /* The file can't be read. */ }
  if (!restored) return 'This file is damaged, too large or not a ClaimLens backup. Nothing was restored.';
  if (!restored.length) return 'There are no reports in this backup.';

  const saved = loadHistory();
  const added = reportsToAdd(saved, restored);
  if (!added.length) return 'Every report in this backup is already in your History.';
  const room = HISTORY_LIMIT - saved.length;
  if (room <= 0) return `Your History is full, so nothing was restored. It keeps ${countReports(HISTORY_LIMIT)}. Delete some and restore the backup again.`;
  if (added.length > room && !confirm(`There is room for ${countReports(room)}, and this backup has ${added.length} that are not in your History. Restore the ${room === 1 ? 'most recent one' : `${room} most recent`}? The reports you have now stay.`)) {
    return 'Nothing was restored.';
  }
  const fitting = added.slice(0, room);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify([...saved, ...fitting]));
  } catch {
    return 'Your browser storage is full or blocked. Nothing was restored.';
  }
  const known = restored.length - added.length;
  const left = added.length - fitting.length;
  return `${countReports(fitting.length)} restored.${known ? ` ${known} already in your History.` : ''}${left ? ` ${left} did not fit.` : ''}`;
}

$('#restoreBtn').addEventListener('click', () => $('#backupFile').click());
$('#backupFile').addEventListener('change', async event => {
  const input = event.target;
  const [file] = input.files;
  if (!file) return;
  const message = await restoreBackup(file);
  // Without this, choosing the same file again does nothing.
  input.value = '';
  renderHistory();
  $('#restoreNote').textContent = message;
});

$('#copyBtn').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(toMarkdown(current)); showToast('Report copied'); }
  catch { showToast('Your browser blocked copying. Select the text instead.'); }
});

const shareDialog = $('#shareDialog');
$('#shareBtn').addEventListener('click', () => {
  if (!current.claims.length) { showToast('There are no claims to share.'); return; }
  const data = toLinkData(current);
  if (!data) { showToast('This report is too long for a link. Use Copy report instead.'); return; }
  const link = `${SITE}#shared=${data}`;
  $('#shareLink').value = link;
  $('#longLink').hidden = link.length <= LONG_LINK;
  $('#longLink').textContent = `This link has ${link.length.toLocaleString('en')} characters. Some apps cut long links, so try it after you send it.`;
  shareDialog.showModal();
});
$('#cancelShare').addEventListener('click', () => shareDialog.close());
$('#shareForm').addEventListener('submit', async event => {
  event.preventDefault();
  try {
    await navigator.clipboard.writeText($('#shareLink').value);
    shareDialog.close();
    showToast('Link copied');
  } catch {
    $('#shareLink').focus();
    $('#shareLink').select();
    $('#shareError').hidden = false;
  }
});
shareDialog.addEventListener('close', () => { $('#shareError').hidden = true; });

$('#reportNotes').addEventListener('click', event => {
  if (!event.target.closest('#saveShared')) return;
  const { unsavedLink, ...copy } = current;
  if (!saveReport(copy)) return;
  current = copy;
  history.replaceState(null, '', '#report=' + copy.id);
  renderReport();
  const heading = $('#report h2');
  heading.tabIndex = -1;
  restoreClaimFocus(heading);
  showToast('Report saved');
});

// ---------- Compare ----------

function markedHTML(text, places, tag) {
  let html = '';
  let at = 0;
  for (const { start, end } of places) {
    html += `${escapeHTML(text.slice(at, start))}<${tag}>${escapeHTML(text.slice(start, end))}</${tag}>`;
    at = end;
  }
  return html + escapeHTML(text.slice(at));
}

$('#compareForm').addEventListener('submit', event => {
  event.preventDefault();
  const fields = [$('#originalText'), $('#postText')];
  const texts = fields.map(field => field.value.trim());
  const empty = fields.find((_, i) => !texts[i]);
  if (empty) { showToast('Paste both texts first'); empty.focus(); return; }
  const long = fields.find((_, i) => texts[i].length > COMPARE_LIMIT);
  if (long) { showToast(`Each text can have up to ${COMPARE_LIMIT.toLocaleString('en')} characters. Paste a shorter part.`); long.focus(); return; }

  const [original, post] = texts;
  const result = ClaimLensEngine.compareTexts(original, post);
  const list = (items, none) => items.length ? `<ul>${items.map(item => `<li>${item}</li>`).join('')}</ul>` : `<p>${none}</p>`;
  const sentence = ({ text, negations }) => markedHTML(text, negations, 'mark');
  const negations = result.negations.map(pair => `<p><strong>Original</strong> ${sentence(pair.original)}</p><p><strong>Post</strong> ${sentence(pair.post)}</p>`);
  const signs = RULES.filter(rule => result.signs.includes(rule.id)).map(rule => `<strong>${rule.label}</strong> ${rule.ask}`);
  $('#compareOutput').innerHTML = `<div class="compare-texts">
      <article><h3>Original</h3><p>${markedHTML(original, result.removed, 'del')}</p><small>${result.removed.length ? 'Crossed out: gone from the post, or moved' : 'Nothing is gone from the post'}</small></article>
      <article><h3>Post</h3><p>${markedHTML(post, result.added, 'ins')}</p><small>${result.added.length ? 'Underlined: new in the post, or moved' : 'Nothing is new in the post'}</small></article>
    </div>
    <div class="compare-lists">
      <section><h3>Numbers only in the post</h3>${list(result.numbers.map(escapeHTML), 'None found.')}</section>
      <section><h3>Careful words that are gone</h3>${list(result.careful.map(escapeHTML), 'None found.')}</section>
      <section><h3>A “not” that is only on one side</h3>${list(negations, 'None found.')}</section>
      <section><h3>New warning signs in the post</h3>${list(signs, 'None found.')}</section>
    </div>`;
  $('#compareResult').hidden = false;
  const heading = $('#compareResult h2');
  heading.tabIndex = -1;
  heading.focus();
});

// ---------- Practice ----------

const practiceDecks = { signs: [], plain: [] };
let round = null;

function shuffle(items) {
  const mixed = [...items];
  for (let i = mixed.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [mixed[i], mixed[j]] = [mixed[j], mixed[i]];
  }
  return mixed;
}

// Takes posts the reader has not seen yet, and starts again when they run out.
function drawPosts(kind, count) {
  const deck = practiceDecks[kind];
  if (deck.length < count) {
    const posts = ClaimLensPosts.filter(post => !deck.includes(post) && Boolean(findFlags(post).length) === (kind === 'signs'));
    deck.push(...shuffle(posts));
  }
  return deck.splice(0, count);
}

function bestScore() {
  try {
    const saved = localStorage.getItem(PRACTICE_KEY);
    return /^(?:\d{1,2}|100)$/.test(saved) ? Number(saved) : null;
  } catch { return null; }
}

function roundEndHTML() {
  const score = Math.round(100 * round.points / round.total);
  const best = bestScore();
  let note = `Your best score is ${best}%.`;
  if (best === null || score > best) {
    note = 'This is your best score so far.';
    try { localStorage.setItem(PRACTICE_KEY, String(score)); }
    catch { note = 'Your browser blocked storage, so this score is not saved.'; }
  }
  return `<h2>Round finished</h2>
    <p class="practice-score">You got ${round.points} of ${round.total} points (${score}%).</p>
    <p>${note}</p>
    <button class="primary-btn" type="button" data-action="start-round"><span>Play another round</span><b>→</b></button>`;
}

function answerHTML(post) {
  const { picked } = round;
  const flags = findFlags(post);
  const spotted = flags.filter(id => picked.includes(id)).length;
  const extra = RULES.filter(rule => picked.includes(rule.id) && !flags.includes(rule.id)).map(rule => `<strong>${rule.label}</strong>`);
  const heading = flags.length
    ? `You spotted ${spotted} of ${flags.length} ${flags.length === 1 ? 'sign' : 'signs'}`
    : picked.length ? 'ClaimLens found no warning signs' : 'Right, ClaimLens found no warning signs either';
  return `<h3>${heading}</h3>
    ${flags.length ? `<ul class="checks">${checksHTML({ text: post, flags }, picked)}</ul>` : '<p>Not every post has a warning sign.</p>'}
    ${extra.length ? `<p>You ${spotted ? 'also ' : ''}ticked ${extra.join(', ')}. ClaimLens did not find ${extra.length === 1 ? 'that' : 'those'} here. It only looks at the wording, so you may have noticed something it can't.</p>` : ''}
    <p>${flags.length ? 'A sign means "worth checking". It does not prove the post false.' : 'A post without signs is not proven true.'}</p>
    <button class="primary-btn" type="button" data-action="next-post"><span>${round.step + 1 < round.posts.length ? 'Next post' : 'See my score'}</span><b>→</b></button>`;
}

function questionHTML() {
  return `<form id="practiceForm">
      <fieldset><legend>What is worth checking?</legend>
        <div class="practice-signs">${RULES.map(rule => `<label><input type="checkbox" name="sign" value="${rule.id}"> ${rule.label}</label>`).join('')}</div>
      </fieldset>
      <div class="practice-answer">
        <button class="primary-btn" type="submit"><span>Check my answer</span><b>→</b></button>
        <button class="share-btn" type="button" data-action="nothing">Nothing stands out</button>
      </div>
    </form>`;
}

function renderPractice() {
  let html;
  if (!round) {
    const best = bestScore();
    html = `<p>A round has ${ROUND_SIZE} posts and takes about two minutes. You get a point for each sign you spot and lose one for each extra tick. A post without signs gives a point for “Nothing stands out”.</p>
      ${best === null ? '' : `<p>Your best score is ${best}%.</p>`}
      <button class="primary-btn" type="button" data-action="start-round"><span>Start</span><b>→</b></button>`;
  } else if (round.step === round.posts.length) {
    html = roundEndHTML();
  } else {
    const post = round.posts[round.step];
    html = `<h2>Post ${round.step + 1} of ${round.posts.length}</h2>
      <blockquote class="practice-post">${round.picked ? claimTextHTML({ text: post, flags: findFlags(post) }) : escapeHTML(post)}</blockquote>
      ${round.picked ? answerHTML(post) : questionHTML()}`;
  }
  $('#practiceRound').innerHTML = html;
}

function showPractice() {
  renderPractice();
  const heading = $(round.picked ? '#practiceRound h3' : '#practiceRound h2');
  heading.tabIndex = -1;
  heading.focus();
}

function checkAnswer(picked) {
  const flags = findFlags(round.posts[round.step]);
  const spotted = flags.filter(id => picked.includes(id)).length;
  round.picked = picked;
  round.points += flags.length ? Math.max(0, 2 * spotted - picked.length) : Number(!picked.length);
  round.total += flags.length || 1;
  showPractice();
}

$('#practiceRound').addEventListener('submit', event => {
  event.preventDefault();
  const picked = [...new FormData(event.target)].map(([, id]) => id);
  if (picked.length) checkAnswer(picked);
  else showToast('Tick what is worth checking, or choose “Nothing stands out”.');
});

$('#practiceRound').addEventListener('click', event => {
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (action === 'nothing') {
    checkAnswer([]);
    return;
  }
  if (action === 'start-round') {
    round = { posts: shuffle([...drawPosts('signs', ROUND_SIZE - 1), ...drawPosts('plain', 1)]), step: 0, picked: null, points: 0, total: 0 };
  } else if (action === 'next-post') {
    round.step++;
    round.picked = null;
  } else return;
  showPractice();
});

renderPractice();

function sameHash(a, b) {
  const norm = value => (!value || value === '#home') ? '#home' : value;
  return norm(a) === norm(b);
}

function pushHash(hash) {
  if (!sameHash(location.hash, hash)) history.pushState(null, '', hash);
}

$$('.back-btn').forEach(button => button.addEventListener('click', () => {
  pushHash('#home');
  route('home');
}));
$$('.topbar nav a, .topbar .brand').forEach(link => link.addEventListener('click', event => {
  event.preventDefault();
  pushHash(link.hash);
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

function syncFromHash() {
  if (editor.open) editor.close();
  if (shareDialog.open) shareDialog.close();
  const hash = location.hash;
  if (hash.startsWith('#shared=')) {
    const data = hash.slice('#shared='.length);
    // Coming back to a report that is still open keeps the reader's changes.
    const shared = current?.unsavedLink === data ? current : fromLinkData(data);
    if (shared) {
      openReport({ id: Date.now().toString(36), shared: true, unsavedLink: data, ...shared }, { push: false });
    } else {
      history.replaceState(null, '', '#home');
      route('home');
      showToast('That report link is damaged or too long.');
    }
    return;
  }
  if (hash.startsWith('#text=')) {
    history.replaceState(null, '', '#home');
    route('home');
    textFromLink(hash.slice('#text='.length));
    return;
  }
  const savedId = hash.match(/^#report=(.+)$/)?.[1];
  if (savedId) {
    const report = (current?.id === savedId && current) || loadHistory().find(item => item.id === savedId);
    if (report) {
      openReport(report, { push: false });
    } else {
      history.replaceState(null, '', '#home');
      route('home');
      showToast('That saved report is no longer available.');
    }
    return;
  }
  if (['#compare', '#practice', '#history', '#about'].includes(hash)) {
    route(hash.slice(1));
    return;
  }
  route('home');
}

window.addEventListener?.('hashchange', syncFromHash);
syncFromHash();

pageLoaded = true;