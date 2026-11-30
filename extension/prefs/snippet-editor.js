// Clipy's snippet editor: folders and snippets on the left, the selected one on the right, and Clipy's XML import
// and export. Every change is saved to snippets.json, which the extension watches.

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';

import {
  exportClipyXml,
  importClipyXml,
  move,
  newFolder,
  newSnippet,
  normalizeFolders,
} from '../lib/snippets.js';
import * as storage from '../shell/storage.js';
import { shortcutRow } from './widgets.js';

Gio._promisify(Gtk.FileDialog.prototype, 'open', 'open_finish');
Gio._promisify(Gtk.FileDialog.prototype, 'save', 'save_finish');
Gio._promisify(Gio.File.prototype, 'load_contents_async');
Gio._promisify(
  Gio.File.prototype,
  'replace_contents_bytes_async',
  'replace_contents_finish',
);

const SAVE_DELAY_MS = 300;
const newId = () => GLib.uuid_string_random();

export function loadFolders() {
  storage.ensureDataDirs();
  return normalizeFolders(storage.readJson(storage.SNIPPETS_FILE, null), newId);
}

export function saveFolders(folders) {
  storage.ensureDataDirs();
  storage.writeJson(storage.SNIPPETS_FILE, { version: 1, folders });
}

export async function importSnippets(parent, folders) {
  const dialog = new Gtk.FileDialog({
    title: 'Import Snippets',
    default_filter: xmlFilter(),
  });
  let file;
  try {
    file = await dialog.open(parent, null);
  } catch {
    return 0;
  }
  try {
    const [contents] = await file.load_contents_async(null);
    const imported = importClipyXml(new TextDecoder().decode(contents), newId);
    folders.push(...imported);
    saveFolders(folders);
    return imported.length;
  } catch (error) {
    alert(parent, 'The snippets could not be imported', error.message);
    return 0;
  }
}

export async function exportSnippets(parent, folders) {
  const dialog = new Gtk.FileDialog({
    title: 'Export Snippets',
    initial_name: 'snippets.xml',
    default_filter: xmlFilter(),
  });
  let file;
  try {
    file = await dialog.save(parent, null);
  } catch {
    return;
  }
  try {
    const bytes = new GLib.Bytes(
      new TextEncoder().encode(exportClipyXml(folders)),
    );
    await file.replace_contents_bytes_async(
      bytes,
      null,
      false,
      Gio.FileCreateFlags.REPLACE_DESTINATION,
      null,
    );
  } catch (error) {
    alert(parent, 'The snippets could not be exported', error.message);
  }
}

function xmlFilter() {
  const filter = new Gtk.FileFilter({ name: 'Clipy snippets (XML)' });
  filter.add_pattern('*.xml');
  filter.add_mime_type('application/xml');
  filter.add_mime_type('text/xml');
  return filter;
}

function alert(parent, heading, body) {
  const dialog = new Adw.AlertDialog({ heading, body });
  dialog.add_response('close', 'Close');
  dialog.present(parent);
}

export function openSnippetEditor(parent) {
  const editor = new SnippetEditor(parent);
  editor.window.present();
  return editor;
}

class SnippetEditor {
  constructor(parent) {
    this.folders = loadFolders();
    this.selection =
      this.folders.length > 0 ? { folder: 0, snippet: -1 } : null;
    this._saveTimer = 0;
    this._building = false;

    this.window = new Adw.Window({
      transient_for: parent,
      default_width: 920,
      default_height: 600,
      title: 'Snippets',
    });
    const header = new Adw.HeaderBar();
    const button = (icon, tooltip, callback) => {
      const widget = new Gtk.Button({ icon_name: icon, tooltip_text: tooltip });
      widget.connect('clicked', callback);
      return widget;
    };
    header.pack_start(
      button('folder-new-symbolic', 'Add Folder', () => this._addFolder()),
    );
    header.pack_start(
      button('document-new-symbolic', 'Add Snippet', () => this._addSnippet()),
    );
    header.pack_start(
      button('user-trash-symbolic', 'Delete', () => this._delete()),
    );
    header.pack_start(
      button('go-up-symbolic', 'Move Up', () => this._move(-1)),
    );
    header.pack_start(
      button('go-down-symbolic', 'Move Down', () => this._move(1)),
    );
    header.pack_end(
      button('document-save-symbolic', 'Export…', () =>
        exportSnippets(this.window, this.folders),
      ),
    );
    header.pack_end(
      button('document-open-symbolic', 'Import…', async () => {
        if ((await importSnippets(this.window, this.folders)) > 0)
          this._rebuildList();
      }),
    );

    this._list = new Gtk.ListBox({
      selection_mode: Gtk.SelectionMode.SINGLE,
      css_classes: ['navigation-sidebar'],
    });
    this._list.connect('row-selected', (_list, row) => {
      if (this._building || !row) return;
      this.selection = row._target;
      this._showDetail();
    });
    const sidebar = new Gtk.ScrolledWindow({
      child: this._list,
      hscrollbar_policy: Gtk.PolicyType.NEVER,
      width_request: 280,
    });

    this._detail = new Gtk.Stack({ hexpand: true, vexpand: true });
    this._detail.add_named(
      new Adw.StatusPage({
        icon_name: 'insert-text-symbolic',
        title: 'No Snippets',
        description:
          'Add a folder, then add snippets to it. Or import the XML file that Clipy exports.',
      }),
      'empty',
    );
    this._folderPage = this._buildFolderPage();
    this._snippetPage = this._buildSnippetPage();
    this._detail.add_named(this._folderPage.widget, 'folder');
    this._detail.add_named(this._snippetPage.widget, 'snippet');

    const paned = new Gtk.Paned({
      start_child: sidebar,
      end_child: this._detail,
      position: 300,
      shrink_start_child: false,
    });
    const view = new Adw.ToolbarView({ content: paned });
    view.add_top_bar(header);
    this.window.content = view;
    this.window.connect('close-request', () => {
      this._saveNow();
      return false;
    });
    this._rebuildList();
  }

