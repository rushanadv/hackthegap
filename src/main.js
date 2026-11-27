import '@fontsource-variable/geist';
import '@fontsource/instrument-serif/latin-400.css';
import '@fontsource/instrument-serif/latin-400-italic.css';
import './style.css';
import { categories, extractBill, money, quantity } from './bill.js';
import { icon } from './icons.js';

const uploadScreen = document.querySelector('#upload-screen');
const reviewScreen = document.querySelector('#review-screen');
const dropZone = document.querySelector('#drop-zone');
const dropMessage = document.querySelector('#drop-message');
const fileInput = document.querySelector('#file-input');
const sourceDialog = document.querySelector('#source-dialog');
const liveStatus = document.querySelector('#live-status');
const compact = matchMedia('(max-width: 800px)');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const sampleUrl = `${import.meta.env.BASE_URL}sample-bill.pdf`;
const maxSize = 30 * 1024 * 1024;

document.querySelector('.brand-icon').innerHTML = icon('brand', 23);
document.querySelector('.privacy-icon').innerHTML = icon('lock', 15);
document.querySelector('.upload-icon').innerHTML = icon('upload', 18);
document.querySelector('.sample-arrow').innerHTML = icon('right', 15);

let documentState = null;
let busy = false;
let filter = 'all';
let openRows = new Set();
let sourcePage = 1;
let sourceFocus = null;
let sourceVisible = false;
let renderTask = null;
let renderSequence = 0;
let entranceSequence = 0;
let dragDepth = 0;
let transitioning = false;

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));
const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const amountText = amount => amount === null ? 'Unavailable' : money(amount);
const pageAction = (page, y, label = `Open page ${page}`) =>
  `<button class="button button-text source-link" type="button" data-source-page="${page}"${Number.isFinite(y) ? ` data-source-y="${y}"` : ''}>${icon('file', 15)}${escapeHtml(label)}</button>`;

function announce(message) {
  liveStatus.textContent = message;
}

function feedback(message = '', kind = 'info') {
  const target = reviewScreen.hidden ? document.querySelector('#upload-feedback') : document.querySelector('#review-feedback');
  if (!target) return;
  target.innerHTML = message ? `<p class="feedback feedback-${kind}">${icon(kind === 'error' ? 'info' : 'file', 16)}<span>${escapeHtml(message)}</span></p>` : '';
  if (message) announce(message);
}

function setBusy(value) {
  busy = value;
  dropZone.classList.toggle('is-reading', value);
  dropZone.setAttribute('aria-busy', String(value));
  for (const button of document.querySelectorAll('[data-pick], [data-sample], [data-home]')) {
    button.disabled = value;
  }
}

function dispose(state) {
  if (!state) return;
  URL.revokeObjectURL(state.url);
  void state.pdf.destroy().catch(() => {});
}

class BillError extends Error {}

