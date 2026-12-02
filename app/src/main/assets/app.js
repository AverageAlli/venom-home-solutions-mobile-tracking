'use strict';

const { statuses, categories, dayKey, dateFor, moneyInput, totals, activeOn } = Ledger;
const $ = selector => document.querySelector(selector);
const native = window.VenomStorage;
const screen = $('#screen');
const editor = $('#editor');
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const money = cents => currency.format(cents / 100);
const dateFormat = (key, options) => dateFor(key).toLocaleDateString('en-US', options);
const shortDate = key => dateFormat(key, { month: 'short', day: 'numeric' });
const fullDate = key => dateFormat(key, { weekday: 'long', month: 'long', day: 'numeric' });
const longMonth = key => dateFormat(key, { month: 'long', year: 'numeric' });
const icons = {
  home: '<path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-6h6v6"/>',
  jobs: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V4h8v3M3 12h18m-11 0v3h4v-3"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h2m4 0h2"/>',
  crew: '<circle cx="9" cy="7" r="3"/><path d="M2 21v-2a7 7 0 0 1 14 0v2zm14-17a3 3 0 0 1 0 6m2 4a6 6 0 0 1 4 5v2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  settings: '<path d="M4 5h16v14H4zM4 9h16m-10 4h4m-2 0v3"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  pin: '<path d="M19 10c0 5-7 10-7 10s-7-5-7-10a7 7 0 0 1 14 0z"/><circle cx="12" cy="10" r="2"/>',
  wallet: '<path d="M4 6h15v14H4zM4 6l13-3v3m2 5h-6v4h6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  quote: '<path d="M6 3h9l3 3v15H6zM14 3v4h4M9 11h6m-6 4h6"/>'
};
const icon = name => '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + icons[name] + '</svg>';
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));
const button = (label, action, cls = '', extra = '') => '<button type="button" class="button ' + cls + '" data-action="' + action + '" ' + extra + '>' + label + '</button>';
const attrs = (key, val) => 'data-' + key + '="' + esc(val) + '"';
const newId = () => globalThis.crypto.randomUUID ? crypto.randomUUID()
  : Array.from(crypto.getRandomValues(new Uint32Array(4)), part => part.toString(16).padStart(8, '0')).join('-');
const today = () => dayKey();
const dateRange = job => job.date
  ? shortDate(job.date) + (job.endDate && job.endDate !== job.date ? ' – ' + shortDate(job.endDate) : '') + (job.time ? ' · ' + timeLabel(job.time) : '')
  : 'Unscheduled';

function timeLabel(time) {
  const [hour, minute] = time.split(':');
  return (Number(hour) % 12 || 12) + ':' + minute + (Number(hour) < 12 ? ' AM' : ' PM');
}

let data = Ledger.empty();
let loadFailed = false;
try {
  const stored = native ? native.read() : (localStorage.getItem('venom-v1') || '');
  if (stored === null) throw Error('Unable to load records.');
  if (stored) data = Ledger.parse(stored);
} catch {
  loadFailed = true;
}

let tab = 'overview';
let selectedJob = '';
let period = 'month';
let reportDate = today();
let calendarDate = today();
let jobFilter = 'all';
let searchTerm = '';
let toastTimer;
let submitEditor;
const tabs = [['overview', 'Overview', 'home'], ['jobs', 'Jobs', 'jobs'],
  ['calendar', 'Calendar', 'calendar'], ['crew', 'Helpers', 'crew']];

window.announce = message => {
  clearTimeout(toastTimer);
  if (editor.open) {
    editor.querySelector('.dialog-toast').textContent = message;
    return;
  }
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('visible');
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 3500);
};

function commit(change, recovery = false) {
  if (loadFailed && !recovery) throw Error('Restore a backup before making changes.');
  const next = JSON.parse(JSON.stringify(recovery ? change : data));
  if (!recovery) change(next);
  const encoded = JSON.stringify(next);
  Ledger.parse(encoded);
  if (native) {
    if (!native.save(encoded)) throw Error('Could not save data. Check available phone storage.');
  } else {
    localStorage.setItem('venom-v1', encoded);
  }
  data = next;
  loadFailed = false;
}

function go(next, job = '') {
  tab = next;
  selectedJob = job;
  render();
  window.scrollTo(0, 0);
}

function title(label, subtitle, action = '') {
  return '<div class="heading"><div><h1>' + label + '</h1><p>' + subtitle + '</p></div>' + action + '</div>';
}

function empty(symbol, heading, description, action = '') {
  return '<div class="empty"><span class="empty-icon">' + icon(symbol) + '</span><h3>' + heading + '</h3><p>' + description + '</p>' + action + '</div>';
}

function render() {
  $('#tabs').innerHTML = tabs.map(([id, label, symbol]) => '<button data-tab="' + id + '" '
    + (id === tab ? 'aria-current="page"' : '') + '>' + icon(symbol) + '<span>' + label + '</span></button>').join('');
  const currentJob = data.jobs.find(job => job.id === selectedJob);
  const content = tab === 'jobs' ? (currentJob ? jobDetail(currentJob) : jobsList()) :
    tab === 'calendar' ? calendar() : tab === 'crew' ? crew() : overview();
  screen.innerHTML = (loadFailed ? '<p class="notice">Saved records could not be opened. Restore a backup from Data &amp; backups.</p>' : '') + content;
  if (tab === 'jobs' && !currentJob) updateJobResults();
}

function stat(label, value, cls = '') {
  return labeledValue(label, money(value), cls);
}

function labeledValue(label, value, cls = '') {
  return '<div class="stat"><span>' + label + '</span><strong class="' + cls + '">' + value + '</strong></div>';
}

