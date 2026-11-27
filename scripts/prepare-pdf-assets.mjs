import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';

const source = new URL('../node_modules/pdfjs-dist/', import.meta.url);
const target = new URL('../public/pdf-assets/', import.meta.url);
const versionFile = new URL('.pdfjs-version', target);
const { version } = JSON.parse(await readFile(new URL('package.json', source), 'utf8'));
const readyVersion = await readFile(versionFile, 'utf8').catch(error => {
  if (error.code === 'ENOENT') return '';
  throw error;
});

if (readyVersion !== version) {
  await mkdir(target, { recursive: true });
  await Promise.all(['standard_fonts', 'cmaps', 'wasm', 'iccs'].map(name => cp(
    new URL(`${name}/`, source),
    new URL(`${name}/`, target),
    { recursive: true },
  )));
  await writeFile(versionFile, version);
}
