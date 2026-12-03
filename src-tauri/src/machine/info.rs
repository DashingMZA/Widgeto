//! The half of the page that does not change while you look at it.

use std::collections::HashMap;

use sysinfo::System;
use windows::core::{Interface, HSTRING, PCWSTR};
use windows::Win32::Devices::Display::{
    DisplayConfigGetDeviceInfo, GetDisplayConfigBufferSizes, QueryDisplayConfig,
    DISPLAYCONFIG_DEVICE_INFO_GET_ADVANCED_COLOR_INFO, DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME,
    DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME, DISPLAYCONFIG_DEVICE_INFO_HEADER, DISPLAYCONFIG_DEVICE_INFO_TYPE,
    DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO, DISPLAYCONFIG_MODE_INFO, DISPLAYCONFIG_PATH_INFO,
    DISPLAYCONFIG_SOURCE_DEVICE_NAME, DISPLAYCONFIG_TARGET_DEVICE_NAME, QDC_ONLY_ACTIVE_PATHS,
};
use windows::Win32::Foundation::{CloseHandle, HANDLE, LUID};
use windows::Win32::Graphics::Dxgi::{
    CreateDXGIFactory1, IDXGIDevice, IDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE,
};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, HMONITOR, MONITORINFO, MONITORINFOEXW};
use windows::Win32::Media::Audio::{eCapture, eRender};
use windows::Win32::NetworkManagement::IpHelper::{
    GetAdaptersAddresses, GAA_FLAG_INCLUDE_GATEWAYS, GAA_FLAG_SKIP_ANYCAST, GAA_FLAG_SKIP_MULTICAST,
    IP_ADAPTER_ADDRESSES_LH,
};
use windows::Win32::NetworkManagement::Ndis::IfOperStatusUp;
use windows::Win32::Networking::WinSock::{AF_INET, AF_INET6, SOCKADDR_IN, SOCKADDR_IN6, SOCKET_ADDRESS};
use windows::Win32::Storage::FileSystem::{
    CreateFileW, FILE_FLAGS_AND_ATTRIBUTES, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
};
use windows::Win32::System::Ioctl::{
    DISK_GEOMETRY_EX, IOCTL_DISK_GET_DRIVE_GEOMETRY_EX, IOCTL_STORAGE_GET_DEVICE_NUMBER,
    IOCTL_STORAGE_QUERY_PROPERTY, STORAGE_DEVICE_NUMBER,
};
use windows::Win32::System::Registry::{RegGetValueW, HKEY_LOCAL_MACHINE, REG_VALUE_TYPE, RRF_RT_ANY};
use windows::Win32::System::SystemInformation::{
    FirmwareTypeBios, FirmwareTypeUefi, GetFirmwareType, GetLogicalProcessorInformationEx, GetSystemFirmwareTable,
    RelationAll, RelationCache, RelationProcessorCore, RSMB, SYSTEM_LOGICAL_PROCESSOR_INFORMATION_EX,
};
use windows::Win32::System::Threading::{IsProcessorFeaturePresent, PROCESSOR_FEATURE_ID};
use windows::Win32::System::TpmBaseServices::{Tbsi_GetDeviceInfo, TPM_DEVICE_INFO};
use windows::Win32::System::IO::DeviceIoControl;
use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};

use super::{smbios, Cpu, Disk, Display, Gpu, Info, Memory, Net, Os, Sound, Volume};
use crate::screen;

pub fn read() -> Info {
    let firmware = smbios::parse(&firmware_table());
    let mut sys = System::new();
    sys.refresh_memory();
    sys.refresh_cpu_list(sysinfo::CpuRefreshKind::nothing());
    Info {
        os: os(),
        cpu: cpu(&sys, firmware.socket),
        memory: Memory { total: sys.total_memory(), slots: firmware.slots, sticks: firmware.sticks },
        board: firmware.board,
        gpus: adapters().into_iter().map(|(gpu, _)| gpu).collect(),
        displays: displays(),
        disks: disks(),
        volumes: volumes(),
        nets: networks(),
        sounds: sounds(),
    }
}

fn firmware_table() -> Vec<u8> {
    unsafe {
        let size = GetSystemFirmwareTable(RSMB, 0, None) as usize;
        let mut table = vec![0u8; size];
        let got = GetSystemFirmwareTable(RSMB, 0, Some(&mut table)) as usize;
        table.truncate(got);
        table
    }
}

