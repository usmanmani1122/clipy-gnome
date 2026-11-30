// The clipboard history, with Clipy's rules (ClipService.swift and PasteboardHistoryRepository.swift).
// An item: {id, hash, kind, mimes, assets: [{mime, blob}], title, ocrText, createdAt, updatedAt}. `blob` names the
// stored data; this module never reads it.

export class History {
  constructor(items = []) {
    this.items = items.map((item) => ({ ocrText: '', ...item }));
  }

  get(id) {
    return this.items.find((item) => item.id === id) ?? null;
  }

  // Newest first: by the last copy or paste when clips are reordered after pasting, else by the first copy.
  ordered(sortsByCreatedAt) {
    const key = sortsByCreatedAt ? 'createdAt' : 'updatedAt';
    return [...this.items].sort(
      (a, b) => b[key] - a[key] || b.createdAt - a.createdAt,
    );
  }

  // Adds a copied content. Returns the saved item, or null when the rules skip it.
  // `allowsDuplicate`: "copy the same history" in Clipy. `overwritesDuplicate`: "overwrite the same history".
  save(content, now, { allowsDuplicate, overwritesDuplicate, newId }) {
    if (this.get(content.hash) !== null && !allowsDuplicate) return null;
    if (content.isBlankText) return null;
    const id = overwritesDuplicate ? content.hash : newId();
    const existing = this.get(id);
    if (existing !== null) {
      existing.updatedAt = now;
      return existing;
    }
    const item = {
      id,
      hash: content.hash,
      kind: content.kind,
      mimes: content.mimes,
      assets: content.assets,
      title: Array.from(content.title ?? '')
        .slice(0, 10000)
        .join(''),
      ocrText: '',
      createdAt: now,
      updatedAt: now,
    };
    this.items.push(item);
    return item;
  }

  // Removes the items over the limit, oldest first. Returns the removed items.
  trim(maxSize, sortsByCreatedAt) {
    const ordered = this.ordered(sortsByCreatedAt);
    const removed = ordered.slice(Math.max(maxSize, 0));
    this.items = ordered.slice(0, Math.max(maxSize, 0));
    return removed;
  }

  delete(id) {
    const item = this.get(id);
    if (item !== null)
      this.items = this.items.filter((other) => other !== item);
    return item;
  }

  clear() {
    const removed = this.items;
    this.items = [];
    return removed;
  }

  setOcrText(id, text) {
    const item = this.get(id);
    if (item !== null) item.ocrText = Array.from(text).slice(0, 10000).join('');
  }

  // Items whose text or recognized image text has `term`, in menu order.
  search(term, sortsByCreatedAt) {
    const needle = term.toLocaleLowerCase();
    return this.ordered(sortsByCreatedAt).filter(
      (item) =>
        item.title.toLocaleLowerCase().includes(needle) ||
        item.ocrText.toLocaleLowerCase().includes(needle),
    );
  }

  blobsInUse() {
    return new Set(
      this.items.flatMap((item) => item.assets.map((asset) => asset.blob)),
    );
  }

  toJSON() {
    return { version: 1, items: this.items };
  }

  static fromJSON(data) {
    return new History(Array.isArray(data?.items) ? data.items : []);
  }
}
