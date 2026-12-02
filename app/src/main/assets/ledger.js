'use strict';

const Ledger = (() => {
  const statuses = { planned: 'Scheduled', active: 'In progress', done: 'Completed', canceled: 'Canceled' };
  const categories = { payment: 'Payment', materials: 'Materials', tools: 'Tools', labor: 'Helper pay', other: 'Other cost' };
  const maxMoney = 9999999999;
  const maxQuoteItems = 100;
  const maxLogMinutes = 1439;
  const maxLogMileage = 99999;

  function dayKey(date = new Date()) {
    return [String(date.getFullYear()).padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0')].join('-');
  }

  function dateFor(key) {
    const [year, month, day] = key.split('-').map(Number);
    const result = new Date(2000, 0, 1, 12);
    result.setFullYear(year, month - 1, day);
    return result;
  }

  function moneyInput(input) {
    const value = input.trim();
    if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(value)) throw Error('Enter a dollar amount with up to two decimal places.');
    const [dollars, cents = ''] = value.split('.');
    return Number(dollars) * 100 + Number(cents.padEnd(2, '0'));
  }

  function quantityInput(input) {
    const value = input.trim();
    if (!/^\d{1,4}(?:\.\d{1,3})?$/.test(value)) throw Error('Enter a quantity with up to three decimal places.');
    const [whole, fraction = ''] = value.split('.');
    const quantity = Number(whole) * 1000 + Number(fraction.padEnd(3, '0'));
    if (!quantity) throw Error('Enter a quantity greater than zero.');
    return quantity;
  }

  function lineTotal(item) {
    return Number((BigInt(item.quantity) * BigInt(item.unitPrice) + 500n) / 1000n);
  }

  function quoteTotal(items) {
    return items.reduce((total, item) => total + lineTotal(item), 0);
  }

  function workTotals(entries) {
    return entries.reduce((total, entry) => ({
      minutes: total.minutes + entry.minutes,
      mileage: total.mileage + entry.mileage
    }), { minutes: 0, mileage: 0 });
  }

  function totals(entries, prefix = '') {
    let received = 0;
    let costs = 0;
    for (const entry of entries) {
      if (!entry.date.startsWith(prefix)) continue;
      if (entry.category === 'payment') received += entry.amount;
      else costs += entry.amount;
    }
    return { received, costs, net: received - costs };
  }

  function activeOn(job, date) {
    return job.date !== '' && job.date <= date && (job.endDate || job.date) >= date;
  }

  function empty() {
    return { version: 1, jobs: [], helpers: [], quoteTemplates: [] };
  }

  function parse(raw) {
    const data = JSON.parse(raw);
    const assert = ok => { if (!ok) throw Error('Invalid Venom backup.'); };
    const str = (value, max = 200) => typeof value === 'string' && value.length <= max;
    const required = value => str(value) && value.trim().length > 0;
    const date = value => str(value, 10) && /^[2-9]\d{3}-\d{2}-\d{2}$/.test(value) && dayKey(dateFor(value)) === value;
    const cents = value => Number.isSafeInteger(value) && value >= 0 && value <= maxMoney;
    const key = value => typeof value === 'string' && /^[a-zA-Z0-9-]{1,64}$/.test(value);
    const unique = values => new Set(values).size === values.length;
    const quoteItems = items => Array.isArray(items) && items.length > 0 && items.length <= maxQuoteItems &&
      items.every(item => item && str(item.description, 160) && item.description.trim().length > 0 &&
        Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= 9999999 && cents(item.unitPrice));
    assert(data && data.version === 1 && Array.isArray(data.jobs) && Array.isArray(data.helpers));
    if (data.quoteTemplates === undefined) data.quoteTemplates = [];
    assert(Array.isArray(data.quoteTemplates) && data.quoteTemplates.every(template =>
      template && key(template.id) && str(template.name, 80) && template.name.trim().length > 0 && quoteItems(template.items)) &&
      unique(data.quoteTemplates.map(template => template.id)) &&
      unique(data.quoteTemplates.map(template => template.name.trim().toLowerCase())));
    assert(data.helpers.every(helper => helper && key(helper.id) && required(helper.name) &&
      str(helper.phone) && str(helper.notes, 1200)) && unique(data.helpers.map(helper => helper.id)));
    const helpers = new Set(data.helpers.map(helper => helper.id));
    for (const job of data.jobs) {
      assert(job && key(job.id) && required(job.title) && str(job.client) && str(job.phone) && str(job.address) &&
        str(job.notes, 1200) && Object.hasOwn(statuses, job.status) && cents(job.quote));
      assert((job.date === '' || date(job.date)) &&
        (job.endDate === '' || (job.date && date(job.endDate) && job.endDate >= job.date)) &&
        (job.time === '' || (job.date && typeof job.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(job.time))));
      if (job.quoteDocument !== undefined) {
        const quote = job.quoteDocument;
        assert(quote && typeof quote.number === 'string' && /^[a-zA-Z0-9-]{1,36}$/.test(quote.number) &&
          date(quote.issued) && (quote.expires === '' || (date(quote.expires) && quote.expires >= quote.issued)) &&
          typeof quote.description === 'string' && quote.description.trim().length > 0 && quote.description.length <= 360 &&
          str(quote.terms, 240));
        if (quote.items !== undefined) {
          assert(quoteItems(quote.items) && quoteTotal(quote.items) === job.quote);
        }
      }
      if (job.workLog !== undefined) {
        assert(Array.isArray(job.workLog) && job.workLog.every(entry => entry && key(entry.id) && date(entry.date) &&
          Number.isInteger(entry.minutes) && entry.minutes >= 0 && entry.minutes <= maxLogMinutes &&
          Number.isInteger(entry.mileage) && entry.mileage >= 0 && entry.mileage <= maxLogMileage &&
          (entry.minutes > 0 || entry.mileage > 0) && str(entry.note, 1200)) &&
          unique(job.workLog.map(entry => entry.id)));
      }
      assert(Array.isArray(job.helpers) && job.helpers.every(id => helpers.has(id)) && unique(job.helpers));
      assert(Array.isArray(job.entries));
      for (const entry of job.entries) {
        assert(entry && key(entry.id) && Object.hasOwn(categories, entry.category) && date(entry.date) &&
          cents(entry.amount) && entry.amount > 0 && str(entry.note, 1200) &&
          (entry.helper === '' || (entry.category === 'labor' && helpers.has(entry.helper))));
      }
      assert(unique(job.entries.map(entry => entry.id)));
    }
    assert(unique(data.jobs.map(job => job.id)));
    return data;
  }

  return { statuses, categories, dayKey, dateFor, moneyInput, quantityInput, lineTotal, quoteTotal,
    maxMoney, maxQuoteItems, totals, workTotals, activeOn, empty, parse };
})();

if (typeof module !== 'undefined') module.exports = Ledger;