/* ----------------------------------------------------------------- registry */

fn value(path: &str, name: &str) -> Option<(REG_VALUE_TYPE, Vec<u8>)> {
    let (path, name) = (HSTRING::from(path), HSTRING::from(name));
    let mut kind = REG_VALUE_TYPE::default();
    let mut data = vec![0u8; 1024];
    let mut size = data.len() as u32;
    let r = unsafe {
        RegGetValueW(
            HKEY_LOCAL_MACHINE,
            &path,
            &name,
            RRF_RT_ANY,
            Some(&mut kind),
            Some(data.as_mut_ptr() as _),
            Some(&mut size),
        )
    };
    r.is_ok().then(|| {
        data.truncate(size as usize);
        (kind, data)
    })
}

fn text(path: &str, name: &str) -> Option<String> {
    let (_, data) = value(path, name)?;
    let wide: Vec<u16> = data.chunks_exact(2).map(|b| u16::from_le_bytes([b[0], b[1]])).collect();
    let s = String::from_utf16_lossy(&wide).trim_end_matches('\0').trim().to_owned();
    (!s.is_empty()).then_some(s)
}

fn number(path: &str, name: &str) -> Option<u32> {
    let (_, data) = value(path, name)?;
    Some(u32::from_le_bytes(data.get(..4)?.try_into().ok()?))
}

/* ----------------------------------------------------------------- windows */

fn os() -> Os {
    const HERE: &str = r"SOFTWARE\Microsoft\Windows NT\CurrentVersion";
    let build = text(HERE, "CurrentBuild").unwrap_or_default();
    let mut name = text(HERE, "ProductName").unwrap_or_else(|| "Windows".into());
    // Windows 11 still calls itself 10 there
    if build.parse::<u32>().is_ok_and(|b| b >= 22_000) {
        name = name.replacen("Windows 10", "Windows 11", 1);
    }
    let mut kind = Default::default();
    let firmware = unsafe { GetFirmwareType(&mut kind) }.ok().map(|_| kind);
    Os {
        name,
        version: text(HERE, "DisplayVersion").or_else(|| text(HERE, "ReleaseId")),
        build: match number(HERE, "UBR") {
            Some(ubr) => format!("{build}.{ubr}"),
            None => build,
        },
        arch: System::cpu_arch(),
        installed: number(HERE, "InstallDate").map(u64::from),
        booted: System::boot_time(),
        computer: System::host_name(),
        uefi: match firmware {
            Some(k) if k == FirmwareTypeUefi => Some(true),
            Some(k) if k == FirmwareTypeBios => Some(false),
            _ => None,
        },
        secure_boot: number(r"SYSTEM\CurrentControlSet\Control\SecureBoot\State", "UEFISecureBootEnabled")
            .map(|v| v != 0),
        tpm: tpm(),
    }
}

fn tpm() -> Option<String> {
    let mut t = TPM_DEVICE_INFO::default();
    let r = unsafe { Tbsi_GetDeviceInfo(size_of::<TPM_DEVICE_INFO>() as u32, &mut t as *mut _ as *mut _) };
    match (r, t.tpmVersion) {
        (0, 1) => Some("1.2".into()),
        (0, 2) => Some("2.0".into()),
        _ => None,
    }
}

/* --------------------------------------------------------------- processor */

