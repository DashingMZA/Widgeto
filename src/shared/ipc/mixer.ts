import { call } from "./commands";

/** The volume mixer. Its native side ends by itself soon after the last call. */

export interface MixDevice {
  id: string;
  name: string;
  /** 0 – 1 */
  level: number;
  muted: boolean;
  default: boolean;
}

export interface MixApp {
  id: string;
  kind: "app" | "system" | "own";
  name: string;
  /** its program file, for the icon */
  path: string | null;
  level: number;
  muted: boolean;
  active: boolean;
  /** the output it was sent to; null follows the default */
  output: string | null;
}

export interface Mixer {
  outputs: MixDevice[];
  inputs: MixDevice[];
  apps: MixApp[];
  /** Windows lets the default device be changed from here */
  canDefault: boolean;
  /** ...and a program be sent to an output */
  canRoute: boolean;
}

export interface MixLevels {
  devices: [id: string, peak: number][];
  apps: [id: string, peak: number][];
}

export type MixChange = { level?: number; muted?: boolean };
const change = (c: MixChange) => ({ level: c.level ?? null, muted: c.muted ?? null });

export const readMixer = () => call<Mixer>("mixer_read");
export const mixerLevels = () => call<MixLevels>("mixer_levels");
export const setMixDevice = (id: string, c: MixChange) => call<void>("mixer_device", { id, ...change(c) });
export const setMixApp = (id: string, c: MixChange) => call<void>("mixer_app", { id, ...change(c) });
export const setDefaultDevice = (id: string) => call<void>("mixer_default", { id });
export const routeApp = (app: string, output: string | null) => call<void>("mixer_route", { app, output });
export const resetMixer = () => call<void>("mixer_reset");
