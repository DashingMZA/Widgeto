import { useState } from "react";
import { Check, ClipboardCopy, Cpu, Gauge, HardDrive, MemoryStick, MonitorSmartphone, Network, Search } from "lucide-react";
import clsx from "clsx";
import { useHistory } from "../lib/hooks";

/** A made-up PC; the app reads the real one. */
const SECTIONS = [
  { id: "overview", label: "Overview", icon: Gauge },
  { id: "cpu", label: "Processor", icon: Cpu },
  { id: "memory", label: "Memory", icon: MemoryStick },
  { id: "gpu", label: "Graphics", icon: MonitorSmartphone },
  { id: "storage", label: "Storage", icon: HardDrive },
  { id: "network", label: "Network", icon: Network },
] as const;
type Section = (typeof SECTIONS)[number]["id"];

const FACTS: Record<Exclude<Section, "overview">, [string, string, boolean?][]> = {
  cpu: [["Cores", "8"], ["Threads", "16"], ["Base speed", "3.8 GHz"], ["L3 cache", "32 MB"], ["Virtualization", "On"]],
  memory: [["Installed", "32 GB"], ["Slots in use", "2 of 4"], ["Type", "DDR5"], ["Speed", "6000 MT/s"], ["Rated speed", "6400 MT/s"]],
  gpu: [["Graphics memory", "12 GB"], ["Driver", "32.0.15.6000"], ["Display", "2560 × 1440"], ["Refresh rate", "165 Hz"], ["HDR", "Off"]],
  storage: [["Disk", "1 TB NVMe SSD"], ["C:", "62 GB free of 400 GB"], ["D:", "12 GB free of 530 GB"], ["Firmware", "4B2Q"], ["Temperature", "41 °C"]],
  network: [["Type", "Cable"], ["Speed", "2.5 Gb/s"], ["IP address", "192.0.2.10", true], ["MAC address", "00-00-5E-00-53-01", true], ["DNS", "192.0.2.1", true]],
};

const PROCS = [
  { name: "browser.exe", cpu: 9, mem: "1.8 GB" },
  { name: "game.exe", cpu: 6, mem: "3.1 GB" },
  { name: "editor.exe", cpu: 2, mem: "640 MB" },
];

function Trend({ xs, color }: { xs: number[]; color: string }) {
  const w = 120;
  const h = 34;
  const pts = xs.map((v, i) => `${(i / (xs.length - 1)) * w},${h - (v / 100) * h}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-9 w-full" preserveAspectRatio="none">
      <polygon points={`0,${h} ${pts} ${w},${h}`} fill={color} opacity={0.16} />
      <polyline points={pts} fill="none" stroke={color} strokeWidth={1.6} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

function Tile({ label, value, xs, color }: { label: string; value: string; xs: number[]; color: string }) {
  return (
    <div className="rounded-xl bg-white/[0.035] p-3 ring-1 ring-white/[0.07]">
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-[11.5px] font-semibold text-ink-400">{label}</span>
        <span className="text-[13px] font-semibold whitespace-nowrap tabular-nums sm:text-[14px]">{value}</span>
      </div>
      <div className="mt-2">
        <Trend xs={xs} color={color} />
      </div>
    </div>
  );
}

const wander = (mid: number, by: number) => {
  let v = mid;
  return () => (v = Math.min(98, Math.max(2, v + (Math.random() - 0.5) * by + (mid - v) * 0.1)));
};
const cpuGen = wander(28, 22);
const memGen = wander(46, 3);
const gpuGen = wander(40, 26);
const netGen = wander(30, 30);

export function MachineDemo() {
  const [at, setAt] = useState<Section>("overview");
  const [copied, setCopied] = useState(false);
  const cpu = useHistory(30, cpuGen, 900);
  const mem = useHistory(30, memGen, 900);
  const gpu = useHistory(30, gpuGen, 900);
  const net = useHistory(30, netGen, 900);
  const last = (xs: number[]) => Math.round(xs[xs.length - 1]);

  return (
    <div className="flex h-full overflow-hidden rounded-2xl bg-[#0d0e10] ring-1 ring-white/10">
      <div className="hidden w-40 shrink-0 flex-col gap-0.5 border-r border-white/[0.06] p-2 sm:flex">
        {SECTIONS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setAt(id)}
            className={clsx(
              "flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] transition-colors",
              at === id ? "bg-white/[0.08] font-semibold text-white" : "text-ink-400 hover:text-ink-100",
            )}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      <div className="flex min-w-0 flex-1 flex-col p-4">
        <div className="flex items-center gap-2">
          <span className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg bg-white/[0.04] px-2.5 text-[12px] text-ink-500 ring-1 ring-white/[0.07]">
            <Search size={13} className="shrink-0" /> <span className="truncate">Search, say “cache” or “driver”</span>
          </span>
          <button
            onClick={() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-white/[0.07] px-2.5 text-[12px] font-semibold text-ink-100 hover:bg-white/[0.11]"
          >
            {copied ? <Check size={13} className="text-[#4ade80]" /> : <ClipboardCopy size={13} />}
            {copied ? "Copied" : "Copy report"}
          </button>
        </div>
        <div className="mt-1.5 h-4 text-right text-[11px] text-ink-500">{copied && "Without IP or MAC addresses, or the PC’s name"}</div>

        {/* on a phone the side list becomes a row */}
        <div className="-mx-1 mb-2 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none] sm:hidden">
          {SECTIONS.map(({ id, label }) => (
            <button
              key={id}
              onClick={() => setAt(id)}
              className={clsx("shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-semibold", at === id ? "bg-white text-black" : "text-ink-400")}
            >
              {label}
            </button>
          ))}
        </div>

        {at === "overview" ? (
          <div className="grid flex-1 grid-cols-2 content-start gap-2">
            <Tile label="Processor" value={`${last(cpu)}%`} xs={cpu} color="#ff4dd8" />
            <Tile label="Memory" value={`${((last(mem) / 100) * 32).toFixed(1)} GB`} xs={mem} color="#a08bff" />
            <Tile label="Graphics" value={`${last(gpu)}%`} xs={gpu} color="#60a5fa" />
            <Tile label="Network" value={`${(last(net) / 10).toFixed(1)} MB/s`} xs={net} color="#4ade80" />
            <div className="col-span-2 mt-1">
              <div className="text-[11.5px] font-semibold text-ink-400">Using the most</div>
              <div className="mt-1 divide-y divide-white/[0.06]">
                {PROCS.map((p, i) => (
                  <div key={p.name} className="flex items-center gap-3 py-1.5 text-[12.5px]">
                    <span className="min-w-0 flex-1 truncate text-ink-100">{p.name}</span>
                    <span className="w-12 text-right text-ink-300 tabular-nums">{i === 0 ? Math.round(last(cpu) / 3) : p.cpu}%</span>
                    <span className="w-16 text-right text-ink-400 tabular-nums">{p.mem}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1">
            <div className="text-[14px] font-semibold">
              {{ cpu: "Example 7 9700X", memory: "Memory", gpu: "Example RTX 4070", storage: "Example 990 1TB", network: "Ethernet" }[at]}
            </div>
            <dl className="mt-2 divide-y divide-white/[0.06]">
              {FACTS[at].map(([k, v, own]) => (
                <div key={k} className="flex justify-between gap-4 py-2 text-[12.5px]">
                  <dt className="text-ink-400">{k}</dt>
                  <dd className="flex items-center gap-2 text-right text-ink-100 tabular-nums">
                    {own && <span className="rounded bg-white/[0.06] px-1.5 py-px text-[10px] font-semibold text-ink-400">not in reports</span>}
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
    </div>
  );
}
