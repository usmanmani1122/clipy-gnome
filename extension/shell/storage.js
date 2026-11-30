// Files: ~/.local/share/clipy-gnome/{history.json, snippets.json, blobs/}. The history can hold passwords and other
// private text, so the folder is 0700 and every file 0600.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(
  Gio.File.prototype,
  'replace_contents_bytes_async',
  'replace_contents_finish',
);
Gio._promisify(Gio.File.prototype, 'delete_async');

export const DATA_DIR = GLib.build_filenamev([
  GLib.get_user_data_dir(),
  'clipy-gnome',
]);
export const BLOB_DIR = GLib.build_filenamev([DATA_DIR, 'blobs']);
export const HISTORY_FILE = GLib.build_filenamev([DATA_DIR, 'history.json']);
export const SNIPPETS_FILE = GLib.build_filenamev([DATA_DIR, 'snippets.json']);

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function ensureDataDirs() {
  GLib.mkdir_with_parents(BLOB_DIR, 0o700);
  GLib.chmod(DATA_DIR, 0o700);
}

export function readJson(path, fallback) {
  try {
    const [, contents] = GLib.file_get_contents(path);
    return JSON.parse(decoder.decode(contents));
  } catch {
    return fallback;
  }
}

export function writeJson(path, value) {
  GLib.file_set_contents_full(
    path,
    encoder.encode(JSON.stringify(value)),
    GLib.FileSetContentsFlags.CONSISTENT,
    0o600,
  );
}

export function blobPath(name) {
  return GLib.build_filenamev([BLOB_DIR, name]);
}

// A blob's name is the SHA-256 of its MIME type and data, so the same data is stored once.
export function blobName(mime, bytes) {
  return sha256([encoder.encode(mime), bytes.toArray()]);
}

export function sha256(chunks) {
  const checksum = new GLib.Checksum(GLib.ChecksumType.SHA256);
  for (const chunk of chunks) {
    checksum.update(encoder.encode(String(chunk.length)));
    checksum.update(chunk);
  }
  return checksum.get_string();
}

export async function writeBlob(name, bytes) {
  const file = Gio.File.new_for_path(blobPath(name));
  if (file.query_exists(null)) return;
  await file.replace_contents_bytes_async(
    bytes,
    null,
    false,
    Gio.FileCreateFlags.PRIVATE,
    null,
  );
}

export function readBlob(name) {
  const [, contents] = GLib.file_get_contents(blobPath(name));
  return new GLib.Bytes(contents);
}

export async function deleteBlobs(names) {
  for (const name of names) {
    try {
      await Gio.File.new_for_path(blobPath(name)).delete_async(
        GLib.PRIORITY_LOW,
        null,
      );
    } catch (error) {
      if (!error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
        logError(error, 'clipy-gnome: delete blob');
    }
  }
}

// Removes blob files that no history item uses, for example after a crash between two saves.
export async function deleteUnusedBlobs(inUse) {
  const directory = Gio.File.new_for_path(BLOB_DIR);
  const unused = [];
  try {
    const children = directory.enumerate_children(
      'standard::name',
      Gio.FileQueryInfoFlags.NONE,
      null,
    );
    for (
      let info = children.next_file(null);
      info !== null;
      info = children.next_file(null)
    ) {
      if (!inUse.has(info.get_name())) unused.push(info.get_name());
    }
    children.close(null);
  } catch (error) {
    logError(error, 'clipy-gnome: list blobs');
  }
  await deleteBlobs(unused);
}

export function decodeText(bytes) {
  return decoder.decode(bytes instanceof GLib.Bytes ? bytes.toArray() : bytes);
}

export function encodeText(text) {
  return new GLib.Bytes(encoder.encode(text));
}