async function loadBill(file, fictional = false) {
  if (busy || transitioning) return;
  if (!fictional && (!file || !/\.pdf$/i.test(file.name) && file.type !== 'application/pdf')) {
    feedback('Choose a PDF file to continue.', 'error');
    return;
  }
  if (file?.size > maxSize) {
    feedback('This PDF is larger than 30 MB. Try a smaller copy.', 'error');
    return;
  }

  const previousFocus = document.activeElement;
  setBusy(true);
  let pdfTask;
  let state;
  try {
    feedback(fictional ? 'Opening the fictional sample bill…' : 'Opening your PDF…');
    if (fictional) {
      const response = await fetch(sampleUrl);
      if (!response.ok) throw new BillError('The sample bill could not be loaded. Try again or upload a bill.');
      file = new File([await response.blob()], 'Cedar Grove Hospital.pdf', { type: 'application/pdf' });
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const header = new TextDecoder().decode(bytes.subarray(0, 1024));
    if (!header.includes('%PDF-')) throw new BillError('This file could not be opened as a PDF. Try downloading a fresh copy.');
    const { openPdf } = await import('./pdf.js');
    pdfTask = openPdf(bytes);
    const pdf = await pdfTask.promise;
    if (pdf.numPages > 150) throw new BillError('This bill has more than 150 pages. Try a copy with just the billing pages.');
    const bill = await extractBill(pdf, (page, pages) => feedback(`Reading page ${page} of ${pages}…`));
    if (!bill.textPages) throw new BillError('This PDF has no readable text. Try a text-based copy from the hospital.');
    if (!bill.hasItemisedCharges && !bill.total && !bill.due && !bill.insurer) {
      throw new BillError('No readable charges or totals were found. Try a text-based, itemised bill from the hospital.');
    }
    state = { bill, pdf, fictional, name: file.name, url: URL.createObjectURL(file) };
  } catch (error) {
    if (pdfTask) void pdfTask.destroy().catch(() => {});
    const message = error instanceof BillError ? error.message
      : error.name === 'PasswordException' ? 'This PDF is password-protected. Try an unlocked copy.'
      : fictional ? 'The sample bill could not be opened. Try again or upload a bill.'
      : 'This PDF could not be read. Try a fresh, text-based copy from the hospital.';
    feedback(message, 'error');
  } finally {
    setBusy(false);
  }
  if (state) await showReview(state);
  else if (previousFocus?.isConnected && previousFocus.matches('[data-pick], [data-sample]')) {
    previousFocus.focus({ preventScroll: true });
  }
}

async function showReview(state) {
  const initial = uploadScreen.hidden === false;
  const sequence = ++entranceSequence;
  closeSource(false);
  dispose(documentState);
  documentState = state;
  sourcePage = 1;
  filter = 'all';
  openRows = new Set();
  if (initial && !reducedMotion.matches) {
    transitioning = true;
    dropZone.classList.add('tray-opening');
    const animation = dropZone.getAnimations().find(item => item.animationName === 'open-tray');
    if (animation) await animation.finished.catch(() => {});
    dropZone.classList.remove('tray-opening');
    transitioning = false;
  }
  if (sequence !== entranceSequence) return;
  uploadScreen.hidden = true;
  reviewScreen.hidden = false;
  renderReview();
  document.querySelector('#review-title').focus({ preventScroll: true });
  window.scrollTo(0, 0);
  const checks = state.bill.chargeFlags.length + state.bill.totalsFlags.length;
  announce(`Bill ready. ${plural(state.bill.charges.length, 'line item')}. ${plural(checks, 'review check')}.`);
}

function home() {
  if (busy || transitioning || !documentState) return;
  entranceSequence++;
  closeSource(false);
  dispose(documentState);
  documentState = null;
  reviewScreen.hidden = true;
  reviewScreen.replaceChildren();
  uploadScreen.hidden = false;
  feedback();
  document.querySelector('#hero-title').focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function metric(label, value, note, className = '') {
  return `<div class="metric ${className}">
    <dt>${label}</dt>
    <dd class="metric-value${value === null ? ' metric-missing' : ''}">${value === null ? 'Unavailable' : money(value)}</dd>
    <dd class="metric-note">${note}</dd>
  </div>`;
}

function renderReview() {
  const { bill, name, fictional } = documentState;
  const printed = item => item ? `Read from bill · Page ${item.page}` : 'No clear printed value';
  const count = bill.chargeFlags.length + bill.totalsFlags.length;
  const partial = bill.notices.length || bill.unreadable.length;
  const calcNote = partial ? 'Calculated from readable amounts' : 'Calculated from extracted charges';
  reviewScreen.innerHTML = `
    <div class="review-heading">
      <div>
        <h1 id="review-title" tabindex="-1">Bill review</h1>
        <p class="document-name">${icon('file', 17)}<span>${escapeHtml(name)}</span><span class="document-meta">${plural(bill.numPages, 'page')}${fictional ? ' · Fictional sample' : ''}</span></p>
      </div>
      <div class="review-actions">
        <button class="button button-outline" type="button" data-source-toggle aria-controls="${compact.matches ? 'source-dialog' : 'desktop-source'}" aria-expanded="false">${icon('file', 17)}<span>View source PDF</span></button>
        <button class="button button-primary" type="button" data-pick>${icon('upload', 17)}Replace bill</button>
      </div>
    </div>
    <div id="review-feedback"></div>
    <dl class="summary-grid" aria-label="Bill summary">
      ${metric('Billed total', bill.total?.value ?? null, printed(bill.total), 'metric-main')}
      ${bill.insurer ? metric('Insurer payment', bill.insurer.value, printed(bill.insurer)) : ''}
      ${bill.due ? metric('Patient amount due', bill.due.value, printed(bill.due)) : ''}
      ${metric('Extracted charges', bill.calculated, calcNote)}
    </dl>
    <div class="review-workspace" id="review-workspace">
      <section class="breakdown" aria-labelledby="breakdown-title">
        <div class="breakdown-heading">
          <div><h2 id="breakdown-title">Charge breakdown</h2>
          <p>${plural(bill.charges.length, 'line item')}</p></div>
          <div class="filters" role="group" aria-label="Filter charges">
            <button type="button" data-filter="all" aria-pressed="true">All charges</button>
            <button type="button" data-filter="review" aria-pressed="false">Needs review <span class="filter-count" aria-label="${plural(count, 'check')}">${count}</span></button>
          </div>
        </div>
        ${dataNotices(bill)}
        <div id="charge-results"></div>
      </section>
      <div id="desktop-source"></div>
    </div>`;
  renderResults();
  reviewScreen.classList.remove('review-enter');
  if (!reducedMotion.matches) {
    void reviewScreen.offsetWidth;
    reviewScreen.classList.add('review-enter');
  }
}

function dataNotices(bill) {
  const missing = bill.unreadable.length;
  if (!bill.notices.length && !missing && bill.hasItemisedCharges) return '';
  const rows = [
    ...(!bill.hasItemisedCharges ? ['This PDF has readable totals, but no itemised charges were identified. Try an itemised copy from the hospital.'] : []),
    ...(missing ? [`${plural(missing, 'line item')} ${missing === 1 ? 'has' : 'have'} missing or unreadable data. Open the rows to check the PDF.`] : []),
  ];
  return `<details class="data-notice" open>
    <summary>${icon('info', 17)}Missing or unreadable data</summary>
    <ul>${rows.map(text => `<li>${escapeHtml(text)}</li>`).join('')}${bill.notices.map(notice => `
      <li>${escapeHtml(notice.text)}${notice.original ? `<br><span class="original-unreadable">${escapeHtml(notice.original)}</span>` : ''}
      ${notice.page ? pageAction(notice.page, notice.y) : ''}</li>`).join('')}</ul>
  </details>`;
}

function reviewFlag(flag, headingLevel = 'strong') {
  return `<div class="review-flag">
    <${headingLevel} class="flag-title">${icon('review', 16)}${escapeHtml(flag.title)}</${headingLevel}>
    <p>${escapeHtml(flag.evidence)}</p>
    <p class="flag-question"><span>Ask the billing desk</span>${escapeHtml(flag.question)}</p>
    ${flag.page ? pageAction(flag.page, flag.y) : ''}
  </div>`;
}

function chargeRow(row) {
  const missing = row.amount === null || row.missingDescription || row.missingDetail;
  const meta = [row.date, row.count === null ? null : `Qty ${quantity(row.count)}`].filter(Boolean).join(' · ');
  const rowOpen = openRows.has(row.id) || filter === 'review';
  return `<details class="charge-row" data-charge="${row.id}"${rowOpen ? ' open' : ''}>
    <summary>
      <span class="charge-description">
        <span class="charge-name">${escapeHtml(row.name)}</span>
        <span class="mobile-charge-meta">${escapeHtml(meta || 'No date or quantity shown')}</span>
        ${row.flags.length ? `<span class="row-flag">${icon('review', 13)}Needs review</span>` : ''}
        ${missing ? '<span class="row-missing">Missing data</span>' : ''}
      </span>
      <span class="charge-meta">${escapeHtml(meta || '—')}</span>
      <span class="charge-amount${row.amount === null ? ' missing-amount' : ''}">${amountText(row.amount)}</span>
      <span class="row-chevron">${icon('chevron', 16)}</span>
    </summary>
    <div class="charge-detail">
      <dl class="detail-grid">
        <div class="original-detail"><dt>Original bill wording</dt><dd>${escapeHtml(row.original)}</dd></div>
        ${row.rate !== null ? `<div><dt>Unit rate</dt><dd>${money(row.rate)}</dd></div>` : ''}
        <div><dt>Source</dt><dd>${pageAction(row.page, row.y)}</dd></div>
      </dl>
      ${row.flags.map(flag => reviewFlag(flag)).join('')}
    </div>
  </details>`;
}

function renderResults() {
  const { bill } = documentState;
  const rows = filter === 'review' ? bill.charges.filter(row => row.flags.length > 0) : bill.charges;
  const results = document.querySelector('#charge-results');
  const checks = bill.totalsFlags.length
    ? `<section class="total-checks" aria-label="Totals to review">${bill.totalsFlags.map(flag => reviewFlag(flag, 'h3')).join('')}</section>` : '';
  if (filter === 'review' && !rows.length && !checks) {
    results.innerHTML = `<p class="no-results">${icon('check', 19)}No charges were flagged by the available checks.</p>`;
    return;
  }
  results.innerHTML = `${checks}${categories.map(category => {
    const group = rows.filter(row => row.category === category);
    if (!group.length) return '';
    const subtotal = group.reduce((sum, row) => sum + (row.amount ?? 0), 0);
    const complete = group.every(row => row.amount !== null);
    return `<section class="charge-group" aria-label="${category}">
      <div class="group-heading">
        <h3>${category}</h3><span>${complete ? money(subtotal) : 'Partial total'}</span>
      </div>
      <div class="group-columns" aria-hidden="true"><span>Charge</span><span>Date / quantity</span><span>Amount</span></div>
      ${group.map(chargeRow).join('')}
    </section>`;
  }).join('')}`;
}

function selectFilter(next) {
  if (filter === next) return;
  filter = next;
  for (const button of document.querySelectorAll('[data-filter]')) {
    button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
  }
  renderResults();
  const rows = filter === 'review'
    ? documentState.bill.charges.filter(row => row.flags.length).length
    : documentState.bill.charges.length;
  announce(`${plural(rows, 'line item')} shown.`);
}

function sourceMarkup() {
  return `<aside class="source-panel" id="source-panel" aria-labelledby="source-title">
    <div class="source-heading">
      <h2 id="source-title">Source PDF</h2>
      <button class="icon-button" type="button" data-source-close aria-label="Close source PDF">${icon('close', 20)}</button>
    </div>
    <div class="source-navigation">
      <button class="icon-button" type="button" data-pdf-step="-1" aria-label="Previous PDF page">${icon('left', 18)}</button>
      <span id="source-page-label" aria-live="polite"></span>
      <button class="icon-button" type="button" data-pdf-step="1" aria-label="Next PDF page">${icon('chevron', 18)}</button>
    </div>
    <div class="source-preview" id="source-preview" role="region" tabindex="0" aria-label="PDF page preview"></div>
    <div class="source-tools">
      <a class="button button-text source-original" id="source-original" target="_blank" rel="noopener">Open original PDF ${icon('external', 15)}</a>
      <button class="button button-text" type="button" data-zoom aria-controls="source-preview" aria-pressed="false">Zoom page</button>
    </div>
  </aside>`;
}

function toggleSourceControl(expanded) {
  const button = document.querySelector('[data-source-toggle]');
  if (!button) return;
  button.setAttribute('aria-expanded', String(expanded));
  button.querySelector('span').textContent = expanded ? 'Hide source PDF' : 'View source PDF';
}

function showSource(page, y, trigger) {
  if (!documentState) return;
  const wasVisible = sourceVisible;
  sourceFocus = trigger || sourceFocus;
  sourcePage = Math.min(documentState.pdf.numPages, Math.max(1, page));
  sourceVisible = true;
  if (!wasVisible) {
    const container = compact.matches ? sourceDialog : document.querySelector('#desktop-source');
    container.innerHTML = sourceMarkup();
    if (compact.matches) sourceDialog.showModal();
    else document.querySelector('#review-workspace').classList.add('source-open');
    toggleSourceControl(true);
  }
  void renderSourcePage(y);
  if (!wasVisible && !compact.matches) document.querySelector('[data-source-close]').focus({ preventScroll: true });
}

function closeSource(returnFocus = true) {
  if (!sourceVisible) return;
  sourceVisible = false;
  renderSequence++;
  renderTask?.cancel();
  renderTask = null;
  if (sourceDialog.open) sourceDialog.close();
  sourceDialog.replaceChildren();
  document.querySelector('#desktop-source')?.replaceChildren();
  document.querySelector('#review-workspace')?.classList.remove('source-open');
  toggleSourceControl(false);
  if (returnFocus) (sourceFocus?.isConnected ? sourceFocus : document.querySelector('[data-source-toggle]'))?.focus({ preventScroll: true });
  sourceFocus = null;
}

async function renderSourcePage(y) {
  const { pdf, url } = documentState;
  const pageNumber = sourcePage;
  const sequence = ++renderSequence;
  renderTask?.cancel();
  const preview = document.querySelector('#source-preview');
  if (!preview) return;
  preview.setAttribute('aria-busy', 'true');
  preview.innerHTML = '<p class="source-status" role="status">Opening source page…</p>';
  document.querySelector('#source-page-label').textContent = `Page ${pageNumber} of ${pdf.numPages}`;
  for (const button of document.querySelectorAll('[data-pdf-step]')) {
    button.disabled = pageNumber + Number(button.dataset.pdfStep) < 1 || pageNumber + Number(button.dataset.pdfStep) > pdf.numPages;
  }
  document.querySelector('#source-original').href = `${url}#page=${pageNumber}`;
  try {
    const page = await pdf.getPage(pageNumber);
    if (sequence !== renderSequence) return;
    const natural = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(2, 1200 / Math.max(natural.width, natural.height)) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `Preview of PDF page ${pageNumber}`);
    renderTask = page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport });
    await renderTask.promise;
    if (sequence !== renderSequence) return;
    const sheet = document.createElement('div');
    sheet.className = 'pdf-sheet';
    sheet.append(canvas);
    if (Number.isFinite(y) && y >= 0 && y <= 1) {
      const marker = document.createElement('span');
      marker.className = 'pdf-highlight';
      marker.style.top = `${y * 100}%`;
      marker.setAttribute('aria-hidden', 'true');
      sheet.append(marker);
    }
    preview.replaceChildren(sheet);
    if (Number.isFinite(y)) {
      preview.scrollTop = Math.max(0, sheet.offsetHeight * y - preview.clientHeight / 2);
    } else {
      preview.scrollTop = 0;
    }
  } catch {
    if (sequence !== renderSequence) return;
    preview.innerHTML = '<p class="source-status">This page preview could not open. Use the original PDF below.</p>';
  } finally {
    if (sequence === renderSequence) {
      renderTask = null;
      preview.setAttribute('aria-busy', 'false');
    }
  }
}

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.matches('[data-pick]')) fileInput.click();
  if (button.matches('[data-sample]')) void loadBill(null, true);
  if (button.matches('[data-home]')) home();
  if (button.matches('[data-filter]')) selectFilter(button.dataset.filter);
  if (button.matches('[data-source-toggle]')) {
    if (sourceVisible) closeSource();
    else showSource(sourcePage, undefined, button);
  }
  if (button.matches('[data-source-page]')) showSource(Number(button.dataset.sourcePage), Number(button.dataset.sourceY), button);
  if (button.matches('[data-source-close]')) closeSource();
  if (button.matches('[data-zoom]')) {
    const zoomed = button.getAttribute('aria-pressed') === 'false';
    button.setAttribute('aria-pressed', String(zoomed));
    const preview = document.querySelector('#source-preview');
    preview.classList.toggle('source-zoomed', zoomed);
    const marker = preview.querySelector('.pdf-highlight');
    if (marker) preview.scrollTop = Math.max(0, marker.offsetTop - preview.clientHeight / 2);
  }
  if (button.matches('[data-pdf-step]') && !button.disabled) {
    sourcePage += Number(button.dataset.pdfStep);
    void renderSourcePage();
    if (button.disabled) {
      document.querySelector(`[data-pdf-step="${-Number(button.dataset.pdfStep)}"]`)?.focus();
    }
  }
});

