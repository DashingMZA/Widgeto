import type { BatteryStats } from "@/shared/ipc/commands";
import type { MachineInfo } from "@/shared/ipc/machine";
import { digits, t } from "@/app/manager/i18n";
import { fmtDate } from "@/shared/i18n/format";
import { link, mhz, size } from "./format";

export type SectionId = "overview" | "cpu" | "memory" | "gpu" | "storage" | "network" | "windows" | "procs";

export interface Fact {
  label: string;
  value: string;
  /** names this PC to others, so it stays out of a copied report */
  personal?: boolean;
}

export interface Group {
  section: SectionId;
  title: string;
  facts: Fact[];
}

const day = (secs: number) => fmtDate(new Date(secs * 1000), { year: "numeric", month: "long", day: "numeric" });

/** Everything that does not change while the PC runs, as labelled lines. What is not known is left out. */
export function factsOf(m: MachineInfo, battery: BatteryStats | null): Group[] {
  const groups: Group[] = [];
  const group = (section: SectionId, title: string, facts: (Fact | [string, string | number | null | undefined])[]) => {
    const known = facts
      .map((f) => (Array.isArray(f) ? { label: f[0], value: f[1] == null ? "" : String(f[1]) } : f))
      .filter((f) => f.value !== "");
    if (known.length) groups.push({ section, title, facts: known });
  };
  const yes = (v: boolean | null) => (v === null ? null : v ? t("On") : t("Off"));

  group("cpu", m.cpu.name, [
    [t("Maker"), maker(m.cpu.vendor)],
    [t("Socket"), m.cpu.socket],
    [
      t("Cores"),
      m.cpu.kinds
        ? t("{n} ({p} performance, {e} efficiency)", { n: m.cpu.cores, p: m.cpu.kinds[0], e: m.cpu.kinds[1] })
        : digits(m.cpu.cores),
    ],
    [t("Threads"), digits(m.cpu.threads)],
    [t("Base speed"), m.cpu.baseMhz && mhz(m.cpu.baseMhz)],
    [t("L1 cache"), m.cpu.l1 ? size(m.cpu.l1) : null],
    [t("L2 cache"), m.cpu.l2 ? size(m.cpu.l2) : null],
    [t("L3 cache"), m.cpu.l3 ? size(m.cpu.l3) : null],
    [t("Virtualization"), yes(m.cpu.virtualization)],
  ]);

  group("memory", t("Memory"), [
    [t("Installed"), size(m.memory.total)],
    [t("Slots in use"), m.memory.slots ? t("{n} of {of}", { n: m.memory.sticks.length, of: m.memory.slots }) : null],
  ]);
  for (const s of m.memory.sticks)
    group("memory", s.slot, [
      [t("Size"), size(s.bytes)],
      [t("Type"), s.kind],
      [t("Speed"), s.speed && t("{n} MT/s", { n: s.speed })],
      [t("Rated speed"), s.rated && s.rated !== s.speed ? t("{n} MT/s", { n: s.rated }) : null],
      [t("Maker"), s.maker],
      [t("Part number"), s.part],
    ]);

  for (const g of m.gpus)
    group("gpu", g.name, [
      [t("Maker"), g.vendor],
      [t("Graphics memory"), g.vram ? size(g.vram) : null],
      [t("Shared memory"), g.shared ? size(g.shared) : null],
      [t("Driver"), g.driver],
    ]);
  for (const d of m.displays)
    group("gpu", d.name, [
      [t("Resolution"), digits(`${d.w}×${d.h}`)],
      [t("Refresh rate"), t("{n} Hz", { n: +d.hz.toFixed(d.hz % 1 ? 2 : 0) })],
      [t("Scale"), digits(`${d.scale}%`)],
      [t("Colour depth"), d.bits && t("{n} bits per colour", { n: d.bits })],
      ["HDR", d.hdr === null ? t("Not supported") : yes(d.hdr)],
      [t("Connection"), d.link],
      [t("Main display"), d.primary ? t("Yes") : null],
    ]);

  for (const d of m.disks)
    group("storage", d.model, [
      [t("Size"), size(d.bytes)],
      [t("Type"), d.ssd === null ? null : d.ssd ? t("SSD") : t("Hard disk")],
      [t("Connection"), d.bus],
      [t("Firmware"), d.firmware],
      [t("Drives"), m.volumes.filter((v) => v.disk === d.number).map((v) => v.mount.replace("\\", "")).join(", ")],
    ]);

  for (const n of m.nets)
    group("network", n.name, [
      [t("Adapter"), n.device],
      [t("Type"), { ethernet: t("Cable"), wifi: "Wi-Fi", cellular: t("Cellular"), other: null }[n.kind]],
      [t("Connected"), n.up ? t("Yes") : t("No")],
      [t("Speed"), n.up && n.speed ? link(n.speed) : null],
      { label: t("IP address"), value: n.ips.join("\n"), personal: true },
      { label: t("Gateway"), value: n.gateways.join("\n"), personal: true },
      { label: "DNS", value: n.dns.join("\n"), personal: true },
      { label: t("MAC address"), value: n.mac ?? "", personal: true },
    ]);

  group("windows", m.os.name, [
    [t("Version"), m.os.version],
    [t("Build"), m.os.build],
    [t("Architecture"), m.os.arch],
    [t("Installed on"), m.os.installed && day(m.os.installed)],
    { label: t("Computer name"), value: m.os.computer ?? "", personal: true },
    [t("Starts with"), m.os.uefi === null ? null : m.os.uefi ? "UEFI" : "BIOS"],
    [t("Secure Boot"), yes(m.os.secureBoot)],
    ["TPM", m.os.tpm],
  ]);
  group("windows", t("Computer"), [
    [t("Maker"), m.board.systemMaker],
    [t("Model"), m.board.systemModel],
    [t("Motherboard"), [m.board.maker, m.board.model, m.board.revision].filter(Boolean).join(" ")],
    ["BIOS", [m.board.biosMaker, m.board.biosVersion].filter(Boolean).join(" ")],
    [t("BIOS date"), m.board.biosDate],
  ]);
  group("windows", t("Sound"), [
    [t("Outputs"), m.sounds.filter((s) => !s.input).map((s) => s.name).join("\n")],
    [t("Inputs"), m.sounds.filter((s) => s.input).map((s) => s.name).join("\n")],
  ]);
  if (battery?.present)
    group("windows", t("Battery"), [
      [t("Charge"), digits(`${Math.round(battery.percent)}%`)],
      [t("Charging"), battery.charging ? t("Yes") : t("No")],
      [t("Health"), battery.health === null ? null : digits(`${Math.round(battery.health)}%`)],
    ]);
  return groups;
}

const maker = (vendor: string) =>
  ({ GenuineIntel: "Intel", AuthenticAMD: "AMD" })[vendor] ?? vendor;

/** The groups that mention every word looked for, with only the lines that do unless the title did. */
export function search(groups: Group[], query: string): Group[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const has = (text: string) => words.every((w) => text.toLowerCase().includes(w));
  return groups.flatMap((g) => {
    if (has(g.title)) return [g];
    const facts = g.facts.filter((f) => has(`${g.title} ${f.label} ${f.value}`));
    return facts.length ? [{ ...g, facts }] : [];
  });
}

/** For pasting into a support thread: without what identifies this PC or its network. */
export function report(groups: Group[], live: string[]): string {
  const body = groups
    .map((g) => {
      const facts = g.facts.filter((f) => !f.personal);
      return facts.length ? [g.title, ...facts.map((f) => `  ${f.label}: ${f.value.replace(/\n/g, ", ")}`)].join("\n") : "";
    })
    .filter(Boolean);
  return [...(live.length ? [live.join("\n")] : []), ...body].join("\n\n");
}
