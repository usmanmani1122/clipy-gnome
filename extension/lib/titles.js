// Menu titles, as Clipy makes them (Clipy/Sources/Extensions/StringExtensions.swift and MonospacedDigitFormatter.swift).

const SHORTEN_SYMBOL = '…';

export function trimmedMenuTitle(text, maximumLength) {
  const limit = Math.max(maximumLength, 1);
  const trimmed = text.trim();
  const firstLine = trimmed.split(/\r\n|\r|\n|\u2028|\u2029/u)[0];
  const characters = Array.from(firstLine);
  if (characters.length <= limit) return firstLine;
  return characters.slice(0, limit).join('') + SHORTEN_SYMBOL;
}

// A snippet in the search results: "<snippet title> - <folder title>", where the folder gets at most 30% of the length.
export function trimmedSearchSnippetMenuTitle(
  title,
  folderTitle,
  maximumLength,
) {
  const folderLimit = Math.floor(maximumLength * 0.3);
  const folder = trimmedMenuTitle(folderTitle, folderLimit);
  if (folder === '') return trimmedMenuTitle(title, maximumLength);
  const separator = ' - ';
  const rest = maximumLength - separator.length - Array.from(folder).length;
  return trimmedMenuTitle(title, rest) + separator + folder;
}

export function numberedTitle(title, listNumber, showsNumber) {
  return showsNumber ? `${listNumber}. ${title}` : title;
}

export function rangeTitle(firstNumber, lastNumber) {
  return `${firstNumber} - ${lastNumber}`;
}

const FALLBACK_TITLES = { filenames: 'Files', image: 'Image', pdf: 'PDF' };

// The title of a history item: its text, or "(Image)", "(Files)" or "(PDF)" when it has none.
export function historyMenuTitle(item, maximumLength) {
  const trimmed = trimmedMenuTitle(item.title ?? '', maximumLength);
  if (trimmed !== '') return trimmed;
  const fallback = FALLBACK_TITLES[item.kind];
  return fallback ? `(${fallback})` : '';
}

export function toolTip(title, settings) {
  if (!settings.showToolTips) return null;
  return Array.from(title ?? '')
    .slice(0, settings.maxToolTipLength)
    .join('');
}
