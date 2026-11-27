const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
});
const quantityFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 4 });

export const money = value => currency.format(value / 100);
export const quantity = value => quantityFormat.format(value);

export const categories = [
  'Room & nursing', 'Consultations', 'Tests & imaging', 'Medicines', 'Procedures', 'Other',
];

const datePattern = /\b(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{1,2}[\s-](?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Sept|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)[\s,-]+\d{2,4})\b/i;
const amountPattern = /(?:\(\s*)?(?:[-+−]\s*)?(?:(?:₹|INR|Rs\.?)\s*(?:[-+−]\s*)?)?\d[\d,]*(?:\.\d{1,2})?(?:\s*\))?(?:\s+(?:CR|DR))?/i;

const summaryLabels = [
  ['insurer', /^(?:(?:insurer|insurance|tpa|sponsor)\s+(?:payment|paid(?:\s+amount)?|amount\s+paid|settlement)|(?:amount\s+)?paid\s+by\s+(?:insur\w+|tpa))$/i],
  ['due', /^(?:patient(?:'s)?\s+(?:amount\s+due|due|payable|balance|share|responsibility)|amount\s+(?:due|payable)\s+(?:from|by)\s+patient|(?:balance|amount)\s+due|outstanding\s+(?:balance|amount))$/i],
  ['subtotal', /^(?:(?:charges?\s+)?sub[ -]?total(?:\s+before\s+tax)?|total\s+before\s+(?:tax|discount))$/i],
  ['total', /^(?:total|(?:grand|billed|bill|gross|net|invoice|final)\s+total|(?:total|net|gross)\s+(?:bill(?:ed)?\s+)?amount|total\s+(?:charges?|bill(?:ed)?)|(?:net\s+)?bill\s+amount|net\s+payable)$/i],
];

const adjustmentLabels = [
  ['discount', /^(?:total\s+)?(?:discount(?:\s+(?:allowed|amount))?|concession|rebate|waiver)(?:\s*\(?\d+(?:\.\d+)?\s*%\)?)?$/i],
  ['credit', /^(?:total\s+)?(?:credit(?:\s+(?:note|adjustment|amount))?|refund|adjustment\s+credit)$/i],
  ['tax', /^(?:total\s+)?(?:[CSUI]?GST|tax(?:es|\s+amount)?|service\s+tax|VAT)(?:\s*(?:@\s*)?\(?\d+(?:\.\d+)?\s*%\)?)?$/i],
  ['rounding', /^round[ -]?(?:ing|off)(?:\s+adjustment)?$/i],
];

const headerLabels = [
  ['date', /^(?:(?:service|bill|charge)\s+)?date(?:\s+of\s+service)?$/i],
  ['description', /^(?:(?:charge|item|service|particulars|description)(?:\s+(?:description|details?|name|particulars))?|particulars\s+of\s+(?:services?|charges?)|(?:name|details)\s+of\s+(?:items?|services?))$/i],
  ['quantity', /^(?:qty\.?|quantity|units?|nos?\.?|days)$/i],
  ['rate', /^(?:unit\s+(?:rate|price|cost)|rate|price|tariff|cost)(?:\s*\/\s*unit)?$/i],
  ['amount', /^(?:(?:net|line|gross|billed|total|extended)\s+)?(?:amount|amt\.?|total|charges?)$/i],
  ['code', /^(?:s\.?\s*(?:no|n)\.?|sr\.?\s*no\.?|#|(?:item|service|HSN|SAC)\s+code|code)$/i],
  ['tax', /^(?:[CSUI]?GST|tax|VAT)(?:\s+(?:amount|rate))?$/i],
  ['discount', /^(?:disc\.?|discount|concession)(?:\s+(?:amount|rate))?$/i],
];

const categoryNames = [
  [/^(?:room(?:\s*&\s*nursing)?|ward|room rent|nursing|accommodation)(?:\s+charges)?$/i, 'Room & nursing'],
  [/^(?:consultations?|professional fees|doctor fees)(?:\s+charges)?$/i, 'Consultations'],
  [/^(?:tests?(?:\s*&\s*imaging)?|lab(?:oratory)?|diagnostics?|radiology|imaging|pathology)(?:\s+charges)?$/i, 'Tests & imaging'],
  [/^(?:medicines?|medications?|pharmacy|drugs)(?:\s+charges)?$/i, 'Medicines'],
  [/^(?:procedures?|surgery|operation theatre)(?:\s+charges)?$/i, 'Procedures'],
  [/^(?:other|miscellaneous)(?:\s+charges)?$/i, 'Other'],
];

function normalized(text) {
  return text.replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
}

function bareLabel(text) {
  return normalized(text).replace(/(?:\s*(?:\(\s*(?:INR|Rs\.?|₹)\s*\)|\bINR\b|\bRs\.?|₹|[:：]))+$/gi, '').trim();
}

function identify(text, patterns) {
  const label = bareLabel(text);
  return patterns.find(([, pattern]) => pattern.test(label))?.[0];
}

function readAmount(value = '') {
  const text = normalized(value);
  if (!new RegExp(`^${amountPattern.source}$`, 'i').test(text)) return null;
  const digits = text.match(/\d[\d,]*(?:\.\d{1,2})?/)[0];
  if (digits.includes(',') && !/^(?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d{1,2})?$/.test(digits)) return null;
  const [rupees, paise = ''] = digits.replaceAll(',', '').split('.');
  const valueInPaise = Number(rupees) * 100 + Number(paise.padEnd(2, '0'));
  if (!Number.isSafeInteger(valueInPaise)) return null;
  return /[-−(]|\bCR$/i.test(text) ? -valueInPaise : valueInPaise;
}

function readQuantity(text = '') {
  const match = normalized(text).match(/^(\d+(?:\.\d{1,4})?)\s*(?:nos?\.?|units?|days?|pcs?\.?)?$/i);
  return match && Number.isFinite(Number(match[1])) ? Number(match[1]) : null;
}

function dateKey(date) {
  const parts = date.split(/[\s,./-]+/);
  const [first, second, third] = parts;
  const month = /^\d+$/.test(second) ? Number(second) :
    ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(second.toLowerCase().slice(0, 3)) + 1;
  const [year, day] = first.length === 4 ? [Number(first), Number(third)] : [Number(third), Number(first)];
  return `${year < 100 ? year + 2000 : year}/${month}/${day}`;
}

function adjustmentSign(amount, kind) {
  if (amount === null) return null;
  return kind === 'credit' || kind === 'discount' ? -Math.abs(amount) : amount;
}

function categoryFor(text) {
  if (/\b(?:consult\w*|physician|duty medical officer|doctor(?:'s)?\s+visit|specialist\s+fee|professional\s+fee)\b/i.test(text)) return 'Consultations';
  if (/\b(?:room|bed|ward|nurs\w+|icu|accommodation)\b/i.test(text)) return 'Room & nursing';
  if (/\b(?:cbc|ecg|ekg|usg|mri|ct\s+scan|x[ -]?ray|blood\s+(?:count|test)|diagnostic|lab(?:oratory)?|pathology|imaging|ultrasound|radiology|test|culture)\b/i.test(text)) return 'Tests & imaging';
  if (/\b(?:tab(?:let)?s?|capsules?|inj(?:ection)?|iv|medicine|medication|pharmacy|drug|syrup|saline|paracetamol|ceftriaxone)\b/i.test(text)) return 'Medicines';
  if (/\b(?:operation\s+theatre|ot\s+charges|surgery|surgical|procedure|laparoscop\w+|ana?esthe\w+|dressing|sutures?)\b/i.test(text)) return 'Procedures';
  return 'Other';
}

function plainName(description) {
  return description
    .replace(/\bPVT\b/gi, 'Private')
    .replace(/\bSTND\b/gi, 'Standard')
    .replace(/\bCBC\s*[-–]\s*COMPLETE BLOOD COUNT\b/gi, 'Complete blood count (CBC)')
    .replace(/\bCBC\b(?!\))/gi, 'Complete blood count (CBC)')
    .replace(/\bUSG ABDOMEN\b/gi, 'Abdominal ultrasound')
    .replace(/^ECG$/i, 'Electrocardiogram (ECG)')
    .replace(/\bOT CHARGES\b/gi, 'Operating theatre charges')
    .replace(/\bCONSULT FEE\b/gi, 'consultation fee')
    .replace(/\bTAB\s+(\w+)/gi, '$1 tablets')
    .replace(/\bPOST-OP\b/gi, 'Post-operative')
    .replace(/\bIV\s+([\w]+)\b/gi, 'Intravenous $1')
    .replace(/\b([A-Z]{2,})\b/g, word => /^(?:CBC|ECG|EKG|ICU|MRI|CT|GST|CGST|SGST|IGST|UGST|VAT|INR|HSN|SAC|IV)$/.test(word) ? word : word.toLowerCase())
    .replace(/\b(\d+)\s*(mg|ml|g)\b/gi, (_, number, unit) => `${number} ${unit.toLowerCase()}`)
    .replace(/^./, char => char.toUpperCase());
}

function physicalLines(items, viewport) {
  const positioned = items.filter(item => item.str?.trim()).map(item => {
    const [left, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
    return { left, right: left + item.width, y, height: item.height, text: normalized(item.str) };
  }).sort((a, b) => a.y - b.y || a.left - b.left);
  const lines = [];
  for (const item of positioned) {
    const previous = lines.at(-1);
    if (previous && Math.abs(previous.y - item.y) <= Math.max(2, Math.min(item.height * 0.3, 3.5))) {
      previous.parts.push(item);
    } else {
      lines.push({ y: item.y, parts: [item] });
    }
  }

  return lines.map(line => {
    const cells = [];
    for (const part of line.parts.sort((a, b) => a.left - b.left)) {
      const previous = cells.at(-1);
      if (previous && part.left - previous.right <= Math.max(3.5, part.height * 0.64)) {
        previous.text += ` ${part.text}`;
        previous.right = Math.max(previous.right, part.right);
      } else {
        cells.push({ ...part });
      }
    }
    return { cells, text: cells.map(cell => cell.text).join('  '), y: line.y / viewport.height };
  });
}

function columnsFor(line) {
  const columns = line.cells.map(cell => ({ ...cell, key: identify(cell.text, headerLabels) }));
  // "Charge" can label a description or the rightmost price column.
  const last = columns.at(-1);
  if (/^charges?$/i.test(last?.text) && columns.some(column => column !== last && column.key === 'description')) {
    last.key = 'amount';
  }
  return columns.some(column => column.key === 'description') && columns.some(column => column.key === 'amount')
    ? columns : null;
}

function columnValues(line, columns) {
  const byKey = {};
  for (const cell of line.cells) {
    let index = columns.findIndex((column, i) => {
      const next = columns[i + 1];
      if (!next) return true;
      const boundary = (column.right + next.left) / 2;
      const point = ['description', 'date'].includes(next.key) ? cell.left : (cell.left + cell.right) / 2;
      return point < boundary;
    });
    if (index < 0) index = columns.length - 1;
    const key = columns[index].key;
    if (key) byKey[key] = [byKey[key], cell.text].filter(Boolean).join(' ');
  }
  return byKey;
}

function rightHandAmount(line) {
  const last = line.cells.at(-1);
  const count = line.cells.length;
  if (count > 1) {
    const value = readAmount(last.text);
    if (value !== null) return { label: line.cells.slice(0, -1).map(cell => cell.text).join(' '), value, rawValue: last.text };
  }
  const trailing = normalized(line.text).match(new RegExp(`(?:\\s+|:\\s*)(${amountPattern.source})$`, 'i'));
  if (!trailing) return null;
  const value = readAmount(trailing[1]);
  return value === null ? null : { label: normalized(line.text).slice(0, trailing.index), value, rawValue: trailing[1] };
}

function metadata(text) {
  return /^(?:patient\s*(?:name|id|registration|:)|bill\s*(?:no\b|number|date|id|to\b)|invoice\s*(?:no\b|number|date|id)|(?:contact|phone|email|address|age|sex|gender|uhid|mrn|gstin|pan)\b\s*[:#]|(?:date\s+of\s+)?(?:admission|discharge)\s*(?:date|time|:)|page\s+\d|(?:continued|carried|brought)\s+(?:on|forward|from)|(?:page|section|category)\s+(?:total|subtotal)|sample only\b|authori[sz]ed\s+sign|computer.generated|terms\s*(?:and|&)|thank\s+you\b|all amounts\b|amount in words\b|\(?fictional(?:\s+hospital|\s+clinic|\s+document)?\b)/i.test(text);
}

function readCharge(line, columns, tablesOnly) {
  let date = line.text.match(datePattern)?.[0] ?? null;
  if (columns) {
    const fields = columnValues(line, columns);
    if (columns.some(column => column.key === 'date')) date = fields.date?.match(datePattern)?.[0] ?? null;
    const amount = readAmount(fields.amount);
    const rate = readAmount(fields.rate);
    const count = readQuantity(fields.quantity);
    const description = fields.description?.trim();
    if (amount !== null || count !== null || rate !== null || (description && date)) {
      return {
        description: description || 'Unclear charge description',
        missingDescription: !description,
        amount, rate, count, date,
        inlineAdjustment: [fields.discount, fields.tax].some(value => value && !/^(?:[-—–]+|0+(?:\.0+)?\s*%?)$/.test(value)),
        missingDetail: (Boolean(fields.rate) && rate === null) || (Boolean(fields.quantity) && count === null) || (Boolean(fields.date) && !date),
      };
    }
    if (description && (!fields.amount || /^(?:[—–-]+|n\/a|\?)$/i.test(fields.amount))) {
      return { description, amount: null, rate, count, date, inlineAdjustment: false };
    }
  }

  const right = rightHandAmount(line);
  if (!right) return null;
  const parts = right.label.replace(/[|\s]+$/g, '').split(/\s*\|\s*/);
  let description = right.label;
  let count = null;
  let rate = null;

  if (parts.length > 1) {
    rate = readAmount(parts.at(-1));
    count = rate !== null ? readQuantity(parts.at(-2)) : null;
    description = (rate !== null && count !== null ? parts.slice(0, -2) : parts).join(' ');
  } else if (line.cells.length >= 4) {
    rate = readAmount(line.cells.at(-2).text);
    count = readQuantity(line.cells.at(-3).text);
    if (rate !== null && count !== null) description = line.cells.slice(0, -3).map(cell => cell.text).join(' ');
    else {
      rate = null;
      count = null;
    }
  }

  description = normalized(description.replace(datePattern, '').replace(/^[|\s]+|[|\s]+$/g, ''));
  const moneyFormat = /₹|\bINR\b|\bRs\.?\s*\d|\d[.,]\d{2}|\(/i.test(right.rawValue);
  if (!/\p{L}/u.test(description) || (!date && !moneyFormat && !columns && (tablesOnly || line.cells.length < 2))) return null;

  return { description, amount: right.value, rate, count, date, inlineAdjustment: false };
}

function summaryValue(candidates, name, notices) {
  let matching = candidates.filter(candidate => candidate.kind === name);
  if (!matching.length) return null;
  if (name === 'total') {
    const priority = item => /^(?:grand|billed|final|net)\b/i.test(item.label) ? 2
      : /^gross\b/i.test(item.label) ? 0 : 1;
    const strongest = Math.max(...matching.map(priority));
    matching = matching.filter(item => priority(item) === strongest);
  }
  if (new Set(matching.map(item => item.value)).size > 1) {
    notices.push({ text: `The bill shows different values for ${matching[0].label.toLowerCase()}. Check the printed totals.`, page: matching[0].page });
    return null;
  }
  return matching.at(-1);
}

export async function extractBill(pdf, onPage = () => {}) {
  const charges = [];
  const candidates = [];
  const adjustments = [];
  const notices = [];
  let priorColumns = null;
  let layoutUncertain = false;
  let textPages = 0;
  let hadTable = false;

  for (let number = 1; number <= pdf.numPages; number++) {
    onPage(number, pdf.numPages);
    let lines;
    try {
      const page = await pdf.getPage(number);
      lines = physicalLines((await page.getTextContent()).items, page.getViewport({ scale: 1 }));
    } catch {
      notices.push({ page: number, text: `Page ${number} could not be read.` });
      continue;
    }

    if (!lines.length) {
      notices.push({ page: number, text: `Page ${number} has no readable text. It may be a scan.` });
      continue;
    }

    textPages++;
    const pageHasTable = lines.some(line => columnsFor(line));
    let columns = null;
    let section = null;
    let inTotals = false;
    let pageCharges = 0;

    for (const line of lines) {
      const simple = normalized(line.text);
      const header = columnsFor(line);
      if (header) {
        columns = header;
        priorColumns = header;
        hadTable = true;
        inTotals = false;
        continue;
      }

      const right = rightHandAmount(line);
      const kind = right && identify(right.label, summaryLabels);
      const adjustment = right && identify(right.label, adjustmentLabels);
      if (kind) {
        if (kind === 'subtotal' && section && !inTotals) continue;
        candidates.push({ ...right, kind, page: number, y: line.y, original: line.text });
        inTotals = true;
        columns = null;
        continue;
      }
      if (adjustment) {
        adjustments.push({
          ...right, kind: adjustment, page: number, y: line.y, original: line.text,
          standalone: inTotals || (!columns && !pageHasTable),
        });
        continue;
      }

      if (metadata(simple)) continue;
      if (/^(?:bill\s+summary|summary(?:\s+of\s+charges)?|payment\s+summary|total\s+summary)\b/i.test(simple)) {
        inTotals = true;
        columns = null;
        continue;
      }

      const category = categoryNames.find(([pattern]) => pattern.test(simple))?.[1];
      if (category && !inTotals) {
        section = category;
        continue;
      }

      if (!columns && !pageHasTable && !inTotals && priorColumns && simple.match(datePattern) && line.cells.length > 2) {
        columns = priorColumns;
      }
      if (inTotals || (!columns && pageHasTable)) continue;

      const charge = readCharge(line, columns, !hadTable);
      if (charge) {
        if (!columns && charge.date === null) layoutUncertain = true;
        const adjustmentKind = identify(charge.description, adjustmentLabels);
        const category = section ?? categoryFor(charge.description);
        charges.push({
          ...charge,
          id: `charge-${charges.length + 1}`,
          page: number,
          y: line.y,
          original: line.text,
          name: plainName(charge.description),
          category,
          adjustmentKind,
          amount: adjustmentSign(charge.amount, adjustmentKind),
          flags: [],
        });
        pageCharges++;
      } else if (columns && /\p{L}|\d/u.test(simple)) {
        notices.push({ page: number, text: `A line on page ${number} could not be identified reliably.`, original: line.text, y: line.y });
      }
    }

    if (pageHasTable && !pageCharges && !adjustments.some(item => item.page === number)) {
      notices.push({ page: number, text: `No itemised charges could be read from the table on page ${number}.` });
    }
  }

  const total = summaryValue(candidates, 'total', notices);
  const insurer = summaryValue(candidates, 'insurer', notices);
  const due = summaryValue(candidates, 'due', notices);

  const tableAdjustments = adjustments.filter(item => !item.standalone);
  for (const item of adjustments) {
    const amount = adjustmentSign(item.value, item.kind);
    const sameKind = tableAdjustments.filter(other => other.kind === item.kind)
      .map(other => adjustmentSign(other.value, other.kind))
      .concat(charges.filter(other => other.adjustmentKind === item.kind && !other.summaryAdjustment).map(other => other.amount));
    if (item.standalone && sameKind.length && sameKind.every(value => value !== null) &&
        sameKind.reduce((sum, value) => sum + value, 0) === amount) continue;
    charges.push({
      id: `charge-${charges.length + 1}`,
      description: item.label,
      name: plainName(item.label),
      original: item.original,
      page: item.page,
      y: item.y,
      amount,
      date: null,
      rate: null,
      count: null,
      adjustmentKind: item.kind,
      summaryAdjustment: item.standalone,
      category: 'Other',
      flags: [],
    });
  }

  const unreadable = charges.filter(row => row.amount === null || row.missingDescription || row.missingDetail);
  const knownAmounts = charges.filter(row => row.amount !== null);
  const calculated = knownAmounts.length ? knownAmounts.reduce((sum, row) => sum + row.amount, 0) : null;
  const layoutUnclear = notices.length > 0 || unreadable.length > 0 || layoutUncertain;
  const totalsFlags = [];
  const hasItemisedCharges = charges.some(row => !row.adjustmentKind);
  if (total && hasItemisedCharges && calculated !== null && !layoutUnclear) {
    const gross = /^gross\b|\bbefore\s+(?:tax|discount)/i.test(total.label);
    const comparison = gross
      ? charges.filter(row => !row.adjustmentKind).reduce((sum, row) => sum + row.amount, 0)
      : calculated;
    const difference = total.value - comparison;
    if (Math.abs(difference) > 1) totalsFlags.push({
      title: 'Total to reconcile',
      evidence: `The bill prints ${money(total.value)} as “${total.label}” on page ${total.page}. The extracted ${gross ? 'charges before adjustments' : 'charges and any tax, discounts or credits shown'} add up to ${money(comparison)}, a difference of ${money(Math.abs(difference))}.`,
      question: `Could you walk me through the ${money(Math.abs(difference))} difference between the line items and the printed total?`,
      page: total.page,
      y: total.y,
    });
  }
  if (layoutUncertain) notices.push({ text: 'Some charges were read from lines without clear table columns. Check those lines against the PDF.' });
  const chargeFlags = reviewCharges(charges);
  return {
    charges, total, insurer, due, calculated, totalsFlags, chargeFlags, notices, unreadable,
    hasItemisedCharges, textPages, numPages: pdf.numPages,
  };
}

function reviewCharges(charges) {
  const duplicates = new Map();
  for (const row of charges) {
    if (row.adjustmentKind || row.missingDescription || row.amount === null) continue;
    if (row.date) {
      const name = row.description.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      const key = JSON.stringify([name, dateKey(row.date), row.amount, row.rate, row.count]);
      if (!duplicates.has(key)) duplicates.set(key, []);
      duplicates.get(key).push(row);
    }
  }

  const flags = [];
  for (const rows of duplicates.values()) {
    if (rows.length < 2) continue;
    const row = rows[0];
    const pages = [...new Set(rows.map(match => match.page))];
    const location = pages.length === 1 ? `on page ${pages[0]}` : `across pages ${pages.join(', ')}`;
    const flag = {
      title: 'Possible duplicate',
      evidence: `${rows.length} entries for “${row.description}” on ${row.date} show ${money(row.amount)} each ${location}.`,
      question: `Were the ${rows.length} entries for “${row.name}” on ${row.date} separate charges?`,
    };
    flags.push(flag);
    for (const match of rows) match.flags.push(flag);
  }

  for (const row of charges) {
    if (row.adjustmentKind || row.inlineAdjustment || row.rate === null || row.count === null || row.amount === null) continue;
    const expected = Math.round(row.rate * row.count);
    if (Math.abs(expected - row.amount) <= 1) continue;
    const flag = {
      title: 'Quantity × rate mismatch',
      evidence: `Page ${row.page} lists ${quantity(row.count)} × ${money(row.rate)} = ${money(expected)} before any adjustments, with ${money(row.amount)} printed for “${row.description}”.`,
      question: `How was the ${money(row.amount)} charge for “${row.name}” calculated?`,
    };
    row.flags.push(flag);
    flags.push(flag);
  }
  return flags;
}
