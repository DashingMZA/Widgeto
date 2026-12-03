import type { MachineInfo, MachineLive } from "@/shared/ipc/machine";

/** A made-up PC, for the browser preview only. */
const GB = 1024 ** 3;

export const INFO: MachineInfo = {
  os: { name: "Windows 11 Pro", version: "25H2", build: "26200.1000", arch: "64-bit", installed: 1_735_000_000, booted: 0, computer: "DESK", uefi: true, secureBoot: true, tpm: "2.0" },
  board: { systemMaker: "Example", systemModel: "Tower", maker: "Example", model: "B650", revision: "1.0", biosMaker: "AMI", biosVersion: "F30", biosDate: "2025-04-02" },
  cpu: { name: "Example 7 9700X", vendor: "AuthenticAMD", socket: "AM5", cores: 8, threads: 16, kinds: null, baseMhz: 3800, l1: 640 * 1024, l2: 8 * 1024 ** 2, l3: 32 * 1024 ** 2, virtualization: true },
  memory: {
    total: 32 * GB,
    slots: 4,
    sticks: ["A2", "B2"].map((s) => ({ slot: `DIMM ${s}`, bytes: 16 * GB, kind: "DDR5", speed: 6000, rated: 6400, maker: "Example", part: "EX-6400C32" })),
  },
  gpus: [{ id: "g", name: "Example RTX 4070", vendor: "NVIDIA", vram: 12 * GB, shared: 16 * GB, driver: "32.0.15.6000" }],
  displays: [{ name: "Example 27", w: 2560, h: 1440, hz: 165, scale: 125, bits: 10, hdr: false, primary: true, link: "DisplayPort" }],
  disks: [{ number: 0, model: "Example 990 1TB", bus: "NVMe", ssd: true, bytes: 1000 * 1000 ** 3, firmware: "4B2Q" }],
  volumes: [
    { mount: "C:\\", label: "", fs: "NTFS", total: 400 * GB, free: 62 * GB, removable: false, disk: 0 },
    { mount: "D:\\", label: "Data", fs: "NTFS", total: 530 * GB, free: 12 * GB, removable: false, disk: 0 },
  ],
  nets: [{ name: "Ethernet", device: "Example 2.5GbE", kind: "ethernet", up: true, speed: 2.5e9, mac: "00-00-5E-00-53-01", ips: ["192.0.2.10", "2001:db8::10"], gateways: ["192.0.2.1"], dns: ["192.0.2.1"] }],
  sounds: [{ name: "Speakers", input: false }, { name: "Microphone", input: true }],
};

const wave = (slow: number, mid: number, by: number) => mid + by * Math.sin(Date.now() / slow);

export const sampleLive = (procs: boolean): MachineLive => ({
  cpu: wave(4000, 30, 18),
  mhz: 4620,
  cores: Array.from({ length: 16 }, (_, i) => ({ pct: wave(2000 + i * 300, 35, 30), mhz: 4200 + i * 40 })),
  processes: 231,
  threads: 3420,
  handles: 118_000,
  memUsed: 14.2 * GB,
  memTotal: 31.8 * GB,
  memCached: 9 * GB,
  commit: 21 * GB,
  commitLimit: 38 * GB,
  pageUsed: 0.6 * GB,
  pageTotal: 6 * GB,
  gpus: [{ id: "g", pct: wave(5000, 40, 30), vram: 3.1 * GB, shared: 0.4 * GB, temp: 48, fanRpm: 1240, power: 33 }],
  disks: [{ number: 0, read: 4.2e6, write: 1.1e6, busy: 7, temp: 41 }],
  nets: [{ name: "Ethernet", down: Math.max(0, wave(3000, 2e6, 2e6)), up: Math.max(0, wave(2500, 3e5, 3e5)) }],
  procs: procs
    ? ["browser.exe", "editor.exe", "explorer.exe", "dwm.exe", "player.exe"].map((name, i) => ({
        name,
        count: 5 - i,
        cpu: 9 / (i + 1),
        mem: (900 * 1024 ** 2) / (i + 1),
      }))
    : [],
  uptime: 188_000,
});
