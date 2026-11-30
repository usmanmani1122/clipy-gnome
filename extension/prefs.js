// Clipy's settings window, with its panes: General, Menu, Types, Excluded Apps, Shortcuts, Snippets and Beta.

import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';

import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import { CLEAR_INTERVALS, MODIFIERS, SETTINGS } from './lib/settings.js';
import { KINDS, KIND_LABELS } from './lib/types.js';
import {
  exportSnippets,
  importSnippets,
  loadFolders,
  openSnippetEditor,
} from './prefs/snippet-editor.js';
import {
  appListGroup,
  comboRow,
  group,
  page,
  shortcutRow,
  spinRow,
  switchRow,
} from './prefs/widgets.js';

export default class ClipyPreferences extends ExtensionPreferences {
  fillPreferencesWindow(window) {
    const settings = this.getSettings();
    window.set_default_size(720, 760);
    window.search_enabled = true;
    const pages = {
      general: this._generalPage(settings),
      menu: this._menuPage(settings),
      types: this._typesPage(settings),
      excluded: this._excludedPage(settings),
      shortcuts: this._shortcutsPage(settings),
      snippets: this._snippetsPage(settings, window),
      beta: this._betaPage(settings),
    };
    for (const preferencesPage of Object.values(pages))
      window.add(preferencesPage);
    // The extension names a page before it opens this window. That write can reach this process after the window
    // opens, and the window may be open already, so the page is also shown when the setting changes.
    const showRequestedPage = () => {
      const requested = settings.get_string('prefs-page');
      if (!pages[requested]) return;
      settings.set_string('prefs-page', '');
      window.visible_page = pages[requested];
      if (requested !== 'snippets') return;
      if (window.get_mapped()) {
        openSnippetEditor(window);
        return;
      }
      const id = window.connect('map', () => {
        window.disconnect(id);
        openSnippetEditor(window);
      });
    };
    const changedId = settings.connect(
      'changed::prefs-page',
      showRequestedPage,
    );
    window.connect('close-request', () => {
      settings.disconnect(changedId);
      return false;
    });
    showRequestedPage();
  }

  _generalPage(settings) {
    const history = group('History');
    history.add(
      spinRow(settings, 'maxHistorySize', 'Maximum history size', {
        min: 1,
        max: 9999,
      }),
    );
    history.add(
      switchRow(
        settings,
        'reorderAfterPasting',
        'Move a pasted item to the top',
        'Clipy calls this "reorder clips after pasting"',
      ),
    );
    history.add(
      switchRow(settings, 'allowDuplicates', 'Add the same content again'),
    );
    history.add(
      switchRow(
        settings,
        'overwriteDuplicates',
        'Replace the earlier copy of the same content',
        'When this is off, both copies stay in the history',
      ),
    );
    const clearing = group('Clearing');
    clearing.add(
      switchRow(
        settings,
        'clearOnQuit',
        'Clear the history when Clipy quits',
        'When you log out, or turn Clipy off',
      ),
    );
    clearing.add(
      switchRow(
        settings,
        'clearPeriodically',
        'Clear the history periodically',
      ),
    );
    clearing.add(
      comboRow(settings, 'clearInterval', 'Interval', CLEAR_INTERVALS),
    );
    clearing.add(
      switchRow(
        settings,
        'confirmClearHistory',
        'Ask before clearing the history',
      ),
    );
    const clearNow = new Adw.ButtonRow({ title: 'Clear History Now' });
    clearNow.add_css_class('destructive-action');
    clearNow.connect('activated', () =>
      settings.set_int(
        'clear-history-request',
        settings.get_int('clear-history-request') + 1,
      ),
    );
    clearing.add(clearNow);
    const behavior = group('Behavior');
    behavior.add(
      switchRow(
        settings,
        'pasteAutomatically',
        'Paste after choosing an item',
        'When this is off, Clipy only copies the item',
      ),
    );
    behavior.add(
      switchRow(settings, 'showStatusIcon', 'Show the icon in the top bar'),
    );
    return page('General', 'preferences-system-symbolic', [
      history,
      clearing,
      behavior,
    ]);
  }