function overview() {
  const prefix = reportDate.slice(0, period === 'month' ? 7 : 4);
  const summary = totals(data.jobs.flatMap(job => job.entries), prefix);
  const upcoming = data.jobs.filter(job => job.date && (job.endDate || job.date) >= today()
    && !['done', 'canceled'].includes(job.status)).sort(scheduleOrder);
  const label = period === 'month' ? longMonth(reportDate) : prefix;
  return title('Overview', fullDate(today()), button(icon('plus') + ' New job', 'new-job', 'primary')) +
    '<section class="finance" aria-label="Cash summary"><div class="finance-top">' +
      '<div class="finance-title">' + icon('wallet') + '<span>Cash summary</span></div>' +
      '<div class="segmented">' + ['month', 'year'].map(item => '<button data-action="period" data-value="' + item +
        '" aria-pressed="' + (period === item) + '">' + (item === 'month' ? 'Month' : 'Year') + '</button>').join('') + '</div></div>' +
      '<div class="range"><button class="icon-button" data-action="report-prev" aria-label="Previous ' + period + '">' + icon('left') + '</button>' +
        '<strong>' + esc(label) + '</strong><button class="icon-button" data-action="report-next" aria-label="Next ' + period + '">' + icon('right') + '</button></div>' +
      '<div class="net"><span>Net cash</span><strong class="' + (summary.net < 0 ? 'negative' : '') + '">' + money(summary.net) + '</strong></div>' +
      '<div class="finance-stats">' + stat('Payments received', summary.received) + stat('Job costs', summary.costs) + '</div></section>' +
    '<section class="section"><div class="section-heading"><h2>Upcoming jobs</h2><button class="text-button" data-tab="calendar">Calendar ' + icon('arrow') + '</button></div>' +
      (upcoming.length ? '<div class="panel">' + upcoming.slice(0, 5).map(job => jobRow(job, true)).join('') + '</div>' :
        empty('calendar', 'No upcoming jobs', 'Give a job a date to put it on the schedule.', button('Schedule a job', 'new-job', 'secondary'))) +
    '</section>' +
    '<section class="section"><div class="section-heading"><h2>Jobs awaiting payment</h2><button class="text-button" data-tab="jobs">All jobs ' + icon('arrow') + '</button></div>' +
      outstandingJobs() + '</section>';
}

function outstandingJobs() {
  const list = data.jobs.filter(job => job.status !== 'canceled' && job.quote > totals(job.entries).received)
    .sort((a, b) => Number(b.status === 'done') - Number(a.status === 'done') || scheduleOrder(a, b));
  return list.length ? '<div class="panel">' + list.slice(0, 4).map(job => jobRow(job, false, job.quote - totals(job.entries).received)).join('') + '</div>'
    : '<p class="quiet">No unpaid quoted balances.</p>';
}

function scheduleOrder(a, b) {
  return (a.date || '9999').localeCompare(b.date || '9999') || a.time.localeCompare(b.time) || a.title.localeCompare(b.title);
}

function statusTag(status) {
  return '<span class="status ' + status + '">' + statuses[status] + '</span>';
}

function jobRow(job, showDate = false, balance) {
  const date = job.date && dateFor(job.date);
  const summary = totals(job.entries);
  return '<button class="record" data-action="open-job" ' + attrs('id', job.id) + '>' +
    (showDate ? '<span class="date-tile"><small>' + (date ? date.toLocaleDateString('en-US', { month: 'short' }) : '—') + '</small><strong>' +
      (date ? date.getDate() : '—') + '</strong></span>' : '<span class="record-icon">' + icon('jobs') + '</span>') +
    '<span class="record-body"><strong>' + esc(job.title) + '</strong><small>' +
    esc([job.client, dateRange(job)].filter(Boolean).join(' · ')) + '</small></span>' +
    '<span class="record-tail">' + (balance === undefined ? statusTag(job.status) : '<strong>' + money(balance) + '</strong><small>Balance</small>') +
    (showDate || balance !== undefined ? '' : '<small class="' + (summary.net < 0 ? 'negative' : '') + '">' + money(summary.net) + ' net</small>') +
    '</span>' + icon('right') + '</button>';
}

function jobsList() {
  return title('Jobs', 'Quotes, payments, and job costs', button(icon('plus') + ' New job', 'new-job', 'primary')) +
    '<label class="search"><span class="sr-only">Search jobs</span><input id="search" type="search" placeholder="Search jobs, clients, or addresses" value="' + esc(searchTerm) + '"></label>' +
    '<div class="filters" aria-label="Job status">' + Object.entries({ all: 'All', ...statuses }).map(([key, value]) =>
      '<button data-action="filter" data-value="' + key + '" aria-pressed="' + (key === jobFilter) + '">' + value + '</button>').join('') +
    '</div><div id="job-results"></div>';
}

function updateJobResults() {
  const results = $('#job-results');
  if (!results) return;
  const needle = searchTerm.trim().toLowerCase();
  const filtered = data.jobs.filter(job => (jobFilter === 'all' || jobFilter === job.status)
    && [job.title, job.client, job.address].some(value => value.toLowerCase().includes(needle))).sort(scheduleOrder);
  results.innerHTML = filtered.length ? '<div class="panel">' + filtered.map(job => jobRow(job)).join('') + '</div>' :
    (data.jobs.length ? empty('jobs', 'No matching jobs', 'Try a different search or status.') :
      empty('jobs', 'No jobs yet', 'Add a job to track its quote, payments, and expenses.', button('Create a job', 'new-job', 'secondary')));
}

