import { useEffect, useRef, useState } from "react";
import { fetchBattery, type BatteryStats } from "@/shared/ipc/commands";
import { machineInfo, machineLive, type MachineInfo, type MachineLive } from "@/shared/ipc/machine";
import { isTauri } from "@/shared/lib/env";

/** How much the graphs remember, in looks. */
export const KEEP = 60;
const EVERY_MS = 1000;

export interface History {
  cpu: number[];
  mem: number[];
  gpu: number[];
  down: number[];
  up: number[];
}
const NONE: History = { cpu: [], mem: [], gpu: [], down: [], up: [] };

const total = (v: { down: number; up: number }[], k: "down" | "up") => v.reduce((a, n) => a + n[k], 0);

export function useMachineInfo() {
  const [info, setInfo] = useState<MachineInfo | null>(null);
  const [battery, setBattery] = useState<BatteryStats | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    const read = async () => {
      if (!isTauri()) return (await import("./sample")).INFO;
      return machineInfo();
    };
    read().then(
      (m) => alive && setInfo(m),
      () => alive && setFailed(true),
    );
    if (isTauri()) void fetchBattery().then((b) => alive && setBattery(b), () => {});
    return () => {
      alive = false;
    };
  }, []);
  return { info, battery, failed };
}

/** Looks once a second, and only while the page is open; the sampler goes away by itself. */
export function useMachineLive(procs: boolean) {
  const [live, setLive] = useState<MachineLive | null>(null);
  const [history, setHistory] = useState<History>(NONE);
  const wanted = useRef(procs);
  wanted.current = procs;

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      const started = performance.now();
      try {
        const l = isTauri() ? await machineLive(wanted.current) : (await import("./sample")).sampleLive(wanted.current);
        if (!alive) return;
        setLive(l);
        setHistory((h) => {
          const add = (list: number[], v: number) => [...list.slice(1 - KEEP), v];
          return {
            cpu: add(h.cpu, l.cpu),
            mem: add(h.mem, l.memTotal ? (l.memUsed / l.memTotal) * 100 : 0),
            gpu: add(h.gpu, Math.max(0, ...l.gpus.map((g) => g.pct ?? 0))),
            down: add(h.down, total(l.nets, "down")),
            up: add(h.up, total(l.nets, "up")),
          };
        });
      } catch {
        /* the next look may work */
      }
      if (alive) timer = setTimeout(look, Math.max(250, EVERY_MS - (performance.now() - started)));
    };
    void look();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);
  return { live, history };
}
