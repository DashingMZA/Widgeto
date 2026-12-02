//! Lyrics for the track that is playing, from LRCLIB (https://lrclib.net): a
//! free, keyless directory that times most songs line by line.
//!
//! What a player calls a track is rarely what the directory calls it. Browsers
//! in particular report a video's title and a channel's name, so the names are
//! tidied first and a handful of likely spellings tried in turn. A result is
//! only trusted as far as its length agrees with the track's: lyrics timed to
//! another edit would run ahead or behind, so those are shown without timing
//! or not at all.

use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::cache::{through, Fetched};
use crate::data::{client, urlencoding};

const API: &str = "https://lrclib.net/api";

/// How far a timed result's length may be from the track's, in seconds.
const SYNC_TOLERANCE: f64 = 3.0;
/// The same for lyrics shown without timing.
const PLAIN_TOLERANCE: f64 = 8.0;
/// A silence shorter than this is a breath, not an instrumental break.
const BREAK: f64 = 4.0;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Line {
    /// seconds into the track; `None` when the lyrics are not timed
    t: Option<f64>,
    /// empty for an instrumental break
    text: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Lyrics {
    synced: bool,
    instrumental: bool,
    lines: Vec<Line>,
}

#[derive(Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
struct Hit {
    #[serde(default)]
    track_name: Option<String>,
    #[serde(default)]
    artist_name: Option<String>,
    #[serde(default)]
    duration: Option<f64>,
    #[serde(default)]
    instrumental: Option<bool>,
    #[serde(default)]
    plain_lyrics: Option<String>,
    #[serde(default)]
    synced_lyrics: Option<String>,
}

/* ------------------------------------------------------------------- names */

/// Words that mark a bracketed note as being about the upload, not the song.
const NOISE: [&str; 17] = [
    "official", "video", "audio", "lyric", "lyrics", "visualizer", "visualiser", "remaster",
    "remastered", "hd", "hq", "4k", "mv", "feat", "ft", "explicit", "clip",
];

/// Spotify-style suffixes that name the same recording.
const SUFFIXES: [&str; 6] =
    ["remaster", "mono", "stereo", "album version", "single version", "original mix"];

/// `Song (Official Video) [4K]` -> `Song`; `Song - Remastered 2011` -> `Song`.
fn clean_title(title: &str) -> String {
    let mut out = String::new();
    let mut rest = title;
    while let Some(open) = rest.find(['(', '[']) {
        let close = if rest[open..].starts_with('(') { ')' } else { ']' };
        let Some(end) = rest[open..].find(close).map(|i| open + i) else {
            break;
        };
        let inner = rest[open + 1..end].to_lowercase();
        out.push_str(&rest[..open]);
        if !inner.split(|c: char| !c.is_alphanumeric()).any(|w| NOISE.contains(&w)) {
            out.push_str(&rest[open..=end]);
        }
        rest = &rest[end + 1..];
    }
    out.push_str(rest);

    if let Some((head, tail)) = out.rsplit_once(" - ") {
        let tail = tail.to_lowercase();
        if SUFFIXES.iter().any(|s| tail.contains(s)) {
            out = head.to_string();
        }
    }
    let tidy = out.split_whitespace().collect::<Vec<_>>().join(" ");
    if tidy.is_empty() {
        title.trim().to_string()
    } else {
        tidy
    }
}

/// `The Weeknd - Topic` and `TheWeekndVEVO` are channels, not artists.
fn clean_artist(artist: &str) -> String {
    let a = artist.trim();
    let a = a.strip_suffix(" - Topic").unwrap_or(a);
    a.strip_suffix("VEVO").unwrap_or(a).trim().to_string()
}

/// The (title, artist) spellings worth asking for, likeliest first.
fn spellings(title: &str, artist: &str) -> Vec<(String, String)> {
    let title = clean_title(title);
    let artist = clean_artist(artist);
    let mut out = vec![(title.clone(), artist.clone())];
    // videos are usually titled "Artist - Song"
    if let Some((left, right)) = title.split_once(" - ") {
        out.push((right.trim().to_string(), left.trim().to_string()));
    }
    // "A, B & C" is filed under A as often as under all three
    if let Some(i) = artist.find([',', '،', ';', '&']) {
        out.push((title, artist[..i].trim().to_string()));
    }
    out.retain(|(t, a)| !t.is_empty() && !a.is_empty());
    out
}

/// Letters and digits only, so punctuation and case never decide a match.
fn norm(s: &str) -> String {
    s.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect()
}

fn alike(a: &str, b: &str) -> bool {
    let (a, b) = (norm(a), norm(b));
    if a.is_empty() || b.is_empty() {
        return false;
    }
    let shorter = a.chars().count().min(b.chars().count());
    a == b || (shorter >= 3 && (a.contains(&b) || b.contains(&a)))
}

/* ----------------------------------------------------------------- parsing */

/// `01:02.34` -> 62.34
fn stamp(s: &str) -> Option<f64> {
    let (m, s) = s.split_once(':')?;
    let m: f64 = m.trim().parse::<u32>().ok()?.into();
    // some files write hundredths after a second colon
    let s: f64 = s.trim().replace(':', ".").parse().ok()?;
    (s.is_finite() && s >= 0.0).then_some(m * 60.0 + s)
}

/// Drop the `<01:02.34>` word stamps of the enhanced format.
fn strip_word_stamps(s: &str) -> String {
    let mut out = String::new();
    let mut rest = s;
    while let Some(open) = rest.find('<') {
        let Some(end) = rest[open..].find('>').map(|i| open + i) else {
            break;
        };
        out.push_str(&rest[..open]);
        if stamp(&rest[open + 1..end]).is_none() {
            out.push_str(&rest[open..=end]);
        }
        rest = &rest[end + 1..];
    }
    out.push_str(rest);
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// A line that only holds notes is a break too.
fn words(s: &str) -> String {
    let s = strip_word_stamps(s);
    if s.chars().all(|c| "♪♫♩♬. ".contains(c)) {
        String::new()
    } else {
        s
    }
}

/// LRC text as timed lines, in order. Empty lines are kept only where nothing
/// is sung for a while, and a long intro gets one of its own.
fn parse_lrc(lrc: &str) -> Vec<Line> {
    let mut offset = 0.0;
    let mut timed: Vec<(f64, String)> = Vec::new();
    for raw in lrc.lines() {
        let mut rest = raw.trim();
        let mut at = Vec::new();
        while rest.starts_with('[') {
            let Some(end) = rest.find(']') else { break };
            let tag = &rest[1..end];
            if let Some(t) = stamp(tag) {
                at.push(t);
            } else if let Some(ms) = tag.strip_prefix("offset:") {
                // positive means the words come sooner
                offset = ms.trim().parse::<f64>().unwrap_or(0.0) / 1000.0;
            } else {
                // a bracket that is part of the words, or a tag we do not use
                break;
            }
            rest = rest[end + 1..].trim_start();
        }
        let text = words(rest);
        timed.extend(at.into_iter().map(|t| (t, text.clone())));
    }
    timed.sort_by(|a, b| a.0.total_cmp(&b.0));
    for l in &mut timed {
        l.0 = (l.0 - offset).max(0.0);
    }

    let mut out: Vec<Line> = Vec::new();
    for (i, (t, text)) in timed.iter().enumerate() {
        if text.is_empty() {
            let next = timed[i + 1..].iter().find(|l| !l.1.is_empty());
            let short = next.is_some_and(|n| n.0 - t < BREAK);
            let after_break = out.last().map_or(true, |l| l.text.is_empty());
            if short || after_break {
                continue;
            }
        }
        out.push(Line { t: Some(*t), text: text.clone() });
    }
    if out.is_empty() {
        return out;
    }
    if out[0].t.is_some_and(|t| t >= BREAK) {
        out.insert(0, Line { t: Some(0.0), text: String::new() });
    }
    out
}

fn parse_plain(text: &str) -> Vec<Line> {
    let lines: Vec<Line> = text
        .trim()
        .lines()
        .map(|l| Line { t: None, text: l.trim().to_string() })
        .collect();
    if lines.iter().all(|l| l.text.is_empty()) {
        Vec::new()
    } else {
        lines
    }
}

/// What a result is worth for a track `dur` seconds long.
fn read(hit: &Hit, dur: f64) -> Option<Lyrics> {
    let off = hit.duration.map_or(f64::INFINITY, |d| (d - dur).abs());
    if hit.instrumental == Some(true) && off <= PLAIN_TOLERANCE {
        return Some(Lyrics { instrumental: true, ..Default::default() });
    }
    if off <= SYNC_TOLERANCE {
        let lines = hit.synced_lyrics.as_deref().map(parse_lrc).unwrap_or_default();
        if !lines.is_empty() {
            return Some(Lyrics { synced: true, instrumental: false, lines });
        }
    }
    if off <= PLAIN_TOLERANCE {
        let lines = hit.plain_lyrics.as_deref().map(parse_plain).unwrap_or_default();
        if !lines.is_empty() {
            return Some(Lyrics { synced: false, instrumental: false, lines });
        }
    }
    None
}

/// The best of a search: timed before untimed, then the closest length.
fn choose(hits: &[Hit], title: &str, artist: &str, dur: f64) -> Option<Lyrics> {
    let off = |h: &Hit| h.duration.map_or(f64::INFINITY, |d| (d - dur).abs());
    let mut fit: Vec<&Hit> = hits
        .iter()
        .filter(|h| h.track_name.as_deref().is_some_and(|n| alike(n, title)))
        .filter(|h| h.artist_name.as_deref().is_some_and(|n| alike(n, artist)))
        .collect();
    fit.sort_by(|a, b| off(a).total_cmp(&off(b)));
    let read: Vec<Lyrics> = fit.into_iter().filter_map(|h| read(h, dur)).collect();
    read.iter()
        .find(|l| l.synced)
        .or_else(|| read.iter().find(|l| !l.lines.is_empty()))
        .or_else(|| read.first())
        .cloned()
}

/* ------------------------------------------------------------------ lookup */

/// `None` when the directory has no such thing, which is an answer; `Err`
/// only when it could not be asked.
async fn ask<T: serde::de::DeserializeOwned>(path: &str) -> Result<Option<T>, String> {
    let res = client()
        .get(format!("{API}{path}"))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if res.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(None);
    }
    if !res.status().is_success() {
        return Err(format!("upstream returned {}", res.status()));
    }
    res.json::<T>().await.map(Some).map_err(|e| e.to_string())
}

async fn look_up(title: &str, artist: &str, dur: f64) -> Result<Lyrics, String> {
    let mut spare: Option<Lyrics> = None;
    for (t, a) in spellings(title, artist) {
        let names = format!("track_name={}&artist_name={}", urlencoding(&t), urlencoding(&a));
        let hit = ask::<Hit>(&format!("/get?{names}&duration={}", dur.round() as u64)).await?;
        let mut found = hit.as_ref().and_then(|h| read(h, dur));
        if !found.as_ref().is_some_and(|l| l.synced || l.instrumental) {
            let hits = ask::<Vec<Hit>>(&format!("/search?{names}")).await?.unwrap_or_default();
            // a timed result beats the untimed one already in hand
            found = match choose(&hits, &t, &a, dur) {
                Some(l) if l.synced || found.is_none() => Some(l),
                _ => found,
            };
        }
        match found {
            Some(l) if l.synced || l.instrumental => return Ok(l),
            Some(l) => {
                spare.get_or_insert(l);
            }
            None => {}
        }
    }
    Ok(spare.unwrap_or_default())
}

/// Lyrics for a track. No lines at all means there are none to show.
#[tauri::command]
pub async fn lyrics(
    title: String,
    artist: String,
    duration_sec: f64,
) -> Result<Fetched<Lyrics>, String> {
    let (title, artist) = (title.trim().to_string(), artist.trim().to_string());
    if title.is_empty() || artist.is_empty() || !duration_sec.is_finite() || duration_sec <= 0.0 {
        return Err("not enough to look a song up by".into());
    }
    let key = format!(
        "lyrics:{}\u{1f}{}\u{1f}{}",
        title.to_lowercase(),
        artist.to_lowercase(),
        duration_sec.round() as u64
    );
    through(&key, Duration::from_secs(6 * 60 * 60), || look_up(&title, &artist, duration_sec)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn line(t: f64, text: &str) -> Line {
        Line { t: Some(t), text: text.into() }
    }

    fn hit(title: &str, dur: f64, synced: Option<&str>, plain: Option<&str>) -> Hit {
        Hit {
            track_name: Some(title.into()),
            artist_name: Some("Someone".into()),
            duration: Some(dur),
            instrumental: Some(false),
            plain_lyrics: plain.map(Into::into),
            synced_lyrics: synced.map(Into::into),
        }
    }

    #[test]
    fn lrc_is_read_in_order() {
        let got = parse_lrc("[ar:Someone]\n[00:03.50]two\n[00:01.00][00:09.25]one\n");
        assert_eq!(got, vec![line(1.0, "one"), line(3.5, "two"), line(9.25, "one")]);
    }

    #[test]
    fn offsets_and_word_stamps_are_applied() {
        let got = parse_lrc("[offset:500]\n[00:02.00]<00:02.00>hey <00:02.40>you\n");
        assert_eq!(got, vec![line(1.5, "hey you")]);
    }

    #[test]
    fn only_long_silences_are_breaks() {
        let got = parse_lrc(
            "[00:01.00]a\n[00:03.00]\n[00:04.00]b\n[00:06.00]♪\n[00:07.00]\n[00:20.00]c\n[00:25.00]",
        );
        assert_eq!(
            got,
            vec![line(1.0, "a"), line(4.0, "b"), line(6.0, ""), line(20.0, "c"), line(25.0, "")]
        );
    }

    #[test]
    fn a_long_intro_is_a_break() {
        assert_eq!(parse_lrc("[00:12.00]a"), vec![line(0.0, ""), line(12.0, "a")]);
        assert!(parse_lrc("[00:12.00]\n[ti:x]").is_empty());
    }

    #[test]
    fn upload_noise_is_dropped_from_names() {
        assert_eq!(clean_title("Song (Official Video) [4K]"), "Song");
        assert_eq!(clean_title("Song (Part Two)"), "Song (Part Two)");
        assert_eq!(clean_title("Song - Remastered 2011"), "Song");
        assert_eq!(clean_title("(Official Video)"), "(Official Video)");
        assert_eq!(clean_title("آهنگ (Official Audio)"), "آهنگ");
        assert_eq!(clean_artist("The Band - Topic"), "The Band");
        assert_eq!(clean_artist("TheBandVEVO"), "TheBand");
    }

    #[test]
    fn video_titles_are_split() {
        let s = spellings("The Band - Song (Lyrics)", "Some Channel");
        assert!(s.contains(&("Song".into(), "The Band".into())), "{s:?}");
        let s = spellings("Song", "A, B");
        assert!(s.contains(&("Song".into(), "A".into())), "{s:?}");
        let s = spellings("آهنگ", "شاهی،دکی");
        assert!(s.contains(&("آهنگ".into(), "شاهی".into())), "{s:?}");
    }

    #[test]
    fn the_closest_timed_result_wins() {
        let hits = [
            hit("Song", 263.0, Some("[00:01.00]video"), None),
            hit("Song", 202.0, Some("[00:01.00]near"), None),
            hit("Song", 200.0, None, Some("plain")),
            hit("Other", 200.0, Some("[00:01.00]wrong"), None),
        ];
        let got = choose(&hits, "Song", "Someone", 200.0).unwrap();
        assert!(got.synced);
        assert_eq!(got.lines, vec![line(1.0, "near")]);
    }

    #[test]
    fn words_timed_to_another_edit_lose_their_timing() {
        let h = hit("Song", 206.0, Some("[00:01.00]a"), Some("a"));
        let got = read(&h, 200.0).unwrap();
        assert!(!got.synced);
        assert_eq!(got.lines, vec![Line { t: None, text: "a".into() }]);
        assert!(read(&hit("Song", 263.0, Some("[00:01.00]a"), Some("a")), 200.0).is_none());
    }

    #[tokio::test]
    #[ignore = "needs network"]
    async fn lrclib_answers() {
        let r = lyrics("Blinding Lights (Official Video)".into(), "The Weeknd".into(), 200.0)
            .await
            .expect("lyrics");
        println!("lyrics: synced {}, {} lines", r.data.synced, r.data.lines.len());
        assert!(r.data.synced && r.data.lines.len() > 10);
        let none = lyrics("zzqqxx no such song".into(), "nobody at all".into(), 200.0)
            .await
            .expect("a miss is an answer");
        assert!(none.data.lines.is_empty());
    }
}