function jobDetail(job) {
  const summary = totals(job.entries);
  return '<button class="text-button back" data-action="back-jobs">' + icon('left') + ' All jobs</button>' +
    title(esc(job.title), esc(job.client || 'Job details'), button('Edit job', 'edit-job', 'secondary')) +
    '<div class="job-meta">' + statusTag(job.status) + '<span>' + icon('calendar') + esc(dateRange(job)) + '</span></div>' +
    '<section class="finance detail-finance"><div class="net"><span>Job net cash</span><strong class="' + (summary.net < 0 ? 'negative' : '') + '">' +
      money(summary.net) + '</strong></div><div class="finance-stats">' + stat('Payments received', summary.received) + stat('Job costs', summary.costs) +
      stat('Quoted amount', job.quote) + stat('Remaining balance', Math.max(0, job.quote - summary.received)) + '</div></section>' +
    '<div class="entry-actions">' + button(icon('plus') + ' Log payment', 'payment', 'primary') + button(icon('plus') + ' Log cost', 'cost', 'secondary') + '</div>' +
    '<div class="entry-actions">' + button(icon('quote') + ' Generate Quote', 'quote-document', 'secondary') + '</div>' +
    workSummary(job, summary.net) +
    '<section class="section"><div class="section-heading"><h2>Transactions</h2></div>' +
    (job.entries.length ? '<div class="panel">' + [...job.entries].sort((a, b) => b.date.localeCompare(a.date)).map(entry => entryRow(entry)).join('') + '</div>' :
      '<p class="quiet">Payments and costs will appear here.</p>') + '</section>' +
    '<section class="section"><div class="section-heading"><h2>Assigned helpers</h2>' + button('Assign', 'assign', 'text-button') + '</div>' +
      (job.helpers.length ? '<div class="helper-tags">' + job.helpers.map(id => '<span>' + esc(data.helpers.find(helper => helper.id === id).name) + '</span>').join('') + '</div>' :
      '<p class="quiet">No helpers assigned.</p>') + '</section>' +
    '<section class="section"><div class="section-heading"><h2>Job information</h2></div><div class="panel info">' +
    (job.address ? '<p>' + icon('pin') + '<span>' + esc(job.address) + '</span></p>' : '') +
    (job.phone ? '<p>Client phone · ' + esc(job.phone) + '</p>' : '') +
    (job.notes ? '<p class="multiline">' + esc(job.notes) + '</p>' : '') +
    (!job.address && !job.phone && !job.notes ? '<p>No address, phone, or notes added.</p>' : '') + '</div></section>' +
    button('Delete job', 'delete-job', 'danger bottom-action');
}

function durationLabel(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return rest + ' min';
  return hours + ' hr' + (rest ? ' ' + rest + ' min' : '');
}

const miles = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const mileageLabel = tenths => miles.format(tenths / 10) + ' mi';

function workSummary(job, net) {
  const entries = job.workLog || [];
  const { minutes, mileage } = Ledger.workTotals(entries);
  const hourly = minutes ? money(Math.round(net * 60 / minutes)) : '—';
  return '<section class="section"><div class="section-heading"><h2>Time &amp; mileage</h2>' +
    button(icon('plus') + ' Log time or miles', 'work-log', 'secondary') + '</div>' +
    '<div class="panel work-summary">' + labeledValue('Time logged', durationLabel(minutes)) +
    labeledValue('Miles logged', mileageLabel(mileage)) + labeledValue('Net cash / hr', hourly, minutes && net < 0 ? 'negative' : '') +
    '</div>' + (entries.length ? '<div class="panel work-history">' + [...entries]
      .sort((a, b) => b.date.localeCompare(a.date)).map(workRow).join('') + '</div>' : '') + '</section>';
}

function workRow(entry) {
  return '<button class="record" data-action="edit-work-log" ' + attrs('id', entry.id) + '><span class="record-icon">' + icon('clock') +
    '</span><span class="record-body"><strong>' + esc(shortDate(entry.date)) + '</strong>' +
    (entry.note ? '<small>' + esc(entry.note) + '</small>' : '') + '</span><span class="record-tail">' +
    (entry.minutes ? '<strong>' + durationLabel(entry.minutes) + '</strong>' : '') +
    (entry.mileage ? '<small>' + mileageLabel(entry.mileage) + '</small>' : '') +
    '</span>' + icon('right') + '</button>';
}

function entryRow(entry) {
  const helper = data.helpers.find(person => person.id === entry.helper);
  const payment = entry.category === 'payment';
  return '<button class="record" data-action="edit-entry" ' + attrs('id', entry.id) + '><span class="record-icon">' + icon('wallet') + '</span>' +
    '<span class="record-body"><strong>' + categories[entry.category] + '</strong><small>' +
    esc([shortDate(entry.date), helper?.name, entry.note].filter(Boolean).join(' · ')) + '</small></span>' +
    '<span class="' + (payment ? 'positive' : '') + '">' + (payment ? '+' : '−') + money(entry.amount) + '</span>' + icon('right') + '</button>';
}

function calendar() {
  const selected = dateFor(calendarDate);
  const year = selected.getFullYear();
  const month = selected.getMonth();
  const first = new Date(year, month, 1).getDay();
  const last = new Date(year, month + 1, 0).getDate();
  const dated = data.jobs.filter(job => job.status !== 'canceled' && job.date).sort(scheduleOrder);
  let cells = '<span></span>'.repeat(first);
  for (let day = 1; day <= last; day++) {
    const key = dayKey(new Date(year, month, day, 12));
    const count = dated.filter(job => activeOn(job, key)).length;
    cells += '<button data-action="select-day" ' + attrs('value', key) + ' aria-pressed="' + (key === calendarDate) +
      '" aria-label="' + esc(fullDate(key)) + ', ' + count + (count === 1 ? ' job' : ' jobs') + '"' +
      (key === today() ? ' aria-current="date"' : '') + '><span>' + day + '</span>' + (count ? '<i></i>' : '') + '</button>';
  }
  const scheduled = dated.filter(job => activeOn(job, calendarDate));
  return title('Calendar', 'Your job schedule', button(icon('plus') + ' New job', 'calendar-job', 'primary')) +
    '<section class="panel calendar"><div class="section-heading"><h2>' + esc(longMonth(calendarDate)) +
      '</h2><div class="calendar-controls"><button class="text-button" data-action="calendar-today">Today</button>' +
      '<button class="icon-button" data-action="calendar-prev" aria-label="Previous month">' + icon('left') + '</button>' +
      '<button class="icon-button" data-action="calendar-next" aria-label="Next month">' + icon('right') + '</button></div></div>' +
      '<div class="days">' + ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => '<span>' + day + '</span>').join('') +
      cells + '</div></section><section class="section"><div class="section-heading"><h2>' + esc(fullDate(calendarDate)) + '</h2></div>' +
      (scheduled.length ? '<div class="panel">' + scheduled.map(job => jobRow(job)).join('') + '</div>' :
      empty('calendar', 'No jobs scheduled', 'Choose another day or add a job for this date.', button('Add a job', 'calendar-job', 'secondary'))) + '</section>';
}

