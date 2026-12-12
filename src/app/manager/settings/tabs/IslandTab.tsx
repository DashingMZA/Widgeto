import { Check, RotateCcw } from "lucide-react";
import {
  Choices,
  Page,
  Picker,
  Range,
  Segmented,
  SettingGroup,
  SettingRow,
  Slot,
  Toggle,
  cn,
} from "@/app/manager/ui";
import { PageIcon } from "@/app/manager/settings/PageIcon";
import { useApp, DEFAULT_SETTINGS } from "@/app/manager/store";
import type {
  IslandAlign, IslandEffect, IslandGlow, IslandIdle, IslandLookWhen, IslandMusicSwitch, IslandStyle, IslandTab as Tab, IslandWeatherFrom,
  Settings,
} from "@/shared/types/settings";
import { ISLAND_TAB_ICON, IdleFace, IslandPreview } from "@/app/manager/preview/IslandPreview";
import { IslandThumb } from "@/app/manager/preview/IslandThumb";
import { digits, useT } from "@/app/manager/i18n";
import { configOf } from "@/shared/widgets/config";
import { NoticeSenders } from "./NoticeSenders";
import { MusicPlayerSettings } from "./MusicPlayerSettings";
import { CityPicker } from "../controls/CityPicker";

const TABS = [
  { id: "media", label: "Music" },
  { id: "radio", label: "Radio" },
  { id: "focus", label: "Focus" },
  { id: "capture", label: "Capture" },
  { id: "mixer", label: "Mixer" },
  { id: "toggles", label: "Toggles" },
  { id: "workbench", label: "Workbench" },
  { id: "system", label: "System" },
  { id: "today", label: "Today" },
  { id: "ask", label: "Ask AI" },
] as const satisfies readonly { id: Tab; label: string }[];

const IDLE = [
  { value: "auto", label: "Automatic" },
  { value: "weather", label: "Weather" },
  { value: "battery", label: "Battery" },
  { value: "date", label: "Date" },
  { value: "none", label: "Just the clock" },
] as const satisfies readonly { value: IslandIdle; label: string }[];

const GLOW = [
  { value: "off", label: "None" },
  { value: "line", label: "Line" },
  { value: "breathe", label: "Breathe" },
  { value: "sweep", label: "Sweep" },
  { value: "aurora", label: "Aurora" },
] as const satisfies readonly { value: IslandGlow; label: string }[];

const EFFECT = [
  { value: "none", label: "None" },
  { value: "snow", label: "Snow" },
  { value: "rain", label: "Rain" },
  { value: "ocean", label: "Ocean" },
  { value: "embers", label: "Embers" },
  { value: "fireflies", label: "Fireflies" },
  { value: "weather", label: "Live weather" },
] as const satisfies readonly { value: IslandEffect; label: string }[];

/** Every island setting, so "Reset island" can put just these back. */
const ISLAND_KEYS = [
  "islandStyle", "islandMonitor", "islandAlign", "islandOffsetX", "islandTop", "islandScale",
  "islandRoundness", "islandOpacity", "islandEarSize", "islandOpenOn", "islandOpenDelay",
  "islandWheelVolume", "islandLyrics", "islandDefaultTab", "islandHiddenTabs", "islandIdle",
  "islandGlow", "islandEffect", "islandLookWhen", "islandBlur", "islandMusicSwitch", "islandWeatherFrom",
] as const satisfies readonly (keyof Settings)[];

/** The picker's value for "whichever display is the main one". */
const MAIN = "@main";

const pct = (v: number) => `${Math.round(v * 100)}%`;
const px = (v: number) => `${v > 0 ? "+" : ""}${v}px`;

