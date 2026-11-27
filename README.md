# Billplain

Billplain is the Hack The Gap Problem Statement 03 demo. It reads text-based hospital bills in the browser and shows itemised charges, source pages, and questions to take to the billing desk.

## Run locally

Use Node.js 20.19 or later on the Node 20 line, or Node.js 22.12 or later.

```sh
npm ci
npm run dev
```

Select **Try a sample bill** for the fictional three-page example. **Upload hospital bill** accepts text-based PDFs up to 30 MB and 150 pages. PDF content stays in browser memory for the session. The app uses locally served fonts and PDF assets.

## Verify

```sh
npm test
npm run build
```

The extraction tests cover both fictional PDFs and partial extraction. The sample reconciles at ₹1,20,560.00 and demonstrates a possible duplicate, an ordinary repeat on another date, and a quantity × rate mismatch. The second bill uses different column labels and prints ₹17,440.00 against ₹17,390.00 in extracted charges, including tax and credit.

Extraction uses available text and visible table structure. Unreadable pages and ambiguous rows can yield partial results. Scans need a text-based copy from the hospital.
