import { useState } from "react";
import { Cake, CalendarHeart, Pencil, Plus, X } from "lucide-react";
import { useApp } from "@/app/manager/store";
import { Picker, Segmented, Toggle } from "@/app/manager/ui";
import { digits, useT } from "@/app/manager/i18n";
import { getLang } from "@/shared/i18n/locale";
import { uid } from "@/shared/lib/math";
import { configOf } from "@/shared/widgets/config";
import type { WidgetKind } from "@/shared/types/widget";
import { daysLabel, monthNames, titleOf, typedDate, whenOf } from "@/shared/countdown/label";
import {
  monthDays, monthDaysMax, nextOf, upcoming, yearIn, type CalendarKind, type CountdownDate,
} from "@/shared/countdown/next";
import { Field } from "../Field";

/** Nowruz, and the birthdays and dates typed in, each in either calendar. */
export function CountdownPanel({ kind }: { kind: WidgetKind }) {
  const t = useT();
  const stored = useApp((s) => s.widgets.find((w) => w.kind === kind)?.config);
  const h24 = useApp((s) => s.settings.clock24h);
  const setConfig = useApp((s) => s.setConfig);
  const c = configOf("countdown", stored);
  // the one being typed in: a new one, or the id of one already there
  const [editing, setEditing] = useState<string | "new" | null>(null);

  const now = Date.now();
  const nowruz = upcoming({ nowruz: true, dates: [] }, now)[0];
  const rows = c.dates
    .map((date) => ({ date, next: nextOf(date, now) }))
    .sort((a, b) => (a.next?.at ?? Infinity) - (b.next?.at ?? Infinity));

  const save = (date: CountdownDate) => {
    const there = c.dates.some((d) => d.id === date.id);
    setConfig(kind, { dates: there ? c.dates.map((d) => (d.id === date.id ? date : d)) : [...c.dates, date] });
    setEditing(null);
  };

  return (
    <>
      <Field
        label={t("Nowruz")}
        hint={t("Counts to the moment {year} begins: {when}.", { year: nowruz.years ?? 0, when: whenOf(nowruz, h24) })}
      >
        <Toggle checked={c.nowruz} onChange={(v) => setConfig(kind, { nowruz: v })} label={t("Nowruz")} />
      </Field>

      <div className="py-2.5">
        <div className="mb-1.5 text-[12.5px] text-ink-100">{t("Birthdays and dates")}</div>
        <div className="mb-2 space-y-1">
          {rows.map(({ date, next }) =>
            editing === date.id ? (
              <DateEditor key={date.id} initial={date} onSave={save} onCancel={() => setEditing(null)} />
            ) : (
              <div key={date.id} className="flex items-center gap-2.5 rounded-[14px] bg-black/22 py-1.5 ps-3 pe-1.5">
                {date.kind === "birthday" ? (
                  <Cake size={14} className="shrink-0 text-accent-text" />
                ) : (
                  <CalendarHeart size={14} className="shrink-0 text-accent-text" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] text-ink-100"><bdi>{titleOf(date)}</bdi></div>
                  <div className="truncate text-[11px] text-ink-500">
                    {typedDate(date)}
                    {date.kind === "date" && date.yearly && ` · ${t("every year")}`}
                  </div>
                </div>
                <span className="shrink-0 text-[11.5px] tabular-nums text-ink-300">
                  {next ? daysLabel(next) : t("Passed")}
                </span>
                <button
                  className="btn btn-ghost size-7 px-0"
                  title={t("Edit")}
                  aria-label={t("Edit")}
                  onClick={() => setEditing(date.id)}
                >
                  <Pencil size={12} />
                </button>
                <button
                  className="btn btn-ghost -ms-1.5 size-7 px-0"
                  title={t("Remove")}
                  aria-label={t("Remove")}
                  onClick={() => setConfig(kind, { dates: c.dates.filter((d) => d.id !== date.id) })}
                >
                  <X size={13} />
                </button>
              </div>
            ),
          )}
          {rows.length === 0 && editing !== "new" && (
            <div className="px-1 py-2 text-[11px] text-ink-500">
              {t("Add a birthday, an anniversary, an exam or a trip.")}
            </div>
          )}
        </div>
        {editing === "new" ? (
          <DateEditor onSave={save} onCancel={() => setEditing(null)} />
        ) : (
          <button className="btn" onClick={() => setEditing("new")}>
            <Plus size={12} /> {t("Add a date")}
          </button>
        )}
      </div>

      <Field label={t("Show in the island")} hint={t("On its Today tab, and as a pop-out on the day. The widget can stay off.")}>
        <Toggle checked={c.island} onChange={(v) => setConfig(kind, { island: v })} label={t("Show in the island")} />
      </Field>
    </>
  );
}

/** A year typed in either script's digits; null while it is not one. */
function readYear(s: string): number | null {
  const latin = s.replace(/[۰-۹٠-٩]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d) + "٠١٢٣٤٥٦٧٨٩".indexOf(d) + 1));
  return /^\d{4}$/.test(latin.trim()) ? parseInt(latin, 10) : null;
}

