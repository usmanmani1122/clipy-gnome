// The clipboard, through Mutter's selection: watch for a new owner, read each type, and become the owner with
// stored content.

import Gio from 'gi://Gio';
import Meta from 'gi://Meta';

const CLIPBOARD = Meta.SelectionType.SELECTION_CLIPBOARD;

export class Clipboard {
  constructor(onOwnerChanged) {
    this._selection = global.display.get_selection();
    this._selection.connectObject(
      'owner-changed',
      (_selection, type, source) => {
        if (type === CLIPBOARD) onOwnerChanged(source);
      },
      this,
    );
  }

  offeredMimes() {
    return this._selection.get_mimetypes(CLIPBOARD) ?? [];
  }

  read(mime, cancellable = null) {
    return new Promise((resolve, reject) => {
      const stream = Gio.MemoryOutputStream.new_resizable();
      this._selection.transfer_async(
        CLIPBOARD,
        mime,
        -1,
        stream,
        cancellable,
        (selection, result) => {
          try {
            selection.transfer_finish(result);
            stream.close(null);
            resolve(stream.steal_as_bytes());
          } catch (error) {
            reject(error);
          }
        },
      );
    });
  }

  // Mutter's memory source offers one type. An owner with several types would need a JavaScript implementation of
  // Meta.SelectionSource.read_async, which GJS refuses (it cannot implement a virtual function with a callback).
  set(mime, bytes) {
    this._selection.set_owner(
      CLIPBOARD,
      Meta.SelectionSourceMemory.new(mime, bytes),
    );
  }

  destroy() {
    this._selection.disconnectObject(this);
  }
}
