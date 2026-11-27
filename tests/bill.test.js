import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { extractBill, money } from '../src/bill.js';

async function withPdf(path, check) {
  const data = new Uint8Array(await readFile(new URL(path, import.meta.url)));
  const pdf = await getDocument({ data, verbosity: 0 }).promise;
  try {
    await check(pdf);
  } finally {
    await pdf.destroy();
  }
}

test('sample preserves charges and flags only the same-day repeat', async () => {
  await withPdf('../public/sample-bill.pdf', async pdf => {
    const progress = [];
    const bill = await extractBill(pdf, (...pages) => progress.push(pages));
    assert.deepEqual(progress, [[1, 3], [2, 3], [3, 3]]);
    assert.equal(bill.charges.length, 18);
    assert.equal(money(bill.total.value), '₹1,20,560.00');
    assert.equal(bill.calculated, bill.total.value);
    assert.equal(bill.insurer.value, 9_500_000);
    assert.equal(bill.due.value, 2_556_000);
    assert.equal(bill.totalsFlags.length, 0);
    assert.deepEqual(bill.notices, []);
    const tests = bill.charges.filter(row => row.name === 'Complete blood count (CBC)');
    assert.deepEqual(tests.map(row => [row.page, row.amount, row.flags.length]), [
      [2, 60_000, 1], [2, 60_000, 1], [2, 60_000, 0],
    ]);
    assert.match(bill.chargeFlags[1].evidence, /₹2,400\.00.*₹2,700\.00/);
    assert.ok(bill.chargeFlags.every(flag => flag.question.endsWith('?')));
  });
});

test('second bill uses alternate headers and applies a printed tax and credit', async () => {
  await withPdf('./fixtures/second-bill.pdf', async pdf => {
    const bill = await extractBill(pdf);
    assert.equal(bill.charges.length, 9);
    assert.equal(bill.total.value, 1_744_000);
    assert.equal(bill.calculated, 1_739_000);
    assert.equal(bill.insurer, null);
    assert.equal(bill.due, null);
    assert.equal(bill.charges.find(row => row.description === 'SVC-PACK B2').category, 'Other');
    assert.equal(bill.charges.find(row => row.adjustmentKind === 'credit').amount, -18_000);
    assert.equal(bill.totalsFlags.length, 1);
    assert.equal(bill.totalsFlags[0].page, 2);
    assert.match(bill.totalsFlags[0].question, /₹50\.00/);
    assert.match(bill.chargeFlags[0].evidence, /03 Sep 2026.*₹1,900\.00/);
  });
});

test('an unreadable page leaves partial charges visible and suspends reconciliation', async () => {
  await withPdf('./fixtures/second-bill.pdf', async pdf => {
    const bill = await extractBill({
      numPages: 3,
      getPage: number => number === 3
        ? { getTextContent: () => ({ items: [] }), getViewport: () => ({}) }
        : pdf.getPage(number),
    });
    assert.equal(bill.charges.length, 9);
    assert.equal(bill.textPages, 2);
    assert.equal(bill.notices[0].page, 3);
    assert.match(bill.notices[0].text, /no readable text/);
    assert.equal(bill.totalsFlags.length, 0);
    assert.equal(bill.chargeFlags.length, 2);
  });
});
