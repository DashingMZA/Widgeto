<p align="right"><a href="README.fa.md">فارسی</a> · <strong>English</strong></p>

<p align="center"><img src="docs/banner.webp" alt="Widgeto — custom desktop widgets for Windows" width="100%"></p>

# Widgeto

[![License: MIT](https://img.shields.io/badge/license-MIT-3ddc84.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-4aa8ff.svg)](#download)
[![Built with Tauri](https://img.shields.io/badge/built%20with-Tauri%202-ff4dd8.svg)](https://tauri.app)
[![Website](https://img.shields.io/badge/website-mxqius.github.io%2FWidgeto-7c5cff.svg)](https://mxqius.github.io/Widgeto/)

**[Website →](https://mxqius.github.io/Widgeto/)** · see every widget and the Dynamic Island in action, right in your browser.

Desktop widgets that live **on your desktop**, not inside an app window. Each widget is its own
frameless, transparent, always-on-desktop OS window. The main app window is a manager: it places,
sizes, docks, shows and hides them.

## Features

- **12 real widgets** — Clock, Weather, System, Calendar, Tasks, Now Playing, Notes, Focus Timer,
  Markets, Quick Launch, Network, Power, and a small animated Pet
- **No widget is faked** — system, network and battery read the real machine; weather and markets
  come from live public data; Notes, Tasks and Calendar are real and local
- **Auto-dock, alignment guides and four auto-arrange modes** (grid, columns, cascade, ring)
- **A Dynamic Island** at the top of the screen — music, focus timer, system stats and today, with
  live pop-outs for track changes, the charger, finished timers and captured notes
- **Captures from the island** — screenshots with an annotator, screen and voice recording, a colour
  picker with palettes and mixes, and one switch that mutes every microphone
- **A volume mixer** — every app, output and input, with per-app output devices and live meters
- **Full system information** — what is inside the PC and what it is doing right now
- **Ask AI** — through an API key, a local model, or the Claude Code and Codex command-line apps
- **Multi-monitor aware** — every display's work area is tracked independently
- **Lives in the tray** — closing the manager parks it there; the widgets stay on the desktop
- **A global capture hotkey**, per-widget settings, profiles, and a keyboard-first manager
- **English and Persian (فارسی)** — a full right-to-left layout, the Vazirmatn font, Jalali dates
  and Persian digits; see [Language](#language)
- **Built-in auto-updates** you can turn off — see [Updating](#updating)

## Download

Grab the latest Windows installer (`Widgeto_<version>_x64-setup.exe`) from the
**[latest release](https://github.com/Mxqius/Widgeto/releases/latest)** and run it. Once it is
installed, Widgeto keeps itself up to date — see [Updating](#updating).

## Run it from source

```bash
npm install
```

```bash
npm run app
```

There is no separate service to start — the data layer lives inside the Rust core.

Browser-only preview of the manager (no real desktop windows, but the map, docking, arranging and
every widget render):

```bash
npm run dev
```

> The dev server uses **port 5188**. Windows reserves shifting blocks of ports for Hyper-V and
> WSL (`netsh interface ipv4 show excludedportrange protocol=tcp` lists them), and Tauri's default
> 1420 — and later 3420 and 7420 — fell inside them, so the port was moved clear of the current
> ranges. If you get `EACCES` on startup, check that list and change the port in `vite.config.ts`
> and `src-tauri/tauri.conf.json` together.

## Updating

Widgeto checks GitHub Releases for a newer version shortly after it starts and every six hours after
that, using Tauri's signed updater — no telemetry, just a version check against this repo. When one
is found you get a choice: **Download & Install**, **Remind me later** (asks again at the next check),
or **Skip this version**. If the manager is parked in the tray at the time, the Dynamic Island pops
out to say an update is ready.
Automatic checking can be turned off entirely in **General → Updates and data**, which
also has a manual "Check for updates now" button.

## Language

Appearance → Language picks **System**, **English** or **فارسی**. System, the default,
follows the Windows display language. Persian switches every window (the manager, the widgets, the
island, quick capture and the tray menu) to right-to-left, in Vazirmatn, with Jalali dates, a
Saturday-first calendar and Persian digits. Things that mirror the physical screen stay
left-to-right: the island's position, widget placement, media controls, sliders, keyboard
shortcuts, and URLs, keys and code.

Vazirmatn ships inside the app, so nothing is downloaded. Persian text you bring in yourself, such
as a note, a station name or an AI answer, renders in Vazirmatn in English mode too.

For contributors: English text is the key. Each window has its own `i18n/fa.ts` dictionary
(`src/app/*/i18n/`), loaded only in Persian mode, and the key type comes from that file, so
`npm run build` fails on any English string that has no Persian entry. The shared helpers live in
`src/shared/i18n/` (locale, `t`, date and number formatting, Jalali calendar maths).

## Project layout

```
src/
├── app/
│   ├── manager/   ← index.html    the manager window: store, pages, previews
│   ├── widget/    ← widget.html   one widget, alone in its own desktop window
│   ├── capture/   ← capture.html  the quick-capture bar
│   ├── editor/    ← editor.html   the screenshot annotator
│   └── island/    ← island.html   the Dynamic Island
└── shared/                        types, IPC, layout maths, tokens
```

Five HTML entries, one per window kind, and a hard rule between them: `app/*` may import
`shared/**` and nothing else of `app/*`. That boundary is not a convention — `npm run build` runs
`scripts/check-boundaries.mjs` first, which walks the static import graph from each entry (and from
each widget body, since those are lazily loaded and so invisible to an entry walk) and fails if
anything reaches a package it has no business loading.

The point is memory. A widget window is one of thirteen frames sharing a single renderer, so
anything it loads it loads thirteen times. Keeping the animation library, Base UI, the store and
tailwind-merge out of that graph is worth more than any amount of tidiness, and the guard is what
keeps them out once they are out.

```bash
npm run bundle-report   # what each window kind actually downloads and parses
```

## Dynamic Island

A black pill at the top centre of your main display that grows into whatever is going on.

| State | What it shows |
|---|---|
| Idle | The time, plus one quiet fact: charging, low battery, or the outside temperature |
| Music | The album cover and a live equaliser tinted with the cover's own colour; while a line is being sung, the pill widens to show it, in time with the song |
| Focus timer | A progress ring and the time left; beside music it splits off into its own bubble |
| Hover | Opens into a panel of tabs: **Now playing** (cover, title, source app, lyrics that follow the song and seek when clicked, drag-to-seek, shuffle, previous / play / next, repeat off / all / one, and a system volume slider with mute), **Focus** (focus / break / long break, start, pause, reset, sessions today), **System** (CPU, memory, battery, network) and **Today** (time, date, weather), plus **Capture** and **Mixer** (below) |
| Volume | Change the volume from the keyboard, the mixer or by **scrolling over the island**, and it shows a live volume bar |
| Privacy | A green dot while an app uses the camera, an orange one for the microphone, with the app's name in the open panel and a pop-out when one starts |
| Live activity | Pops out for a few seconds on a new track, charger in or out, low battery, a finished focus session (with a soft chime), a note saved from quick capture, an app turning on the mic or camera, or Caps Lock |
| Copy text | `Ctrl+Alt+T`, or the button in the open panel, freezes the screen so you can drag a box over any text and copy it; a copied image offers **Copy text** too. Read on your PC by Windows, in the languages Windows can recognise |

Every shape change is a CSS transition driven by real spring physics baked into a `linear()`
easing (`src/app/island/lib/spring.ts`), so the island needs no animation library. Its window is the
size of the largest shape and transparent around it; a small native watcher makes everything except
the island itself click-through, and tucks the island away while a full-screen game, video or
presentation is in front. Turn it off, or turn off the pop-outs, in
**Dynamic Island** in the manager, where a live preview shows every change as you make it.

## Capture, mixer and system info

| What | How |
|---|---|
| Screenshot | `Ctrl+Alt+S` freezes the screen: drag over an area, click a window, or press Enter for the whole monitor. It is copied and saved as a PNG, and the pop-out offers **Edit** (crop, pen, arrow, box, text, highlight, hide), **Open folder** and **Copy text** |
| Screen recording | `Ctrl+Alt+R` starts and stops. Whole screen, window or area, 30 or 60 fps, with the pointer, the PC's sound and the microphone each on or off. Encoded by the graphics card when it can |
| Voice recording | `Ctrl+Alt+V` starts and stops. M4A or WAV, from any microphone, with the PC's sound if you want it |
| Colour picker | `Ctrl+Alt+C` opens a magnifier over the frozen screen; arrow keys move one pixel. The island then suggests palettes, a shade scale, contrast, and colours to mix it with |
| Microphone | `Ctrl+Alt+M` mutes every microphone for every app, and turns back on only the ones it muted |
| Mixer | Volume and mute for every app, output and input, the default devices, which output each app plays through, and live meters |
| System info | A page of the manager: processor, memory, graphics, displays, storage, network, Windows and processes, with a search and a report to copy that leaves out the computer's name, IP and MAC addresses |

A recording is finished and kept when its window closes, the disk fills up, the microphone is
unplugged, or Widgeto quits. Folders, quality and shortcuts are on the manager's **Capture** page.
The recordings and the mixer use what Windows already has; nothing runs in the background until you
use it. Setting the default device and per-app outputs use interfaces Windows does not document,
so those controls hide themselves if Windows ever drops them. Temperatures are shown only where
Windows reports them.

## Ask AI

The settings are on the manager's **AI** page: the Claude API, anything that speaks the
OpenAI API, or a local model. Claude and OpenAI can also be reached **through the command-line app**
(Claude Code or Codex) you have installed and signed in to. Widgeto starts your own unmodified
program for each question, never reads or stores its sign-in, and ends it with the answer; that
account's terms apply. Claude Code runs with its tools off. Codex runs in its read-only sandbox, and
has no switch to turn its tools off, so it could still read files while answering.

## Low-memory mode

**Appearance → Performance.** Off by default; the native half needs a restart.

It drops the tile blur, stretches every poll further, and hands compositing back to the CPU. On the
development machine, with all thirteen widgets on the desktop and the manager parked in the tray:

| | committed (private bytes) |
|---|---|
| default | ~342 MB |
| Low-memory mode | ~255 MB |

Worth knowing where that comes from, because it is not where you would guess. Measured on the same
box, the thirteen widget frames together cost about **57 MB** — roughly 4 MB each — on top of a
**~498 MB floor** that WebView2 charges for the browser, GPU, network and storage processes before a
single widget exists. Shrinking what each widget window downloads is worth doing for startup time
and for CPU, but it cannot move a number that is dominated by fixed runtime overhead. Turning off
GPU compositing can, because the GPU process alone is ~106 MB of that floor.

## How it fits together

```
main window            ─ the manager: owns all state, persists it
  └── DesktopMap       ─ scaled live map of the monitor work area
  └── useDesktopSync   ─ reconciles OS windows against the store

w-<kind> windows       ─ one per visible widget, widget.html?w=<kind>
                         frameless · transparent · skipTaskbar · alwaysOnBottom
```

The manager is the single source of truth. Widget windows are **read-only replicas**: they never
write to the persisted store (they'd race each other over one shared localStorage key), they receive
the state over Tauri's event bus, and they report back only what the user did — a drag, a size
cycle, a hide.

Positions are stored **relative to each monitor's work area** (taskbar excluded), so docking is
correct on any display and survives resolution changes; the screen origin is added only when talking
to the OS.

## Tray

Widgeto lives in the system tray. Closing the manager window parks it there — the widgets stay on
the desktop. Left-click the tray icon to bring the manager back; right-click for **Open Widgeto**,
**Show all widgets**, **Hide all widgets**, **Stop recording** while one runs, and **Quit**. Quit from the tray is the only thing that
actually exits.

## The manager

A 780x560 window with its pages down the side. Desktop, the first one, draws every monitor to scale
with your widgets where they really are, offers Arrange / Dock / Lock / Hide all, and lists every
widget below; clicking one opens its own page, with a preview, size, colours and settings. There is
no layout canvas — you place a widget by dragging the widget itself.

Grounds stay quiet and colour always means something: your accent marks whatever is on, chosen or
next, and every page has an icon in its own hue. Choices you make by eye are shown rather than named — the island's shape, side and size, the tiles' radius and
opacity, the arrange modes, the desktop layers.

## Per-widget settings

| Widget | Settings |
| ------ | -------- |
| Quick Launch | Add and remove shortcuts — a site, an `.exe`, a folder, or an `app://` link. Favicons resolve automatically. |
| Weather | City, resolved by the server's geocoder |
| Markets | Watchlist, up to six tickers |
| Clock | Caption text, second hand on/off |
| Focus Timer | Focus / short / long durations |
| Notes | Text size |
| Pet | Species (cat / bun / blob / fox), name and colour |

## Data layer

Everything is fetched **in-process by the Rust core** and exposed as Tauri commands, so there is no
sidecar, no port, no CORS and nothing extra to run or ship.

| Command | Source |
| ------- | ------ |
| `weather(place, lat?, lon?)` | Open-Meteo forecast (geocodes the name when no coordinates) |
| `places(query, lang)` | Open-Meteo geocoding, for the city search |
| `markets(symbols, quote)` | CoinGecko (crypto, gold), ExchangeRate-API (fiat), Nobitex (open-market rial) |
| `system_stats()` | `sysinfo` — CPU per core, memory, disk, uptime |
| `net_stats()` | `sysinfo` — real throughput, measured between polls |
| `battery_stats()` | `starship-battery` — charge, health, time remaining |
| `media_now()` / `media_control(a)` | Windows media session (SMTC) |
| `lyrics(title, artist, durationSec)` | LRCLIB, matched by name and length |
| `launch(target)` | opens a URL, a file, a folder or an executable |
| `quote()` | quote of the day, deterministic per day |
| `whereami()` | coarse IP location |
| `data_health()` | cache size, surfaced in Settings |

**No widget is faked.** System, Network and Power read the real machine; Now Playing follows the
actual media session and its transport buttons drive it; Clock, Calendar, Tasks, Notes and Focus
Timer are real locally; Weather and Markets come from live upstreams. Quick Launch opens real
sites, files and applications. The only exception: running the browser-only preview (`npm run dev`,
no Tauri commands available) or a cold cache with an unreachable upstream falls back to a clearly
labelled "sample data" tile instead of failing outright.

Both upstreams are keyless. Every call goes through a TTL cache in `src-tauri/src/cache.rs` that
doubles as a fallback: on an upstream failure the last good value is returned instead, and each
response carries `source: "live" | "cache" | "stale"` plus an age, so a tile can say it is showing
the last known value. Only a cold cache can fail, and the widget then shows sample data.

On the client the commands are wrapped in TanStack Query (`src/app/widget/data/`), which owns the
refetch intervals, retries and per-window caching. It is loaded on demand: the six widgets that
never fetch anything never pull the query client into their window at all. **axios is deliberately absent** — with the data
layer in-process there is no HTTP for it to do; it would only wrap `invoke` in a second cache.

Live checks against the real upstreams live next to the code:

```bash
npm run test:data
```

The machine probes are covered too, and those need no network:

```bash
cd src-tauri && cargo test
```

## Design language

Uniform squircle tiles on a square grid, with two circular tiles for contrast. Every tile is either
flat near-black or flat white — no glass, no glow, no accent wash. There are no section headers or
uppercase labels: hierarchy comes from type size and weight, so the content *is* the widget. A
single magenta accent appears sparingly (meter tip, selected day, progress fill).

Recurring elements live in `src/app/widget/ui/`: `Say`/`Muted` for the mixed-weight typographic
sentences, `TickMeter` for tick-mark meters, `Line` for hairline scrubbers, `Stat` for big numerals
and `ListRow`/`Swatch` for thumbnail lists.

Tiles are solid by default. Dropping `backdrop-filter` from thirteen always-on windows is also
worth real GPU memory; turn tile opacity below 100% in Settings and the blur comes back, and
Low-memory mode takes it away again.

## The 12 widgets

Clock · Weather · System · Calendar · Tasks · Now Playing · Notes · Focus Timer · Markets ·
Quick Launch · Network · Power · **Pet**

The Pet is a small resident creature in one of four shapes: it breathes and blinks on its own, its
ears perk up and its eyes follow your cursor, it bounces and throws hearts when you click it, gets
properly excited (stars, wider grin) if you pet it three times in four seconds, and dozes off after
a while alone — waking the moment you touch it again.

**One of each — widgets cannot be duplicated.** `kind` is the identity, the store holds exactly one
entry per kind, and adding or removing just flips its `open` flag, so a widget keeps its position
and size while hidden. Three uniform square sizes (176 / 216 / 264 px) and a `theme` + `shape` per
kind are declared in `src/shared/widgets/kinds.ts`. Notes and Tasks keep their content.

## Placement features

**Auto-dock** — drag a widget (on the desktop, or its card on the manager's map) near any of the 9
zones (4 corners, 4 edges, centre) and it is captured magnetically. Docked widgets re-anchor when
the work area changes. Pull distance is configurable.

**Alignment guides** — edges and centres snap to neighbouring widgets with dashed guides, falling
back to grid snapping. Docking wins over aligning, which wins over the grid.

**Auto-arrange** — four packing modes, applied per display:

- `grid` — shelf packing in reading order, verified to produce zero overlaps
- `columns` — balanced columns, each widget to the shortest one
- `cascade` — offset stack
- `ring` — elliptical orbit

**Desktop layer** — pin widgets behind other windows (`alwaysOnBottom`, the default), leave them
normal, or float them on top.

**Multi-monitor** — every monitor's work area is tracked; widgets carry a display index, set on the
widget's own page, and the manager draws every display.

## Interacting

| Where | Action |
| ----- | ------ |
| On the desktop | Drag a widget to move it · hover for resize / lock / remove |
| Manager map | Click a widget to open its page |
| Manager list | Show/hide · click a widget for its size, lock, display and settings |

| Keys | Action |
| ---- | ------ |
| `Ctrl+,` | Settings |
| `Ctrl+G` | Auto-arrange |
| `Ctrl+D` | Dock everything |
| `Ctrl+L` | Lock / unlock everything |
| `Esc` | Back to the Desktop page |

## Settings

Dynamic Island (shape, size, position, content, behaviour) · Capture (folders, quality, microphone,
shortcuts) · Appearance (accent, radius, opacity,
blur, language, formats, performance) · Layout (arrange mode, spacing, docking, snapping) · AI ·
Shortcuts (hotkeys) · System info · General (desktop layer, startup, updates, reset) · About.

## Source layout

```
src/
  lib/layout.ts         docking, alignment snapping, the four arrange algorithms
  lib/defaults.ts       default settings, dependency-free so widget windows can read them
  lib/desktop.ts        monitors, widget-window lifecycle, the event contract
  lib/useDesktopSync.ts reconciles OS windows against the store, one pass at a time
  store/useApp.ts       widgets + settings + update state; persisted only in the manager
  components/           DesktopMap, ManagerChrome, WidgetLibrary, UpdateDialog, ui primitives
  screens/               Manager, WidgetWindow, Settings
  lib/data.ts            typed wrappers over the Rust data commands
  lib/queries.ts         TanStack Query hooks, sample-data fallbacks
  widgets/config.ts      per-widget settings and their defaults
  widgets/registry.ts    metadata only (no bodies) so the manager stays small
  widgets/loader.ts      one dynamic import per widget body
  widgets/               the 12 bodies + shared parts + prefs context
src-tauri/src/data.rs    network data commands (weather, markets, quote, …)
src-tauri/src/system.rs  local machine: cpu, memory, disk, network, battery,
                         media session, and launching things
src-tauri/src/cache.rs   TTL cache with stale fallback
src-tauri/               Rust shell, tray, updater, capabilities, icons
```

## Performance notes

**Memory is dominated by process count, not by code.** Each widget is its own WebView2 renderer and
each renderer costs roughly 80 MB no matter how little it runs, so twelve widgets sit near 1 GB.
`--process-per-site` (set in `src-tauri/src/lib.rs`) hosts every same-origin window in one Chromium
renderer instead of one per window, which is by far the biggest lever available without changing
the architecture — it takes the app from roughly 1.5 GB to under 600 MB. The trade is isolation: one
renderer means a crash takes every widget with it rather than one tile, which is an acceptable trade
for a read-mostly widget board.

Window movement is driven from the frontend via `setPosition`, which is what makes snapping and
docking possible (a native drag would give up that control). On a slower machine a fast drag may
show slight lag behind the cursor.

## Contributing

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) for how to get set up
and what makes a good PR. Found a bug? [Open an issue](https://github.com/mxqius/widgeto/issues).

## License

MIT — see [LICENSE](LICENSE).

---

<p align="center">
  <a href="https://t.me/your_telegram_here">Telegram</a> ·
  <a href="https://github.com/your_github_here">GitHub</a> ·
  <a href="https://your-website.example">Website</a>
  <br>
  Made by <strong>MXQIUS</strong>
</p>
