// Clipy for GNOME: Clipy's clipboard history and snippet menus (https://github.com/Clipy/Clipy, MIT) as a GNOME Shell
// extension. See README.md.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';

import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import { History } from './lib/history.js';
import {
  buildHistoryMenu,
  buildMainMenu,
  buildSearchResults,
  buildSnippetFolderMenu,
  buildSnippetMenu,
} from './lib/menu-model.js';
import {
  SETTINGS,
  historyAction,
  isExcludedApp,
  readSettings,
  usesTerminalPaste,
} from './lib/settings.js';
import {
  findSnippet,
  normalizeFolders,
  searchSnippets,
} from './lib/snippets.js';
import {
  TEXT_MIME,
  isBlankText,
  kindOfMime,
  mimesToStore,
  pasteChoice,
  primaryKind,
  textOf,
} from './lib/types.js';
import { Clipboard } from './shell/clipboard.js';
import {
  ScreenshotWatcher,
  askClearHistory,
  recognizeText,
} from './shell/extras.js';
import { Hotkeys, PasteKey } from './shell/input.js';
import { PointerMenu, fillMenu } from './shell/menu.js';
import * as storage from './shell/storage.js';

const SAVE_DELAY_MS = 500;
const PASTE_DELAY_MS = 80;
const TRIM_INTERVAL_S = 60;
const HOTKEY_SETTINGS = [
  'hotkeyMain',
  'hotkeyHistory',
  'hotkeySnippets',
  'hotkeyEditSnippets',
  'hotkeyClearHistory',
  'hotkeySettings',
];
const newId = () => GLib.uuid_string_random();

export default class ClipyExtension extends Extension {
  enable() {
    storage.ensureDataDirs();
    this._settings = this.getSettings();
    this._values = readSettings(this._settings);
    this._history = History.fromJSON(
      storage.readJson(storage.HISTORY_FILE, null),
    );
    this._folders = this._loadSnippets();
    this._copySequence = 0;
    this._ignoreNextCopy = false;
    this._timers = new Set();

    this._clipboard = new Clipboard((source) =>
      this._onClipboardOwner(source).catch(logError),
    );
    this._pasteKey = new PasteKey();
    this._hotkeys = new Hotkeys();
    this._pointerMenu = new PointerMenu({
      thumbnailPath: (item) => this._thumbnailPath(item),
      onChoose: (node, held) => this._choose(node, held),
    });

    this._settings.connectObject(
      'changed',
      (_settings, key) => this._onSettingChanged(key),
      this,
    );
    this._snippetsMonitor = Gio.File.new_for_path(
      storage.SNIPPETS_FILE,
    ).monitor_file(Gio.FileMonitorFlags.NONE, null);
    this._snippetsMonitor.connect(
      'changed',
      (_monitor, _file, _other, event) => {
        // The settings window replaces the file in one step, which some file systems report as CREATED.
        if (
          event === Gio.FileMonitorEvent.CHANGES_DONE_HINT ||
          event === Gio.FileMonitorEvent.CREATED ||
          event === Gio.FileMonitorEvent.DELETED
        ) {
          this._folders = this._loadSnippets();
          this._bindHotkeys();
          this._refreshPanelMenu();
        }
      },
    );
    Main.sessionMode.connectObject(
      'updated',
      () => this._updateIndicator(),
      this,
    );

    this._trimTimer = GLib.timeout_add_seconds(
      GLib.PRIORITY_LOW,
      TRIM_INTERVAL_S,
      () => {
        this._trim();
        return GLib.SOURCE_CONTINUE;
      },
    );
    this._scheduleClearing();
    this._updateScreenshotWatcher();
    this._updateIndicator();
    this._bindHotkeys();
    this._trim();
    storage.deleteUnusedBlobs(this._history.blobsInUse()).catch(logError);
  }

  disable() {
    // Clipy's "Clear history on quit": the session ends, or the user turns Clipy off.
    if (this._values.clearOnQuit) this._clearHistory();
    this._saveNow();
    for (const id of [
      this._trimTimer,
      this._clearTimer,
      this._saveTimer,
      ...this._timers,
    ]) {
      if (id) GLib.source_remove(id);
    }
    this._timers.clear();
    this._trimTimer = this._clearTimer = this._saveTimer = 0;
    this._screenshots?.destroy();
    this._screenshots = null;
    this._snippetsMonitor.cancel();
    this._snippetsMonitor = null;
    this._settings.disconnectObject(this);
    Main.sessionMode.disconnectObject(this);
    this._pointerMenu.destroy();
    this._hotkeys.destroy();
    this._pasteKey.destroy();
    this._clipboard.destroy();
    this._indicator?.destroy();
    this._indicator = null;
    this._pointerMenu = this._hotkeys = this._pasteKey = this._clipboard = null;
    this._history = this._folders = this._settings = this._values = null;
  }

