// The menus, as Clipy builds them (Clipy/Sources/Menus/NSMenuBuilder.swift and AlternativeMenuBuilder.swift).
// A node: {type: 'header' | 'history' | 'snippet' | 'folder' | 'separator' | 'action' | 'empty', ...}.
// `settings` holds the menu settings (see SETTINGS in settings.js).

import { parseColorCode } from './colors.js';
import {
  historyMenuTitle,
  numberedTitle,
  rangeTitle,
  toolTip,
  trimmedMenuTitle,
  trimmedSearchSnippetMenuTitle,
} from './titles.js';

const MAXIMUM_KEY_EQUIVALENTS = 10;

const firstItemNumber = (settings) => (settings.numbersStartAtZero ? 0 : 1);

function historyKeyEquivalent(index, settings) {
  if (!settings.numericKeyEquivalents || index >= MAXIMUM_KEY_EQUIVALENTS)
    return null;
  return String((index + firstItemNumber(settings)) % MAXIMUM_KEY_EQUIVALENTS);
}

function colorOf(item, settings) {
  if (
    !settings.showColorPreview ||
    (item.kind !== 'string' && item.kind !== 'url')
  )
    return null;
  return parseColorCode(item.title, {
    bareHex: settings.colorBareHex,
    cssNamedColors: settings.colorCssNames,
  });
}

export function historyNode(
  item,
  index,
  listNumber,
  settings,
  title = historyMenuTitle(item, settings.maxTitleLength),
) {
  return {
    type: 'history',
    id: item.id,
    label: numberedTitle(title, listNumber, settings.markWithNumbers),
    kind: item.kind,
    keyEquivalent: historyKeyEquivalent(index, settings),
    toolTip: toolTip(item.title, settings),
    thumbnail: settings.showImages && item.kind === 'image' ? item : null,
    color: colorOf(item, settings),
  };
}

function snippetNode(
  snippet,
  listNumber,
  settings,
  title = trimmedMenuTitle(snippet.title, settings.maxTitleLength),
) {
  return {
    type: 'snippet',
    id: snippet.id,
    label: numberedTitle(title, listNumber, settings.markWithNumbers),
    toolTip: toolTip(snippet.content, settings),
  };
}

function historyNodes(items, settings) {
  const nodes = [{ type: 'header', label: 'History' }];
  const first = firstItemNumber(settings);
  const inlineCount = Math.min(Math.max(settings.inlineItems, 0), items.length);
  for (let index = 0; index < inlineCount; index++) {
    nodes.push(historyNode(items[index], index, first + index, settings));
  }
  const folderSize = Math.max(settings.itemsPerFolder, 1);
  for (let offset = inlineCount; offset < items.length; offset += folderSize) {
    const end = offset + Math.min(folderSize, items.length - offset);
    const children = [];
    for (let index = offset; index < end; index++) {
      children.push(
        historyNode(items[index], index, first + index - offset, settings),
      );
    }
    nodes.push({
      type: 'folder',
      label: rangeTitle(first + offset, first + end - 1),
      children,
    });
  }
  return nodes;
}

function snippetFolderNodes(folders, settings) {
  if (folders.length === 0) return [];
  const nodes = [{ type: 'header', label: 'Snippet' }];
  for (const folder of folders) {
    if (!folder.enabled) continue;
    const children = folder.snippets
      .filter((snippet) => snippet.enabled)
      .map((snippet, index) =>
        snippetNode(snippet, firstItemNumber(settings) + index, settings),
      );
    nodes.push({ type: 'folder', label: folder.title, children });
  }
  return nodes;
}

export function buildMainMenu(items, folders, settings) {
  const nodes = [];
  if (settings.snippetsAboveHistory) {
    nodes.push(...snippetFolderNodes(folders, settings), { type: 'separator' });
  }
  nodes.push(...historyNodes(items, settings));
  if (!settings.snippetsAboveHistory) {
    nodes.push({ type: 'separator' }, ...snippetFolderNodes(folders, settings));
  }
  nodes.push({ type: 'separator' });
  if (settings.showClearHistoryItem) {
    nodes.push({
      type: 'action',
      action: 'clear-history',
      label: 'Clear History',
      enabled: items.length > 0,
    });
  }
  nodes.push(
    {
      type: 'action',
      action: 'edit-snippets',
      label: 'Edit Snippets…',
      enabled: true,
    },
    { type: 'action', action: 'settings', label: 'Settings…', enabled: true },
    { type: 'separator' },
    { type: 'action', action: 'quit', label: 'Quit Clipy', enabled: true },
  );
  return nodes;
}

export function buildHistoryMenu(items, settings) {
  return historyNodes(items, settings);
}

export function buildSnippetMenu(folders, settings) {
  return snippetFolderNodes(folders, settings);
}

export function buildSnippetFolderMenu(folder, settings) {
  if (!folder || !folder.enabled) return null;
  return [
    { type: 'header', label: folder.title },
    ...folder.snippets
      .filter((snippet) => snippet.enabled)
      .map((snippet, index) =>
        snippetNode(snippet, firstItemNumber(settings) + index, settings),
      ),
  ];
}

// The search results: matching history items and snippets, at most `limit` together.
export function buildSearchResults(items, snippetMatches, settings, limit) {
  if (items.length === 0 && snippetMatches.length === 0)
    return [{ type: 'empty', label: 'No Search Results' }];
  const cap = Math.max(0, limit);
  const snippetsFirst = settings.snippetsAboveHistory;
  const historyLimit = snippetsFirst
    ? Math.max(0, cap - snippetMatches.length)
    : cap;
  const snippetLimit = snippetsFirst ? cap : Math.max(0, cap - items.length);
  const first = firstItemNumber(settings);
  const historyResults = items
    .slice(0, historyLimit)
    .map((item, index) => historyNode(item, index, first + index, settings));
  const snippetResults = snippetMatches
    .slice(0, snippetLimit)
    .map(({ folder, snippet }, index) =>
      snippetNode(
        snippet,
        first + index,
        settings,
        trimmedSearchSnippetMenuTitle(
          snippet.title,
          folder.title,
          settings.maxTitleLength,
        ),
      ),
    );
  return snippetsFirst
    ? [...snippetResults, ...historyResults]
    : [...historyResults, ...snippetResults];
}

// The history item that a digit key opens, when numeric key equivalents are on.
export function keyEquivalentTarget(nodes, digit) {
  const stack = [...nodes];
  while (stack.length > 0) {
    const node = stack.shift();
    if (node.type === 'history' && node.keyEquivalent === digit) return node;
    if (node.type === 'folder') stack.unshift(...node.children);
  }
  return null;
}