  _menuPage(settings) {
    const layout = group('Layout');
    layout.add(
      spinRow(settings, 'inlineItems', 'Items in the main menu', {
        min: 0,
        max: 9999,
        subtitle: 'The rest go in numbered folders',
      }),
    );
    layout.add(
      spinRow(settings, 'itemsPerFolder', 'Items in each folder', {
        min: 1,
        max: 9999,
      }),
    );
    layout.add(
      spinRow(settings, 'maxTitleLength', 'Maximum title length', {
        min: 1,
        max: 1000,
      }),
    );
    layout.add(
      switchRow(
        settings,
        'snippetsAboveHistory',
        'Show snippets above the history',
      ),
    );
    layout.add(
      switchRow(
        settings,
        'showClearHistoryItem',
        'Show "Clear History" in the menu',
      ),
    );
    const numbers = group('Numbers');
    numbers.add(switchRow(settings, 'markWithNumbers', 'Number the items'));
    numbers.add(
      switchRow(settings, 'numbersStartAtZero', 'Start the numbers at 0'),
    );
    numbers.add(
      switchRow(
        settings,
        'numericKeyEquivalents',
        'Choose the first 10 items with the number keys',
        'Press a digit while the menu is open',
      ),
    );
    const opening = group('Opening');
    opening.add(
      switchRow(
        settings,
        'highlightFirstItem',
        'Select the first item when the menu opens',
      ),
    );
    opening.add(
      switchRow(
        settings,
        'showSearchBar',
        'Show a search field',
        'Search the history, the text in images and the snippets',
      ),
    );
    const previews = group('Previews');
    previews.add(
      switchRow(
        settings,
        'showToolTips',
        'Show the full text when the pointer stays on an item',
      ),
    );
    previews.add(
      spinRow(settings, 'maxToolTipLength', 'Maximum length of that text', {
        min: 1,
        max: 10000,
      }),
    );
    previews.add(switchRow(settings, 'showImages', 'Show images'));
    previews.add(
      spinRow(settings, 'thumbnailWidth', 'Image width', { min: 8, max: 1000 }),
    );
    previews.add(
      spinRow(settings, 'thumbnailHeight', 'Image height', {
        min: 8,
        max: 1000,
      }),
    );
    previews.add(
      switchRow(
        settings,
        'showColorPreview',
        'Show a swatch for a color code',
        'For example #ff8800 or rgb(255, 136, 0)',
      ),
    );
    previews.add(
      switchRow(settings, 'colorBareHex', 'Also read hex colors without "#"'),
    );
    previews.add(
      switchRow(
        settings,
        'colorCssNames',
        'Also read CSS color names',
        'For example "red" or "teal"',
      ),
    );
    return page('Menu', 'view-list-symbolic', [
      layout,
      numbers,
      opening,
      previews,
    ]);
  }

  _typesPage(settings) {
    const types = group(
      'Types to keep',
      'Clipy keeps only the clipboard types that are on.',
    );
    const key = SETTINGS.enabledKinds.key;
    for (const kind of KINDS) {
      const row = new Adw.SwitchRow({
        title: KIND_LABELS[kind],
        active: settings.get_strv(key).includes(kind),
      });
      row.connect('notify::active', () => {
        const kinds = settings.get_strv(key).filter((other) => other !== kind);
        settings.set_strv(
          key,
          row.active
            ? KINDS.filter((other) => other === kind || kinds.includes(other))
            : kinds,
        );
      });
      settings.connect(`changed::${key}`, () => {
        const active = settings.get_strv(key).includes(kind);
        if (row.active !== active) row.active = active;
      });
      types.add(row);
    }
    const privacy = group('Privacy');
    privacy.add(
      switchRow(
        settings,
        'ignoreConcealed',
        'Skip passwords from password managers',
        'Apps such as KeePassXC mark a copied password as concealed',
      ),
    );
    return page('Types', 'edit-paste-symbolic', [types, privacy]);
  }

  _excludedPage(settings) {
    return page('Excluded Apps', 'action-unavailable-symbolic', [
      appListGroup(
        settings,
        'excludedApps',
        'Excluded apps',
        'Clipy does not keep what you copy in these apps.',
      ),
      appListGroup(
        settings,
        'terminalApps',
        'Apps that paste with Ctrl+Shift+V',
        'Terminals paste with Ctrl+Shift+V, because Ctrl+V means something else there.',
      ),
    ]);
  }