  // --- Settings ---

  _onSettingChanged(key) {
    this._values = readSettings(this._settings);
    const name = Object.keys(SETTINGS).find(
      (candidate) => SETTINGS[candidate].key === key,
    );
    if (HOTKEY_SETTINGS.includes(name)) this._bindHotkeys();
    if (name === 'clearPeriodically' || name === 'clearInterval')
      this._scheduleClearing();
    if (name === 'observeScreenshots') this._updateScreenshotWatcher();
    if (name === 'clearHistoryRequest') this._clearHistory();
    if (name === 'maxHistorySize' || name === 'reorderAfterPasting')
      this._trim();
    this._updateIndicator();
    this._refreshPanelMenu();
  }

  _loadSnippets() {
    return normalizeFolders(
      storage.readJson(storage.SNIPPETS_FILE, null),
      newId,
    );
  }

  // --- The clipboard ---

  async _onClipboardOwner(source) {
    const sequence = ++this._copySequence;
    if (this._ignoreNextCopy) {
      this._ignoreNextCopy = false;
      return;
    }
    if (!source) return;
    const focusedWindow = global.display.focus_window;
    const app = focusedWindow
      ? Shell.WindowTracker.get_default().get_window_app(focusedWindow)
      : null;
    if (isExcludedApp(app?.get_id() ?? null, this._values.excludedApps)) return;
    const mimes = mimesToStore(this._clipboard.offeredMimes(), {
      enabledKinds: this._values.enabledKinds,
      ignoresConcealed: this._values.ignoreConcealed,
    });
    if (mimes.length === 0) return;
    const assets = [];
    for (const mime of mimes) {
      let bytes;
      try {
        bytes = await this._clipboard.read(mime);
      } catch {
        continue;
      }
      // A newer copy started while this one was read; Clipy keeps only the newest (its change count check).
      if (sequence !== this._copySequence || !this._history) return;
      if (bytes.get_size() > 0) assets.push({ mime, bytes });
    }
    if (assets.length > 0) await this._addContent(assets);
  }

  async _addContent(assets) {
    const kind = primaryKind(assets.map((asset) => asset.mime));
    const text = textOf(
      assets.map((asset) => ({ mime: asset.mime, data: asset.bytes })),
      storage.decodeText,
    );
    const hash = storage.sha256(
      assets.flatMap((asset) => [
        new TextEncoder().encode(asset.mime),
        asset.bytes.toArray(),
      ]),
    );
    const stored = [];
    for (const asset of assets) {
      const blob = storage.blobName(asset.mime, asset.bytes);
      await storage.writeBlob(blob, asset.bytes);
      stored.push({ mime: asset.mime, blob });
    }
    if (!this._history) return;
    const now = Date.now();
    const item = this._history.save(
      {
        hash,
        kind,
        mimes: stored.map((asset) => asset.mime),
        assets: stored,
        title: text ?? '',
        isBlankText: isBlankText(kind, text),
      },
      now,
      {
        allowsDuplicate: this._values.allowDuplicates,
        overwritesDuplicate: this._values.overwriteDuplicates,
        newId,
      },
    );
    if (item === null) {
      // The rules skipped it: remove blobs that no item uses.
      this._deleteUnused(stored.map((asset) => asset.blob));
      return;
    }
    this._trim();
    this._historyChanged();
    if (item.createdAt === now && kind === 'image') this._recognize(item);
  }

  async _recognize(item) {
    const image = item.assets.find(
      (asset) => kindOfMime(asset.mime) === 'image',
    );
    if (!image) return;
    const text = await recognizeText(storage.blobPath(image.blob));
    if (text && this._history?.get(item.id)) {
      this._history.setOcrText(item.id, text);
      this._historyChanged();
    }
  }

  async _addScreenshot(path) {
    try {
      const [, contents] = GLib.file_get_contents(path);
      await this._addContent([
        { mime: 'image/png', bytes: new GLib.Bytes(contents) },
      ]);
    } catch (error) {
      logError(error, 'clipy-gnome: screenshot');
    }
  }