  _buildFolderPage() {
    const title = new Adw.EntryRow({ title: 'Folder name' });
    const enabled = new Adw.SwitchRow({ title: 'Show in the menu' });
    const hotkey = shortcutRow(
      'Shortcut',
      'Opens this folder as a menu at the pointer',
      {
        get: () => this._currentFolder()?.hotkey ?? '',
        set: (accelerator) => {
          const folder = this._currentFolder();
          if (!folder) return;
          folder.hotkey = accelerator;
          this._changed();
        },
      },
    );
    title.connect('changed', () => {
      const folder = this._currentFolder();
      if (this._building || !folder) return;
      folder.title = title.text;
      this._updateRowLabel();
      this._changed();
    });
    enabled.connect('notify::active', () => {
      const folder = this._currentFolder();
      if (this._building || !folder) return;
      folder.enabled = enabled.active;
      this._updateRowLabel();
      this._changed();
    });
    const preferences = new Adw.PreferencesPage();
    const group = new Adw.PreferencesGroup({ title: 'Folder' });
    group.add(title);
    group.add(enabled);
    group.add(hotkey);
    preferences.add(group);
    return { widget: preferences, title, enabled, hotkey };
  }

  _buildSnippetPage() {
    const title = new Adw.EntryRow({ title: 'Snippet name' });
    const enabled = new Adw.SwitchRow({ title: 'Show in the menu' });
    const content = new Gtk.TextView({
      monospace: true,
      wrap_mode: Gtk.WrapMode.WORD_CHAR,
      top_margin: 8,
      bottom_margin: 8,
      left_margin: 8,
      right_margin: 8,
    });
    title.connect('changed', () => {
      const snippet = this._currentSnippet();
      if (this._building || !snippet) return;
      snippet.title = title.text;
      this._updateRowLabel();
      this._changed();
    });
    enabled.connect('notify::active', () => {
      const snippet = this._currentSnippet();
      if (this._building || !snippet) return;
      snippet.enabled = enabled.active;
      this._updateRowLabel();
      this._changed();
    });
    content.buffer.connect('changed', () => {
      const snippet = this._currentSnippet();
      if (this._building || !snippet) return;
      snippet.content = content.buffer.text;
      this._changed();
    });
    const group = new Adw.PreferencesGroup({ title: 'Snippet' });
    group.add(title);
    group.add(enabled);
    const box = new Gtk.Box({
      orientation: Gtk.Orientation.VERTICAL,
      spacing: 12,
      margin_start: 24,
      margin_end: 24,
      margin_top: 24,
      margin_bottom: 24,
    });
    box.append(group);
    box.append(
      new Gtk.Label({ label: 'Content', xalign: 0, css_classes: ['heading'] }),
    );
    box.append(
      new Gtk.Frame({
        child: new Gtk.ScrolledWindow({ child: content, vexpand: true }),
      }),
    );
    return { widget: box, title, enabled, content };
  }

  _currentFolder() {
    return this.selection
      ? (this.folders[this.selection.folder] ?? null)
      : null;
  }

