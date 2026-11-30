// Global hotkeys, and the paste key press that Clipy sends to the focused app.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export class Hotkeys {
  constructor() {
    this._callbacks = new Map();
    global.display.connectObject(
      'accelerator-activated',
      (_display, action) => {
        const callback = this._callbacks.get(action);
        if (callback) callback();
      },
      this,
    );
  }

  // `bindings`: [{accelerator, callback}]. Returns the accelerators that GNOME refused (taken or not valid).
  set(bindings) {
    this.clear();
    const refused = [];
    for (const { accelerator, callback } of bindings) {
      if (!accelerator) continue;
      const action = global.display.grab_accelerator(
        accelerator,
        Meta.KeyBindingFlags.NONE,
      );
      if (action === Meta.KeyBindingAction.NONE) {
        refused.push(accelerator);
        continue;
      }
      Main.wm.allowKeybinding(
        Meta.external_binding_name_for_action(action),
        Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW,
      );
      this._callbacks.set(action, callback);
    }
    return refused;
  }

  clear() {
    for (const action of this._callbacks.keys()) {
      global.display.ungrab_accelerator(action);
      Main.wm.allowKeybinding(
        Meta.external_binding_name_for_action(action),
        Shell.ActionMode.NONE,
      );
    }
    this._callbacks.clear();
  }

  destroy() {
    this.clear();
    global.display.disconnectObject(this);
  }
}

export class PasteKey {
  constructor() {
    const seat = Clutter.get_default_backend().get_default_seat();
    this._keyboard = seat.create_virtual_device(
      Clutter.InputDeviceType.KEYBOARD_DEVICE,
    );
  }

  // Ctrl+V, or Ctrl+Shift+V for a terminal.
  send(withShift) {
    const keys = withShift
      ? [Clutter.KEY_Control_L, Clutter.KEY_Shift_L, Clutter.KEY_v]
      : [Clutter.KEY_Control_L, Clutter.KEY_v];
    let time = GLib.get_monotonic_time();
    for (const key of keys)
      this._keyboard.notify_keyval(time++, key, Clutter.KeyState.PRESSED);
    for (const key of [...keys].reverse())
      this._keyboard.notify_keyval(time++, key, Clutter.KeyState.RELEASED);
  }

  destroy() {
    this._keyboard = null;
  }
}

// The held modifiers, as the beta settings name them.
export function heldModifiers(event) {
  const state = event ? event.get_state() : global.get_pointer()[2];
  return {
    control: Boolean(state & Clutter.ModifierType.CONTROL_MASK),
    shift: Boolean(state & Clutter.ModifierType.SHIFT_MASK),
    super: Boolean(
      state &
        (Clutter.ModifierType.SUPER_MASK | Clutter.ModifierType.MOD4_MASK),
    ),
    alt: Boolean(state & Clutter.ModifierType.MOD1_MASK),
  };
}
