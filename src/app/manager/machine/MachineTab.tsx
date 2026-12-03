import { Check, Copy, Cpu, HardDrive, MemoryStick, Monitor, Network, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Page, Segmented, cn } from "@/app/manager/ui";
import { PageIcon } from "@/app/manager/settings/PageIcon";
import { digits, useT } from "@/app/manager/i18n";
import { fmtNumber } from "@/shared/i18n/format";
import type { MachineInfo, MachineLive } from "@/shared/ipc/machine";
import { factsOf, report, search, type SectionId } from "./facts";
import { degrees, duration, link, mhz, pct, rate, size } from "./format";
import { Facts, Meter, Tile, Trend } from "./parts";
import { useMachineInfo, useMachineLive, type History } from "./useMachine";

const SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "cpu", label: "Processor" },
  { id: "memory", label: "Memory" },
  { id: "gpu", label: "Graphics" },
  { id: "storage", label: "Storage" },
  { id: "network", label: "Network" },
  { id: "windows", label: "System" },
  { id: "procs", label: "Processes" },
] as const satisfies readonly { id: SectionId; label: string }[];

/** Everything there is to know about this PC, and what it is doing right now. */
export default function MachineTab() {
  const t = useT();
  const [section, setSection] = useState<SectionId>("overview");
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState(false);
  const { info, battery, failed } = useMachineInfo();
  const { live, history } = useMachineLive(section === "procs");

  // `t` changes with the language, and the lines are made with it
  const groups = useMemo(() => (info ? factsOf(info, battery) : []), [info, battery, t]);
  const found = query.trim() ? search(groups, query) : null;

  const copy = async () => {
    const now = live
      ? [
          `${t("Processor")}: ${pct(live.cpu)}`,
          `${t("Memory")}: ${t("{used} of {total}", { used: size(live.memUsed), total: size(live.memTotal) })}`,
          `${t("Running for")}: ${duration(live.uptime)}`,
        ]
      : [];
    try {
      await navigator.clipboard.writeText(report(groups, now));
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked; the values are on screen anyway */
    }
  };

  return (
    <Page
      icon={<PageIcon id="machine" size={34} vivid />}
      title={t("System info")}
      blurb={t("Everything inside this PC, and what it is doing right now.")}
      preview={
        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <Search size={13} className="pointer-events-none absolute top-1/2 start-2.5 -translate-y-1/2 text-ink-500" />
              <input
                className="field ps-7.5 pe-7.5"
                placeholder={t("Search: memory type, BIOS, refresh rate…")}
                aria-label={t("Search")}
                value={query}
                spellCheck={false}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Escape" || !query) return;
                  e.preventDefault();
                  setQuery("");
                }}
              />
              {query && (
                <button
                  className="btn btn-ghost absolute top-1/2 end-0.5 size-6.5 -translate-y-1/2 px-0"
                  aria-label={t("Clear")}
                  onClick={() => setQuery("")}
                >
                  <X size={12} />
                </button>
              )}
            </div>
            <button
              className="btn"
              disabled={!info}
              title={t("Without your computer’s name, IP or MAC addresses")}
              onClick={() => void copy()}
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? t("Copied") : t("Copy report")}
            </button>
          </div>
          {!found && (
            <Segmented<SectionId>
              fill
              label={t("Sections")}
              value={section}
              onChange={setSection}
              options={SECTIONS.map((s) => ({ value: s.id, label: t(s.label) }))}
            />
          )}
        </div>
      }
    >
      {failed ? (
        <p className="py-10 text-center text-[12px] text-ink-400">{t("Windows didn’t answer. Try again in a moment.")}</p>
      ) : !info ? (
        <p className="py-10 text-center text-[12px] text-ink-500">{t("Reading…")}</p>
      ) : found ? (
        found.length ? (
          found.map((g, i) => <Facts key={`${g.section}${i}`} group={g} />)
        ) : (
          <p className="py-10 text-center text-[12px] text-ink-400">{t("Nothing here says that.")}</p>
        )
      ) : (
        <>
          {live && <Live section={section} info={info} live={live} history={history} go={setSection} />}
          {groups
            .filter((g) => g.section === section)
            .map((g, i) => (
              <Facts key={i} group={g} />
            ))}
        </>
      )}
    </Page>
  );
}