fn cpu(sys: &System, socket: Option<String>) -> Cpu {
    /// hardware virtualization is on in the firmware
    const PF_VIRT_FIRMWARE_ENABLED: PROCESSOR_FEATURE_ID = PROCESSOR_FEATURE_ID(21);
    let mut out = Cpu { socket, threads: sys.cpus().len(), ..Default::default() };
    if let Some(c) = sys.cpus().first() {
        out.name = c.brand().trim().to_owned();
        out.vendor = c.vendor_id().to_owned();
    }
    out.base_mhz = number(r"HARDWARE\DESCRIPTION\System\CentralProcessor\0", "~MHz");
    out.virtualization = Some(unsafe { IsProcessorFeaturePresent(PF_VIRT_FIRMWARE_ENABLED) }.as_bool());

    let mut size = 0u32;
    unsafe {
        let _ = GetLogicalProcessorInformationEx(RelationAll, None, &mut size);
        // u64 for its alignment
        let mut block = vec![0u64; (size as usize).div_ceil(8)];
        let start = block.as_mut_ptr() as *mut u8;
        if GetLogicalProcessorInformationEx(RelationAll, Some(start as *mut _), &mut size).is_err() {
            return out;
        }
        let mut classes = HashMap::<u8, usize>::new();
        let mut at = 0usize;
        while at + 8 <= size as usize {
            let e = start.add(at) as *const SYSTEM_LOGICAL_PROCESSOR_INFORMATION_EX;
            match (*e).Relationship {
                r if r == RelationProcessorCore => {
                    out.cores += 1;
                    *classes.entry((*e).Anonymous.Processor.EfficiencyClass).or_default() += 1;
                }
                r if r == RelationCache => {
                    let c = &(*e).Anonymous.Cache;
                    let bytes = c.CacheSize as u64;
                    match c.Level {
                        1 => out.l1 += bytes,
                        2 => out.l2 += bytes,
                        3 => out.l3 += bytes,
                        _ => {}
                    }
                }
                _ => {}
            }
            match (*e).Size {
                0 => break,
                n => at += n as usize,
            }
        }
        // the highest class is the fast one
        if let Some(fast) = classes.keys().max().filter(|_| classes.len() > 1).map(|k| classes[k]) {
            out.kinds = Some((fast, out.cores - fast));
        }
    }
    out
}

/* ---------------------------------------------------------------- graphics */

pub fn luid_id(high: u32, low: u32) -> String {
    format!("{high:08x}{low:08x}")
}

/// The graphics cards and their id numbers.
pub fn adapters() -> Vec<(Gpu, (u32, u32))> {
    let mut out: Vec<(Gpu, (u32, u32))> = Vec::new();
    let Ok(factory) = (unsafe { CreateDXGIFactory1::<IDXGIFactory1>() }) else { return out };
    for i in 0.. {
        let Ok(a) = (unsafe { factory.EnumAdapters1(i) }) else { break };
        let Ok(d) = (unsafe { a.GetDesc1() }) else { continue };
        if d.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 != 0 {
            continue;
        }
        let luid = (d.AdapterLuid.HighPart as u32, d.AdapterLuid.LowPart);
        let driver = unsafe { a.CheckInterfaceSupport(&IDXGIDevice::IID) }.ok().map(|v| {
            let v = v as u64;
            format!("{}.{}.{}.{}", v >> 48, (v >> 32) & 0xffff, (v >> 16) & 0xffff, v & 0xffff)
        });
        let gpu = Gpu {
            id: luid_id(luid.0, luid.1),
            name: wide(&d.Description),
            vendor: match d.VendorId {
                0x10de => "NVIDIA".into(),
                0x1002 | 0x1022 => "AMD".into(),
                0x8086 => "Intel".into(),
                0x5143 | 0x4d4f4351 => "Qualcomm".into(),
                _ => String::new(),
            },
            vram: d.DedicatedVideoMemory as u64,
            shared: d.SharedSystemMemory as u64,
            driver,
        };
        out.push((gpu, luid));
    }
    out
}

fn wide(s: &[u16]) -> String {
    let end = s.iter().position(|&c| c == 0).unwrap_or(s.len());
    String::from_utf16_lossy(&s[..end]).trim().to_owned()
}

