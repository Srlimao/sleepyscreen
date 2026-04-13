# 🌙 SleepyScreen

A lightweight Windows app that dims one or more monitors using a transparent overlay — controllable via **global hotkeys** or an automatic **time-based schedule**. Lives quietly in the system tray.

![Platform](https://img.shields.io/badge/platform-Windows-blue)
![Electron](https://img.shields.io/badge/built%20with-Electron-47848f)
![License](https://img.shields.io/badge/license-MIT-green)

---

## ✨ Features

- 🖥 **Per-monitor control** — dim each screen individually with its own slider (5–95%)
- ⌨ **Global hotkeys** — works even when other apps are focused
  - `Ctrl+Shift+D` → toggle all screens
  - `Ctrl+Shift+1/2/3...` → toggle individual monitors
  - All shortcuts fully rebindable in Settings
- 🕐 **Schedule** — automatically dim screens between set times on selected days (supports overnight ranges, e.g. 20:00 → 08:00)
- 📐 **Custom overlay bounds** — manually set the X, Y, Width, Height of each overlay (useful for non-standard multi-monitor setups)
- 🔄 **Dynamic display detection** — automatically handles monitors being plugged/unplugged
- 💾 **Persistent settings** — all configuration saved between sessions
- 🎨 **Premium dark UI** — glassmorphism Settings window with animated sliders and toggles

---

## 🚀 Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (v18 or later recommended)
- Windows 10/11

### Install & Run

```bash
git clone https://github.com/Srlimao/sleepyscreen.git
cd sleepyscreen
npm install
npm start
```

The app starts silently in the **system tray** (bottom-right corner of the taskbar).

---

## 🖱 Usage

| Action | How |
|---|---|
| Open Settings | Click the tray icon |
| Quick dim toggle | Right-click tray → "Dim All Screens" |
| Toggle all screens | `Ctrl+Shift+D` |
| Toggle Monitor 1 | `Ctrl+Shift+1` |
| Toggle Monitor 2 | `Ctrl+Shift+2` |
| Quit | Right-click tray → Quit |

---

## ⚙ Settings

Open Settings by clicking the tray icon. Settings are organised into four tabs:

### Monitors
- Individual dim sliders per monitor
- Enable/disable toggle per monitor
- **Edit Overlay** button to manually set overlay position and size (X, Y, Width, Height)

### Schedule
- Enable automatic dimming between a start and end time
- Select active days of the week
- Set the scheduled dim level independently

### Hotkeys
- Click any shortcut field and press a new key combination to rebind it
- Changes take effect after saving

### General
- Set the default dim level used when hotkeys toggle dim on
- Launch at Windows startup toggle

---

## 📦 Building a Standalone Executable

```bash
npm run build
```

Output is placed in the `dist/` folder:
- `SleepyScreen Setup 1.0.0.exe` — NSIS installer (recommended)
- `win-unpacked/SleepyScreen.exe` — portable, no installation needed

> **Note:** To use your own icon on the `.exe`, place a `assets/tray-icon.ico` file before building.

---

## 🗂 Project Structure

```
sleepyscreen/
├── main.js          # Electron main process (overlays, tray, hotkeys, schedule, IPC)
├── store.js         # JSON settings persistence (no external deps)
├── overlay.html     # Transparent overlay window
├── overlay.js       # Overlay renderer — listens for IPC dim level events
├── settings.html    # Settings UI
├── settings.css     # Dark glassmorphism theme
├── settings.js      # Settings UI logic
├── package.json
└── assets/
    └── tray-icon.png
```

---

## 🔧 How It Works

SleepyScreen creates a **borderless, transparent, always-on-top BrowserWindow** for each connected monitor. A black `<div>` with CSS opacity is applied as a dimming layer — mouse clicks pass through the overlay so all apps underneath remain fully interactive.

**Approach benefits:**
- Works on every display type (built-in, HDMI, DisplayPort, USB-C)
- No DDC/CI hardware support required
- No monitor OSD configuration needed

**Known limitation:** Exclusive-fullscreen games may draw on top of the overlay.

---

## 📄 License

MIT — free to use and modify.
