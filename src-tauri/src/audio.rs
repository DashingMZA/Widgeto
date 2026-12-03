//! The system's master volume, for the island's volume slider, scroll-to-
//! adjust and the volume pop-out, and the microphone's mute. Windows Core
//! Audio: the volume is the default output's, the mute is every microphone's.

use serde::Serialize;

#[derive(Serialize, Clone, Copy, PartialEq, Default, Debug)]
pub struct Volume {
    /// 0.0 – 1.0
    pub level: f32,
    pub muted: bool,
}

/// Whether the microphones are muted.
#[derive(Serialize, Clone, Copy, PartialEq, Default, Debug)]
pub struct Mic {
    /// there is at least one
    pub present: bool,
    /// every one of them is
    pub muted: bool,
}

#[cfg(windows)]
pub mod native {
    use super::{Mic, Volume};
    use std::sync::Mutex;
    use windows::Win32::Foundation::PROPERTYKEY;
    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
    use windows::Win32::Media::Audio::{
        eCapture, eConsole, eRender, EDataFlow, IMMDevice, IMMDeviceEnumerator, MMDeviceEnumerator,
        DEVICE_STATE_ACTIVE,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED, STGM_READ,
    };

    pub fn id_of(d: &IMMDevice) -> String {
        unsafe {
            let Ok(raw) = d.GetId() else { return String::new() };
            let id = raw.to_string().unwrap_or_default();
            CoTaskMemFree(Some(raw.0 as *const _));
            id
        }
    }

    /// The name Windows shows for a device, "Headphones (USB Audio)".
    pub fn name_of(d: &IMMDevice) -> String {
        const FRIENDLY_NAME: PROPERTYKEY = PROPERTYKEY {
            fmtid: windows::core::GUID::from_u128(0xa45c254e_df1c_4efd_8020_67d146a850e0),
            pid: 14,
        };
        unsafe { d.OpenPropertyStore(STGM_READ).and_then(|s| s.GetValue(&FRIENDLY_NAME)) }
            .map(|v| v.to_string())
            .unwrap_or_default()
    }

    /// Everything plugged in, by id.
    pub fn devices(flow: EDataFlow) -> windows::core::Result<Vec<(String, IMMDevice)>> {
        unsafe {
            // harmless if this thread is already in the MTA
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let all = devices.EnumAudioEndpoints(flow, DEVICE_STATE_ACTIVE)?;
            (0..all.GetCount()?).map(|i| all.Item(i).map(|d| (id_of(&d), d))).collect()
        }
    }

    /// The microphones by id and name, and the default one's id.
    pub fn mic_names() -> windows::core::Result<(Vec<(String, String)>, Option<String>)> {
        let list = devices(eCapture)?.into_iter().map(|(id, d)| (id, name_of(&d))).collect();
        let default = unsafe {
            let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            devices.GetDefaultAudioEndpoint(eCapture, eConsole).ok().map(|d| id_of(&d))
        };
        Ok((list, default))
    }

    /// The default output's volume control. Looked up fresh, because the
    /// default device changes when headphones are plugged in.
    pub fn endpoint() -> windows::core::Result<IAudioEndpointVolume> {
        unsafe {
            // harmless if this thread is already in the MTA
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let device = devices.GetDefaultAudioEndpoint(eRender, eConsole)?;
            device.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None)
        }
    }

    pub fn read(ep: &IAudioEndpointVolume) -> windows::core::Result<Volume> {
        unsafe {
            Ok(Volume {
                level: ep.GetMasterVolumeLevelScalar()?,
                muted: ep.GetMute()?.as_bool(),
            })
        }
    }

    pub fn set_level(level: f32) -> windows::core::Result<Volume> {
        let ep = endpoint()?;
        unsafe {
            // turning it up from silence should be audible
            if level > 0.0 {
                ep.SetMute(false, std::ptr::null())?;
            }
            ep.SetMasterVolumeLevelScalar(level.clamp(0.0, 1.0), std::ptr::null())?;
        }
        read(&ep)
    }

    pub fn set_muted(muted: bool) -> windows::core::Result<Volume> {
        let ep = endpoint()?;
        unsafe { ep.SetMute(muted, std::ptr::null())? };
        read(&ep)
    }

    /* -------------------------------------------------------- microphones */

    /// The microphones we muted, by id, while our mute is on. Only these are
    /// turned back on: one the user keeps muted in Windows stays that way.
    static MUTED: Mutex<Option<Vec<String>>> = Mutex::new(None);

    pub type Mics = Vec<(String, IAudioEndpointVolume)>;

    /// Every microphone that is plugged in. An app can be using any of them,
    /// so muting only the default one would not be a mute at all.
    pub fn mics() -> windows::core::Result<Mics> {
        // one that refuses must not keep the rest from being muted
        let open = |d: IMMDevice| unsafe { d.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) }.ok();
        Ok(devices(eCapture)?.into_iter().filter_map(|(id, d)| open(d).map(|v| (id, v))).collect())
    }

    fn is_muted(v: &IAudioEndpointVolume) -> bool {
        unsafe { v.GetMute() }.is_ok_and(|m| m.as_bool())
    }

    pub fn mic_state(mics: &[(String, IAudioEndpointVolume)]) -> Mic {
        Mic { present: !mics.is_empty(), muted: !mics.is_empty() && mics.iter().all(|(_, v)| is_muted(v)) }
    }

    pub fn mute_mics(on: bool) -> windows::core::Result<Mic> {
        let mics = mics()?;
        let mut ours = MUTED.lock().unwrap_or_else(|e| e.into_inner());
        let mut failed = None;
        let mut set = |v: &IAudioEndpointVolume, on: bool| match unsafe { v.SetMute(on, std::ptr::null()) } {
            Ok(()) => true,
            Err(e) => {
                failed = Some(e);
                false
            }
        };
        if on {
            let list = ours.get_or_insert_default();
            for (id, v) in &mics {
                if !is_muted(v) && set(v, true) && !list.contains(id) {
                    list.push(id.clone());
                }
            }
        } else {
            // muted from somewhere else, or before a restart: all of them are
            let list = ours.take().filter(|l| mics.iter().any(|(id, _)| l.contains(id)));
            for (id, v) in &mics {
                if list.as_ref().is_none_or(|l| l.contains(id)) {
                    set(v, false);
                }
            }
        }
        let now = mic_state(&mics);
        match failed {
            Some(e) if now.muted != on => Err(e),
            _ => Ok(now),
        }
    }

    /// The microphones just listed, compared with the ones known before: while
    /// our mute is on, one that has been plugged in since is muted too.
    pub fn mute_newcomers(known: &[(String, IAudioEndpointVolume)], now: &[(String, IAudioEndpointVolume)]) {
        let mut ours = MUTED.lock().unwrap_or_else(|e| e.into_inner());
        let Some(list) = ours.as_mut() else { return };
        // turned back on somewhere else: ours no longer holds. Only the ones
        // still plugged in can tell; one just pulled out reads as not muted.
        let staying: Vec<_> = now.iter().filter(|(id, _)| known.iter().any(|(k, _)| k == id)).cloned().collect();
        if !staying.is_empty() && !mic_state(&staying).muted {
            *ours = None;
            return;
        }
        for (id, v) in now {
            let new = known.iter().all(|(k, _)| k != id);
            if new && !is_muted(v) && unsafe { v.SetMute(true, std::ptr::null()) }.is_ok() {
                list.push(id.clone());
            }
        }
    }
}

