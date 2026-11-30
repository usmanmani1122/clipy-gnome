// Clipboard types. Clipy stores these types (PasteboardAvailableType.swift); each maps to the MIME types that Linux
// apps offer for it. RTFD and the Apple-only types have no Linux form.

export const KINDS = [
  'string',
  'rtf',
  'html',
  'pdf',
  'filenames',
  'url',
  'image',
];

export const KIND_LABELS = {
  string: 'Plain text',
  rtf: 'Rich text (RTF)',
  html: 'HTML',
  pdf: 'PDF',
  filenames: 'Files',
  url: 'URLs',
  image: 'Images',
};

const TEXT_MIMES = [
  'text/plain;charset=utf-8',
  'UTF8_STRING',
  'text/plain',
  'STRING',
  'TEXT',
  'COMPOUND_TEXT',
];
const IMAGE_PREFERENCE = [
  'image/png',
  'image/jpeg',
  'image/tiff',
  'image/bmp',
  'image/gif',
  'image/webp',
];

// KeePassXC and other password managers mark a password with this type ("concealed" in Clipy).
export const CONCEALED_MIME = 'x-kde-passwordManagerHint';

// The order decides the primary kind: its icon and its "(Image)" or "(Files)" title.
const PRIMARY_ORDER = [
  'filenames',
  'image',
  'pdf',
  'string',
  'url',
  'rtf',
  'html',
];

export function kindOfMime(mime) {
  if (TEXT_MIMES.includes(mime)) return 'string';
  if (
    mime === 'text/rtf' ||
    mime === 'application/rtf' ||
    mime === 'text/richtext'
  )
    return 'rtf';
  if (mime === 'text/html') return 'html';
  if (mime === 'application/pdf') return 'pdf';
  if (mime === 'text/uri-list' || mime === 'x-special/gnome-copied-files')
    return 'filenames';
  if (mime === 'text/x-moz-url' || mime === '_NETSCAPE_URL') return 'url';
  if (IMAGE_PREFERENCE.includes(mime)) return 'image';
  return null;
}

// The MIME types to read from a new clipboard content, one per kind (the best one), or [] to skip it.
export function mimesToStore(offeredMimes, { enabledKinds, ignoresConcealed }) {
  if (ignoresConcealed && offeredMimes.includes(CONCEALED_MIME)) return [];
  const chosen = new Map();
  const preference = (kind) =>
    kind === 'string' ? TEXT_MIMES : kind === 'image' ? IMAGE_PREFERENCE : null;
  for (const mime of offeredMimes) {
    const kind = kindOfMime(mime);
    if (kind === null || !enabledKinds.includes(kind)) continue;
    const order = preference(kind);
    const current = chosen.get(kind);
    if (
      current === undefined ||
      (order && order.indexOf(mime) < order.indexOf(current))
    )
      chosen.set(kind, mime);
  }
  // A file copy offers both lists. File managers paste from the GNOME one, which also says "copy" or "cut".
  const extra = [];
  if (
    enabledKinds.includes('filenames') &&
    offeredMimes.includes('x-special/gnome-copied-files')
  ) {
    const hasUriList = offeredMimes.includes('text/uri-list');
    chosen.set(
      'filenames',
      hasUriList ? 'text/uri-list' : 'x-special/gnome-copied-files',
    );
    if (hasUriList) extra.push('x-special/gnome-copied-files');
  }
  return [...orderedMimes(chosen), ...extra];
}

function orderedMimes(chosen) {
  return PRIMARY_ORDER.filter((kind) => chosen.has(kind)).map((kind) =>
    chosen.get(kind),
  );
}

export function primaryKind(mimes) {
  const kinds = mimes.map(kindOfMime);
  return PRIMARY_ORDER.find((kind) => kinds.includes(kind)) ?? null;
}

export const TEXT_MIME = 'text/plain;charset=utf-8';

// The one type that Clipy offers when it puts a history item back (Mutter's memory source has one type): files for a
// file manager, an image, a PDF, and otherwise the item's text. Returns {mime} for a stored type, or {text: true}
// when the item's text is the best choice. Rich text (RTF, HTML) therefore pastes as plain text.
export function pasteChoice(storedMimes) {
  const kinds = storedMimes.map(kindOfMime);
  if (kinds.includes('filenames')) {
    const gnome = storedMimes.find(
      (mime) => mime === 'x-special/gnome-copied-files',
    );
    return { mime: gnome ?? storedMimes[kinds.indexOf('filenames')] };
  }
  for (const kind of ['image', 'pdf']) {
    if (kinds.includes(kind)) return { mime: storedMimes[kinds.indexOf(kind)] };
  }
  if (kinds.includes('string') || kinds.includes('url')) return { text: true };
  return { mime: storedMimes[0] };
}

// The text of a content, as Clipy's stringValue: plain text, or the URL of a URL type. Files and images have none.
export function textOf(assets, decode) {
  const text = assets.find((asset) => kindOfMime(asset.mime) === 'string');
  if (text) return decode(text.data);
  const url = assets.find((asset) => kindOfMime(asset.mime) === 'url');
  if (url) return decode(url.data).split(/\r?\n/u)[0];
  return null;
}

export function isBlankText(kind, text) {
  return (
    (kind === 'string' || kind === 'rtf') && text !== null && text.trim() === ''
  );
}
