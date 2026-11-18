# Pomodoro

A tiny always-on-top Pomodoro timer tile for Windows, built with Electron (plain HTML/CSS/JS, no frameworks).

## Run

```bash
npm install
npm start
```

## Build a Windows installer

```bash
npm run dist
```

Produces `dist/Pomodoro-Setup-<version>.exe`.

## Use

| Action | Result |
| --- | --- |
| Click the tile | Start / pause |
| Double-click | Reset the current session |
| Drag anywhere on the tile | Move it (position is remembered) |
| Hover, then click the x | Quit |
| Right-click | Start/Pause, Reset, Skip, Edit durations, Auto-start, Launch at login, Quit |

Default cycle: 25 min focus, 5 min break, 15 min long break after every 4 focus sessions.
When a session ends you get a Windows notification and a soft chime, and the timer switches modes
(and starts the next session automatically if "Auto-start next session" is on).

"Launch at login" is only available in the installed app, not under `npm start`.

Settings are stored in `%APPDATA%\pomodoro\settings.json`.

`npm run icon` regenerates `assets/icon.png`.
