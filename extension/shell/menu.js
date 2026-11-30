// Shows Clipy's menus: at the mouse pointer for a hotkey, or in the top bar. Menu nodes come from lib/menu-model.js.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';

import * as BoxPointer from 'resource:///org/gnome/shell/ui/boxpointer.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import { cssColor } from '../lib/colors.js';
import { heldModifiers } from './input.js';

const KIND_ICONS = {
  string: 'text-x-generic-symbolic',
  rtf: 'x-office-document-symbolic',
  html: 'text-html-symbolic',
  pdf: 'x-office-document-symbolic',
  filenames: 'folder-documents-symbolic',
  url: 'web-browser-symbolic',
  image: 'image-x-generic-symbolic',
};
const SNIPPET_ICON = 'insert-text-symbolic';
const FOLDER_ICON = 'folder-symbolic';
const TOOL_TIP_DELAY_MS = 700;
const DIGIT_KEYS = new Map(
  Array.from({ length: 10 }, (_, digit) => [
    Clutter[`KEY_${digit}`],
    String(digit),
  ]),
);

// Fills `menu` (a PopupMenu or PopupMenuSection) with nodes. `handlers.choose(node, held)` runs when an item is
// picked, with the modifiers held at that moment; `handlers.thumbnailPath(item)` gives an image's file.
export function fillMenu(menu, nodes, handlers, settings) {
  for (const node of nodes) addNode(menu, node, handlers, settings);
}

function addNode(menu, node, handlers, settings) {
  switch (node.type) {
    case 'separator':
      menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
      return;
    case 'header': {
      const header = new PopupMenu.PopupMenuItem(node.label, {
        reactive: false,
        can_focus: false,
      });
      header.add_style_class_name('clipy-header');
      menu.addMenuItem(header);
      return;
    }
    case 'empty':
      menu.addMenuItem(
        new PopupMenu.PopupMenuItem(node.label, {
          reactive: false,
          can_focus: false,
        }),
      );
      return;
    case 'folder': {
      const folder = new PopupMenu.PopupSubMenuMenuItem(node.label, true);
      folder.icon.icon_name = FOLDER_ICON;
      for (const child of node.children)
        addNode(folder.menu, child, handlers, settings);
      menu.addMenuItem(folder);
      return;
    }
    case 'action': {
      const action = new PopupMenu.PopupMenuItem(node.label);
      action.setSensitive(node.enabled);
      action.connect('activate', (_item, event) =>
        handlers.choose(node, heldModifiers(event)),
      );
      menu.addMenuItem(action);
      return;
    }
    default:
      menu.addMenuItem(clipItem(node, handlers, settings));
  }
}

function clipItem(node, handlers, settings) {
  const item = new PopupMenu.PopupBaseMenuItem();
  item.add_style_class_name('clipy-item');
  item.add_child(leadingWidget(node, handlers, settings));
  const label = new St.Label({
    text: node.label,
    x_expand: true,
    y_align: Clutter.ActorAlign.CENTER,
  });
  label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
  item.add_child(label);
  item.label_actor = label;
  if (node.keyEquivalent !== null && node.keyEquivalent !== undefined) {
    item.add_child(
      new St.Label({
        text: node.keyEquivalent,
        style_class: 'clipy-key',
        y_align: Clutter.ActorAlign.CENTER,
      }),
    );
  }
  if (node.toolTip) attachToolTip(item, node.toolTip);
  item.connect('activate', (_item, event) =>
    handlers.choose(node, heldModifiers(event)),
  );
  return item;
}

function leadingWidget(node, handlers, settings) {
  if (node.thumbnail) {
    const path = handlers.thumbnailPath(node.thumbnail);
    if (path) {
      const url = GLib.filename_to_uri(path, null).replace(/"/gu, '%22');
      return new St.Widget({
        style_class: 'clipy-thumbnail',
        style:
          `background-image: url("${url}"); width: ${settings.thumbnailWidth}px; ` +
          `height: ${settings.thumbnailHeight}px;`,
        y_align: Clutter.ActorAlign.CENTER,
      });
    }
  }
  if (node.color) {
    return new St.Widget({
      style_class: 'clipy-swatch',
      style: `background-color: ${cssColor(node.color)};`,
      y_align: Clutter.ActorAlign.CENTER,
    });
  }
  const icon =
    node.type === 'snippet'
      ? SNIPPET_ICON
      : (KIND_ICONS[node.kind] ?? KIND_ICONS.string);
  return new St.Icon({ icon_name: icon, style_class: 'popup-menu-icon' });
}

// GNOME menus have no tool tips, so Clipy shows its own label next to the pointer after a short wait.
function attachToolTip(item, text) {
  let timeout = 0;
  let label = null;
  const hide = () => {
    if (timeout) GLib.source_remove(timeout);
    timeout = 0;
    label?.destroy();
    label = null;
  };
  item.connect('notify::hover', () => {
    hide();
    if (!item.hover) return;
    timeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, TOOL_TIP_DELAY_MS, () => {
      timeout = 0;
      label = new St.Label({ text, style_class: 'clipy-tool-tip' });
      label.clutter_text.line_wrap = true;
      Main.layoutManager.uiGroup.add_child(label);
      const [x, y] = global.get_pointer();
      const monitor = Main.layoutManager.currentMonitor;
      const [, naturalWidth] = label.get_preferred_width(-1);
      const [, naturalHeight] = label.get_preferred_height(naturalWidth);
      label.set_position(
        Math.min(x + 16, monitor.x + monitor.width - naturalWidth - 8),
        Math.min(y + 20, monitor.y + monitor.height - naturalHeight - 8),
      );
      return GLib.SOURCE_REMOVE;
    });
  });
  item.connect('destroy', hide);
  item.connect('key-focus-out', hide);
}