fileInput.addEventListener('change', () => {
  const [file] = fileInput.files;
  fileInput.value = '';
  if (file) void loadBill(file);
});

reviewScreen.addEventListener('toggle', event => {
  const row = event.target;
  if (filter !== 'all' || !row.matches('[data-charge]')) return;
  if (row.open) openRows.add(row.dataset.charge);
  else openRows.delete(row.dataset.charge);
}, true);

sourceDialog.addEventListener('cancel', event => {
  event.preventDefault();
  closeSource();
});
sourceDialog.addEventListener('click', event => {
  if (event.target === sourceDialog) closeSource();
});
compact.addEventListener('change', () => {
  if (sourceVisible) closeSource();
  document.querySelector('[data-source-toggle]')?.setAttribute('aria-controls', compact.matches ? 'source-dialog' : 'desktop-source');
});

function resetDrag() {
  dragDepth = 0;
  dropZone.classList.remove('is-dragging');
  dropMessage.textContent = 'Drag and drop your bill here';
}

const hasFiles = event => Array.from(event.dataTransfer?.types ?? []).includes('Files');

dropZone.addEventListener('dragenter', event => {
  if (!hasFiles(event) || busy) return;
  dragDepth++;
  dropZone.classList.add('is-dragging');
  dropMessage.textContent = 'Release to read your bill';
});
dropZone.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) resetDrag();
});
window.addEventListener('dragover', event => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = !busy && !transitioning && event.target.closest?.('#drop-zone') ? 'copy' : 'none';
});
window.addEventListener('drop', event => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  resetDrag();
  if (!event.target.closest?.('#drop-zone') || busy || transitioning) return;
  const [file, extra] = event.dataTransfer.files;
  if (extra) feedback('Drop one PDF at a time.', 'error');
  else if (file) void loadBill(file);
});