function crew() {
  const people = [...data.helpers].sort((a, b) => a.name.localeCompare(b.name));
  return title('Helpers', 'Contacts and job assignments', button(icon('plus') + ' Add helper', 'new-helper', 'primary')) +
    (people.length ? '<div class="panel">' + people.map(helper => {
      const count = data.jobs.filter(job => !['done', 'canceled'].includes(job.status) && job.helpers.includes(helper.id)).length;
      return '<button class="record" data-action="helper-detail" ' + attrs('id', helper.id) + '><span class="record-icon">' +
        icon('crew') + '</span><span class="record-body"><strong>' + esc(helper.name) + '</strong><small>' +
        esc(helper.phone || 'No phone added') + '</small></span><span class="record-tail"><small>' + count +
        (count === 1 ? ' open job' : ' open jobs') + '</small></span>' + icon('right') + '</button>';
    }).join('') + '</div>' :
      empty('crew', 'No helpers added', 'Add the people you work with so you can assign them to jobs.',
        button('Add a helper', 'new-helper', 'secondary')));
}

const options = (choices, selected) => Object.entries(choices).map(([value, label]) =>
  '<option value="' + esc(value) + '"' + (value === selected ? ' selected' : '') + '>' + esc(label) + '</option>').join('');
const field = (label, name, value = '', type = 'text', extra = 'maxlength="200"') =>
  '<label>' + label + '<input type="' + type + '" name="' + name + '" value="' + esc(value) + '" ' + extra + '></label>';
const notes = value => '<label>Notes<textarea name="notes" maxlength="1200" rows="3">' + esc(value) + '</textarea></label>';
const displayAmount = amount => amount ? (amount / 100).toFixed(2) : '';
const fieldDate = (label, name, value, required = false) => field(label, name, value, 'date',
  'min="2000-01-01" max="9999-12-31"' + (required ? ' required' : ''));
const quantityLabel = quantity => String(quantity / 1000);

function dialog(label, body, submit, handler, footer = '') {
  submitEditor = handler;
  editor.innerHTML = '<div class="dialog-heading"><h2 id="dialog-title">' + label + '</h2>' +
    '<button class="icon-button" data-action="close" aria-label="Close">' + icon('close') + '</button></div>' +
    '<form id="editor-form">' + body + '<p class="form-error" role="alert" hidden></p>' +
    (submit ? '<div class="dialog-buttons"><button class="button secondary" type="button" data-action="close">Cancel</button>' +
      '<button class="button primary" type="submit">' + submit + '</button></div>' : '') + '</form>' + footer + '<div class="dialog-toast" role="status"></div>';
  editor.setAttribute('aria-labelledby', 'dialog-title');
  if (!editor.open) editor.showModal();
  editor.scrollTop = 0;
}

function currentJob() {
  return data.jobs.find(job => job.id === selectedJob);
}

function quoteItemEditor(item = {}) {
  return '<fieldset class="quote-item"><legend>Line item</legend>' +
    field('Item description', 'itemDescription', item.description || '', 'text', 'maxlength="160" required') +
    '<div class="fields">' +
    field('Quantity', 'itemQuantity', quantityLabel(item.quantity ?? 1000), 'text', 'inputmode="decimal" maxlength="8" required') +
    field('Unit price ($)', 'itemPrice', item.unitPrice == null ? '' : (item.unitPrice / 100).toFixed(2),
      'text', 'inputmode="decimal" maxlength="11" required') +
    '</div><div class="quote-item-footer"><span>Line total <output></output></span>' +
    button('Remove item', 'remove-quote-item', 'text-button') + '</div></fieldset>';
}

function readQuoteItem(row) {
  const description = row.querySelector('[name=itemDescription]').value.trim();
  if (!description) throw Error('Enter an item description.');
  return { description, quantity: Ledger.quantityInput(row.querySelector('[name=itemQuantity]').value),
    unitPrice: moneyInput(row.querySelector('[name=itemPrice]').value) };
}

function sortedTemplates() {
  return [...data.quoteTemplates].sort((a, b) => a.name.localeCompare(b.name));
}

function quoteTemplatePicker() {
  if (!data.quoteTemplates.length) return '';
  return '<div class="template-picker"><label>Saved template<select id="quote-template">' +
    '<option value="">Choose a template</option>' + sortedTemplates()
      .map(template => '<option value="' + esc(template.id) + '">' + esc(template.name) + '</option>').join('') +
    '</select></label><button type="button" class="button secondary" data-action="apply-quote-template" disabled>Use template</button></div>';
}

function applyQuoteTemplate() {
  const picker = $('#quote-template');
  const template = data.quoteTemplates.find(candidate => candidate.id === picker.value);
  if (!template) return;
  const list = $('#quote-items-list');
  const first = list.firstElementChild;
  const replaceStarter = list.children.length === 1 && !currentJob().quoteDocument?.items &&
    first.querySelector('[name=itemDescription]').value.trim() === currentJob().title.slice(0, 160).trim() &&
    first.querySelector('[name=itemQuantity]').value.trim() === '1' &&
    !first.querySelector('[name=itemPrice]').value.trim();
  if (list.children.length + template.items.length - Number(replaceStarter) > Ledger.maxQuoteItems) {
    return announce('This quote can contain up to ' + Ledger.maxQuoteItems + ' line items.');
  }
  if (replaceStarter) first.remove();
  const firstNewIndex = list.children.length;
  list.insertAdjacentHTML('beforeend', template.items.map(quoteItemEditor).join(''));
  picker.value = '';
  editor.querySelector('[data-action=apply-quote-template]').disabled = true;
  updateQuoteItems();
  list.children[firstNewIndex].querySelector('input').focus();
  announce('Added ' + template.items.length + (template.items.length === 1 ? ' item from ' : ' items from ') + template.name + '.');
}

