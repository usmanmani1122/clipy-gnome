// Every setting: its GSettings key, its type and its default. The defaults are Clipy's (AppStorageValues.swift),
// except the hotkeys and the Linux-only settings. The schema file must match this table (a test checks it).

export const SETTINGS = {
  // General
  maxHistorySize: { key: 'max-history-size', type: 'i', default: 30 },
  pasteAutomatically: { key: 'paste-automatically', type: 'b', default: true },
  reorderAfterPasting: {
    key: 'reorder-after-pasting',
    type: 'b',
    default: true,
  },
  showStatusIcon: { key: 'show-status-icon', type: 'b', default: true },
  confirmClearHistory: {
    key: 'confirm-clear-history',
    type: 'b',
    default: true,
  },
  clearOnQuit: { key: 'clear-on-quit', type: 'b', default: false },
  clearPeriodically: { key: 'clear-periodically', type: 'b', default: false },
  clearInterval: { key: 'clear-interval', type: 'i', default: 3600 },
  allowDuplicates: { key: 'allow-duplicates', type: 'b', default: true },
  overwriteDuplicates: {
    key: 'overwrite-duplicates',
    type: 'b',
    default: true,
  },
  // Menu
  inlineItems: { key: 'inline-items', type: 'i', default: 0 },
  itemsPerFolder: { key: 'items-per-folder', type: 'i', default: 10 },
  maxTitleLength: { key: 'max-title-length', type: 'i', default: 20 },
  numbersStartAtZero: {
    key: 'numbers-start-at-zero',
    type: 'b',
    default: false,
  },
  markWithNumbers: { key: 'mark-with-numbers', type: 'b', default: true },
  numericKeyEquivalents: {
    key: 'numeric-key-equivalents',
    type: 'b',
    default: false,
  },
  snippetsAboveHistory: {
    key: 'snippets-above-history',
    type: 'b',
    default: false,
  },
  highlightFirstItem: { key: 'highlight-first-item', type: 'b', default: true },
  showSearchBar: { key: 'show-search-bar', type: 'b', default: false },
  showClearHistoryItem: {
    key: 'show-clear-history-item',
    type: 'b',
    default: true,
  },
  showToolTips: { key: 'show-tool-tips', type: 'b', default: true },
  maxToolTipLength: { key: 'max-tool-tip-length', type: 'i', default: 200 },
  showImages: { key: 'show-images', type: 'b', default: true },
  thumbnailWidth: { key: 'thumbnail-width', type: 'i', default: 100 },
  thumbnailHeight: { key: 'thumbnail-height', type: 'i', default: 32 },
  showColorPreview: { key: 'show-color-preview', type: 'b', default: true },
  colorBareHex: { key: 'color-bare-hex', type: 'b', default: true },
  colorCssNames: { key: 'color-css-names', type: 'b', default: false },
  // Types
  enabledKinds: {
    key: 'enabled-kinds',
    type: 'as',
    default: ['string', 'rtf', 'html', 'pdf', 'filenames', 'url', 'image'],
  },
  ignoreConcealed: { key: 'ignore-concealed', type: 'b', default: false },
  // Excluded apps (desktop file IDs), and the apps that paste with Ctrl+Shift+V (Linux only)
  excludedApps: { key: 'excluded-apps', type: 'as', default: [] },
  terminalApps: {
    key: 'terminal-apps',
    type: 'as',
    default: [
      'org.gnome.Ptyxis',
      'org.gnome.Terminal',
      'org.gnome.Console',
      'kitty',
      'Alacritty',
      'com.mitchellh.ghostty',
      'org.wezfurlong.wezterm',
      'foot',
      'com.gexperts.Tilix',
      'terminator',
      'org.kde.konsole',
      'xterm',
    ],
  },
  // Shortcuts. The defaults are what Toshy sends for Clipy's Cmd+Shift+V, Cmd+Ctrl+V and Cmd+Shift+B (see README.md).
  hotkeyMain: {
    key: 'hotkey-main',
    type: 's',
    default: '<Control><Super><Alt>v',
  },
  hotkeyHistory: {
    key: 'hotkey-history',
    type: 's',
    default: '<Control><Super><Alt>h',
  },
  hotkeySnippets: {
    key: 'hotkey-snippets',
    type: 's',
    default: '<Control><Super><Alt>b',
  },
  hotkeyEditSnippets: { key: 'hotkey-edit-snippets', type: 's', default: '' },
  hotkeyClearHistory: { key: 'hotkey-clear-history', type: 's', default: '' },
  hotkeySettings: { key: 'hotkey-settings', type: 's', default: '' },
  // Beta
  pastePlainText: { key: 'paste-plain-text', type: 'b', default: true },
  pastePlainTextModifier: {
    key: 'paste-plain-text-modifier',
    type: 'i',
    default: 0,
  },
  deleteHistory: { key: 'delete-history', type: 'b', default: false },
  deleteHistoryModifier: {
    key: 'delete-history-modifier',
    type: 'i',
    default: 0,
  },
  pasteAndDelete: { key: 'paste-and-delete', type: 'b', default: false },
  pasteAndDeleteModifier: {
    key: 'paste-and-delete-modifier',
    type: 'i',
    default: 0,
  },
  observeScreenshots: { key: 'observe-screenshots', type: 'b', default: false },
  // Messages between the settings window and the extension
  clearHistoryRequest: { key: 'clear-history-request', type: 'i', default: 0 },
  prefsPage: { key: 'prefs-page', type: 's', default: '' },
};

