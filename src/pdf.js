import { getDocument } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { GlobalWorkerOptions } from 'pdfjs-dist';

GlobalWorkerOptions.workerSrc = workerUrl;

export function openPdf(bytes) {
  const root = `${import.meta.env.BASE_URL}pdf-assets/`;
  return getDocument({
    data: bytes,
    verbosity: 0,
    isEvalSupported: false,
    cMapUrl: `${root}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${root}standard_fonts/`,
    wasmUrl: `${root}wasm/`,
    iccUrl: `${root}iccs/`,
  });
}
