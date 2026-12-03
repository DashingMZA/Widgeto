//! The sampler behind the live half of the page.

use std::collections::HashMap;
use std::time::{Duration, Instant};

use sysinfo::{Networks, ProcessRefreshKind, ProcessesToUpdate, System};
use windows::core::HSTRING;
use windows::Wdk::Graphics::Direct3D::{
    D3DKMTCloseAdapter, D3DKMTOpenAdapterFromLuid, D3DKMTQueryAdapterInfo, D3DKMT_ADAPTER_PERFDATA,
    D3DKMT_CLOSEADAPTER, D3DKMT_OPENADAPTERFROMLUID, D3DKMT_QUERYADAPTERINFO, KMTQAITYPE_ADAPTERPERFDATA,
};
use windows::Win32::Foundation::LUID;
use windows::Win32::System::Performance::{
    PdhAddEnglishCounterW, PdhCloseQuery, PdhCollectQueryData, PdhGetFormattedCounterArrayW, PdhOpenQueryW,
    PDH_FMT, PDH_FMT_COUNTERVALUE_ITEM_W, PDH_FMT_DOUBLE, PDH_HCOUNTER, PDH_HQUERY,
};
use windows::Win32::System::ProcessStatus::{GetPerformanceInfo, PERFORMANCE_INFORMATION};

use super::{info, CoreLive, DiskLive, GpuLive, Live, NetLive};
use crate::linger::Worker;

pub static SAMPLER: Worker<Sampler> = Worker::new("widgeto-machine", || Some(Sampler::new()));

/// Programs kept by memory, and as many more by processor time.
const PROCS: usize = 40;
/// A drive's temperature changes slowly and asking reaches the drive itself.
const TEMPS: Duration = Duration::from_secs(5);
const PDH_FMT_NOCAP100: u32 = 0x8000;
const PDH_CSTATUS_VALID: u32 = 0;
const PDH_CSTATUS_NEW: u32 = 1;

/* ---------------------------------------------------- performance counters */

struct Query(PDH_HQUERY);

impl Query {
    fn new() -> Option<Self> {
        let mut q = PDH_HQUERY::default();
        (unsafe { PdhOpenQueryW(None, 0, &mut q) } == 0).then_some(Self(q))
    }

    /// None where Windows has no such counter.
    fn add(&self, path: &str) -> Option<PDH_HCOUNTER> {
        let mut c = PDH_HCOUNTER::default();
        (unsafe { PdhAddEnglishCounterW(self.0, &HSTRING::from(path), 0, &mut c) } == 0).then_some(c)
    }
}

impl Drop for Query {
    fn drop(&mut self) {
        unsafe { PdhCloseQuery(self.0) };
    }
}

/// Every instance of a counter with its value. Empty before there are two
/// samples to compare.
fn values(c: Option<PDH_HCOUNTER>) -> Vec<(String, f64)> {
    let Some(c) = c else { return Vec::new() };
    let format = PDH_FMT(PDH_FMT_DOUBLE.0 | PDH_FMT_NOCAP100);
    let (mut size, mut count) = (0u32, 0u32);
    unsafe {
        PdhGetFormattedCounterArrayW(c, format, &mut size, &mut count, None);
        if size == 0 {
            return Vec::new();
        }
        // the names are in the same block, after the items
        let room = (size as usize).div_ceil(size_of::<PDH_FMT_COUNTERVALUE_ITEM_W>());
        let mut block = vec![PDH_FMT_COUNTERVALUE_ITEM_W::default(); room];
        if PdhGetFormattedCounterArrayW(c, format, &mut size, &mut count, Some(block.as_mut_ptr())) != 0 {
            return Vec::new();
        }
        block[..(count as usize).min(room)]
            .iter()
            .filter(|i| matches!(i.FmtValue.CStatus, PDH_CSTATUS_VALID | PDH_CSTATUS_NEW))
            .map(|i| (i.szName.to_string().unwrap_or_default(), i.FmtValue.Anonymous.doubleValue))
            .collect()
    }
}

/// "0,12" as group and number; None for the totals.
fn core_of(instance: &str) -> Option<(u32, u32)> {
    let (g, n) = instance.split_once(',')?;
    Some((g.parse().ok()?, n.parse().ok()?))
}