function Live({ section, info, live, history, go }: {
  section: SectionId;
  info: MachineInfo;
  live: MachineLive;
  history: History;
  go: (id: SectionId) => void;
}) {
  switch (section) {
    case "overview":
      return <Overview info={info} live={live} history={history} go={go} />;
    case "cpu":
      return <Processor live={live} history={history} />;
    case "memory":
      return <Memory live={live} history={history} />;
    case "gpu":
      return <Graphics info={info} live={live} history={history} />;
    case "storage":
      return <Storage info={info} live={live} />;
    case "network":
      return <Networks info={info} live={live} history={history} />;
    case "procs":
      return <Processes live={live} />;
    default:
      return null;
  }
}

const Grid = ({ children, wide }: { children: React.ReactNode; wide?: boolean }) => (
  <div className={cn("mb-4 grid gap-2", wide ? "grid-cols-3" : "grid-cols-2")}>{children}</div>
);

function Overview({ info, live, history, go }: {
  info: MachineInfo;
  live: MachineLive;
  history: History;
  go: (id: SectionId) => void;
}) {
  const t = useT();
  const gpu = busiest(live);
  const down = live.nets.reduce((a, n) => a + n.down, 0);
  const up = live.nets.reduce((a, n) => a + n.up, 0);
  return (
    <>
      <Grid>
        <Tile icon={<Cpu size={12} />} title={info.cpu.name} value={pct(live.cpu)} sub={live.mhz ? mhz(live.mhz) : undefined} onClick={() => go("cpu")}>
          <Trend values={history.cpu} max={100} />
        </Tile>
        <Tile
          icon={<MemoryStick size={12} />}
          title={t("Memory")}
          value={pct(live.memTotal ? (live.memUsed / live.memTotal) * 100 : 0)}
          sub={t("{used} of {total}", { used: size(live.memUsed), total: size(live.memTotal) })}
          onClick={() => go("memory")}
        >
          <Trend values={history.mem} max={100} />
        </Tile>
        {gpu && (
          <Tile
            icon={<Monitor size={12} />}
            title={info.gpus.find((g) => g.id === gpu.id)?.name ?? t("Graphics")}
            value={gpu.pct === null ? "–" : pct(gpu.pct)}
            sub={gpu.temp === null ? undefined : degrees(gpu.temp)}
            onClick={() => go("gpu")}
          >
            <Trend values={history.gpu} max={100} />
          </Tile>
        )}
        <Tile
          icon={<Network size={12} />}
          title={t("Network")}
          value={`↓ ${rate(down)}`}
          sub={`↑ ${rate(up)}`}
          onClick={() => go("network")}
        >
          <Trend values={history.down} also={history.up} />
        </Tile>
      </Grid>
      <Volumes info={info} />
      <Facts
        group={{
          section: "overview",
          title: t("This PC"),
          facts: [
            { label: "Windows", value: [info.os.name, info.os.version].filter(Boolean).join(" ") },
            { label: t("Computer"), value: [info.board.systemMaker, info.board.systemModel].filter(Boolean).join(" ") },
            { label: t("Motherboard"), value: [info.board.maker, info.board.model].filter(Boolean).join(" ") },
            { label: t("Processor"), value: info.cpu.name },
            { label: t("Graphics"), value: info.gpus.map((g) => g.name).join("\n") },
            { label: t("Memory"), value: size(info.memory.total) },
            { label: t("Running for"), value: duration(live.uptime) },
            { label: t("Processes"), value: digits(live.processes) },
          ].filter((f) => f.value),
        }}
      />
    </>
  );
}

const busiest = (live: MachineLive) =>
  live.gpus.reduce<MachineLive["gpus"][number] | null>((a, g) => (!a || (g.pct ?? -1) > (a.pct ?? -1) ? g : a), null);