  _updateScreenshotWatcher() {
    this._screenshots?.destroy();
    this._screenshots = this._values.observeScreenshots
      ? new ScreenshotWatcher((path) => this._addScreenshot(path))
      : null;
  }

  // --- History upkeep ---

  _orderedHistory() {
    return this._history.ordered(!this._values.reorderAfterPasting);
  }

  _trim() {
    const removed = this._history.trim(
      this._values.maxHistorySize,
      !this._values.reorderAfterPasting,
    );
    if (removed.length > 0) {
      this._deleteUnused(
        removed.flatMap((item) => item.assets.map((asset) => asset.blob)),
      );
      this._historyChanged();
    }
  }

  _deleteUnused(blobs) {
    const inUse = this._history.blobsInUse();
    storage
      .deleteBlobs([...new Set(blobs)].filter((blob) => !inUse.has(blob)))
      .catch(logError);
  }

  _clearHistory() {
    const removed = this._history.clear();
    this._deleteUnused(
      removed.flatMap((item) => item.assets.map((asset) => asset.blob)),
    );
    this._historyChanged();
  }

  _scheduleClearing() {
    if (this._clearTimer) GLib.source_remove(this._clearTimer);
    this._clearTimer = 0;
    if (!this._values.clearPeriodically) return;
    this._clearTimer = GLib.timeout_add_seconds(
      GLib.PRIORITY_LOW,
      Math.max(this._values.clearInterval, 60),
      () => {
        this._clearHistory();
        return GLib.SOURCE_CONTINUE;
      },
    );
  }

  _historyChanged() {
    if (this._saveTimer) GLib.source_remove(this._saveTimer);
    this._saveTimer = GLib.timeout_add(GLib.PRIORITY_LOW, SAVE_DELAY_MS, () => {
      this._saveTimer = 0;
      this._saveNow();
      return GLib.SOURCE_REMOVE;
    });
    this._refreshPanelMenu();
  }

  _saveNow() {
    try {
      storage.writeJson(storage.HISTORY_FILE, this._history);
    } catch (error) {
      logError(error, 'clipy-gnome: save history');
    }
  }

  // --- Menus ---

  _menuNodes(type, folder) {
    const items = this._orderedHistory().slice(0, this._values.maxHistorySize);
    if (type === 'history') return buildHistoryMenu(items, this._values);
    if (type === 'snippets')
      return buildSnippetMenu(this._folders, this._values);
    if (type === 'folder') return buildSnippetFolderMenu(folder, this._values);
    return buildMainMenu(items, this._folders, this._values);
  }

  _openMenu(type, folder = null) {
    const nodes = this._menuNodes(type, folder);
    if (!nodes || nodes.length === 0) return;
    const search = this._values.showSearchBar
      ? (term) => this._search(term, type, folder)
      : null;
    this._pointerMenu.open(nodes, { settings: this._values, search });
  }

  _search(term, type, folder) {
    const items =
      type === 'snippets' || type === 'folder'
        ? []
        : this._history.search(term, !this._values.reorderAfterPasting);
    const folders =
      type === 'history' ? [] : type === 'folder' ? [folder] : this._folders;
    return buildSearchResults(
      items,
      searchSnippets(folders, term),
      this._values,
      this._values.maxHistorySize,
    );
  }

  _thumbnailPath(item) {
    const image = item.assets.find(
      (asset) => kindOfMime(asset.mime) === 'image',
    );
    return image ? storage.blobPath(image.blob) : null;
  }

  _updateIndicator() {
    const shows = this._values.showStatusIcon && !Main.sessionMode.isLocked;
    if (shows && !this._indicator) {
      this._indicator = new PanelMenu.Button(0.0, 'Clipy', false);
      this._indicator.add_child(
        new St.Icon({
          icon_name: 'edit-paste-symbolic',
          style_class: 'system-status-icon',
        }),
      );
      let chosen = null;
      this._panelHandlers = {
        thumbnailPath: (item) => this._thumbnailPath(item),
        choose: (node, held) => {
          chosen = { node, held };
        },
      };
      this._indicator.menu.connect('open-state-changed', (_menu, isOpen) => {
        if (isOpen || !chosen) return;
        const pick = chosen;
        chosen = null;
        this._later(30, () => this._choose(pick.node, pick.held));
      });
      Main.panel.addToStatusArea(this.uuid, this._indicator);
      this._refreshPanelMenu();
    } else if (!shows && this._indicator) {
      this._indicator.destroy();
      this._indicator = null;
    }
  }