function updateQuoteItems() {
  const rows = [...editor.querySelectorAll('.quote-item')];
  let sum = 0;
  let complete = true;
  for (const row of rows) {
    let amount = '—';
    try {
      const cents = Ledger.lineTotal(readQuoteItem(row));
      sum += cents;
      amount = money(cents);
    } catch {
      complete = false;
    }
    row.querySelector('output').value = amount;
    row.querySelector('[data-action=remove-quote-item]').disabled = rows.length === 1;
  }
  $('.quote-editor-total output').value = complete ? money(sum) : '—';
  editor.querySelector('[data-action=add-quote-item]').disabled = rows.length >= Ledger.maxQuoteItems;
}

function quoteEditor(job) {
  const quote = job.quoteDocument || {
    number: 'VHS-' + today().slice(0, 4) + '-' + job.id.replace(/-/g, '').slice(0, 8).toUpperCase(),
    issued: today(), expires: '', description: job.title, terms: ''
  };
  const items = quote.items || [{ description: job.title.slice(0, 160), quantity: 1000, unitPrice: job.quote || null }];
  dialog('Generate Quote',
    field('Quote number', 'number', quote.number, 'text', 'maxlength="36" pattern="[a-zA-Z0-9\\-]+" required') +
    '<div class="fields">' + fieldDate('Quote date', 'issued', quote.issued, true) +
    fieldDate('Valid until', 'expires', quote.expires) + '</div>' +
    '<label>Scope of work<textarea name="description" required maxlength="360" rows="3">' +
      esc(quote.description) + '</textarea></label>' +
    '<section class="quote-items"><h3>Line items</h3>' + quoteTemplatePicker() + '<div id="quote-items-list">' + items.map(quoteItemEditor).join('') +
    '</div>' + button(icon('plus') + ' Add line item', 'add-quote-item', 'secondary') +
    '<div class="quote-editor-total"><strong>Quoted total</strong><output></output></div></section>' +
    '<label>Terms or exclusions (optional)<textarea name="terms" maxlength="240" rows="3">' +
      esc(quote.terms) + '</textarea></label>',
    'Preview Quote', form => {
      const details = Object.fromEntries(['number', 'issued', 'expires', 'description', 'terms']
        .map(key => [key, form.get(key).trim()]));
      if (!details.description) throw Error('Enter the scope of work.');
      if (details.expires && details.expires < details.issued) throw Error('The expiration date must be on or after the quote date.');
      const duplicate = data.jobs.some(other => other.id !== job.id &&
        other.quoteDocument?.number.toUpperCase() === details.number.toUpperCase());
      if (duplicate) throw Error('Another job already uses this quote number.');
      details.items = [...editor.querySelectorAll('.quote-item')].map(readQuoteItem);
      const amount = Ledger.quoteTotal(details.items);
      if (amount > Ledger.maxMoney) throw Error('The quoted total cannot exceed ' + money(Ledger.maxMoney) + '.');
      commit(next => {
        const record = next.jobs.find(record => record.id === job.id);
        record.quoteDocument = details;
        record.quote = amount;
      });
      return () => { render(); previewQuote(currentJob()); };
    });
  updateQuoteItems();
}

function quoteData(job) {
  const { number, issued, expires, description, terms, items } = job.quoteDocument;
  const displayDate = key => dateFormat(key, { month: 'short', day: 'numeric', year: 'numeric' });
  return { number, description, terms, issued: displayDate(issued), expires: expires ? displayDate(expires) : '',
    client: job.client, address: job.address, total: money(job.quote),
    items: items.map(item => ({ description: item.description, quantity: quantityLabel(item.quantity),
      unitPrice: money(item.unitPrice), total: money(Ledger.lineTotal(item)) })) };
}

function quoteMarkup(quote) {
  return '<article class="quote-preview"><div class="quote-brand"><img src="logo.png" width="42" height="42" alt="">' +
    '<div><strong>Venom Home Solutions</strong><p>Joshua Avenaim<br>312-532-9283<br>venomhomesolutions.in@gmail.com</p></div></div>' +
    '<h3 class="quote-document-title">Quote <span>' + esc(quote.number) + '</span></h3>' +
    '<p>Issued ' + esc(quote.issued) + (quote.expires ? ' · Valid until ' + esc(quote.expires) : '') + '</p>' +
    ((quote.client || quote.address) ? '<p class="multiline"><strong>Prepared for</strong>\n' +
      [quote.client, quote.address].filter(Boolean).map(esc).join('\n') + '</p>' : '') +
    '<p class="multiline"><strong>Scope of work</strong>\n' + esc(quote.description) + '</p>' +
    '<table class="quote-table" aria-label="Quote line items"><thead><tr><th scope="col">Item</th><th scope="col">Qty</th>' +
    '<th scope="col">Unit price</th><th scope="col">Amount</th></tr></thead><tbody>' +
    quote.items.map(item => '<tr><td>' + esc(item.description) + '</td><td>' + esc(item.quantity) + '</td><td>' +
      esc(item.unitPrice) + '</td><td>' + esc(item.total) + '</td></tr>').join('') + '</tbody></table>' +
    '<div class="quote-total"><span>Quoted total</span><strong>' + esc(quote.total) + '</strong></div>' +
    (quote.terms ? '<p class="multiline quote-terms"><strong>Terms or exclusions</strong>\n' + esc(quote.terms) + '</p>' : '') +
    '</article>';
}

function previewQuote(job) {
  dialog('Quote preview', quoteMarkup(quoteData(job)) + '<div class="backup-actions">' +
    button('Edit Quote', 'quote-document', 'secondary') +
    button('Save as template', 'save-quote-template', 'secondary') +
    button(native ? 'Save PDF' : 'Print / Save PDF', 'save-quote', 'primary') + '</div>', '', null);
}