/// The adapter inside "pid_4_luid_0x00000000_0x0000D1F5_phys_0_eng_0_…", and
/// the engine, where there is one.
fn adapter_of(instance: &str) -> Option<(String, Option<u32>)> {
    let luid = instance.find("luid_").map(|i| &instance[i + 5..])?;
    let mut parts = luid.split('_');
    let (high, low) = (parts.next()?, parts.next()?);
    let hex = |s: &str| u32::from_str_radix(s.strip_prefix("0x")?, 16).ok();
    let id = info::luid_id(hex(high)?, hex(low)?);
    let engine = instance.find("_eng_").and_then(|i| instance[i + 5..].split('_').next()?.parse().ok());
    Some((id, engine))
}

/// How busy each adapter is: an engine's load is everyone's share of it, and
/// an adapter is as busy as its busiest engine.
fn gpu_load(engines: Vec<(String, f64)>) -> HashMap<String, f64> {
    let mut each = HashMap::<(String, u32), f64>::new();
    for (name, v) in engines {
        if let Some((id, Some(engine))) = adapter_of(&name) {
            *each.entry((id, engine)).or_default() += v;
        }
    }
    let mut out = HashMap::<String, f64>::new();
    for ((id, _), v) in each {
        let most = out.entry(id).or_default();
        *most = most.max(v.min(100.0));
    }
    out
}

/// "0 C: D:" is disk 0.
fn disk_of(instance: &str) -> Option<u32> {
    instance.split(' ').next()?.parse().ok()
}

/* --------------------------------------------------------------- the driver */

/// Temperature, fan and power, as the graphics driver reports them.
fn perf_of(luid: (u32, u32)) -> Option<D3DKMT_ADAPTER_PERFDATA> {
    unsafe {
        let mut open = D3DKMT_OPENADAPTERFROMLUID {
            AdapterLuid: LUID { HighPart: luid.0 as i32, LowPart: luid.1 },
            ..Default::default()
        };
        if D3DKMTOpenAdapterFromLuid(&mut open).is_err() {
            return None;
        }
        let mut data = D3DKMT_ADAPTER_PERFDATA::default();
        let mut ask = D3DKMT_QUERYADAPTERINFO {
            hAdapter: open.hAdapter,
            Type: KMTQAITYPE_ADAPTERPERFDATA,
            pPrivateDriverData: &mut data as *mut _ as *mut _,
            PrivateDriverDataSize: size_of::<D3DKMT_ADAPTER_PERFDATA>() as u32,
        };
        let answer = D3DKMTQueryAdapterInfo(&mut ask);
        let _ = D3DKMTCloseAdapter(&D3DKMT_CLOSEADAPTER { hAdapter: open.hAdapter });
        answer.is_ok().then_some(data)
    }
}

/* ------------------------------------------------------------------ sampler */

#[derive(Default)]
struct Counters {
    core_time: Option<PDH_HCOUNTER>,
    core_mhz: Option<PDH_HCOUNTER>,
    core_perf: Option<PDH_HCOUNTER>,
    gpu_engine: Option<PDH_HCOUNTER>,
    gpu_vram: Option<PDH_HCOUNTER>,
    gpu_shared: Option<PDH_HCOUNTER>,
    disk_read: Option<PDH_HCOUNTER>,
    disk_write: Option<PDH_HCOUNTER>,
    disk_idle: Option<PDH_HCOUNTER>,
    page: Option<PDH_HCOUNTER>,
}

pub struct Sampler {
    query: Option<Query>,
    on: Counters,
    sys: System,
    nets: Networks,
    net_at: Instant,
    gpus: Vec<(String, (u32, u32))>,
    temps: HashMap<u32, f32>,
    temps_at: Option<Instant>,
}

