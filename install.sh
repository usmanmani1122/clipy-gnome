#!/usr/bin/env bash
# Installs Clipy for GNOME for your user, or updates it. Run it as yourself (not with sudo) in a GNOME 50 session:
#   bash clipy-gnome/install.sh
# After the first install, log out and in once: GNOME on Wayland loads a new extension only at login. After an update,
# log out and in too, so that GNOME runs the new code.
set -o errexit -o nounset -o pipefail
uuid=clipy-gnome@usmanmani1122
here="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
target="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$uuid"

if [[ $EUID -eq 0 ]]; then
  echo "Run this as your user, not as root." >&2
  exit 1
fi
major="$(gnome-shell --version | grep -oE '[0-9]+' | head -1)"
if [[ "$major" != 50 ]]; then
  echo "This extension is for GNOME Shell 50; this is GNOME Shell $major. Add \"$major\" to shell-version in" >&2
  echo "extension/metadata.json only after you test it there." >&2
  exit 1
fi

rm -rf "$target"
mkdir -p "$target"
cp -r "$here/extension/." "$target/"
glib-compile-schemas --strict "$target/schemas"
echo "Installed in $target"

if gnome-extensions info "$uuid" >/dev/null 2>&1; then
  gnome-extensions enable "$uuid"
  echo "Clipy is on. Log out and in once so that GNOME runs this version."
else
  current="$(gsettings get org.gnome.shell enabled-extensions)"
  if [[ "$current" != *"'$uuid'"* ]]; then
    if [[ "$current" == "@as []" || "$current" == "[]" ]]; then
      gsettings set org.gnome.shell enabled-extensions "['$uuid']"
    else
      gsettings set org.gnome.shell enabled-extensions "${current%]}, '$uuid']"
    fi
  fi
  echo "Clipy starts at your next login. Log out and in now."
fi
if ! command -v tesseract >/dev/null; then
  echo "Optional: sudo apt install tesseract-ocr, so that search finds the text in copied images."
fi
echo "For Clipy's Mac shortcuts with Toshy, run: bash $here/toshy-rule.sh"
