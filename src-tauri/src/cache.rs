use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

/// Where a value came from, mirrored to the UI so a tile can say it is stale.
#[derive(Clone, Copy, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    Live,
    Cache,
    Stale,
}

#[derive(Clone)]
struct Entry {
    json: String,
    fetched: Instant,
    ttl: Duration,
}

fn store() -> &'static Mutex<HashMap<String, Entry>> {
    static STORE: OnceLock<Mutex<HashMap<String, Entry>>> = OnceLock::new();
    STORE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn read(key: &str) -> Option<Entry> {
    store().lock().ok()?.get(key).cloned()
}

/// Hard ceiling on how many payloads of one kind are kept, the kind being the
/// part of the key before its colon. Counted per kind so that an evening of
/// songs' lyrics cannot push out the weather, which is what a tile shows when
/// the network is gone.
const MAX_PER_KIND: usize = 32;

fn kind(key: &str) -> &str {
    key.split(':').next().unwrap_or(key)
}

fn write(key: &str, json: String, ttl: Duration) {
    if let Ok(mut map) = store().lock() {
        let alike = map.keys().filter(|k| kind(k) == kind(key)).count();
        if alike >= MAX_PER_KIND && !map.contains_key(key) {
            // drop whatever of its kind was fetched longest ago
            if let Some(oldest) = map
                .iter()
                .filter(|(k, _)| kind(k) == kind(key))
                .min_by_key(|(_, e)| e.fetched)
                .map(|(k, _)| k.clone())
            {
                map.remove(&oldest);
            }
        }
        map.insert(
            key.to_string(),
            Entry {
                json,
                fetched: Instant::now(),
                ttl,
            },
        );
    }
}

pub fn entries() -> usize {
    store().lock().map(|m| m.len()).unwrap_or(0)
}

/// A payload plus where it came from.
#[derive(serde::Serialize)]
pub struct Fetched<T> {
    #[serde(flatten)]
    pub data: T,
    pub source: Source,
    /// seconds since the value was actually fetched from upstream
    pub age: u64,
}

/// Fetch through the cache: a fresh entry wins, then the upstream, then a
/// stale entry if the upstream is unreachable. Only a cold cache can fail.
///
/// The lock is never held across the await — it is taken, cloned out, and
/// dropped before any network work starts.
pub async fn through<T, F, Fut>(key: &str, ttl: Duration, load: F) -> Result<Fetched<T>, String>
where
    T: serde::Serialize + serde::de::DeserializeOwned,
    F: FnOnce() -> Fut,
    Fut: std::future::Future<Output = Result<T, String>>,
{
    let existing = read(key);

    if let Some(e) = &existing {
        if e.fetched.elapsed() < e.ttl {
            if let Ok(data) = serde_json::from_str::<T>(&e.json) {
                return Ok(Fetched {
                    data,
                    source: Source::Cache,
                    age: e.fetched.elapsed().as_secs(),
                });
            }
        }
    }

    match load().await {
        Ok(data) => {
            if let Ok(json) = serde_json::to_string(&data) {
                write(key, json, ttl);
            }
            Ok(Fetched {
                data,
                source: Source::Live,
                age: 0,
            })
        }
        Err(err) => match existing {
            Some(e) => match serde_json::from_str::<T>(&e.json) {
                Ok(data) => Ok(Fetched {
                    data,
                    source: Source::Stale,
                    age: e.fetched.elapsed().as_secs(),
                }),
                Err(_) => Err(err),
            },
            None => Err(err),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_kind_filling_up_leaves_the_others_alone() {
        let ttl = Duration::from_secs(60);
        write("test-weather:home", "1".into(), ttl);
        for i in 0..MAX_PER_KIND * 2 {
            write(&format!("test-lyrics:{i}"), "2".into(), ttl);
        }
        assert!(read("test-weather:home").is_some());
        assert!(read(&format!("test-lyrics:{}", MAX_PER_KIND * 2 - 1)).is_some());
        let kept = (0..MAX_PER_KIND * 2)
            .filter(|i| read(&format!("test-lyrics:{i}")).is_some())
            .count();
        assert_eq!(kept, MAX_PER_KIND);
    }
}