  _refreshPanelMenu() {
    if (!this._indicator) return;
    this._indicator.menu.removeAll();
    fillMenu(
      this._indicator.menu,
      this._menuNodes('main'),
      this._panelHandlers,
      this._values,
    );
  }

  _bindHotkeys() {
    const bindings = [
      {
        accelerator: this._values.hotkeyMain,
        callback: () => this._openMenu('main'),
      },
      {
        accelerator: this._values.hotkeyHistory,
        callback: () => this._openMenu('history'),
      },
      {
        accelerator: this._values.hotkeySnippets,
        callback: () => this._openMenu('snippets'),
      },
      {
        accelerator: this._values.hotkeyEditSnippets,
        callback: () => this._openPrefs('snippets'),
      },
      {
        accelerator: this._values.hotkeyClearHistory,
        callback: () => this._askClearHistory(),
      },
      {
        accelerator: this._values.hotkeySettings,
        callback: () => this._openPrefs('general'),
      },
      ...this._folders.map((folder) => ({
        accelerator: folder.hotkey,
        callback: () => this._openMenu('folder', folder),
      })),
    ];
    const refused = this._hotkeys.set(bindings);
    if (refused.length > 0) {
      Main.notify(
        'Clipy',
        `These shortcuts are taken or not valid: ${refused.join(', ')}`,
      );
    }
  }

  // --- Picking an item ---

  _choose(node, held) {
    if (!this._history) return;
    if (node.type === 'history') this._pasteHistory(node.id, held);
    else if (node.type === 'snippet') this._pasteSnippet(node.id);
    else if (node.action === 'clear-history') this._askClearHistory();
    else if (node.action === 'edit-snippets') this._openPrefs('snippets');
    else if (node.action === 'settings') this._openPrefs('general');
    else if (node.action === 'quit')
      Main.extensionManager.disableExtension(this.uuid);
  }

  _pasteHistory(id, held) {
    const item = this._history.get(id);
    if (!item) return;
    const action = historyAction(held, this._values);
    if (!action.pastes) {
      this._deleteItem(id);
      return;
    }
    const choice = action.plainText ? { text: true } : pasteChoice(item.mimes);
    const asset = item.assets.find(
      (candidate) => candidate.mime === choice.mime,
    );
    if (action.ignoresClipboardChange) this._ignoreNextCopy = true;
    if (choice.text || !asset) {
      // The full text: the title stops at 10000 characters.
      const text = item.assets.find(
        (candidate) => kindOfMime(candidate.mime) === 'string',
      );
      const bytes = text
        ? storage.readBlob(text.blob)
        : storage.encodeText(item.title);
      this._clipboard.set(TEXT_MIME, bytes);
    } else {
      this._clipboard.set(asset.mime, storage.readBlob(asset.blob));
    }
    if (action.deletes) this._deleteItem(id);
    this._sendPasteKey();
  }

  _pasteSnippet(id) {
    const match = findSnippet(this._folders, id);
    if (!match || !match.snippet.enabled) return;
    this._clipboard.set(TEXT_MIME, storage.encodeText(match.snippet.content));
    this._sendPasteKey();
  }

  _deleteItem(id) {
    const removed = this._history.delete(id);
    if (removed) {
      this._deleteUnused(removed.assets.map((asset) => asset.blob));
      this._historyChanged();
    }
  }

  _sendPasteKey() {
    if (!this._values.pasteAutomatically) return;
    this._later(PASTE_DELAY_MS, () => {
      const focusedWindow = global.display.focus_window;
      if (!focusedWindow) return;
      const app =
        Shell.WindowTracker.get_default().get_window_app(focusedWindow);
      const ids = [
        app?.get_id(),
        focusedWindow.get_wm_class(),
        focusedWindow.get_gtk_application_id?.(),
      ];
      this._pasteKey?.send(usesTerminalPaste(ids, this._values.terminalApps));
    });
  }

  _askClearHistory() {
    if (!this._values.confirmClearHistory) {
      this._clearHistory();
      return;
    }
    askClearHistory((clears, stopAsking) => {
      if (stopAsking)
        this._settings?.set_boolean('confirm-clear-history', false);
      if (clears && this._history) this._clearHistory();
    });
  }

  _openPrefs(page) {
    this._settings.set_string('prefs-page', page);
    this.openPreferences();
  }

  _later(milliseconds, callback) {
    const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, milliseconds, () => {
      this._timers.delete(id);
      callback();
      return GLib.SOURCE_REMOVE;
    });
    this._timers.add(id);
  }
}
