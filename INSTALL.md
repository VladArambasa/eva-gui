# Installation guide

## 1. Check compatibility

Run in the target account's desktop terminal:

```sh
gnome-shell --version
```

This package targets GNOME 46.x. Never use `sudo`. Do not run as root. If using a custom XDG data or configuration path, it must resolve inside your home directory.

## 2. Install or upgrade

Extract the ZIP, or clone your Git repository. Open a terminal in the folder containing `manage.py` and `auto-install.sh`.

```sh
bash auto-install.sh
```

You can also use `bash install.sh` for installation or `bash upgrade.sh` for a managed upgrade. The full theme upgrade restores the previous managed installation before applying the new one. Do not delete the restore backup.

## 3. Restart the graphical session

Save your work and run:

```sh
gnome-session-quit --logout
```

Confirm the logout, log back into the same user account, and run:

```sh
gnome-extensions enable corvo@local.desktop
gnome-extensions info corvo@local.desktop
```

Expected state: `ACTIVE`. Newly installed extensions may not be registered by GNOME until a full logout/login. Locking the screen or switching users is not enough. Reopen your GTK applications to load the new CSS.

## 4. Status / troubleshooting

```sh
bash status.sh
ls -la "${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/corvo@local.desktop/"
gnome-extensions list --user
gsettings get org.gnome.shell disable-user-extensions
journalctl -b _COMM=gnome-shell --no-pager | grep -Ei 'corvo|JS ERROR' | tail -80
```

If the extension says it does not exist, verify its files and log out completely before trying again. If the panel shows `SIGNAL UNAVAILABLE` or `TRACE ERROR`, check the logs. CPU needs two readings to compute usage. A steady disk usage produces a flat line. If your machine has no battery or UPower cannot estimate its endurance, the relevant fields remain unavailable.

## 5. Removal

```sh
python3 "${XDG_DATA_HOME:-$HOME/.local/share}/corvo/manage.py" restore
```

Alternatively run `bash uninstall.sh` from the extracted source directory. Log out/in afterwards if the old interface still appears. If a managed installation cannot be restored, keep its backup and inspect the error; don't erase it manually.

## 6. Switching between editions

The full theme and standalone widget have different UUIDs but occupy the same desktop region. Remove the installed edition before installing the other. You can install either edition independently in another user account. Never run either installer with `sudo`.

## 7. Developer checks

Run `bash test.sh` with Node.js available (Node is not required for installation). The tests exercise graph geometry and verify syntax. They do not execute GNOME Shell itself.
