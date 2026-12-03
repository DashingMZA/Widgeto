import { call } from "./commands";

/** System information, as `machine_info` and `machine_live` give it. */

export interface MachineInfo {
  os: {
    name: string;
    version: string | null;
    build: string;
    arch: string;
    /** unix seconds */
    installed: number | null;
    booted: number;
    computer: string | null;
    uefi: boolean | null;
    secureBoot: boolean | null;
    tpm: string | null;
  };
  board: {
    systemMaker: string | null;
    systemModel: string | null;
    maker: string | null;
    model: string | null;
    revision: string | null;
    biosMaker: string | null;
    biosVersion: string | null;
    biosDate: string | null;
  };
  cpu: {
    name: string;
    vendor: string;
    socket: string | null;
    cores: number;
    threads: number;
    /** performance and efficiency cores, when there are both */
    kinds: [number, number] | null;
    baseMhz: number | null;
    l1: number;
    l2: number;
    l3: number;
    virtualization: boolean | null;
  };
  memory: {
    total: number;
    slots: number;
    sticks: {
      slot: string;
      bytes: number;
      kind: string | null;
      speed: number | null;
      rated: number | null;
      maker: string | null;
      part: string | null;
    }[];
  };
  gpus: { id: string; name: string; vendor: string; vram: number; shared: number; driver: string | null }[];
  displays: {
    name: string;
    w: number;
    h: number;
    hz: number;
    scale: number;
    bits: number | null;
    hdr: boolean | null;
    primary: boolean;
    link: string | null;
  }[];
  disks: {
    number: number;
    model: string;
    bus: string | null;
    ssd: boolean | null;
    bytes: number;
    firmware: string | null;
  }[];
  volumes: {
    mount: string;
    label: string;
    fs: string;
    total: number;
    free: number;
    removable: boolean;
    disk: number | null;
  }[];
  nets: {
    name: string;
    device: string;
    kind: "ethernet" | "wifi" | "cellular" | "other";
    up: boolean;
    speed: number | null;
    mac: string | null;
    ips: string[];
    gateways: string[];
    dns: string[];
  }[];
  sounds: { name: string; input: boolean }[];
}

export interface MachineLive {
  cpu: number;
  mhz: number | null;
  cores: { pct: number; mhz: number | null }[];
  processes: number;
  threads: number;
  handles: number;
  memUsed: number;
  memTotal: number;
  memCached: number;
  commit: number;
  commitLimit: number;
  pageUsed: number;
  pageTotal: number;
  gpus: {
    id: string;
    pct: number | null;
    vram: number | null;
    shared: number | null;
    temp: number | null;
    fanRpm: number | null;
    power: number | null;
  }[];
  disks: { number: number; read: number; write: number; busy: number; temp: number | null }[];
  nets: { name: string; down: number; up: number }[];
  procs: { name: string; count: number; cpu: number; mem: number }[];
  uptime: number;
}

export const machineInfo = () => call<MachineInfo>("machine_info");
/** The process list costs more, so it is only read when asked for. */
export const machineLive = (procs: boolean) => call<MachineLive>("machine_live", { procs });