async fn off_main<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn volume_get() -> Result<Volume, String> {
    #[cfg(windows)]
    return off_main(|| native::endpoint().and_then(|ep| native::read(&ep)).map_err(|e| e.to_string())).await;
    #[cfg(not(windows))]
    return Err("volume control is Windows-only for now".into());
}

#[tauri::command]
pub async fn volume_set(level: f32) -> Result<Volume, String> {
    #[cfg(windows)]
    return off_main(move || native::set_level(level).map_err(|e| e.to_string())).await;
    #[cfg(not(windows))]
    return Err(format!("volume control is Windows-only for now ({level})"));
}

#[tauri::command]
pub async fn volume_mute(muted: bool) -> Result<Volume, String> {
    #[cfg(windows)]
    return off_main(move || native::set_muted(muted).map_err(|e| e.to_string())).await;
    #[cfg(not(windows))]
    return Err(format!("volume control is Windows-only for now ({muted})"));
}

#[tauri::command]
pub async fn mic_state() -> Result<Mic, String> {
    #[cfg(windows)]
    return off_main(|| native::mics().map(|m| native::mic_state(&m)).map_err(|e| e.to_string())).await;
    #[cfg(not(windows))]
    return Err("microphone control is Windows-only for now".into());
}

/// Mute every microphone, or turn them back on; None flips it.
#[tauri::command]
pub async fn mic_mute(app: tauri::AppHandle, on: Option<bool>) -> Result<Mic, String> {
    #[cfg(windows)]
    {
        let now = off_main(move || {
            let on = match on {
                Some(on) => on,
                None => !native::mics().map(|m| native::mic_state(&m)).map_err(|e| e.to_string())?.muted,
            };
            native::mute_mics(on).map_err(|e| e.to_string())
        })
        .await?;
        // said at once rather than on the watcher's next look
        use tauri::Emitter;
        let _ = app.emit_to("island", "island:mic", now);
        Ok(now)
    }
    #[cfg(not(windows))]
    {
        let _ = (app, on);
        Err("microphone control is Windows-only for now".into())
    }
}

#[derive(Serialize, Clone, Debug)]
pub struct MicName {
    id: String,
    name: String,
    default: bool,
}

/// The microphones a recording can choose from.
#[tauri::command]
pub async fn rec_mics() -> Result<Vec<MicName>, String> {
    #[cfg(windows)]
    return off_main(|| {
        let (list, default) = native::mic_names().map_err(|e| e.to_string())?;
        let named = |(id, name)| MicName { default: default.as_ref() == Some(&id), id, name };
        Ok(list.into_iter().map(named).collect())
    })
    .await;
    #[cfg(not(windows))]
    return Err("microphone control is Windows-only for now".into());
}

#[cfg(all(test, windows))]
mod tests {
    /// Touches the real microphones, and puts them back.
    #[test]
    #[ignore]
    fn mutes_every_microphone_and_gives_back_only_its_own() {
        use super::native::{mic_state, mics, mute_mics};
        let muted = || -> Vec<bool> {
            mics().unwrap().iter().map(|(_, v)| unsafe { v.GetMute() }.unwrap().as_bool()).collect()
        };
        let before = muted();
        assert!(mute_mics(true).unwrap().muted);
        assert!(mic_state(&mics().unwrap()).muted);
        mute_mics(false).unwrap();
        println!("{} microphones", before.len());
        assert_eq!(before, muted());
    }
}