/** The years a calendar can be asked about: 1300 is 1921, 1500 is 2121. */
const YEARS: Record<CalendarKind, [number, number]> = { jalali: [1250, 1500], gregorian: [1870, 2120] };

function DateEditor({ initial, onSave, onCancel }: {
  initial?: CountdownDate;
  onSave: (d: CountdownDate) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const today = new Date();
  const [type, setType] = useState(initial?.kind ?? "birthday");
  const [name, setName] = useState(initial?.name ?? "");
  const [calendar, setCalendar] = useState<CalendarKind>(initial?.calendar ?? (getLang() === "fa" ? "jalali" : "gregorian"));
  const [month, setMonth] = useState(initial?.month ?? 1);
  const [day, setDay] = useState(initial?.day ?? 1);
  const [year, setYear] = useState(initial?.year != null ? digits(initial.year) : "");
  const [yearlyDate, setYearlyDate] = useState(initial?.kind === "date" ? initial.yearly : false);
  const yearly = type === "birthday" || yearlyDate;

  const typedYear = readYear(year);
  const [lo, hi] = YEARS[calendar];
  const yearOk = typedYear != null && typedYear >= lo && typedYear <= hi;
  const most = yearly ? monthDaysMax(calendar, month) : monthDays(calendar, yearOk ? typedYear : yearIn(calendar, today), month);
  const onDay = Math.min(day, most);

  const date: CountdownDate = {
    id: initial?.id ?? "new",
    kind: type,
    name: name.trim(),
    calendar,
    year: yearOk ? typedYear : null,
    month,
    day: onDay,
    yearly,
    added: initial?.added ?? today.getTime(),
  };
  const thisYear = yearIn(calendar, today);
  const problem =
    year.trim() !== "" && !yearOk
      ? t("Type the year in full, like {year}.", { year: digits(type === "birthday" ? thisYear - 30 : thisYear + 1) })
      : !yearly && yearOk && !nextOf(date, today.getTime())
        ? t("That day has already passed.")
        : type === "birthday" && yearOk && typedYear > thisYear
          ? t("That year has not come yet.")
          : null;
  const ready = date.name !== "" && !problem && (yearly || yearOk);

  const submit = () => {
    if (ready) onSave({ ...date, id: initial?.id ?? uid() });
  };

  return (
    <form
      className="space-y-2.5 rounded-[14px] bg-black/22 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancel();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented
          label={t("What it is")}
          value={type}
          onChange={setType}
          options={[
            { value: "birthday", label: t("Birthday") },
            { value: "date", label: t("Date") },
          ]}
        />
        <Segmented
          label={t("Calendar")}
          value={calendar}
          // the same numbers mean another day in the other calendar, so a typed year starts over
          onChange={(c) => {
            if (c !== calendar) setYear("");
            setCalendar(c);
          }}
          options={[
            { value: "jalali", label: t("Jalali") },
            { value: "gregorian", label: t("Gregorian") },
          ]}
        />
      </div>

      <input
        dir="auto"
        autoFocus
        className="field"
        maxLength={60}
        aria-label={type === "birthday" ? t("Whose birthday") : t("What is it for")}
        placeholder={type === "birthday" ? t("Whose birthday") : t("What is it for")}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />

      <div className="flex flex-wrap items-center gap-1.5">
        <Picker
          value={String(onDay)}
          onChange={(v) => setDay(Number(v))}
          options={Array.from({ length: most }, (_, i) => ({ value: String(i + 1), label: digits(i + 1) }))}
          label={t("Day")}
          narrow
        />
        <Picker
          value={String(month)}
          onChange={(v) => setMonth(Number(v))}
          options={monthNames(calendar).map((label, i) => ({ value: String(i + 1), label }))}
          label={t("Month")}
        />
        <input
          dir="ltr"
          inputMode="numeric"
          className="field min-w-24 flex-1"
          maxLength={4}
          aria-label={yearly ? t("Year (optional)") : t("Year")}
          placeholder={yearly ? t("Year (optional)") : t("Year")}
          value={year}
          onChange={(e) => setYear(e.target.value)}
        />
      </div>

      {type === "date" && (
        <label className="flex items-center justify-between gap-3 text-[12px] text-ink-300">
          {t("Every year")}
          <Toggle checked={yearlyDate} onChange={setYearlyDate} label={t("Every year")} />
        </label>
      )}

      {problem && <p role="alert" className="text-[11px] text-[#f3a6a0]">{problem}</p>}

      <div className="flex items-center justify-end gap-1.5">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>{t("Cancel")}</button>
        <button type="submit" className="btn btn-primary" disabled={!ready}>{t("Save")}</button>
      </div>
    </form>
  );
}