fn header<T>(kind: DISPLAYCONFIG_DEVICE_INFO_TYPE, adapter: LUID, id: u32) -> DISPLAYCONFIG_DEVICE_INFO_HEADER {
    DISPLAYCONFIG_DEVICE_INFO_HEADER { r#type: kind, size: size_of::<T>() as u32, adapterId: adapter, id }
}

/// The scale and whether it is the main one, by the name GDI gives a display.
fn monitors() -> HashMap<String, (u32, bool)> {
    let mut out = HashMap::new();
    for m in screen::monitors() {
        let screen::Kind::Screen(handle) = m.kind else { continue };
        let handle = HMONITOR(handle as *mut _);
        let mut i = MONITORINFOEXW::default();
        i.monitorInfo.cbSize = size_of::<MONITORINFOEXW>() as u32;
        let (mut x, mut y) = (96u32, 96u32);
        unsafe {
            let _ = GetDpiForMonitor(handle, MDT_EFFECTIVE_DPI, &mut x, &mut y);
            if GetMonitorInfoW(handle, &mut i as *mut _ as *mut MONITORINFO).as_bool() {
                out.insert(wide(&i.szDevice), (x * 100 / 96, i.monitorInfo.dwFlags & 1 != 0));
            }
        }
    }
    out
}

fn displays() -> Vec<Display> {
    let mut out = Vec::new();
    let monitors = monitors();
    unsafe {
        let (mut paths, mut modes) = (0u32, 0u32);
        if GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, &mut paths, &mut modes).is_err() {
            return out;
        }
        let mut path = vec![DISPLAYCONFIG_PATH_INFO::default(); paths as usize];
        let mut mode = vec![DISPLAYCONFIG_MODE_INFO::default(); modes as usize];
        let r = QueryDisplayConfig(
            QDC_ONLY_ACTIVE_PATHS,
            &mut paths,
            path.as_mut_ptr(),
            &mut modes,
            mode.as_mut_ptr(),
            None,
        );
        if r.is_err() {
            return out;
        }
        for p in &path[..paths as usize] {
            let (source, target) = (&p.sourceInfo, &p.targetInfo);
            let mut name = DISPLAYCONFIG_TARGET_DEVICE_NAME {
                header: header::<DISPLAYCONFIG_TARGET_DEVICE_NAME>(
                    DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME,
                    target.adapterId,
                    target.id,
                ),
                ..Default::default()
            };
            let named = DisplayConfigGetDeviceInfo(&mut name.header) == 0;
            let mut gdi = DISPLAYCONFIG_SOURCE_DEVICE_NAME {
                header: header::<DISPLAYCONFIG_SOURCE_DEVICE_NAME>(
                    DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME,
                    source.adapterId,
                    source.id,
                ),
                ..Default::default()
            };
            DisplayConfigGetDeviceInfo(&mut gdi.header);
            let mut colour = DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO {
                header: header::<DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO>(
                    DISPLAYCONFIG_DEVICE_INFO_GET_ADVANCED_COLOR_INFO,
                    target.adapterId,
                    target.id,
                ),
                ..Default::default()
            };
            let coloured = DisplayConfigGetDeviceInfo(&mut colour.header) == 0;
            let flags = colour.Anonymous.value;
            let size = mode
                .get(source.Anonymous.modeInfoIdx as usize)
                .map(|m| (m.Anonymous.sourceMode.width, m.Anonymous.sourceMode.height))
                .unwrap_or_default();
            let hz = target.refreshRate;
            let device = wide(&gdi.viewGdiDeviceName);
            let (scale, primary) = monitors.get(&device).copied().unwrap_or((100, false));
            out.push(Display {
                name: if named { wide(&name.monitorFriendlyDeviceName) } else { String::new() },
                w: size.0,
                h: size.1,
                hz: if hz.Denominator == 0 { 0.0 } else { hz.Numerator as f64 / hz.Denominator as f64 },
                scale,
                bits: (coloured && colour.bitsPerColorChannel > 0).then_some(colour.bitsPerColorChannel),
                // supported, then enabled
                hdr: (coloured && flags & 1 != 0).then_some(flags & 2 != 0),
                primary,
                link: link(target.outputTechnology.0),
            });
        }
    }
    out.sort_by_key(|d| !d.primary);
    out
}

fn link(technology: i32) -> Option<String> {
    Some(
        match technology {
            0 => "VGA",
            4 => "DVI",
            5 => "HDMI",
            6 | 11 | 13 | -2147483648 => "Built-in",
            10 => "DisplayPort",
            12 => "UDI",
            15 => "Miracast",
            18 => "USB",
            _ => return None,
        }
        .into(),
    )
}

/* ------------------------------------------------------------------ storage */

/// A handle for asking about a device, which needs no right to read it.
struct Device(HANDLE);

impl Device {
    fn open(path: &str) -> Option<Self> {
        let path = HSTRING::from(path);
        unsafe {
            CreateFileW(
                PCWSTR(path.as_ptr()),
                0,
                FILE_SHARE_READ | FILE_SHARE_WRITE,
                None,
                OPEN_EXISTING,
                FILE_FLAGS_AND_ATTRIBUTES(0),
                None,
            )
        }
        .ok()
        .map(Self)
    }