  _shortcutsPage(settings) {
    const string = (name) => ({
      get: () => settings.get_string(SETTINGS[name].key),
      set: (accelerator) =>
        settings.set_string(SETTINGS[name].key, accelerator),
      watch: (callback) =>
        settings.connect(`changed::${SETTINGS[name].key}`, callback),
    });
    const menus = group(
      'Menus',
      'With Toshy and the rule in README.md, Cmd+Shift+V, Cmd+Ctrl+V and Cmd+Shift+B arrive as the default shortcuts.',
    );
    menus.add(
      shortcutRow(
        'Main menu',
        'History and snippets (Clipy: Cmd+Shift+V)',
        string('hotkeyMain'),
      ),
    );
    menus.add(
      shortcutRow('History menu', 'Clipy: Cmd+Ctrl+V', string('hotkeyHistory')),
    );
    menus.add(
      shortcutRow(
        'Snippet menu',
        'Clipy: Cmd+Shift+B',
        string('hotkeySnippets'),
      ),
    );
    const actions = group('Actions');
    actions.add(shortcutRow('Edit snippets', '', string('hotkeyEditSnippets')));
    actions.add(shortcutRow('Clear history', '', string('hotkeyClearHistory')));
    actions.add(shortcutRow('Settings', '', string('hotkeySettings')));
    const folders = group(
      'Snippet folders',
      'Give a folder its own shortcut in the snippet editor.',
    );
    return page(
      'Shortcuts',
      'preferences-desktop-keyboard-shortcuts-symbolic',
      [menus, actions, folders],
    );
  }

  _snippetsPage(_settings, window) {
    const snippets = group('Snippets');
    const summary = new Adw.ActionRow({ title: 'Snippets' });
    const updateSummary = () => {
      const folders = loadFolders();
      const count = folders.reduce(
        (total, folder) => total + folder.snippets.length,
        0,
      );
      summary.subtitle = `${folders.length} folders, ${count} snippets`;
    };
    updateSummary();
    snippets.add(summary);
    const open = new Adw.ButtonRow({ title: 'Open the Snippet Editor' });
    open.connect('activated', () => {
      const editor = openSnippetEditor(window);
      editor.window.connect('close-request', () => {
        updateSummary();
        return false;
      });
    });
    snippets.add(open);
    const transfer = group(
      'Clipy files',
      'Import or export the XML file of Clipy for macOS (Snippets editor → Export).',
    );
    const importRow = new Adw.ButtonRow({ title: 'Import…' });
    importRow.connect('activated', async () => {
      const folders = loadFolders();
      await importSnippets(window, folders);
      updateSummary();
    });
    const exportRow = new Adw.ButtonRow({ title: 'Export…' });
    exportRow.connect('activated', () => exportSnippets(window, loadFolders()));
    transfer.add(importRow);
    transfer.add(exportRow);
    return page('Snippets', 'insert-text-symbolic', [snippets, transfer]);
  }

  _betaPage(settings) {
    const choices = MODIFIERS.map(([, label], index) => [index, label]);
    const modifiers = group(
      'Modifier keys in the menu',
      'Hold the key while you choose a history item.',
    );
    modifiers.add(switchRow(settings, 'pastePlainText', 'Paste as plain text'));
    modifiers.add(comboRow(settings, 'pastePlainTextModifier', 'Key', choices));
    modifiers.add(switchRow(settings, 'deleteHistory', 'Delete the item'));
    modifiers.add(comboRow(settings, 'deleteHistoryModifier', 'Key', choices));
    modifiers.add(
      switchRow(settings, 'pasteAndDelete', 'Paste, then delete the item'),
    );
    modifiers.add(comboRow(settings, 'pasteAndDeleteModifier', 'Key', choices));
    const screenshots = group('Screenshots');
    screenshots.add(
      switchRow(
        settings,
        'observeScreenshots',
        'Add screenshots to the history',
        'New PNG files in Pictures/Screenshots',
      ),
    );
    const note = new Gtk.Label({
      label:
        'Search finds text in images when Tesseract is installed (sudo apt install tesseract-ocr).',
      wrap: true,
      xalign: 0,
      css_classes: ['dim-label'],
    });
    screenshots.add(note);
    return page('Beta', 'applications-science-symbolic', [
      modifiers,
      screenshots,
    ]);
  }
}