function templateName(form, id = '') {
  const name = form.get('name').trim();
  if (!name) throw Error('Enter a name for the template.');
  if (data.quoteTemplates.some(template => template.id !== id && template.name.trim().toLowerCase() === name.toLowerCase())) {
    throw Error('A template already uses that name.');
  }
  return name;
}

function saveQuoteTemplate(job) {
  dialog('Save quote template',
    field('Template name', 'name', job.title.slice(0, 80), 'text', 'maxlength="80" required') +
    '<p class="quiet">Save these line items, quantities, and prices for another job.</p>', 'Save template', form => {
      const name = templateName(form);
      commit(next => { next.quoteTemplates.push({ id: newId(), name, items: job.quoteDocument.items }); });
      return () => { previewQuote(currentJob()); announce('Template saved.'); };
    });
}

function manageTemplates() {
  const templates = sortedTemplates();
  dialog('Quote templates', templates.length ? '<div class="panel">' + templates.map(template =>
    '<button class="record" data-action="edit-quote-template" ' + attrs('id', template.id) +
    '><span class="record-body"><strong>' + esc(template.name) + '</strong><small>' +
    template.items.length + (template.items.length === 1 ? ' line item' : ' line items') + '</small></span>' +
    icon('right') + '</button>').join('') + '</div>' :
    '<p class="quiet">Create a template with Save as template in a quote preview.</p>',
  '', null, button('Back to settings', 'settings', 'secondary'));
}

function editQuoteTemplate(template) {
  dialog('Rename quote template', field('Template name', 'name', template.name, 'text', 'maxlength="80" required'),
    'Save name', form => {
      const name = templateName(form, template.id);
      commit(next => { next.quoteTemplates.find(record => record.id === template.id).name = name; });
      return manageTemplates;
    }, button('Delete template', 'delete-quote-template', 'danger', attrs('id', template.id)));
}

function jobEditor(job, preset = '') {
  const item = job || { title: '', client: '', phone: '', address: '', date: preset,
    endDate: '', time: '', status: 'planned', quote: 0, notes: '', helpers: [], entries: [] };
  dialog(job ? 'Edit job' : 'New job',
    field('Job name', 'title', item.title, 'text', 'maxlength="200" required') +
    field('Client name', 'client', item.client) + field('Client phone', 'phone', item.phone, 'tel') +
    field('Job address', 'address', item.address) +
    '<div class="fields">' + fieldDate('Start date', 'date', item.date) + fieldDate('End date', 'endDate', item.endDate) + '</div>' +
    '<div class="fields job-status-fields">' + field('Start time', 'time', item.time, 'time', '') +
    '<label>Status<select name="status">' + options(statuses, item.status) + '</select></label></div>' +
    (item.quoteDocument?.items ? '<p class="quiet">Quoted amount ' + money(item.quote) +
      ' · Edit the quote to change the total.</p>' :
      field('Quoted amount ($)', 'quote', displayAmount(item.quote), 'text', 'inputmode="decimal" maxlength="11" placeholder="0.00"')) + notes(item.notes),
    'Save job', form => {
      const fields = Object.fromEntries([...form].map(([key, value]) => [key, value.trim()]));
      if (!fields.title) throw Error('Enter a job name.');
      if (!fields.date && (fields.endDate || fields.time)) throw Error('Choose a start date first.');
      if (fields.endDate && fields.endDate < fields.date) throw Error('The end date must be on or after the start date.');
      const amount = item.quoteDocument?.items ? item.quote : fields.quote ? moneyInput(fields.quote) : 0;
      const updated = { ...item, ...fields, quote: amount, id: job?.id || newId() };
      commit(next => {
        if (job) next.jobs[next.jobs.findIndex(existing => existing.id === job.id)] = updated;
        else next.jobs.push(updated);
      });
      return () => go('jobs', updated.id);
    });
}

function workLogEditor(job, entry) {
  const item = entry || { date: today(), minutes: 0, mileage: 0, note: '' };
  const hours = Math.floor(item.minutes / 60);
  const minutes = item.minutes % 60;
  dialog(entry ? 'Edit time or miles' : 'Log time or miles',
    fieldDate('Date', 'date', item.date, true) +
    '<div class="fields">' +
    field('Hours', 'hours', hours || '', 'number', 'min="0" max="23" step="1" inputmode="numeric" placeholder="0"') +
    field('Minutes', 'minutes', minutes || '', 'number', 'min="0" max="59" step="1" inputmode="numeric" placeholder="0"') +
    '</div>' +
    field('Miles driven', 'mileage', item.mileage ? (item.mileage / 10).toFixed(1) : '',
      'text', 'inputmode="decimal" maxlength="6" placeholder="0.0"') +
    '<label>Note<textarea name="note" maxlength="1200" rows="3">' + esc(item.note) + '</textarea></label>',
    'Save log', form => {
      const duration = Number(form.get('hours')) * 60 + Number(form.get('minutes'));
      const distance = form.get('mileage').trim();
      if (distance && !/^(?:\d{1,4}(?:\.\d)?|\.\d)$/.test(distance)) {
        throw Error('Enter miles with up to one decimal place.');
      }
      const mileage = Math.round(Number(distance) * 10);
      if (!duration && !mileage) throw Error('Enter time, miles, or both.');
      const updated = { id: entry?.id || newId(), date: form.get('date'), minutes: duration, mileage, note: form.get('note').trim() };
      commit(next => {
        const record = next.jobs.find(candidate => candidate.id === job.id);
        record.workLog ??= [];
        if (entry) record.workLog[record.workLog.findIndex(candidate => candidate.id === entry.id)] = updated;
        else record.workLog.push(updated);
      });
    }, entry ? button('Delete log', 'delete-work-log', 'danger', attrs('id', entry.id)) : '');
}