    /// The answer's bytes.
    fn ask(&self, code: u32, question: &[u8]) -> Option<Vec<u8>> {
        // u64 for its alignment
        let mut room = [0u64; 256];
        let mut got = 0u32;
        unsafe {
            DeviceIoControl(
                self.0,
                code,
                (!question.is_empty()).then_some(question.as_ptr() as _),
                question.len() as u32,
                Some(room.as_mut_ptr() as _),
                size_of_val(&room) as u32,
                Some(&mut got),
                None,
            )
            .ok()?;
            let bytes = std::slice::from_raw_parts(room.as_ptr() as *const u8, size_of_val(&room));
            Some(bytes[..got as usize].to_vec())
        }
    }

    /// A STORAGE_PROPERTY_QUERY: which property, and the standard kind of ask.
    fn property(&self, id: u32) -> Option<Vec<u8>> {
        let mut q = [0u8; 12];
        q[..4].copy_from_slice(&id.to_le_bytes());
        self.ask(IOCTL_STORAGE_QUERY_PROPERTY, &q)
    }
}

impl Drop for Device {
    fn drop(&mut self) {
        unsafe {
            let _ = CloseHandle(self.0);
        }
    }
}

const DEVICE_PROPERTY: u32 = 0;
const SEEK_PENALTY_PROPERTY: u32 = 7;
const TEMPERATURE_PROPERTY: u32 = 52;

fn u32_at(b: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(b.get(at..at + 4)?.try_into().ok()?))
}

/// A string at the offset stored at `at`.
fn string_at(b: &[u8], at: usize) -> Option<String> {
    let from = u32_at(b, at).filter(|&o| o > 0)? as usize;
    let rest = b.get(from..)?;
    let end = rest.iter().position(|&c| c == 0).unwrap_or(rest.len());
    let s = String::from_utf8_lossy(&rest[..end]).trim().to_owned();
    (!s.is_empty()).then_some(s)
}

fn bus(code: u32) -> Option<&'static str> {
    Some(match code {
        1 => "SCSI",
        3 => "ATA",
        7 => "USB",
        8 => "RAID",
        10 => "SAS",
        11 => "SATA",
        12 => "SD",
        13 => "MMC",
        14 => "Virtual",
        15 => "Virtual",
        16 => "Storage Spaces",
        17 => "NVMe",
        19 => "UFS",
        _ => return None,
    })
}

fn disks() -> Vec<Disk> {
    let mut out = Vec::new();
    // numbers have gaps where a drive was taken out
    for number in 0..32u32 {
        let Some(d) = Device::open(&format!(r"\\.\PhysicalDrive{number}")) else { continue };
        let Some(about) = d.property(DEVICE_PROPERTY) else { continue };
        let maker = string_at(&about, 12);
        let model = string_at(&about, 16).unwrap_or_default();
        out.push(Disk {
            number,
            model: match maker {
                // some put the maker in the model as well
                Some(m) if !model.starts_with(&m) && m != "NVMe" => format!("{m} {model}").trim().into(),
                _ => model,
            },
            bus: u32_at(&about, 28).and_then(bus).map(str::to_owned),
            ssd: d.property(SEEK_PENALTY_PROPERTY).and_then(|p| p.get(8).map(|&seeks| seeks == 0)),
            bytes: d
                .ask(IOCTL_DISK_GET_DRIVE_GEOMETRY_EX, &[])
                .filter(|g| g.len() >= size_of::<DISK_GEOMETRY_EX>() - 8)
                .and_then(|g| Some(i64::from_le_bytes(g.get(24..32)?.try_into().ok()?)))
                .unwrap_or(0) as u64,
            firmware: string_at(&about, 20),
        });
    }
    out
}

/// °C, from drives that say.
pub fn disk_temperature(number: u32) -> Option<f32> {
    let d = Device::open(&format!(r"\\.\PhysicalDrive{number}"))?;
    let t = d.property(TEMPERATURE_PROPERTY)?;
    // a head of 24 bytes with the count at 12, then 16 for each sensor with
    // its reading at 2
    let count = u16::from_le_bytes(t.get(12..14)?.try_into().ok()?);
    if count == 0 {
        return None;
    }
    let c = i16::from_le_bytes(t.get(26..28)?.try_into().ok()?);
    (c > 0 && c < 120).then_some(c as f32)
}

