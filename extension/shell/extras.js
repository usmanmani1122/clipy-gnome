// Clipy's extras: text recognition in images (for search), the screenshot watcher, and the "Clear History" question.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';

import * as CheckBox from 'resource:///org/gnome/shell/ui/checkBox.js';
import * as Dialog from 'resource:///org/gnome/shell/ui/dialog.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';

Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');

// Clipy recognizes the text in each copied image so that search finds it. On Linux this needs Tesseract
// (sudo apt install tesseract-ocr); without it, images have no text.
export async function recognizeText(path) {
  const tesseract = GLib.find_program_in_path('tesseract');
  if (!tesseract) return null;
  try {
    const process = Gio.Subprocess.new(
      [tesseract, path, '-', '--psm', '3'],
      Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE,
    );
    const [stdout] = await process.communicate_utf8_async(null, null);
    return process.get_successful() ? stdout.trim() : null;
  } catch (error) {
    logError(error, 'clipy-gnome: text recognition');
    return null;
  }
}

// Calls `onScreenshot(path)` for each new PNG in GNOME's screenshot folder (Clipy's "Add screenshots to history").
export class ScreenshotWatcher {
  constructor(onScreenshot) {
    const pictures =
      GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_PICTURES) ??
      GLib.get_home_dir();
    this._folder = Gio.File.new_for_path(
      GLib.build_filenamev([pictures, 'Screenshots']),
    );
    this._monitor = null;
    try {
      this._folder.make_directory_with_parents(null);
    } catch (error) {
      if (!error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.EXISTS))
        logError(error, 'clipy-gnome: screenshot folder');
    }
    this._monitor = this._folder.monitor_directory(
      Gio.FileMonitorFlags.WATCH_MOVES,
      null,
    );
    this._monitor.connect('changed', (_monitor, file, _other, event) => {
      const done =
        event === Gio.FileMonitorEvent.CHANGES_DONE_HINT ||
        event === Gio.FileMonitorEvent.MOVED_IN;
      if (done && file.get_basename().toLowerCase().endsWith('.png'))
        onScreenshot(file.get_path());
    });
  }

  destroy() {
    this._monitor?.cancel();
    this._monitor = null;
  }
}

const ClearHistoryDialog = GObject.registerClass(
  class ClipyClearHistoryDialog extends ModalDialog.ModalDialog {
    _init(onAnswer) {
      super._init({ styleClass: 'clipy-dialog' });
      const content = new Dialog.MessageDialogContent({
        title: 'Clear History',
        description: 'Are you sure you want to clear your clipboard history?',
      });
      this._checkBox = new CheckBox.CheckBox("Don't ask again");
      content.add_child(this._checkBox);
      this.contentLayout.add_child(content);
      this.addButton({
        label: 'Cancel',
        action: () => {
          this.close();
          onAnswer(false, false);
        },
        key: Clutter.KEY_Escape,
      });
      this.addButton({
        label: 'Clear History',
        action: () => {
          this.close();
          onAnswer(true, this._checkBox.checked);
        },
        default: true,
      });
    }
  },
);

// Asks before clearing. `onAnswer(clears, stopAsking)`.
export function askClearHistory(onAnswer) {
  new ClearHistoryDialog(onAnswer).open();
}
