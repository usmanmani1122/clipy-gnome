# Clipy for GNOME

A port of [Clipy](https://github.com/Clipy/Clipy), the clipboard extension app for macOS, to GNOME Shell 50 on
Wayland (for example Ubuntu 26.04). It is a GNOME Shell extension, because on Wayland only the shell can watch the
clipboard, open a menu at the pointer from a global shortcut, and paste into the focused app.

## Features

The same as Clipy, with Clipy's defaults:

- **Clipboard history:** text, rich text (RTF), HTML, PDF, files, URLs and images. Copying the same content again
  moves it to the top. The size limit, the duplicate rules and the types to keep are settings.
- **Menus at the pointer:** the main menu (history and snippets), the history menu and the snippet menu each have a
  shortcut. History items go in numbered folders ("1 - 10"); you can show the first ones directly in the menu. Items
  have numbers, image thumbnails, color swatches for color codes (#ff8800, rgb(), hsl(), CSS names), and the full
  text after a short wait.
- **Search:** an optional search field searches the history, the text in images (with Tesseract) and the snippets.
- **Snippets:** folders of snippets, a snippet editor, a shortcut for each folder, and Clipy's XML import and export.
- **Pasting:** choosing an item pastes it into the focused app (Ctrl+V, or Ctrl+Shift+V in terminals). Hold Cmd (Ctrl)
  to paste plain text. Beta settings add a key to delete an item, or to paste and delete it.
- **Clearing:** a menu item, a shortcut, on quit, or periodically.
- **Privacy:** excluded apps, and an option to skip passwords that password managers mark as concealed.
- **Top bar icon** with the main menu, and **Add screenshots to history** (beta).

### Differences from Clipy

- **Pasting offers one type.** Clipy keeps every type of a copy, but when it puts an item back on the clipboard it
  offers one: the files, the image, the PDF, or the text. So rich text (HTML, RTF) pastes as plain text. A clipboard
  owner with several types needs Mutter's asynchronous read in JavaScript, which GJS does not support.
- **Folders in a menu** open in place (GNOME's menus have no side submenus).
- **Universal Clipboard, update checks and crash reports** are Apple- or Clipy-service features with no GNOME form.
- **Launch at login:** a GNOME extension always starts at login.
- **RTFD** (rich text with attachments) is a macOS-only type.
- **Terminal apps:** a Linux-only setting, the apps that paste with Ctrl+Shift+V.

## Install

You need GNOME Shell 50 (`gnome-shell --version`).

1. Get the code and run the install script as your user (not with sudo):
   ```
   git clone https://github.com/usmanmani1122/clipy-gnome
   bash clipy-gnome/install.sh
   ```
   It copies the extension to `~/.local/share/gnome-shell/extensions/clipy-gnome@usmanmani1122` and turns it on.
2. Log out and in. GNOME on Wayland loads a new or updated extension only at login.
3. With [Toshy](https://github.com/RedBearAK/toshy), run `bash clipy-gnome/toshy-rule.sh` for Clipy's Mac shortcuts
   (see the next section).
4. Optional: `sudo apt install tesseract-ocr`, so that search finds the text in images.

Settings: the top bar icon → Settings…, or `gnome-extensions prefs clipy-gnome@usmanmani1122`.

To update, run `git pull` in the folder, run `install.sh` again, and log out and in. To remove Clipy, run
`gnome-extensions uninstall clipy-gnome@usmanmani1122`; your history stays in `~/.local/share/clipy-gnome` until you
delete it.

## Shortcuts and Toshy

| Menu         | Clipy on the Mac | Default shortcut in GNOME |
| ------------ | ---------------- | ------------------------- |
| Main menu    | Cmd+Shift+V      | Ctrl+Super+Alt+V          |
| History menu | Cmd+Ctrl+V       | Ctrl+Super+Alt+H          |
| Snippet menu | Cmd+Shift+B      | Ctrl+Super+Alt+B          |

With Toshy (Mac-style keys on Linux), Cmd+Shift+V reaches GNOME as Ctrl+Shift+V, the paste shortcut of terminals, so
the extension cannot use it. `toshy-rule.sh` adds a Toshy rule that sends Clipy's Mac shortcuts as the defaults above,
in every app. It puts the rule in the "User hardware keys" keymap of Toshy's `user_apps` slice, which Toshy keeps when
it updates, keeps a copy of your Toshy config, and restarts Toshy. As with Clipy on the Mac, these shortcuts then do
nothing else in other apps (for example Cmd+Shift+B in VS Code).

Without Toshy, set any shortcut in Settings → Shortcuts.

## Snippets from Clipy on the Mac

1. In Clipy on the Mac, open the snippet editor and click Export. It saves an XML file.
2. Copy the file to Linux.
3. In Settings → Snippets, click Import… and choose the file.

Export in the same place writes the same format, so Clipy on the Mac can import it too.

## Files

- `~/.local/share/clipy-gnome/history.json` and `blobs/`: the history. The folder is private (0700, files 0600).
- `~/.local/share/clipy-gnome/snippets.json`: the snippets.
- Settings: the GSettings schema `org.gnome.shell.extensions.clipy-gnome`.

## How it is built

- `extension/lib/`: the logic, plain JavaScript without GNOME imports: the history rules, the menu layout, titles,
  color codes, clipboard types, snippets and their XML. It follows Clipy's sources (its menu builder, paste and
  clipboard services) and Clipy's default settings.
- `extension/shell/`: the GNOME Shell parts: the clipboard (Mutter's selection), the menus, the shortcuts, the paste
  key and storage.
- `extension/prefs.js` and `extension/prefs/`: the settings window and the snippet editor (GTK 4 and libadwaita).

## Credits

[Clipy](https://github.com/Clipy/Clipy) by the Clipy Project, MIT license. This port follows its menu layout,
settings, defaults, paste rules and snippet XML format. See [CREDITS.md](CREDITS.md).

## License

MIT. See [LICENSE](LICENSE).
