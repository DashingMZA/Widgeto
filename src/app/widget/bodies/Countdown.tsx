import { useState } from "react";
import { Cake, CalendarHeart, Sprout } from "lucide-react";
import { Line, Muted, Pad, Say } from "../ui";
import { useWidgetConfig, useWidgetPrefs } from "../prefs";
import { useNow } from "../lib/hooks";
import { bySize, isLg, isSm } from "../lib/scale";
import { digits, useT } from "../i18n";
import { isFinal, upcoming, waited, type Upcoming } from "@/shared/countdown/next";
import { clockLeft, dayUnit, daysLabel, greetingOf, titleOf, whenOf, yearsOf } from "@/shared/countdown/label";
import type { WidgetBodyProps } from "./props";

const GLYPH = { nowruz: Sprout, birthday: Cake, date: CalendarHeart } as const;

/**
 * Days until what is coming: the soonest one large, the ones after it listed
 * underneath as far as the tile has room. Picking one from the list (or, on
 * the small tile, its name) puts that one in front.
 */
export default function CountdownWidget({ size }: WidgetBodyProps) {
  const t = useT();
  const cfg = useWidgetConfig("countdown");
  const { clock24h } = useWidgetPrefs();
  // days change at midnight, so once a minute is plenty; only the last day
  // before Nowruz is counted to the second
  const [seconds, setSeconds] = useState(false);
  const now = useNow(seconds ? 1000 : 30_000).getTime();
  const [picked, setPicked] = useState<string | null>(null);

  const all = upcoming(cfg, now);
  const at = Math.max(0, all.findIndex((u) => u.id === picked));
  const lead = all[at] as Upcoming | undefined;
  const final = !!lead && isFinal(lead, now);
  if (final !== seconds) setSeconds(final);

  if (!lead) {
    return (
      <Pad size={size} className="justify-center">
        <Say style={{ fontSize: bySize(size, 17, 20, 25) }}>
          {t("No dates yet")} <Muted>{t("Add one in this widget’s settings.")}</Muted>
        </Say>
      </Pad>
    );
  }

  const small = isSm(size);
  const Glyph = GLYPH[lead.kind];
  // the rest, from the one after the lead round to the one before it
  const rest = [...all.slice(at + 1), ...all.slice(0, at)];
  const rows = rest.slice(0, bySize(size, 0, 1, 3));
  const years = yearsOf(lead);
  const name = (
    <>
      <Glyph size={bySize(size, 13, 14, 16)} className="shrink-0" style={{ color: "var(--accent)" }} />
      <span className="truncate"><bdi>{titleOf(lead)}</bdi></span>
    </>
  );
  const nameClass = "flex min-w-0 items-center gap-1.5 text-start font-semibold";
  const nameSize = { fontSize: bySize(size, 12, 13, 15) };

  return (
    <Pad size={size} className="justify-between gap-2">
      {small && rest.length > 0 ? (
        <button
          data-nodrag
          className={`${nameClass} self-start`}
          style={{ ...nameSize, maxWidth: "100%" }}
          title={t("Show the next date")}
          onClick={() => setPicked(rest[0].id)}
        >
          {name}
        </button>
      ) : (
        <div className={nameClass} style={nameSize}>{name}</div>
      )}

      <div>
        {lead.here ? (
          <Say style={{ fontSize: bySize(size, 24, 30, 38) }}>{greetingOf(lead)}</Say>
        ) : final ? (
          <span className="numeral block" style={{ fontSize: bySize(size, 32, 42, 52), lineHeight: 1 }}>
            {clockLeft(lead.at - now)}
          </span>
        ) : (
          <div className="flex items-baseline gap-1.5">
            <span className="numeral" style={{ fontSize: bySize(size, 50, 62, 72), lineHeight: 1 }}>
              {digits(lead.days)}
            </span>
            <span className="dim font-semibold" style={{ fontSize: bySize(size, 13, 15, 18) }}>
              {dayUnit(lead.days)}
            </span>
          </div>
        )}
        <div className="dim mt-1.5 truncate font-semibold" style={{ fontSize: bySize(size, 10.5, 11, 12.5) }}>
          {whenOf(lead, clock24h)}
          {years && !small && ` · ${years}`}
        </div>
      </div>

      {!lead.here && (
        <div style={{ color: "var(--accent)" }}>
          <Line value={waited(lead, now) * 100} glideMs={0} />
        </div>
      )}

      {rows.length > 0 && (
        <div className={isLg(size) ? "-mb-1 space-y-0.5" : "-mb-1"} data-nodrag>
          {rows.map((u) => {
            const I = GLYPH[u.kind];
            return (
              <button
                key={u.id}
                title={t("Show this date")}
                onClick={() => setPicked(u.id)}
                className="flex w-full items-center gap-1.5 py-0.5 text-start text-[11px] font-medium opacity-70 transition-opacity hover:opacity-100"
              >
                <I size={11} className="shrink-0 opacity-70" />
                <span className="min-w-0 flex-1 truncate"><bdi>{titleOf(u)}</bdi></span>
                <span className="shrink-0 tabular-nums">{daysLabel(u)}</span>
              </button>
            );
          })}
        </div>
      )}
    </Pad>
  );
}