function entryEditor(job, isPayment, entry) {
  const item = entry || { category: isPayment ? 'payment' : 'materials', date: today(), amount: 0, note: '', helper: '' };
  const payees = Object.fromEntries([['', 'Choose a helper (optional)'], ...[...data.helpers]
    .sort((a, b) => Number(job.helpers.includes(b.id)) - Number(job.helpers.includes(a.id)) || a.name.localeCompare(b.name))
    .map(helper => [helper.id, helper.name])]);
  dialog(entry ? 'Edit transaction' : isPayment ? 'Log payment' : 'Log cost',
    (isPayment ? '' : '<label>Category<select name="category">' + options(Object.fromEntries(
      Object.entries(categories).filter(([id]) => id !== 'payment')), item.category) + '</select></label>' +
      '<label id="payee"' + (item.category === 'labor' ? '' : ' hidden') + '>Helper paid<select name="helper">' +
      options(payees, item.helper) + '</select></label>') +
    field('Amount ($)', 'amount', displayAmount(item.amount), 'text', 'inputmode="decimal" maxlength="11" placeholder="0.00" required') +
    fieldDate(isPayment ? 'Date received' : 'Date paid', 'date', item.date, true) +
    '<label>Note<textarea name="note" maxlength="1200" rows="3">' + esc(item.note) + '</textarea></label>',
    entry ? 'Save changes' : isPayment ? 'Save payment' : 'Save cost', form => {
      const amount = moneyInput(form.get('amount'));
      if (!amount) throw Error('Enter an amount greater than zero.');
      const category = isPayment ? 'payment' : form.get('category');
      const updated = { id: entry?.id || newId(), category, amount, date: form.get('date'), note: form.get('note').trim(),
        helper: category === 'labor' ? form.get('helper') : '' };
      commit(next => {
        const entries = next.jobs.find(record => record.id === job.id).entries;
        if (entry) entries[entries.findIndex(record => record.id === entry.id)] = updated;
        else entries.push(updated);
      });
    }, entry ? button('Delete transaction', 'delete-entry', 'danger', attrs('id', entry.id)) : '');
}

function editHelper(helper) {
  dialog(helper ? 'Edit helper' : 'Add a helper',
    field('Name', 'name', helper?.name || '', 'text', 'maxlength="200" required') +
    field('Phone', 'phone', helper?.phone || '', 'tel') + notes(helper?.notes || ''), 'Save helper', form => {
      const updated = { id: helper?.id || newId(), name: form.get('name').trim(),
        phone: form.get('phone').trim(), notes: form.get('notes').trim() };
      if (!updated.name) throw Error('Enter a helper name.');
      commit(next => {
        if (helper) next.helpers[next.helpers.findIndex(person => person.id === helper.id)] = updated;
        else next.helpers.push(updated);
      });
    });
}

function helperDetail(helper) {
  const assigned = data.jobs.filter(job => job.helpers.includes(helper.id)).sort(scheduleOrder);
  const paid = data.jobs.flatMap(job => job.entries).filter(entry => entry.category === 'labor' && entry.helper === helper.id);
  dialog(esc(helper.name), '<div class="helper-info">' + (helper.phone ? '<p>Phone · ' + esc(helper.phone) + '</p>' : '') +
    (helper.notes ? '<p class="multiline">' + esc(helper.notes) + '</p>' : '') + stat('Total logged pay', totals(paid).costs) +
    '<h3>Assigned jobs</h3>' + (assigned.length ? '<div class="panel">' + assigned.map(job => jobRow(job)).join('') + '</div>'
      : '<p class="quiet">No jobs assigned.</p>') + '</div>', '', null,
    button('Edit helper', 'edit-helper', 'secondary', attrs('id', helper.id)) +
    button('Delete helper', 'delete-helper', 'danger', attrs('id', helper.id)));
}

function assign(job) {
  dialog('Assign helpers', data.helpers.length ? '<div class="checks">' + [...data.helpers].sort((a, b) => a.name.localeCompare(b.name))
    .map(helper => '<label><input type="checkbox" name="helper" value="' + esc(helper.id) + '"' +
    (job.helpers.includes(helper.id) ? ' checked' : '') + '> ' + esc(helper.name) + '</label>').join('') + '</div>' :
    '<p class="quiet">Add a helper to the roster before assigning them.</p>', data.helpers.length ? 'Save assignments' : '',
    form => commit(next => { next.jobs.find(record => record.id === job.id).helpers = form.getAll('helper'); }),
    data.helpers.length ? '' : button('Go to Helpers', 'open-crew', 'primary'));
}

function confirmChange(label, description, submit, handler) {
  dialog(label, '<p class="confirm-copy">' + description + '</p>', submit, handler);
}

function settings() {
  dialog('Data &amp; backups', '<p class="confirm-copy">Job records are stored on this phone. Keep a backup somewhere you can access if the phone is lost or replaced.</p>' +
    '<div class="backup-actions">' + button('Export backup', 'export', 'primary') + button('Restore backup', 'restore', 'secondary') +
    button('Manage quote templates', 'manage-quote-templates', 'secondary') + '</div>', '', null);
}

window.offerRestore = raw => {
  try {
    const backup = Ledger.parse(raw);
    confirmChange('Restore backup?', 'This replaces the current records with ' + backup.jobs.length + ' job(s) and ' +
      backup.helpers.length + ' helper(s) from the file, along with its saved quote templates.', 'Replace records', () => {
      commit(backup, true);
      return () => { go('overview'); announce('Backup restored.'); };
    });
  } catch {
    announce('This file is not a valid Venom backup.');
  }
};

function exportBackup() {
  if (loadFailed) return announce('Saved records could not be opened.');
  if (native) return native.chooseBackup(false);
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'venom-jobs-backup.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function shiftDate(key, offset, byYear = false) {
  const date = dateFor(key);
  date.setDate(1);
  if (byYear) date.setFullYear(date.getFullYear() + offset);
  else date.setMonth(date.getMonth() + offset);
  return date.getFullYear() >= 2000 && date.getFullYear() <= 9999 ? dayKey(date) : key;
}