impl Sampler {
    fn new() -> Self {
        let query = Query::new();
        let mut on = Counters::default();
        if let Some(q) = &query {
            on = Counters {
                core_time: q.add(r"\Processor Information(*)\% Processor Time"),
                core_mhz: q.add(r"\Processor Information(*)\Processor Frequency"),
                core_perf: q.add(r"\Processor Information(*)\% Processor Performance"),
                gpu_engine: q.add(r"\GPU Engine(*)\Utilization Percentage"),
                gpu_vram: q.add(r"\GPU Adapter Memory(*)\Dedicated Usage"),
                gpu_shared: q.add(r"\GPU Adapter Memory(*)\Shared Usage"),
                disk_read: q.add(r"\PhysicalDisk(*)\Disk Read Bytes/sec"),
                disk_write: q.add(r"\PhysicalDisk(*)\Disk Write Bytes/sec"),
                disk_idle: q.add(r"\PhysicalDisk(*)\% Idle Time"),
                page: q.add(r"\Paging File(_Total)\% Usage"),
            };
            unsafe { PdhCollectQueryData(q.0) };
        }
        Self {
            query,
            on,
            sys: System::new(),
            nets: Networks::new_with_refreshed_list(),
            net_at: Instant::now(),
            gpus: info::adapters().into_iter().map(|(gpu, luid)| (gpu.id, luid)).collect(),
            temps: HashMap::new(),
            temps_at: None,
        }
    }

    pub fn read(&mut self, procs: bool) -> Live {
        if let Some(q) = &self.query {
            unsafe { PdhCollectQueryData(q.0) };
        }
        let mut out = Live { uptime: System::uptime(), ..Default::default() };
        self.cpu(&mut out);
        self.memory(&mut out);
        self.graphics(&mut out);
        self.disks(&mut out);
        self.networks(&mut out);
        if procs {
            self.processes(&mut out);
        }
        out
    }

    fn cpu(&self, out: &mut Live) {
        let by_core = |c| values(c).into_iter().filter_map(|(n, v)| Some((core_of(&n)?, v))).collect::<HashMap<_, _>>();
        let time = by_core(self.on.core_time);
        let mhz = by_core(self.on.core_mhz);
        let perf = by_core(self.on.core_perf);
        let mut order: Vec<_> = time.keys().copied().collect();
        order.sort_unstable();
        for core in order {
            out.cores.push(CoreLive {
                pct: time[&core].clamp(0.0, 100.0) as f32,
                // the nominal clock, times how fast it really runs
                mhz: mhz.get(&core).zip(perf.get(&core)).map(|(m, p)| (m * p / 100.0) as u32).filter(|m| *m > 0),
            });
        }
        let n = out.cores.len().max(1) as f32;
        out.cpu = out.cores.iter().map(|c| c.pct).sum::<f32>() / n;
        let clocks: Vec<u32> = out.cores.iter().filter_map(|c| c.mhz).collect();
        out.mhz = (!clocks.is_empty()).then(|| clocks.iter().sum::<u32>() / clocks.len() as u32);
    }

    fn memory(&mut self, out: &mut Live) {
        self.sys.refresh_memory();
        out.mem_total = self.sys.total_memory();
        out.mem_used = self.sys.used_memory();
        let mut p = PERFORMANCE_INFORMATION::default();
        if unsafe { GetPerformanceInfo(&mut p, size_of::<PERFORMANCE_INFORMATION>() as u32) }.is_ok() {
            let bytes = |pages: usize| (pages * p.PageSize) as u64;
            out.mem_cached = bytes(p.SystemCache);
            out.commit = bytes(p.CommitTotal);
            out.commit_limit = bytes(p.CommitLimit);
            out.page_total = bytes(p.CommitLimit.saturating_sub(p.PhysicalTotal));
            out.processes = p.ProcessCount;
            out.threads = p.ThreadCount;
            out.handles = p.HandleCount;
        }
        if let Some((_, pct)) = values(self.on.page).first() {
            out.page_used = (out.page_total as f64 * pct / 100.0) as u64;
        }
    }