// A menu that opens at the mouse pointer. It runs the chosen item after the menu closes, so that the paste key goes
// to the app that had focus.
export class PointerMenu {
  constructor({ thumbnailPath, onChoose }) {
    this._thumbnailPath = thumbnailPath;
    this._onChoose = onChoose;
    this._menu = null;
  }

  // `options`: {settings, search: (term) => nodes | null}.
  open(nodes, { settings, search }) {
    this.close();
    const anchor = new St.Widget({ width: 1, height: 1 });
    Main.layoutManager.uiGroup.add_child(anchor);
    const [x, y] = global.get_pointer();
    anchor.set_position(x, y);

    const menu = new PopupMenu.PopupMenu(anchor, 0, St.Side.TOP);
    menu.actor.add_style_class_name('clipy-menu');
    Main.layoutManager.uiGroup.add_child(menu.actor);
    menu.actor.hide();
    const manager = new PopupMenu.PopupMenuManager(anchor);
    manager.addMenu(menu);

    let chosen = null;
    const handlers = {
      thumbnailPath: this._thumbnailPath,
      choose: (node, held) => {
        chosen = { node, held };
      },
    };
    const section = new PopupMenu.PopupMenuSection();
    let entry = null;
    if (search) {
      entry = this._searchEntry(
        menu,
        section,
        nodes,
        handlers,
        settings,
        search,
      );
    }
    menu.addMenuItem(section);
    fillMenu(section, nodes, handlers, settings);

    if (settings.numericKeyEquivalents) {
      menu.actor.connect('key-press-event', (_actor, event) => {
        const digit = DIGIT_KEYS.get(event.get_key_symbol());
        if (
          digit === undefined ||
          (entry && global.stage.get_key_focus() === entry.clutter_text)
        ) {
          return Clutter.EVENT_PROPAGATE;
        }
        const target = findKeyItem(section, digit);
        if (!target) return Clutter.EVENT_PROPAGATE;
        target.activate(event);
        return Clutter.EVENT_STOP;
      });
    }

    menu.connect('open-state-changed', (_menu, isOpen) => {
      if (isOpen) return;
      const pick = chosen;
      chosen = null;
      // Wait until the shell gives focus back to the app, then run the item.
      GLib.timeout_add(GLib.PRIORITY_DEFAULT, 30, () => {
        manager.removeMenu(menu);
        menu.destroy();
        anchor.destroy();
        if (this._menu === menu) this._menu = null;
        if (pick) this._onChoose(pick.node, pick.held);
        return GLib.SOURCE_REMOVE;
      });
    });

    this._menu = menu;
    menu.open(BoxPointer.PopupAnimation.FULL);
    if (entry) {
      entry.grab_key_focus();
    } else if (settings.highlightFirstItem) {
      const first = firstFocusable(section);
      if (first) first.active = true;
    } else {
      menu.actor.grab_key_focus();
    }
  }

  _searchEntry(menu, section, nodes, handlers, settings, search) {
    const row = new PopupMenu.PopupBaseMenuItem({
      reactive: false,
      can_focus: false,
    });
    const entry = new St.Entry({
      hint_text: 'Search',
      can_focus: true,
      x_expand: true,
      style_class: 'clipy-search',
    });
    row.add_child(entry);
    menu.addMenuItem(row);
    entry.clutter_text.connect('text-changed', () => {
      const term = entry.get_text().trim();
      section.removeAll();
      fillMenu(section, term === '' ? nodes : search(term), handlers, settings);
    });
    entry.clutter_text.connect('key-press-event', (_actor, event) => {
      const symbol = event.get_key_symbol();
      if (symbol === Clutter.KEY_Down || symbol === Clutter.KEY_Tab) {
        const first = firstFocusable(section);
        if (first) first.active = true;
        return Clutter.EVENT_STOP;
      }
      if (symbol === Clutter.KEY_Return || symbol === Clutter.KEY_KP_Enter) {
        const first = firstFocusable(section);
        if (first) first.activate(event);
        return Clutter.EVENT_STOP;
      }
      return Clutter.EVENT_PROPAGATE;
    });
    return entry;
  }

  close() {
    this._menu?.close(BoxPointer.PopupAnimation.NONE);
  }

  destroy() {
    this.close();
  }
}

function menuItemsOf(menu) {
  return menu._getMenuItems();
}

function firstFocusable(menu) {
  for (const item of menuItemsOf(menu)) {
    if (item instanceof PopupMenu.PopupMenuSection) {
      const inner = firstFocusable(item);
      if (inner) return inner;
    } else if (item.can_focus && item.reactive && item.sensitive !== false) {
      return item;
    }
  }
  return null;
}

function findKeyItem(menu, digit) {
  for (const item of menuItemsOf(menu)) {
    if (item instanceof PopupMenu.PopupSubMenuMenuItem) {
      const inner = findKeyItem(item.menu, digit);
      if (inner) return inner;
    } else if (item instanceof PopupMenu.PopupMenuSection) {
      const inner = findKeyItem(item, digit);
      if (inner) return inner;
    } else if (
      item
        .get_children?.()
        .some(
          (child) => child.style_class === 'clipy-key' && child.text === digit,
        )
    ) {
      return item;
    }
  }
  return null;
}
