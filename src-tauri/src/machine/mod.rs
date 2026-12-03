//! Everything about this PC, for the System info page.
//!
//! `machine_info` is what does not change while you look at it; `machine_live`
//! is what does, from a sampler that exists only while the page is open. No
//! WMI and no driver: a value Windows does not give a program like this one,
//! such as the processor's temperature, is left out rather than guessed.

use serde::Serialize;

#[cfg(windows)]
mod info;
#[cfg(windows)]
mod live;
mod smbios;

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Os {
    /// "Windows 11 Pro"
    pub name: String,
    /// "24H2"
    pub version: Option<String>,
    /// "26100.4351"
    pub build: String,
    pub arch: String,
    /// unix seconds
    pub installed: Option<u64>,
    pub booted: u64,
    pub computer: Option<String>,
    pub uefi: Option<bool>,
    pub secure_boot: Option<bool>,
    /// "2.0"
    pub tpm: Option<String>,
}

#[derive(Serialize, Default, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Board {
    pub system_maker: Option<String>,
    pub system_model: Option<String>,
    pub maker: Option<String>,
    pub model: Option<String>,
    pub revision: Option<String>,
    pub bios_maker: Option<String>,
    pub bios_version: Option<String>,
    pub bios_date: Option<String>,
}

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Cpu {
    pub name: String,
    pub vendor: String,
    pub socket: Option<String>,
    pub cores: usize,
    pub threads: usize,
    /// performance and efficiency cores, when there are both kinds
    pub kinds: Option<(usize, usize)>,
    pub base_mhz: Option<u32>,
    /// in bytes, all of each level together
    pub l1: u64,
    pub l2: u64,
    pub l3: u64,
    pub virtualization: Option<bool>,
}

#[derive(Serialize, Default, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Stick {
    pub slot: String,
    pub bytes: u64,
    /// "DDR5"
    pub kind: Option<String>,
    /// MT/s
    pub speed: Option<u32>,
    pub rated: Option<u32>,
    pub maker: Option<String>,
    pub part: Option<String>,
}

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Memory {
    pub total: u64,
    pub slots: usize,
    pub sticks: Vec<Stick>,
}

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Gpu {
    /// what the live readings call it
    pub id: String,
    pub name: String,
    pub vendor: String,
    pub vram: u64,
    /// the part of main memory it may use
    pub shared: u64,
    pub driver: Option<String>,
}

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Display {
    pub name: String,
    pub w: u32,
    pub h: u32,
    pub hz: f64,
    /// per cent
    pub scale: u32,
    /// bits per colour
    pub bits: Option<u32>,
    /// on, or possible and off; None when the display cannot
    pub hdr: Option<bool>,
    pub primary: bool,
    /// "DisplayPort"
    pub link: Option<String>,
}

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Disk {
    pub number: u32,
    pub model: String,
    /// "NVMe"
    pub bus: Option<String>,
    pub ssd: Option<bool>,
    pub bytes: u64,
    pub firmware: Option<String>,
}

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Volume {
    pub mount: String,
    pub label: String,
    pub fs: String,
    pub total: u64,
    pub free: u64,
    pub removable: bool,
    /// the disk it is on
    pub disk: Option<u32>,
}

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Net {
    /// "Ethernet", also what the live readings call it
    pub name: String,
    pub device: String,
    pub kind: &'static str,
    pub up: bool,
    /// bits per second
    pub speed: Option<u64>,
    pub mac: Option<String>,
    pub ips: Vec<String>,
    pub gateways: Vec<String>,
    pub dns: Vec<String>,
}

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Sound {
    pub name: String,
    pub input: bool,
}

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Info {
    pub os: Os,
    pub board: Board,
    pub cpu: Cpu,
    pub memory: Memory,
    pub gpus: Vec<Gpu>,
    pub displays: Vec<Display>,
    pub disks: Vec<Disk>,
    pub volumes: Vec<Volume>,
    pub nets: Vec<Net>,
    pub sounds: Vec<Sound>,
}

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CoreLive {
    pub pct: f32,
    pub mhz: Option<u32>,
}

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct GpuLive {
    pub id: String,
    pub pct: Option<f32>,
    pub vram: Option<u64>,
    pub shared: Option<u64>,
    /// °C
    pub temp: Option<f32>,
    pub fan_rpm: Option<u32>,
    /// per cent of what it may draw
    pub power: Option<f32>,
}

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DiskLive {
    pub number: u32,
    /// bytes per second
    pub read: f64,
    pub write: f64,
    /// per cent of the time it was working
    pub busy: f32,
    pub temp: Option<f32>,
}

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct NetLive {
    pub name: String,
    pub down: f64,
    pub up: f64,
}