fn volumes() -> Vec<Volume> {
    let disks = sysinfo::Disks::new_with_refreshed_list();
    let mut out: Vec<Volume> = disks
        .iter()
        .map(|d| {
            let mount = d.mount_point().to_string_lossy().into_owned();
            let letter = mount.trim_end_matches('\\');
            // only a drive with a letter has a name to open it by
            let disk = (letter.len() == 2)
                .then(|| Device::open(&format!(r"\\.\{letter}")))
                .flatten()
                .and_then(|v| v.ask(IOCTL_STORAGE_GET_DEVICE_NUMBER, &[]))
                .filter(|n| n.len() >= size_of::<STORAGE_DEVICE_NUMBER>())
                .and_then(|n| u32_at(&n, 4));
            Volume {
                label: d.name().to_string_lossy().into_owned(),
                fs: d.file_system().to_string_lossy().into_owned(),
                total: d.total_space(),
                free: d.available_space(),
                removable: d.is_removable(),
                disk,
                mount,
            }
        })
        .collect();
    out.sort_by(|a, b| a.mount.cmp(&b.mount));
    out
}

/* ------------------------------------------------------------------ network */

fn address(a: &SOCKET_ADDRESS) -> Option<String> {
    unsafe {
        let s = a.lpSockaddr;
        if s.is_null() {
            return None;
        }
        match (*s).sa_family {
            AF_INET => {
                let v4 = &*(s as *const SOCKADDR_IN);
                Some(std::net::Ipv4Addr::from(u32::from_be(v4.sin_addr.S_un.S_addr)).to_string())
            }
            AF_INET6 => {
                let v6 = &*(s as *const SOCKADDR_IN6);
                Some(std::net::Ipv6Addr::from(v6.sin6_addr.u.Byte).to_string())
            }
            _ => None,
        }
    }
}

fn networks() -> Vec<Net> {
    let flags = GAA_FLAG_INCLUDE_GATEWAYS | GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST;
    let mut out = Vec::new();
    unsafe {
        let mut size = 16 * 1024u32;
        let mut block;
        loop {
            block = vec![0u64; (size as usize).div_ceil(8)];
            match GetAdaptersAddresses(0, flags, None, Some(block.as_mut_ptr() as _), &mut size) {
                0 => break,
                // too small, and now it says how much
                111 => continue,
                _ => return out,
            }
        }
        let mut next = block.as_ptr() as *const IP_ADAPTER_ADDRESSES_LH;
        while let Some(a) = next.as_ref() {
            next = a.Next;
            let kind = match a.IfType {
                6 => "ethernet",
                71 => "wifi",
                243 | 244 => "cellular",
                // loopback and tunnels are nobody's adapter
                24 | 131 => continue,
                _ => "other",
            };
            let mut net = Net {
                name: a.FriendlyName.to_string().unwrap_or_default(),
                device: a.Description.to_string().unwrap_or_default(),
                kind,
                up: a.OperStatus == IfOperStatusUp,
                speed: (a.TransmitLinkSpeed > 0 && a.TransmitLinkSpeed != u64::MAX).then_some(a.TransmitLinkSpeed),
                ..Default::default()
            };
            let len = (a.PhysicalAddressLength as usize).min(8);
            if len > 0 {
                let mac: Vec<String> = a.PhysicalAddress[..len].iter().map(|b| format!("{b:02X}")).collect();
                net.mac = Some(mac.join("-"));
            }
            let mut u = a.FirstUnicastAddress;
            while let Some(x) = u.as_ref() {
                net.ips.extend(address(&x.Address));
                u = x.Next;
            }
            let mut g = a.FirstGatewayAddress;
            while let Some(x) = g.as_ref() {
                net.gateways.extend(address(&x.Address));
                g = x.Next;
            }
            let mut d = a.FirstDnsServerAddress;
            while let Some(x) = d.as_ref() {
                net.dns.extend(address(&x.Address));
                d = x.Next;
            }
            out.push(net);
        }
    }
    out.sort_by_key(|n| (!n.up, n.gateways.is_empty()));
    out
}

/* -------------------------------------------------------------------- sound */

fn sounds() -> Vec<Sound> {
    use crate::audio::native::{devices, name_of};
    let mut out = Vec::new();
    for (flow, input) in [(eRender, false), (eCapture, true)] {
        for (_, d) in devices(flow).unwrap_or_default() {
            out.push(Sound { name: name_of(&d), input });
        }
    }
    out
}
