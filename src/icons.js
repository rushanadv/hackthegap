const drawings = {
  brand: '<path d="M7 3.25h6l4 4V20a.75.75 0 0 1-.75.75h-9.5A.75.75 0 0 1 6 20V4a.75.75 0 0 1 1-.75Z"/><path d="M13 3.5v4.25h4M9 12.5h5m-5 3.5h5"/>',
  lock: '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v2"/>',
  upload: '<path d="M12 16V4m-4 4 4-4 4 4M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  right: '<path d="M4.5 12h14m-5-5 5 5-5 5"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  file: '<path d="M13 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9Zm0 0v6h6M8 13h8m-8 4h6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  review: '<path d="M10.35 4.76a1.9 1.9 0 0 1 3.3 0l7.3 12.4A1.9 1.9 0 0 1 19.3 20H4.7a1.9 1.9 0 0 1-1.65-2.84zM12 9v4m0 3.5v.1"/>',
  external: '<path d="M13 5h6v6m0-6-9 9m0-9H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8v.1"/>',
};

export function icon(name, size = 20) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${drawings[name]}</svg>`;
}