/// All processes of one program together.
#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Proc {
    pub name: String,
    pub count: usize,
    /// per cent of the whole processor
    pub cpu: f32,
    pub mem: u64,
}

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Live {
    pub cpu: f32,
    pub mhz: Option<u32>,
    pub cores: Vec<CoreLive>,
    pub processes: u32,
    pub threads: u32,
    pub handles: u32,
    pub mem_used: u64,
    pub mem_total: u64,
    pub mem_cached: u64,
    pub commit: u64,
    pub commit_limit: u64,
    pub page_used: u64,
    pub page_total: u64,
    pub gpus: Vec<GpuLive>,
    pub disks: Vec<DiskLive>,
    pub nets: Vec<NetLive>,
    /// only when asked for
    pub procs: Vec<Proc>,
    /// seconds since Windows started
    pub uptime: u64,
}

/// Processes of one name taken together; the heaviest in either way.
#[cfg_attr(not(windows), allow(dead_code))]
fn heaviest(all: impl Iterator<Item = (String, f32, u64)>, keep: usize) -> Vec<Proc> {
    let mut by_name = std::collections::HashMap::<String, Proc>::new();
    for (name, cpu, mem) in all {
        let p = by_name.entry(name.clone()).or_insert_with(|| Proc { name, ..Default::default() });
        p.count += 1;
        p.cpu += cpu;
        p.mem += mem;
    }
    let mut list: Vec<Proc> = by_name.into_values().collect();
    list.sort_by(|a, b| b.mem.cmp(&a.mem).then_with(|| a.name.cmp(&b.name)));
    let mut rest = list.split_off(keep.min(list.len()));
    rest.sort_by(|a, b| b.cpu.total_cmp(&a.cpu));
    rest.truncate(keep);
    list.extend(rest.into_iter().filter(|p| p.cpu > 0.0));
    list
}

#[tauri::command]
pub async fn machine_info() -> Result<Info, String> {
    #[cfg(windows)]
    return tauri::async_runtime::spawn_blocking(info::read).await.map_err(|e| e.to_string());
    #[cfg(not(windows))]
    return Err("system information is Windows-only for now".into());
}

#[tauri::command]
pub async fn machine_live(procs: bool) -> Result<Live, String> {
    #[cfg(windows)]
    return tauri::async_runtime::spawn_blocking(move || live::SAMPLER.ask(move |s| s.read(procs)))
        .await
        .map_err(|e| e.to_string())?;
    #[cfg(not(windows))]
    return Err(format!("system information is Windows-only for now ({procs})"));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn programs_are_counted_once_and_the_busy_one_is_kept() {
        let all = [
            ("a.exe", 1.0, 100),
            ("a.exe", 2.0, 100),
            ("b.exe", 0.0, 150),
            ("idle.exe", 0.0, 1),
            ("busy.exe", 50.0, 2),
        ];
        let list = heaviest(all.into_iter().map(|(n, c, m)| (n.to_string(), c, m)), 2);
        assert_eq!(list.iter().map(|p| p.name.as_str()).collect::<Vec<_>>(), ["a.exe", "b.exe", "busy.exe"]);
        assert_eq!((list[0].count, list[0].cpu, list[0].mem), (2, 3.0, 200));
    }

    /// The machine the tests run on.
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn reads_this_machine() {
        let t = std::time::Instant::now();
        let i = info::read();
        println!("{:?}\n{i:#?}", t.elapsed());
        assert!(i.cpu.threads >= i.cpu.cores && i.cpu.cores > 0);
        assert!(i.memory.total > 0 && !i.disks.is_empty() && !i.gpus.is_empty());
        live::SAMPLER.ask(|s| s.read(true)).unwrap();
        for _ in 0..2 {
            std::thread::sleep(std::time::Duration::from_secs(1));
            let t = std::time::Instant::now();
            let l = live::SAMPLER.ask(|s| s.read(true)).unwrap();
            println!("{:?} {:?}", t.elapsed(), Live { procs: Vec::new(), ..l });
        }
    }
}
