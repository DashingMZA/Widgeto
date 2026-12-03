import type { Capture, ShotTaken } from "@/shared/ipc/capture";
import type { Mixer } from "@/shared/ipc/mixer";
import type { BatteryStats, Lyrics, MediaNow, NetStats, SystemStats, Volume, Weather } from "@/shared/ipc/commands";

/**
 * What the island shows outside the desktop app (`npm run dev` in a browser),
 * so every state can be looked at and styled without Windows media sessions.
 */
export const SAMPLE_MEDIA: MediaNow = {
  playing: true,
  title: "Night Drive",
  artist: "The Midnight",
  album: "Endless Summer",
  app: "Spotify.exe",
  positionSec: 64,
  durationSec: 241,
  shuffle: false,
  repeat: "none",
  canSeek: true,
  canShuffle: true,
  canRepeat: true,
  canNext: true,
  canPrev: true,
};

/** Made up, like the rest; covers a break, a long line and a right-to-left one. */
export const SAMPLE_LYRICS: Lyrics = {
  synced: true,
  instrumental: false,
  lines: (
    [
      [0, ""],
      [52, "Headlights painting on the dash"],
      [57, "Radio is humming low"],
      [62, "Every mile another flash"],
      [66, "Of the places that we used to know"],
      [71, "And if the morning ever finds us out here past the edge of town"],
      [77, "Tell it we are nearly home"],
      [81, "جاده‌ی شب آرام است"],
      [85, "Slow the engine down"],
      [89, ""],
      [98, "Windows open to the rain"],
      [103, "Neon drifting through the glass"],
      [108, "Nothing here will stay the same"],
      [113, "So let the good part last"],
    ] as const
  ).map(([t, text]) => ({ t, text })),
};

export const SAMPLE_VOLUME: Volume = { level: 0.42, muted: false };

export const SAMPLE_BATTERY: BatteryStats = {
  present: true,
  percent: 76,
  charging: false,
  full: false,
  secsLeft: 3 * 3600 + 12 * 60,
  health: 94,
  tempC: 31,
};

export const SAMPLE_SYSTEM: SystemStats = {
  cpu: 43,
  cpuCores: [],
  memUsed: 9.6e9,
  memTotal: 16e9,
  memPct: 60,
  diskUsed: 0,
  diskTotal: 0,
  diskPct: 0,
  uptimeSec: 26_000,
  hostName: "desktop",
};

export const SAMPLE_NET: NetStats = { downBps: 2.4e6, upBps: 180e3, totalRx: 0, totalTx: 0 };

export const SAMPLE_WEATHER: Weather = {
  place: "Tehran",
  country: "Iran",
  tempC: 17,
  feelsC: 16,
  humidity: 32,
  windKph: 9,
  condition: "Mostly clear",
  icon: "sun",
  forecast: [],
};

/** A cover for the sample track: a purple dusk, drawn rather than shipped. */
export const SAMPLE_ART =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a1b5e"/><stop offset=".6" stop-color="#8b5cf6"/><stop offset="1" stop-color="#140c2c"/></linearGradient></defs><rect width="64" height="64" fill="url(#g)"/><circle cx="44" cy="20" r="7" fill="#f5d0fe" opacity=".85"/><path d="M0 46 L18 36 L30 42 L46 32 L64 40 L64 64 L0 64Z" fill="#0b0618"/><rect x="29" y="38" width="3" height="9" rx="1" fill="#000"/></svg>`,
  );

/** A picture to stand in for a screenshot, drawn rather than shipped. */
const SAMPLE_THUMB =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><rect width="160" height="90" fill="#0f172a"/><rect x="12" y="12" width="60" height="8" rx="4" fill="#38bdf8"/><rect x="12" y="28" width="136" height="50" rx="6" fill="#1e293b"/><circle cx="36" cy="53" r="14" fill="#f472b6"/></svg>`,
  );

export const SAMPLE_CAPTURES: Capture[] = [
  { id: 4, kind: "shot", name: "Screenshot 2026-12-02 18.40.12.png", at: 1_796_200_000_000, bytes: 412_000, w: 1920, h: 1080, secs: 0 },
  { id: 3, kind: "video", name: "Recording 2026-12-02 17.05.31.mp4", at: 1_796_194_000_000, bytes: 18_400_000, w: 1280, h: 720, secs: 74 },
  { id: 2, kind: "voice", name: "Voice 2026-12-01 09.12.00.m4a", at: 1_796_080_000_000, bytes: 1_900_000, w: 0, h: 0, secs: 131 },
];

export const SAMPLE_SHOT: ShotTaken = { ...SAMPLE_CAPTURES[0], thumb: SAMPLE_THUMB, copied: true };

export const SAMPLE_MIXER: Mixer = {
  outputs: [
    { id: "o1", name: "Headphones (USB Audio)", level: 0.42, muted: false, default: true },
    { id: "o2", name: "Speakers (Realtek Audio)", level: 0.8, muted: false, default: false },
  ],
  inputs: [{ id: "i1", name: "Microphone (USB Audio)", level: 0.7, muted: false, default: true }],
  apps: [
    { id: "a1", kind: "app", name: "Spotify", path: "C:\\Spotify.exe", level: 0.65, muted: false, active: true, output: null },
    { id: "a2", kind: "app", name: "Firefox", path: "C:\\firefox.exe", level: 1, muted: false, active: false, output: "o2" },
    { id: "a3", kind: "own", name: "Widgeto", path: null, level: 0.5, muted: true, active: false, output: null },
    { id: "system", kind: "system", name: "", path: null, level: 1, muted: false, active: false, output: null },
  ],
  canDefault: true,
  canRoute: true,
};
