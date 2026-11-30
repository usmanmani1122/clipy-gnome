// Snippet folders and snippets, and Clipy's XML export format (CPYSnippetsEditorWindowController.swift):
// <folders><folder><title/><snippets><snippet><title/><content/></snippet>...</snippets></folder>...</folders>
// A folder: {id, title, enabled, hotkey, snippets}. A snippet: {id, title, content, enabled}.

export function newFolder(newId, title = 'untitled folder') {
  return { id: newId(), title, enabled: true, hotkey: '', snippets: [] };
}

export function newSnippet(newId, title = 'untitled snippet', content = '') {
  return { id: newId(), title, content, enabled: true };
}

export function normalizeFolders(data, newId) {
  const folders = Array.isArray(data?.folders) ? data.folders : [];
  return folders.map((folder) => ({
    id: typeof folder.id === 'string' ? folder.id : newId(),
    title: String(folder.title ?? 'untitled folder'),
    enabled: folder.enabled !== false,
    hotkey: typeof folder.hotkey === 'string' ? folder.hotkey : '',
    snippets: (Array.isArray(folder.snippets) ? folder.snippets : []).map(
      (snippet) => ({
        id: typeof snippet.id === 'string' ? snippet.id : newId(),
        title: String(snippet.title ?? 'untitled snippet'),
        content: String(snippet.content ?? ''),
        enabled: snippet.enabled !== false,
      }),
    ),
  }));
}

export function findSnippet(folders, id) {
  for (const folder of folders) {
    const snippet = folder.snippets.find((candidate) => candidate.id === id);
    if (snippet) return { folder, snippet };
  }
  return null;
}

// Moves the element at `index` one place up (-1) or down (+1). Returns the new index.
export function move(list, index, direction) {
  const target = index + direction;
  if (index < 0 || index >= list.length || target < 0 || target >= list.length)
    return index;
  const [element] = list.splice(index, 1);
  list.splice(target, 0, element);
  return target;
}

// Snippets whose title or content has `term`, in folder order. Only enabled folders and snippets.
export function searchSnippets(folders, term) {
  const needle = term.toLocaleLowerCase();
  const matches = [];
  for (const folder of folders) {
    if (!folder.enabled) continue;
    for (const snippet of folder.snippets) {
      if (!snippet.enabled) continue;
      const text = `${snippet.title}\n${snippet.content}`.toLocaleLowerCase();
      if (text.includes(needle)) matches.push({ folder, snippet });
    }
  }
  return matches;
}

// --- XML ---

const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/giu, (match, name) => {
    if (name[0] === '#') {
      const code =
        name[1] === 'x' || name[1] === 'X'
          ? parseInt(name.slice(2), 16)
          : parseInt(name.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return ENTITIES[name.toLowerCase()] ?? match;
  });
}

function escapeText(text) {
  return text
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;');
}

// A small XML reader for Clipy's export: elements, text, CDATA, comments, processing instructions and a DOCTYPE.
// Attributes are read and ignored. Returns the root element {name, children: [element | string]}.
export function parseXml(text) {
  let position = 0;
  const root = { name: '#document', children: [] };
  const stack = [root];
  const fail = (message) => {
    throw new Error(`XML: ${message} at character ${position}`);
  };
  while (position < text.length) {
    if (text.startsWith('<!--', position)) {
      const end = text.indexOf('-->', position + 4);
      if (end < 0) fail('a comment does not end');
      position = end + 3;
    } else if (text.startsWith('<![CDATA[', position)) {
      const end = text.indexOf(']]>', position + 9);
      if (end < 0) fail('a CDATA section does not end');
      stack.at(-1).children.push(text.slice(position + 9, end));
      position = end + 3;
    } else if (
      text.startsWith('<?', position) ||
      text.startsWith('<!', position)
    ) {
      const end = text.indexOf('>', position);
      if (end < 0) fail('a declaration does not end');
      position = end + 1;
    } else if (text.startsWith('</', position)) {
      const end = text.indexOf('>', position);
      if (end < 0) fail('an end tag does not end');
      const name = text.slice(position + 2, end).trim();
      const open = stack.pop();
      if (open === root || open.name !== name)
        fail(`</${name}> does not match <${open?.name}>`);
      position = end + 1;
    } else if (text[position] === '<') {
      const match =
        /^<([A-Za-z_][\w.:-]*)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/u.exec(
          text.slice(position),
        );
      if (!match) fail('a start tag is not valid');
      const element = { name: match[1], children: [] };
      stack.at(-1).children.push(element);
      if (match[3] !== '/') stack.push(element);
      position += match[0].length;
    } else {
      const end = text.indexOf('<', position);
      const chunk = text.slice(position, end < 0 ? text.length : end);
      stack.at(-1).children.push(decodeEntities(chunk));
      position = end < 0 ? text.length : end;
    }
  }
  if (stack.length !== 1) fail(`<${stack.at(-1).name}> does not end`);
  const elements = root.children.filter((child) => typeof child !== 'string');
  if (elements.length !== 1) fail('the document must have one root element');
  return elements[0];
}

const childElements = (element, name) =>
  element.children.filter((child) => child.name === name);
const textOfElement = (element) =>
  element
    ? element.children.filter((child) => typeof child === 'string').join('')
    : null;

// Clipy's import: every folder and snippet in the file, enabled, with Clipy's names for a missing title.
export function importClipyXml(xml, newId) {
  const root = parseXml(xml);
  if (root.name !== 'folders')
    throw new Error(
      'XML: this is not a Clipy snippet file (the root is not <folders>)',
    );
  return childElements(root, 'folder').map((folderElement) => {
    const folder = newFolder(
      newId,
      textOfElement(childElements(folderElement, 'title')[0]) ??
        'untitled folder',
    );
    const snippetsElement = childElements(folderElement, 'snippets')[0];
    folder.snippets = (
      snippetsElement ? childElements(snippetsElement, 'snippet') : []
    ).map((snippetElement) =>
      newSnippet(
        newId,
        textOfElement(childElements(snippetElement, 'title')[0]) ??
          'untitled snippet',
        textOfElement(childElements(snippetElement, 'content')[0]) ?? '',
      ),
    );
    return folder;
  });
}

export function exportClipyXml(folders) {
  const lines = [
    '<?xml version="1.0" encoding="utf-8" standalone="no"?>',
    '<folders>',
  ];
  for (const folder of folders) {
    lines.push(
      '\t<folder>',
      `\t\t<title>${escapeText(folder.title)}</title>`,
      '\t\t<snippets>',
    );
    for (const snippet of folder.snippets) {
      lines.push(
        '\t\t\t<snippet>',
        `\t\t\t\t<title>${escapeText(snippet.title)}</title>`,
        `\t\t\t\t<content>${escapeText(snippet.content)}</content>`,
        '\t\t\t</snippet>',
      );
    }
    lines.push('\t\t</snippets>', '\t</folder>');
  }
  lines.push('</folders>');
  return lines.join('\n') + '\n';
}
