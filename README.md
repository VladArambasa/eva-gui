# CORVO — System UI

A per-user Evangelion-inspired GNOME desktop theme, including the complete CORVO system monitor. Consolidated release: full theme V5 + monitor V7, packaged as V8.

## Features

- Black, amber, cyan, magenta, green and red instrument design.
- GNOME shell panel, operations menu, segmented panel clock, dock, notifications, quick settings, calendar, overview and switcher styling.
- GTK3/GTK4 theme and libadwaita overrides, selected icons, wallpaper, and GNOME Terminal default-profile colors.
- Live desktop telemetry panel with the three V7 waveform graphs.
- Per-user install, upgrade, status and restore; backed-up original settings.

## Quick start

Extract the archive or clone the repository. Open a terminal in this directory:

```sh
bash auto-install.sh
```

This selects a fresh installation or upgrades an existing managed CORVO installation. Save your work, log out and back in, then run:

```sh
gnome-extensions enable corvo@local.desktop
gnome-extensions info corvo@local.desktop
```

See [INSTALL.md](INSTALL.md) for all commands, troubleshooting and rollback. Do not install alongside the standalone CORVO Monitor.

## Restore

```sh
python3 "${XDG_DATA_HOME:-$HOME/.local/share}/corvo/manage.py" restore
```

Original settings and CSS backups are kept in the current user's data directory. Later unrelated setting changes are preserved where possible. Desktop Icons NG is disabled in this account to avoid the previous opaque-overlay conflict; the files on your desktop are not removed. Restoration reverts the managed extension setting.

## Scope and limitations

The full package changes the selected account's GTK and GNOME appearance. It does not change the other user's profile, the system login screen, system boot, or system packages. Electron, Qt, browser pages, Snap/Flatpak and custom-drawn controls may ignore some or all theme rules. This is a theme for GNOME, not a replacement operating system.

## Requirements

- Ubuntu 24.04 or another GNOME Shell **46.x** desktop (Wayland or Xorg).
- Python 3, `gsettings` and `gnome-extensions`, provided by a standard Ubuntu GNOME installation.
- Run as the intended desktop user, inside that user's graphical session. **Never use sudo.** No network access or package downloads are needed.

## Instrumentation

The primary-monitor desktop panel sits behind normal application windows. It reads local time/date, battery percentage, charging/discharging status, power draw (W), time to full or empty, CPU usage, memory, root filesystem usage and free space, network RX/TX and uptime. CPU, memory and disk use cyan, magenta and green traces with a fixed 0–100% scale, 60-second history and roughly one-second samples. Traces are drawn from real readings, not synthetic sine waves. A flat trace is normal for stable usage. History starts when the extension loads; unknown values are gaps. Battery estimates come from UPower, and missing estimates show dashes. The network counter includes non-loopback interfaces (virtual interfaces can double-count traffic).

The monitor uses GNOME Shell actors instead of a Cairo repaint callback. Its layout scales to the primary display. No logos or Japanese text are introduced. The red digital glyphs are original seven-segment artwork; no third-party font files are bundled.

## Source and credits

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The design is inspired by the 1995 Evangelion displays, the supplied NERV-UI and Evangelion Clock projects, and Chabit's terminal styling. This is an unofficial fan-inspired project, not affiliated with the original rights holders. No anime screenshots, logos, fonts, or unmodified upstream applications are distributed here. Choose a license for your own project code before publishing; upstream notices are retained separately.

## Test status

Source syntax and graph algorithm tests are included. The build environment does not provide a running GNOME 46 session, so actual visual rendering and compatibility with other extensions are not guaranteed. The monitor is based on the V7 actor renderer, not the earlier Cairo renderer.
