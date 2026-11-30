// Settings rows bound to GSettings, a shortcut recorder and an app chooser.

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GioUnix from 'gi://GioUnix';
import Gtk from 'gi://Gtk';

import { SETTINGS } from '../lib/settings.js';

export function switchRow(settings, name, title, subtitle = '') {
  const row = new Adw.SwitchRow({ title, subtitle });
  settings.bind(
    SETTINGS[name].key,
    row,
    'active',
    Gio.SettingsBindFlags.DEFAULT,
  );
  return row;
}

export function spinRow(
  settings,
  name,
  title,
  { min, max, step = 1, subtitle = '' },
) {
  const row = new Adw.SpinRow({
    title,
    subtitle,
    adjustment: new Gtk.Adjustment({
      lower: min,
      upper: max,
      step_increment: step,
      page_increment: step * 10,
    }),
  });
  settings.bind(
    SETTINGS[name].key,
    row,
    'value',
    Gio.SettingsBindFlags.DEFAULT,
  );
  return row;
}

// A choice from a list of [value, label] pairs, stored as an integer setting.
export function comboRow(settings, name, title, choices, subtitle = '') {
  const row = new Adw.ComboRow({
    title,
    subtitle,
    model: Gtk.StringList.new(choices.map(([, label]) => label)),
  });
  const key = SETTINGS[name].key;
  const sync = () => {
    const index = choices.findIndex(
      ([value]) => value === settings.get_int(key),
    );
    row.selected = Math.max(index, 0);
  };
  sync();
  row.connect('notify::selected', () => {
    const value = choices[row.selected]?.[0];
    if (value !== undefined && settings.get_int(key) !== value)
      settings.set_int(key, value);
  });
  settings.connect(`changed::${key}`, sync);
  return row;
}

export function group(title, description = '') {
  return new Adw.PreferencesGroup({ title, description });
}

export function page(title, iconName, groups) {
  const preferencesPage = new Adw.PreferencesPage({
    title,
    icon_name: iconName,
  });
  for (const preferencesGroup of groups) preferencesPage.add(preferencesGroup);
  return preferencesPage;
}

// Shows an accelerator and lets the user record a new one. `get()` and `set(accelerator)` store it.
export function shortcutRow(title, subtitle, { get, set, watch }) {
  const row = new Adw.ActionRow({ title, subtitle });
  const label = new Gtk.ShortcutLabel({
    disabled_text: 'Off',
    valign: Gtk.Align.CENTER,
  });
  const record = new Gtk.Button({ label: 'Record', valign: Gtk.Align.CENTER });
  const clear = new Gtk.Button({
    icon_name: 'edit-clear-symbolic',
    valign: Gtk.Align.CENTER,
    tooltip_text: 'Turn off',
  });
  clear.add_css_class('flat');
  const sync = () => {
    label.accelerator = get();
    clear.sensitive = get() !== '';
  };
  sync();
  watch?.(sync);
  row.refresh = sync;
  record.connect('clicked', () =>
    recordShortcut(row.get_root(), title, (accelerator) => {
      set(accelerator);
      sync();
    }),
  );
  clear.connect('clicked', () => {
    set('');
    sync();
  });
  row.add_suffix(label);
  row.add_suffix(record);
  row.add_suffix(clear);
  return row;
}

function recordShortcut(parent, title, onRecorded) {
  const dialog = new Adw.Window({
    transient_for: parent,
    modal: true,
    default_width: 420,
    title: `Shortcut: ${title}`,
  });
  const status = new Adw.StatusPage({
    icon_name: 'preferences-desktop-keyboard-shortcuts-symbolic',
    title: 'Press the new shortcut',
    description: 'Press Esc to cancel, or Backspace to turn the shortcut off.',
  });
  const view = new Adw.ToolbarView({ content: status });
  view.add_top_bar(new Adw.HeaderBar());
  dialog.content = view;
  const keys = new Gtk.EventControllerKey();
  keys.connect('key-pressed', (_controller, keyval, keycode, state) => {
    const mask = state & Gtk.accelerator_get_default_mod_mask();
    if (mask === 0 && keyval === Gdk.KEY_Escape) {
      dialog.close();
      return Gdk.EVENT_STOP;
    }
    if (mask === 0 && keyval === Gdk.KEY_BackSpace) {
      onRecorded('');
      dialog.close();
      return Gdk.EVENT_STOP;
    }
    if (!Gtk.accelerator_valid(keyval, mask) || mask === 0)
      return Gdk.EVENT_STOP;
    onRecorded(Gtk.accelerator_name_with_keycode(null, keyval, keycode, mask));
    dialog.close();
    return Gdk.EVENT_STOP;
  });
  dialog.add_controller(keys);
  dialog.present();
}