function Processor({ live, history }: { live: MachineLive; history: History }) {
  const t = useT();
  return (
    <>
      <Grid wide>
        <Tile title={t("In use")} value={pct(live.cpu)} />
        <Tile title={t("Speed")} value={live.mhz ? mhz(live.mhz) : "–"} />
        <Tile title={t("Running for")} value={duration(live.uptime)} />
        <Tile title={t("Processes")} value={fmtNumber(live.processes)} />
        <Tile title={t("Threads")} value={fmtNumber(live.threads)} />
        <Tile title={t("Handles")} value={fmtNumber(live.handles)} />
      </Grid>
      <div className="card mb-4 p-3 text-ink-300">
        <Trend values={history.cpu} max={100} height={72} />
      </div>
      <section className="mb-4">
        <h2 className="mb-1.5 px-0.5 text-[11.5px] font-semibold text-ink-400">{t("Each thread")}</h2>
        <div className="card grid grid-cols-4 gap-x-4 gap-y-2.5 p-3.5" dir="ltr">
          {live.cores.map((c, i) => (
            <div key={i} className="min-w-0">
              <div className="mb-1 flex justify-between gap-1 text-[11px] tabular-nums">
                <span className="text-ink-500">{digits(i + 1)}</span>
                <span className="text-ink-300">{pct(c.pct)}</span>
                {c.mhz !== null && <span className="text-ink-500">{mhz(c.mhz)}</span>}
              </div>
              <Meter value={c.pct} label={t("Thread {n}", { n: i + 1 })} />
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

function Memory({ live, history }: { live: MachineLive; history: History }) {
  const t = useT();
  return (
    <>
      <Grid wide>
        <Tile title={t("In use")} value={size(live.memUsed)} sub={pct(live.memTotal ? (live.memUsed / live.memTotal) * 100 : 0)} />
        <Tile title={t("Free")} value={size(Math.max(0, live.memTotal - live.memUsed))} />
        <Tile title={t("Cached")} value={size(live.memCached)} />
        <Tile title={t("Committed")} value={size(live.commit)} sub={t("of {total}", { total: size(live.commitLimit) })} />
        <Tile title={t("Page file")} value={size(live.pageUsed)} sub={t("of {total}", { total: size(live.pageTotal) })} />
      </Grid>
      <div className="card mb-4 p-3 text-ink-300">
        <Trend values={history.mem} max={100} height={72} />
      </div>
    </>
  );
}

function Graphics({ info, live, history }: { info: MachineInfo; live: MachineLive; history: History }) {
  const t = useT();
  return (
    <>
      {live.gpus.map((g) => {
        const it = info.gpus.find((x) => x.id === g.id);
        return (
          <section key={g.id} className="mb-4">
            <h2 className="mb-1.5 px-0.5 text-[11.5px] font-semibold text-ink-400">{it?.name ?? t("Graphics")}</h2>
            <div className="grid grid-cols-3 gap-2">
              {g.pct !== null && <Tile title={t("In use")} value={pct(g.pct)} />}
              {g.vram !== null && (
                <Tile
                  title={t("Graphics memory")}
                  value={size(g.vram)}
                  sub={it?.vram ? t("of {total}", { total: size(it.vram) }) : undefined}
                />
              )}
              {g.shared !== null && <Tile title={t("Shared memory")} value={size(g.shared)} />}
              {g.temp !== null && <Tile title={t("Temperature")} value={degrees(g.temp)} />}
              {g.power !== null && <Tile title={t("Power limit in use")} value={pct(g.power)} />}
              {g.fanRpm !== null && <Tile title={t("Fan")} value={t("{n} rpm", { n: g.fanRpm })} />}
            </div>
          </section>
        );
      })}
      <div className="card mb-4 p-3 text-ink-300">
        <Trend values={history.gpu} max={100} height={72} />
      </div>
    </>
  );
}

function Volumes({ info }: { info: MachineInfo }) {
  const t = useT();
  if (!info.volumes.length) return null;
  return (
    <section className="mb-4">
      <h2 className="mb-1.5 px-0.5 text-[11.5px] font-semibold text-ink-400">{t("Drives")}</h2>
      <div className="card divide-y divide-white/5">
        {info.volumes.map((v) => {
          const used = v.total ? ((v.total - v.free) / v.total) * 100 : 0;
          const name = `${v.label || (v.removable ? t("Removable drive") : t("Local drive"))} (${v.mount.replace("\\", "")})`;
          return (
            <div key={v.mount} className="px-3.5 py-2.5">
              <div className="mb-1.5 flex items-baseline gap-2 text-[12px]">
                <HardDrive size={12} className="translate-y-0.5 text-ink-500" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-ink-100" dir="auto">
                  {name}
                </span>
                <span className="text-[11px] text-ink-500">{v.fs}</span>
                <span className="text-[11px] text-ink-400 tabular-nums">
                  {t("{free} free of {total}", { free: size(v.free), total: size(v.total) })}
                </span>
              </div>
              <Meter value={used} label={name} />
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Storage({ info, live }: { info: MachineInfo; live: MachineLive }) {
  const t = useT();
  return (
    <>
      <Volumes info={info} />
      {live.disks.map((d) => (
        <section key={d.number} className="mb-4">
          <h2 className="mb-1.5 px-0.5 text-[11.5px] font-semibold text-ink-400">
            {info.disks.find((x) => x.number === d.number)?.model ?? t("Disk {n}", { n: d.number })}
          </h2>
          <div className="grid grid-cols-4 gap-2">
            <Tile title={t("Active")} value={pct(d.busy)} />
            <Tile title={t("Read")} value={rate(d.read)} />
            <Tile title={t("Write")} value={rate(d.write)} />
            {d.temp !== null && <Tile title={t("Temperature")} value={degrees(d.temp)} />}
          </div>
        </section>
      ))}
    </>
  );
}

function Networks({ info, live, history }: { info: MachineInfo; live: MachineLive; history: History }) {
  const t = useT();
  return (
    <>
      <div className="card mb-4 p-3 text-ink-300">
        <Trend values={history.down} also={history.up} height={72} />
      </div>
      {info.nets
        .filter((n) => n.up)
        .map((n) => {
          const l = live.nets.find((x) => x.name === n.name);
          if (!l) return null;
          return (
            <section key={n.name} className="mb-4">
              <h2 className="mb-1.5 px-0.5 text-[11.5px] font-semibold text-ink-400">{n.name}</h2>
              <div className="grid grid-cols-3 gap-2">
                <Tile title={t("Download")} value={rate(l.down)} />
                <Tile title={t("Upload")} value={rate(l.up)} />
                {!!n.speed && <Tile title={t("Connection speed")} value={link(n.speed)} />}
              </div>
            </section>
          );
        })}
    </>
  );
}

function Processes({ live }: { live: MachineLive }) {
  const t = useT();
  const [by, setBy] = useState<"cpu" | "mem">("cpu");
  const list = [...live.procs].sort((a, b) => b[by] - a[by] || b.mem - a.mem);
  if (!list.length) return <p className="py-10 text-center text-[12px] text-ink-500">{t("Reading…")}</p>;
  const head = (id: "cpu" | "mem", label: string) => (
    <th className="w-24 px-3.5 py-2 text-end font-semibold" aria-sort={by === id ? "descending" : "none"}>
      <button className={by === id ? "text-accent-text" : "hover:text-ink-200"} onClick={() => setBy(id)}>
        {label}
      </button>
    </th>
  );
  return (
    <>
      <div className="card mb-2">
        <table className="w-full text-[12px]">
          <thead>
            <tr className="border-b border-white/6 text-[11px] text-ink-400">
              <th className="px-3.5 py-2 text-start font-semibold">{t("Program")}</th>
              {head("cpu", t("Processor"))}
              {head("mem", t("Memory"))}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {list.map((p) => (
              <tr key={p.name}>
                <td className="max-w-0 truncate px-3.5 py-1.5 text-ink-100">
                  <bdi>{p.name}</bdi>
                  {p.count > 1 && <span className="ms-1.5 text-[11px] text-ink-500">×{digits(p.count)}</span>}
                </td>
                <td className="px-3.5 py-1.5 text-end text-ink-300 tabular-nums">{digits(`${p.cpu.toFixed(1)}%`)}</td>
                <td className="px-3.5 py-1.5 text-end text-ink-300 tabular-nums">{size(p.mem)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mb-4 px-0.5 text-[11px] text-ink-500">
        {t("The heaviest programs, with every process of each one added together.")}
      </p>
    </>
  );
}