    fn graphics(&self, out: &mut Live) {
        let load = gpu_load(values(self.on.gpu_engine));
        let by_adapter = |c| {
            let mut sum = HashMap::<String, f64>::new();
            for (name, v) in values(c) {
                if let Some((id, _)) = adapter_of(&name) {
                    *sum.entry(id).or_default() += v;
                }
            }
            sum
        };
        let vram = by_adapter(self.on.gpu_vram);
        let shared = by_adapter(self.on.gpu_shared);
        for (id, luid) in &self.gpus {
            let perf = perf_of(*luid);
            out.gpus.push(GpuLive {
                pct: load.get(id).map(|v| *v as f32),
                vram: vram.get(id).map(|v| *v as u64),
                shared: shared.get(id).map(|v| *v as u64),
                // tenths; zero is a driver that does not say
                temp: perf.map(|p| p.Temperature as f32 / 10.0).filter(|t| *t > 0.0),
                fan_rpm: perf.map(|p| p.FanRPM).filter(|r| *r > 0),
                power: perf.map(|p| p.Power as f32 / 10.0).filter(|p| *p > 0.0),
                id: id.clone(),
            });
        }
    }

    fn disks(&mut self, out: &mut Live) {
        let by_disk = |c| values(c).into_iter().filter_map(|(n, v)| Some((disk_of(&n)?, v))).collect::<HashMap<_, _>>();
        let read = by_disk(self.on.disk_read);
        let write = by_disk(self.on.disk_write);
        let idle = by_disk(self.on.disk_idle);
        let mut numbers: Vec<u32> = read.keys().copied().collect();
        numbers.sort_unstable();
        if self.temps_at.is_none_or(|t| t.elapsed() >= TEMPS) {
            self.temps_at = Some(Instant::now());
            self.temps = numbers.iter().filter_map(|n| Some((*n, info::disk_temperature(*n)?))).collect();
        }
        for number in numbers {
            out.disks.push(DiskLive {
                number,
                read: read[&number],
                write: write.get(&number).copied().unwrap_or(0.0),
                busy: idle.get(&number).map_or(0.0, |i| (100.0 - i).clamp(0.0, 100.0) as f32),
                temp: self.temps.get(&number).copied(),
            });
        }
    }

    fn networks(&mut self, out: &mut Live) {
        self.nets.refresh(true);
        let secs = self.net_at.elapsed().as_secs_f64().max(0.001);
        self.net_at = Instant::now();
        for (name, n) in &self.nets {
            out.nets.push(NetLive {
                name: name.clone(),
                down: n.received() as f64 / secs,
                up: n.transmitted() as f64 / secs,
            });
        }
    }

    fn processes(&mut self, out: &mut Live) {
        self.sys.refresh_processes_specifics(
            ProcessesToUpdate::All,
            true,
            ProcessRefreshKind::nothing().with_cpu().with_memory(),
        );
        let n = out.cores.len().max(1) as f32;
        out.procs = super::heaviest(
            self.sys
                .processes()
                .values()
                // the idle process is the time nobody used
                .filter(|p| p.pid().as_u32() != 0)
                .map(|p| (p.name().to_string_lossy().into_owned(), p.cpu_usage() / n, p.memory())),
            PROCS,
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counter_names_are_taken_apart() {
        assert_eq!(core_of("0,12"), Some((0, 12)));
        assert_eq!(core_of("0,_Total"), None);
        assert_eq!(core_of("_Total"), None);
        assert_eq!(disk_of("1 C: D:"), Some(1));
        assert_eq!(disk_of("_Total"), None);
        let (id, engine) =
            adapter_of("pid_8_luid_0x00000000_0x0000D1F5_phys_0_eng_3_engtype_VideoDecode").unwrap();
        assert_eq!((id, engine), (info::luid_id(0, 0xd1f5), Some(3)));
        assert_eq!(adapter_of("luid_0x00000000_0x0000D1F5_phys_0").unwrap().1, None);
        assert_eq!(adapter_of("_Total"), None);
    }

    #[test]
    fn an_adapter_is_as_busy_as_its_busiest_engine() {
        let e = |pid: u32, eng: u32, v: f64| (format!("pid_{pid}_luid_0x00000000_0x00000001_phys_0_eng_{eng}_engtype_3D"), v);
        let load = gpu_load(vec![e(1, 0, 20.0), e(2, 0, 15.0), e(1, 1, 30.0)]);
        assert_eq!(load[&info::luid_id(0, 1)], 35.0);
    }
}