export function IslandTab() {
  const t = useT();
  const s = useApp((st) => st.settings);
  const update = useApp((st) => st.update);
  const areas = useApp((st) => st.areas);
  // kept with the Countdown widget's dates, so its page has the same switch
  const counting = configOf("countdown", useApp((st) => st.widgets.find((w) => w.kind === "countdown")?.config)).island;
  const setConfig = useApp((st) => st.setConfig);
  const requestSettings = useApp((st) => st.requestSettings);
  const notch = s.islandStyle === "notch";

  // Ask has its own switch in the AI page; this chip is the same switch
  const shown = (id: Tab) => (id === "ask" ? s.aiEnabled : !s.islandHiddenTabs.includes(id));
  const visible = TABS.filter((x) => shown(x.id));
  const toggleTab = (id: Tab) => {
    const on = shown(id);
    // keep at least one tab, or opening the island would show nothing
    if (on && visible.length <= 1) return;
    if (id === "ask") return update({ aiEnabled: !on });
    update({
      islandHiddenTabs: on ? [...s.islandHiddenTabs, id] : s.islandHiddenTabs.filter((x) => x !== id),
    });
  };

  const monitorOptions = [
    { value: MAIN, label: t("Main display") },
    ...areas.map((a, i) => ({
      value: a.name,
      label: `${i === 0 ? t("Display {n} (main)", { n: i + 1 }) : t("Display {n}", { n: i + 1 })} · ${digits(`${a.w}×${a.h}`)}`,
    })),
  ];
  // a monitor that is unplugged right now still shows as chosen
  if (s.islandMonitor && !areas.some((a) => a.name === s.islandMonitor)) {
    monitorOptions.push({ value: s.islandMonitor, label: t("Disconnected display") });
  }

  const reset = () =>
    update(Object.fromEntries(ISLAND_KEYS.map((k) => [k, DEFAULT_SETTINGS[k]])) as Partial<Settings>);

  return (
    <Page
      icon={<PageIcon id="island" size={34} vivid />}
      title={t("Dynamic Island")}
      blurb={t("A live strip at the top of your screen: music, focus timer, captures, sound, system, today and Ask AI.")}
      preview={<IslandPreview />}
    >
      <SettingGroup title={t("General")}>
        <SettingRow title={t("Show the island")}>
          <Toggle checked={s.island} onChange={(v) => update({ island: v })} label={t("Show the island")} />
        </SettingRow>
        <SettingRow
          title={t("Live activities")}
          hint={t("Pops out briefly for a new track, the charger, a finished timer or a captured note.")}
        >
          <Toggle checked={s.islandActivities} onChange={(v) => update({ islandActivities: v })} label={t("Live activities")} />
        </SettingRow>
        {s.islandActivities && (
          <SettingRow
            title={t("Copy notifications")}
            hint={t("Pops out with a peek at what you just copied. Passwords copied from a password manager are never shown.")}
          >
            <Toggle checked={s.islandClipboard} onChange={(v) => update({ islandClipboard: v })} label={t("Copy notifications")} />
          </SettingRow>
        )}
        {s.islandActivities && (
          <SettingRow
            title={t("Bluetooth devices")}
            hint={t("Pops out when headphones, a keyboard or another device connects or leaves, with its battery, and again when the battery runs low.")}
          >
            <Toggle checked={s.islandBluetooth} onChange={(v) => update({ islandBluetooth: v })} label={t("Bluetooth devices")} />
          </SettingRow>
        )}
        {s.islandActivities && (
          <SettingRow
            title={t("Notices from scripts and apps")}
            hint={t("Lets builds, hooks and other programs on this PC pop out with a line of text and a progress bar. They can show text, nothing more.")}
          >
            <Toggle checked={s.islandExternal} onChange={(v) => update({ islandExternal: v })} label={t("Notices from scripts and apps")} />
          </SettingRow>
        )}
        {s.islandActivities && s.islandExternal && <NoticeSenders />}
        <SettingRow
          title={t("Hide in full screen")}
          hint={t("Tucks the island away while a game, video or presentation is full screen.")}
        >
          <Toggle checked={s.islandHideFullscreen} onChange={(v) => update({ islandHideFullscreen: v })} label={t("Hide in full screen")} />
        </SettingRow>
      </SettingGroup>

      <SettingGroup title={t("Look")}>
        <SettingRow
          stack
          title={t("Shape")}
          hint={t("Pill floats just below the top edge. Notch hangs from it, with its corners flaring into the edge.")}
        >
          <Choices<IslandStyle>
            label={t("Shape")}
            value={s.islandStyle}
            onChange={(v) => update({ islandStyle: v })}
            options={[
              { value: "pill", label: t("Pill"), preview: <IslandThumb shape="pill" scale={0.85} height={64} top={10} /> },
              { value: "notch", label: t("Notch"), preview: <IslandThumb shape="notch" scale={0.85} height={64} /> },
            ]}
          />
        </SettingRow>
        <SettingRow title={t("Size")} hint={t("Scales the whole island, text and all.")}>
          <Slot>
            <Range
              label={t("Size")}
              min={0.8}
              max={1.25}
              step={0.05}
              value={s.islandScale}
              onChange={(v) => update({ islandScale: v })}
              format={pct}
            />
          </Slot>
        </SettingRow>
        <SettingRow title={t("Roundness")} hint={t("From softly squared corners to a full pill.")}>
          <Slot>
            <Range
              label={t("Roundness")}
              min={0.3}
              max={1}
              step={0.05}
              value={s.islandRoundness}
              onChange={(v) => update({ islandRoundness: v })}
              format={pct}
            />
          </Slot>
        </SettingRow>
        <SettingRow title={t("Notch corners")} hint={t("How far the notch's top corners flare into the edge.")}>
          <Slot>
            <Range
              label={t("Notch corners")}
              disabled={!notch}
              min={0.25}
              max={0.8}
              step={0.05}
              value={s.islandEarSize}
              onChange={(v) => update({ islandEarSize: v })}
              format={pct}
            />
          </Slot>
        </SettingRow>
        <SettingRow title={t("Opacity")} hint={t("How solid the black is. Lower lets the desktop show through.")}>
          <Slot>
            <Range
              label={t("Opacity")}
              min={0.5}
              max={1}
              step={0.05}
              value={s.islandOpacity}
              onChange={(v) => update({ islandOpacity: v })}
              format={pct}
            />
          </Slot>
        </SettingRow>
        <SettingRow
          title={t("Blur behind")}
          hint={
            s.lowMemory
              ? t("Off while Low-memory mode is on.")
              : s.islandOpacity < 1
                ? t("Frosts the desktop showing through the island.")
                : t("Frosts the desktop showing through the island. Lower the opacity to see it.")
          }
        >
          <Toggle
            checked={s.islandBlur}
            onChange={(v) => update({ islandBlur: v })}
            label={t("Blur behind")}
          />
        </SettingRow>
        <SettingRow
          stack
          title={t("Edge glow")}
          hint={t("A light along the bottom edge, in your accent colour.")}
        >
          <Choices<IslandGlow>
            label={t("Edge glow")}
            value={s.islandGlow}
            onChange={(v) => update({ islandGlow: v })}
            min={92}
            options={GLOW.map((o) => ({
              value: o.value,
              label: t(o.label),
              preview: <IslandThumb shape={s.islandStyle} scale={0.46} height={40} top={10} glow={o.value} />,
            }))}
          />
        </SettingRow>
        <SettingRow
          stack
          title={t("Scene")}
          hint={
            s.islandEffect === "weather"
              ? t("Follows the sky outside: rain or snow while it falls, fireflies on a clear night.")
              : t("A little scene along the bottom of the island. Works with any glow.")
          }
        >
          <Choices<IslandEffect>
            label={t("Scene")}
            value={s.islandEffect}
            onChange={(v) => update({ islandEffect: v })}
            min={110}
            options={EFFECT.map((o) => ({
              value: o.value,
              label: t(o.label),
              preview: <IslandThumb shape={s.islandStyle} scale={0.6} height={46} top={8} effect={o.value} />,
            }))}
          />
        </SettingRow>
        {(s.islandGlow !== "off" || s.islandEffect !== "none") && (
          <SettingRow
            title={t("Show them")}
            hint={
              s.islandLookWhen === "rest"
                ? t("Only while the island is just showing the time.")
                : s.islandLookWhen === "activities"
                  ? t("At rest, and through music, timers, recordings, pop-outs and the volume.")
                  : t("All the time, the open island included.")
            }
          >
            <Segmented<IslandLookWhen>
              label={t("Show them")}
              value={s.islandLookWhen}
              onChange={(v) => update({ islandLookWhen: v })}
              options={[
                { value: "rest", label: t("At rest") },
                { value: "activities", label: t("Activities too") },
                { value: "always", label: t("Always") },
              ]}
            />
          </SettingRow>
        )}
      </SettingGroup>

      <SettingGroup title={t("Position")}>
        <SettingRow stack title={t("Side")} hint={t("Where along the top edge it sits, and which way it grows when it opens.")}>
          <Choices<IslandAlign>
            ltr
            label={t("Side")}
            value={s.islandAlign}
            onChange={(v) => update({ islandAlign: v, islandOffsetX: 0 })}
            options={[
              { value: "left", label: t("Left"), preview: <IslandThumb shape={s.islandStyle} align="left" scale={0.34} height={44} top={5} /> },
              { value: "center", label: t("Centre"), preview: <IslandThumb shape={s.islandStyle} scale={0.34} height={44} top={5} /> },
              { value: "right", label: t("Right"), preview: <IslandThumb shape={s.islandStyle} align="right" scale={0.34} height={44} top={5} /> },
            ]}
          />
        </SettingRow>
        <SettingRow title={t("Display")} hint={t("Which monitor the island lives on.")}>
          <Picker
            value={s.islandMonitor ?? MAIN}
            onChange={(v) => update({ islandMonitor: v === MAIN ? null : v })}
            options={monitorOptions}
          />
        </SettingRow>
        <SettingRow title={t("Nudge")} hint={t("Fine-tune it sideways from that spot, say to clear a webcam or a tab strip.")}>
          <Slot>
            <Range
              label={t("Nudge")}
              min={-400}
              max={400}
              step={4}
              value={s.islandOffsetX}
              onChange={(v) => update({ islandOffsetX: v })}
              format={px}
            />
          </Slot>
        </SettingRow>
        <SettingRow
          title={t("Gap from the top")}
          hint={notch ? t("The notch always hangs from the edge; this applies to the pill.") : t("Space between the top of the screen and the pill.")}
        >
          <Slot>
            <Range
              label={t("Gap from the top")}
              disabled={notch}
              min={0}
              max={40}
              value={s.islandTop}
              onChange={(v) => update({ islandTop: v })}
              format={(v) => `${v}px`}
            />
          </Slot>
        </SettingRow>
      </SettingGroup>

      <SettingGroup title={t("Content")}>
        <SettingRow
          stack
          title={t("At rest, beside the clock")}
          hint={t("Automatic switches to the battery when it is low or charging.")}
        >
          <Choices<IslandIdle>
            label={t("At rest, beside the clock")}
            value={s.islandIdle}
            onChange={(v) => update({ islandIdle: v })}
            min={92}
            options={IDLE.map((o) => ({
              value: o.value,
              label: t(o.label),
              preview: (
                <IslandThumb shape="pill" scale={0.46} height={36} top={10}>
                  <IdleFace show={o.value} h24={s.clock24h} unit={s.temperatureUnit} />
                </IslandThumb>
              ),
            }))}
          />
        </SettingRow>
        <SettingRow
          title={t("Weather for")}
          hint={
            s.islandWeatherFrom === "auto"
              ? t("The Weather widget's city if you picked one there, otherwise roughly where you are.")
              : s.islandWeatherFrom === "here"
                ? t("Roughly where you are, from your internet connection. Nothing is shared but the address it already sees.")
                : t("Its own city, apart from the Weather widget.")
          }
        >
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Segmented<IslandWeatherFrom>
              label={t("Weather for")}
              value={s.islandWeatherFrom}
              onChange={(v) => update({ islandWeatherFrom: v })}
              options={[
                { value: "auto", label: t("Automatic") },
                { value: "here", label: t("My location") },
                { value: "city", label: t("A city") },
              ]}
            />
            {s.islandWeatherFrom === "city" && (
              <CityPicker
                value={s.islandWeatherCity ?? { place: "", country: null, lat: null, lon: null }}
                onPick={(c) => update({ islandWeatherCity: c })}
              />
            )}
          </div>
        </SettingRow>
        <SettingRow
          title={t("Countdown")}
          hint={t("Days to Nowruz, birthdays and your dates on the Today tab, and a pop-out on the day. The widget can stay off.")}
        >
          <div className="flex items-center gap-2.5">
            <button className="btn" onClick={() => requestSettings("widget:countdown")}>
              {t("Edit dates")}
            </button>
            <Toggle checked={counting} onChange={(v) => setConfig("countdown", { island: v })} label={t("Countdown")} />
          </div>
        </SettingRow>
        <SettingRow
          stack
          title={t("Tabs when open")}
          hint={t("Which panels the open island has. With the Workbench on, a file dragged to the top of the screen opens the island to take it. Ask AI is the same switch as on the Ask AI page.")}
        >
          <div className="flex flex-wrap gap-1.5">
            {TABS.map(({ id, label }) => {
              const on = shown(id);
              const I = ISLAND_TAB_ICON[id];
              return (
                <button
                  key={id}
                  aria-pressed={on}
                  onClick={() => toggleTab(id)}
                  className={cn("btn", !on && "btn-ghost ring-1 ring-white/10 ring-inset")}
                >
                  <I size={13} /> {t(label)}
                  {on && <Check size={12} strokeWidth={2.6} className="-me-0.5 text-ink-300" />}
                </button>
              );
            })}
          </div>
        </SettingRow>
        <SettingRow
          title={t("Lyrics")}
          hint={t("The line being sung, in the music pill and the open Music tab. Song titles and artists are looked up on LRCLIB.")}
        >
          <Toggle checked={s.islandLyrics} onChange={(v) => update({ islandLyrics: v })} label={t("Lyrics")} />
        </SettingRow>
        <SettingRow
          title={t("Switch players")}
          hint={
            s.islandMusicSwitch === "tab"
              ? t("While the Music tab is open, click it again to go between the song playing in another app and your own music.")
              : s.islandMusicSwitch === "button"
                ? t("The switch button on the Music tab's card goes between the song playing in another app and your own music.")
                : t("Click the Music tab again, or use the switch button on its card.")
          }
        >
          <Segmented<IslandMusicSwitch>
            label={t("Switch players")}
            value={s.islandMusicSwitch}
            onChange={(v) => update({ islandMusicSwitch: v })}
            options={[
              { value: "tab", label: t("Music tab") },
              { value: "button", label: t("Switch button") },
              { value: "both", label: t("Both") },
            ]}
          />
        </SettingRow>
        <SettingRow title={t("Opens on")} hint={t("Automatic picks music or the radio while it plays, then a running timer, then Today.")}>
          <Picker
            value={s.islandDefaultTab}
            onChange={(v) => update({ islandDefaultTab: v })}
            options={[
              { value: "auto", label: t("Automatic") },
              ...visible.map((x) => ({ value: x.id, label: t(x.label) })),
            ]}
          />
        </SettingRow>
      </SettingGroup>

      <MusicPlayerSettings />

      <SettingGroup title={t("Behaviour")}>
        <SettingRow title={t("Open on")} hint={t("Hover opens it as the pointer rests on it; click keeps it shut until you click.")}>
          <Segmented<"hover" | "click">
            label={t("Open on")}
            value={s.islandOpenOn}
            onChange={(v) => update({ islandOpenOn: v })}
            options={[
              { value: "hover", label: t("Hover") },
              { value: "click", label: t("Click") },
            ]}
          />
        </SettingRow>
        <SettingRow title={t("Hover delay")} hint={t("How long the pointer rests before it opens.")}>
          <Slot>
            <Range
              label={t("Hover delay")}
              disabled={s.islandOpenOn !== "hover"}
              min={0}
              max={800}
              step={10}
              value={s.islandOpenDelay}
              onChange={(v) => update({ islandOpenDelay: v })}
              format={(v) => t("{n}ms", { n: v })}
            />
          </Slot>
        </SettingRow>
        <SettingRow title={t("Scroll for volume")} hint={t("Scroll over the island to turn the volume up or down.")}>
          <Toggle checked={s.islandWheelVolume} onChange={(v) => update({ islandWheelVolume: v })} label={t("Scroll for volume")} />
        </SettingRow>
        <SettingRow title={t("Reset the island")} hint={t("Puts position, size, look and behaviour back to how they started.")}>
          <button className="btn" onClick={reset}>
            <RotateCcw size={12} /> {t("Reset island")}
          </button>
        </SettingRow>
      </SettingGroup>

    </Page>
  );
}