// A list of apps (desktop file IDs without ".desktop"), stored in a string-array setting.
export function appListGroup(settings, name, title, description) {
  const key = SETTINGS[name].key;
  const preferencesGroup = group(title, description);
  const add = new Gtk.Button({
    icon_name: 'list-add-symbolic',
    valign: Gtk.Align.CENTER,
    tooltip_text: 'Add an app',
  });
  add.add_css_class('flat');
  preferencesGroup.header_suffix = add;
  let rows = [];
  const sync = () => {
    for (const row of rows) preferencesGroup.remove(row);
    rows = settings.get_strv(key).map((id) => {
      const info = GioUnix.DesktopAppInfo.new(`${id}.desktop`);
      const row = new Adw.ActionRow({
        title: info?.get_display_name() ?? id,
        subtitle: id,
      });
      if (info?.get_icon())
        row.add_prefix(
          new Gtk.Image({ gicon: info.get_icon(), pixel_size: 32 }),
        );
      const remove = new Gtk.Button({
        icon_name: 'user-trash-symbolic',
        valign: Gtk.Align.CENTER,
        tooltip_text: 'Remove',
      });
      remove.add_css_class('flat');
      remove.connect('clicked', () =>
        settings.set_strv(
          key,
          settings.get_strv(key).filter((other) => other !== id),
        ),
      );
      row.add_suffix(remove);
      preferencesGroup.add(row);
      return row;
    });
  };
  sync();
  settings.connect(`changed::${key}`, sync);
  add.connect('clicked', () =>
    chooseApp(preferencesGroup.get_root(), (id) => {
      const ids = settings.get_strv(key);
      if (!ids.includes(id)) settings.set_strv(key, [...ids, id]);
    }),
  );
  return preferencesGroup;
}

function chooseApp(parent, onChosen) {
  const dialog = new Adw.Window({
    transient_for: parent,
    modal: true,
    default_width: 440,
    default_height: 560,
    title: 'Add an App',
  });
  const search = new Gtk.SearchEntry({
    placeholder_text: 'Search apps',
    margin_start: 12,
    margin_end: 12,
    margin_top: 6,
  });
  const list = new Gtk.ListBox({
    selection_mode: Gtk.SelectionMode.NONE,
    css_classes: ['boxed-list'],
    margin_start: 12,
    margin_end: 12,
    margin_bottom: 12,
  });
  const apps = Gio.AppInfo.get_all()
    .filter((info) => info.should_show() && info.get_id())
    .sort((a, b) => a.get_display_name().localeCompare(b.get_display_name()));
  for (const info of apps) {
    const id = info.get_id().replace(/\.desktop$/u, '');
    const row = new Adw.ActionRow({
      title: info.get_display_name(),
      subtitle: id,
      activatable: true,
    });
    if (info.get_icon())
      row.add_prefix(new Gtk.Image({ gicon: info.get_icon(), pixel_size: 32 }));
    row.connect('activated', () => {
      onChosen(id);
      dialog.close();
    });
    row._searchText = `${info.get_display_name()} ${id}`.toLowerCase();
    list.append(row);
  }
  list.set_filter_func((row) =>
    (row._searchText ?? '').includes(search.text.toLowerCase()),
  );
  search.connect('search-changed', () => list.invalidate_filter());
  const box = new Gtk.Box({
    orientation: Gtk.Orientation.VERTICAL,
    spacing: 6,
  });
  box.append(search);
  box.append(
    new Gtk.ScrolledWindow({
      child: list,
      vexpand: true,
      hscrollbar_policy: Gtk.PolicyType.NEVER,
    }),
  );
  const view = new Adw.ToolbarView({ content: box });
  view.add_top_bar(new Adw.HeaderBar());
  dialog.content = view;
  dialog.present();
}