export const CLEAR_INTERVALS = [
  [300, 'Every 5 minutes'],
  [1800, 'Every 30 minutes'],
  [3600, 'Every hour'],
  [14400, 'Every 4 hours'],
  [28800, 'Every 8 hours'],
  [86400, 'Every day'],
  [259200, 'Every 3 days'],
  [604800, 'Every 7 days'],
];

// The modifier choices of the beta settings. Clipy's order is Cmd, Shift, Ctrl, Option; with Toshy, Cmd arrives as
// Ctrl and Ctrl as Super.
export const MODIFIERS = [
  ['control', 'Cmd (Ctrl)'],
  ['shift', 'Shift'],
  ['super', 'Ctrl (Super)'],
  ['alt', 'Option (Alt)'],
];

export function readSettings(gsettings) {
  const values = {};
  for (const [name, { key, type }] of Object.entries(SETTINGS)) {
    if (type === 'b') values[name] = gsettings.get_boolean(key);
    else if (type === 'i') values[name] = gsettings.get_int(key);
    else if (type === 's') values[name] = gsettings.get_string(key);
    else values[name] = gsettings.get_strv(key);
  }
  return values;
}

// What a click on a history item does, from the held modifiers (PasteService.swift).
// `held`: {control, shift, super, alt}. Returns {pastes, plainText, deletes, ignoresClipboardChange}.
export function historyAction(held, settings) {
  const pressed = (index) => Boolean(held[MODIFIERS[index]?.[0]]);
  const plainText =
    settings.pastePlainText && pressed(settings.pastePlainTextModifier);
  const pasteAndDelete =
    settings.pasteAndDelete && pressed(settings.pasteAndDeleteModifier);
  const deleteOnly =
    settings.deleteHistory && pressed(settings.deleteHistoryModifier);
  if (deleteOnly && !plainText && !pasteAndDelete) {
    return {
      pastes: false,
      plainText: false,
      deletes: true,
      ignoresClipboardChange: false,
    };
  }
  return {
    pastes: true,
    plainText,
    deletes: deleteOnly || pasteAndDelete,
    ignoresClipboardChange: pasteAndDelete,
  };
}

// Clipy's excluded applications match the focused app; a desktop file ID matches with or without ".desktop".
export function isExcludedApp(appId, excludedApps) {
  if (!appId) return false;
  const bare = appId.replace(/\.desktop$/u, '');
  return excludedApps.some(
    (excluded) => excluded.replace(/\.desktop$/u, '') === bare,
  );
}

// Whether the focused window pastes with Ctrl+Shift+V. `ids`: the window's app ID and WM class.
export function usesTerminalPaste(ids, terminalApps) {
  const wanted = terminalApps.map((app) =>
    app.replace(/\.desktop$/u, '').toLowerCase(),
  );
  return ids.some(
    (id) => id && wanted.includes(id.replace(/\.desktop$/u, '').toLowerCase()),
  );
}