const actions = {
  'new-job': () => jobEditor(null),
  'calendar-job': () => jobEditor(null, calendarDate),
  'open-job': ({ id }) => { editor.close(); go('jobs', id); },
  'back-jobs': () => go('jobs'),
  'edit-job': () => jobEditor(currentJob()),
  'quote-document': () => quoteEditor(currentJob()),
  'apply-quote-template': applyQuoteTemplate,
  'save-quote-template': () => saveQuoteTemplate(currentJob()),
  'manage-quote-templates': manageTemplates,
  'edit-quote-template': ({ id }) => editQuoteTemplate(data.quoteTemplates.find(template => template.id === id)),
  'delete-quote-template': ({ id }) => confirmChange('Delete quote template?',
    'This removes the saved template from the library.', 'Delete template', () => {
      commit(next => { next.quoteTemplates = next.quoteTemplates.filter(template => template.id !== id); });
      return manageTemplates;
    }),
  'add-quote-item': () => {
    $('#quote-items-list').insertAdjacentHTML('beforeend', quoteItemEditor());
    updateQuoteItems();
    $('#quote-items-list .quote-item:last-child input').focus();
  },
  'save-quote': () => {
    if (native) native.chooseQuote(JSON.stringify(quoteData(currentJob())));
    else {
      $('#print-quote').innerHTML = quoteMarkup(quoteData(currentJob()));
      window.print();
    }
  },
  'payment': () => entryEditor(currentJob(), true),
  'cost': () => entryEditor(currentJob(), false),
  'work-log': () => workLogEditor(currentJob()),
  'edit-work-log': ({ id }) => {
    const job = currentJob();
    workLogEditor(job, job.workLog.find(record => record.id === id));
  },
  'delete-work-log': ({ id }) => confirmChange('Delete log?', 'This removes the time and mileage recorded in this entry.',
    'Delete log', () => commit(next => {
      const job = next.jobs.find(record => record.id === selectedJob);
      job.workLog = job.workLog.filter(entry => entry.id !== id);
    })),
  'edit-entry': ({ id }) => {
    const job = currentJob();
    const entry = job.entries.find(record => record.id === id);
    entryEditor(job, entry.category === 'payment', entry);
  },
  'delete-entry': ({ id }) => confirmChange('Delete transaction?', 'The amount will be removed from the job and its cash reports.',
    'Delete transaction', () => commit(next => {
      const job = next.jobs.find(record => record.id === selectedJob);
      job.entries = job.entries.filter(entry => entry.id !== id);
    })),
  'delete-job': () => confirmChange('Delete job?', 'This also deletes its payments, expenses, schedule, and work logs.', 'Delete job', () => {
    commit(next => { next.jobs = next.jobs.filter(job => job.id !== selectedJob); });
    return () => go('jobs');
  }),
  'new-helper': () => editHelper(),
  'helper-detail': ({ id }) => helperDetail(data.helpers.find(person => person.id === id)),
  'edit-helper': ({ id }) => editHelper(data.helpers.find(person => person.id === id)),
  'delete-helper': ({ id }) => {
    if (data.jobs.some(job => job.helpers.includes(id) || job.entries.some(entry => entry.helper === id))) {
      return announce('Remove this helper’s assignments and pay references before deleting.');
    }
    confirmChange('Delete helper?', 'This removes the helper from your roster.', 'Delete helper', () =>
      commit(next => { next.helpers = next.helpers.filter(person => person.id !== id); }));
  },
  'assign': () => assign(currentJob()),
  'open-crew': () => { editor.close(); go('crew'); },
  'period': ({ value }) => { period = value; render(); },
  'report-prev': () => { reportDate = shiftDate(reportDate, -1, period === 'year'); render(); },
  'report-next': () => { reportDate = shiftDate(reportDate, 1, period === 'year'); render(); },
  'select-day': ({ value }) => { calendarDate = value; render(); },
  'calendar-today': () => { calendarDate = today(); render(); },
  'calendar-prev': () => { calendarDate = shiftDate(calendarDate, -1); render(); },
  'calendar-next': () => { calendarDate = shiftDate(calendarDate, 1); render(); },
  'filter': ({ value }) => { jobFilter = value; render(); },
  settings,
  export: exportBackup,
  restore: () => {
    if (native) native.chooseBackup(true);
    else $('#backup-file').click();
  },
  close: () => editor.close()
};

document.addEventListener('click', event => {
  const target = event.target.closest('[data-tab], [data-action]');
  if (!target) return;
  if (target.dataset.action === 'remove-quote-item') {
    target.closest('.quote-item').remove();
    updateQuoteItems();
    editor.querySelector('[data-action=add-quote-item]').focus();
    return;
  }
  if (target.dataset.tab) go(target.dataset.tab);
  else actions[target.dataset.action]?.(target.dataset);
});

document.addEventListener('input', event => {
  if (event.target.id === 'search') {
    searchTerm = event.target.value;
    updateJobResults();
  }
  if (event.target.closest('.quote-item')) updateQuoteItems();
});

window.addEventListener('afterprint', () => { $('#print-quote').replaceChildren(); });

document.addEventListener('change', async event => {
  if (event.target.id === 'quote-template') editor.querySelector('[data-action=apply-quote-template]').disabled = !event.target.value;
  if (event.target.name === 'category' && $('#payee')) $('#payee').hidden = event.target.value !== 'labor';
  if (event.target.id === 'backup-file' && event.target.files[0]) {
    const file = event.target.files[0];
    event.target.value = '';
    try {
      if (file.size > 16 * 1024 * 1024) throw Error();
      offerRestore(await file.text());
    } catch {
      announce('Could not read the backup file.');
    }
  }
});

editor.addEventListener('submit', event => {
  event.preventDefault();
  if (!submitEditor) return;
  try {
    const afterSave = submitEditor(new FormData(event.target));
    editor.close();
    if (afterSave) afterSave();
    else render();
  } catch (error) {
    const alert = $('.form-error');
    alert.textContent = error.message || 'Could not save changes.';
    alert.hidden = false;
  }
});

window.appBack = () => {
  if (editor.open) editor.close();
  else if (selectedJob) go('jobs');
  else if (tab !== 'overview') go('overview');
  else return false;
  return true;
};

$('.settings').innerHTML = icon('settings');
render();
