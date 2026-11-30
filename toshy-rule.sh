#!/usr/bin/env bash
# Adds Clipy's Mac shortcuts to Toshy: Cmd+Shift+V (main menu), Cmd+Ctrl+V (history) and Cmd+Shift+B (snippets) become
# the extension's shortcuts (Ctrl+Super+Alt+V, H and B) in every app, terminals too. Without this rule, Cmd+Shift+V
# would reach GNOME as Ctrl+Shift+V, which terminals use to paste.
# The rule goes in the "User hardware keys" keymap of Toshy's user_apps slice, which Toshy keeps when it updates.
# It keeps a copy of the config, then restarts Toshy. Run it again to check; it adds the rule once.
set -o errexit -o nounset -o pipefail
config="${XDG_CONFIG_HOME:-$HOME/.config}/toshy/toshy_config.py"
if [[ ! -f "$config" ]]; then
  echo "No Toshy config at $config. Install Toshy first." >&2
  exit 1
fi
if grep -q 'Clipy for GNOME' "$config"; then
  echo "The Clipy rule is already in $config."
  exit 0
fi
backup="$config.before-clipy-$(date +%Y%m%d-%H%M%S)"
cp "$config" "$backup"
python3 -I - "$config" <<'PYTHON'
import re
import sys

path = sys.argv[1]
text = open(path, encoding="utf-8").read()
start = text.find("###  SLICE_MARK_START: user_apps  ###")
end = text.find("###  SLICE_MARK_END: user_apps  ###")
anchor = re.compile(r'keymap\("User hardware keys", \{[^\n]*\n')
match = anchor.search(text, start, end) if 0 <= start < end else None
if match is None:
    sys.exit('Toshy\'s user_apps slice has no "User hardware keys" keymap. Add the rule by hand (see the README of https://github.com/usmanmani1122/clipy-gnome).')
rule = """    # Clipy for GNOME (https://github.com/usmanmani1122/clipy-gnome): Clipy's Mac shortcuts become the extension's shortcuts.
    C("RC-Shift-v"):            C("C-Super-Alt-v"),             # Main menu (Cmd+Shift+V)
    C("Super-RC-v"):            C("C-Super-Alt-h"),             # History menu (Cmd+Ctrl+V) in apps
    C("LC-RC-v"):               C("C-Super-Alt-h"),             # History menu (Cmd+Ctrl+V) in terminals
    C("RC-Shift-b"):            C("C-Super-Alt-b"),             # Snippet menu (Cmd+Shift+B)
"""
text = text[: match.end()] + rule + text[match.end() :]
open(path, "w", encoding="utf-8").write(text)
PYTHON
echo "Added the rule to $config (copy: $backup)."
if command -v toshy-services-restart >/dev/null; then
  toshy-services-restart
  echo "Restarted Toshy."
else
  echo "Restart Toshy from its tray icon."
fi