  _currentSnippet() {
    const folder = this._currentFolder();
    return folder && this.selection.snippet >= 0
      ? (folder.snippets[this.selection.snippet] ?? null)
      : null;
  }

  _rowLabel(target) {
    const folder = this.folders[target.folder];
    const element =
      target.snippet >= 0 ? folder.snippets[target.snippet] : folder;
    return element.enabled ? element.title : `${element.title} (off)`;
  }

  _rebuildList() {
    this._building = true;
    this._list.remove_all();
    let selectedRow = null;
    this.folders.forEach((folder, folderIndex) => {
      const rows = [
        { folder: folderIndex, snippet: -1 },
        ...folder.snippets.map((_, index) => ({
          folder: folderIndex,
          snippet: index,
        })),
      ];
      for (const target of rows) {
        const box = new Gtk.Box({
          spacing: 8,
          margin_start: target.snippet >= 0 ? 24 : 0,
        });
        box.append(
          new Gtk.Image({
            icon_name:
              target.snippet >= 0 ? 'insert-text-symbolic' : 'folder-symbolic',
          }),
        );
        const label = new Gtk.Label({
          label: this._rowLabel(target),
          xalign: 0,
          ellipsize: Pango.EllipsizeMode.END,
          hexpand: true,
        });
        box.append(label);
        const row = new Gtk.ListBoxRow({ child: box });
        row._target = target;
        row._label = label;
        this._list.append(row);
        if (
          this.selection &&
          this.selection.folder === target.folder &&
          this.selection.snippet === target.snippet
        ) {
          selectedRow = row;
        }
      }
    });
    if (selectedRow) this._list.select_row(selectedRow);
    this._building = false;
    this._showDetail();
  }

  _updateRowLabel() {
    const row = this._list.get_selected_row();
    if (row) row._label.label = this._rowLabel(row._target);
  }

  _showDetail() {
    this._building = true;
    const snippet = this._currentSnippet();
    const folder = this._currentFolder();
    if (snippet) {
      this._snippetPage.title.text = snippet.title;
      this._snippetPage.enabled.active = snippet.enabled;
      this._snippetPage.content.buffer.text = snippet.content;
      this._detail.visible_child_name = 'snippet';
    } else if (folder) {
      this._folderPage.title.text = folder.title;
      this._folderPage.enabled.active = folder.enabled;
      this._folderPage.hotkey.refresh();
      this._detail.visible_child_name = 'folder';
    } else {
      this._detail.visible_child_name = 'empty';
    }
    this._building = false;
  }

  _addFolder() {
    this.folders.push(newFolder(newId));
    this.selection = { folder: this.folders.length - 1, snippet: -1 };
    this._changed();
    this._rebuildList();
  }

  _addSnippet() {
    if (this.folders.length === 0) this.folders.push(newFolder(newId));
    const folderIndex = this.selection ? this.selection.folder : 0;
    const folder = this.folders[folderIndex];
    folder.snippets.push(newSnippet(newId));
    this.selection = {
      folder: folderIndex,
      snippet: folder.snippets.length - 1,
    };
    this._changed();
    this._rebuildList();
  }

  _delete() {
    if (!this.selection) return;
    const folder = this._currentFolder();
    if (this.selection.snippet >= 0) {
      folder.snippets.splice(this.selection.snippet, 1);
      this.selection = {
        folder: this.selection.folder,
        snippet: Math.min(this.selection.snippet, folder.snippets.length - 1),
      };
    } else {
      this.folders.splice(this.selection.folder, 1);
      this.selection =
        this.folders.length > 0
          ? {
              folder: Math.min(this.selection.folder, this.folders.length - 1),
              snippet: -1,
            }
          : null;
    }
    this._changed();
    this._rebuildList();
  }

  _move(direction) {
    if (!this.selection) return;
    if (this.selection.snippet >= 0) {
      const folder = this._currentFolder();
      this.selection.snippet = move(
        folder.snippets,
        this.selection.snippet,
        direction,
      );
    } else {
      this.selection.folder = move(
        this.folders,
        this.selection.folder,
        direction,
      );
    }
    this._changed();
    this._rebuildList();
  }

  _changed() {
    if (this._saveTimer) GLib.source_remove(this._saveTimer);
    this._saveTimer = GLib.timeout_add(
      GLib.PRIORITY_DEFAULT,
      SAVE_DELAY_MS,
      () => {
        this._saveTimer = 0;
        this._saveNow();
        return GLib.SOURCE_REMOVE;
      },
    );
  }

  _saveNow() {
    if (this._saveTimer) GLib.source_remove(this._saveTimer);
    this._saveTimer = 0;
    saveFolders(this.folders);
  }
}
