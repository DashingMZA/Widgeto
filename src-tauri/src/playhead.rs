//! Keeps the reported playhead honest between what this app asked a player to
//! do and what the player has actually confirmed.
//!
//! Windows' media session lags the player. After a seek, Spotify and browsers
//! go on reporting the old position for a second or more; after play/pause
//! the status can trail as well. Read raw, every window would show the bar
//! jump to where the user dropped it, snap back, then jump forward again.
//!
//! So a seek or a play/pause made from Widgeto is remembered here, and until
//! the player's own report agrees with it (or a few seconds pass and it
//! clearly never will) every `media_now` answers with the expected value.
//! Because this lives on the native side, the widget and the island — two
//! separate windows polling separately — see exactly the same timeline.
//!
//! The second job is deciding whether a player's `LastUpdatedTime` stamp can
//! be trusted to carry the position forward. Some players republish the
//! position without touching the stamp; extrapolating from a stale stamp then
//! overshoots, and the bar runs ahead and snaps back. That is detected the
//! first time the position moves under an unchanged stamp.

use std::sync::Mutex;
use std::time::{Duration, Instant};

/// How close a report must be to what we expect to count as confirmation.
const AGREE: f64 = 2.0;
/// How long to wait for a seek to show up before believing the player.
const SEEK_PATIENCE: Duration = Duration::from_secs(5);
/// Same, for play/pause.
const PLAY_PATIENCE: Duration = Duration::from_secs(3);

#[derive(Clone, Debug)]
struct Seek {
    target: f64,
    at: Instant,
}

#[derive(Clone, Debug)]
struct Play {
    playing: bool,
    /// where the playhead stood when the state was flipped
    pos: Option<f64>,
    at: Instant,
}

#[derive(Default, Debug)]
pub struct Pending {
    track: String,
    seek: Option<Seek>,
    play: Option<Play>,
}

/// One reading of the session, already carried forward to "now" where the
/// stamp allowed it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Reading {
    pub playing: bool,
    pub pos: Option<f64>,
    pub end: Option<f64>,
}

impl Pending {
    pub fn seek(&mut self, track: &str, target: f64, now: Instant) {
        self.retrack(track);
        self.seek = Some(Seek { target, at: now });
    }

    pub fn play(&mut self, track: &str, playing: bool, pos: Option<f64>, now: Instant) {
        self.retrack(track);
        self.play = Some(Play { playing, pos, at: now });
    }

    pub fn clear(&mut self) {
        self.seek = None;
        self.play = None;
    }

    fn retrack(&mut self, track: &str) {
        if self.track != track {
            self.clear();
            self.track = track.to_string();
        }
    }

    /// The reading to report: the player's own where it agrees with what was
    /// asked for (or has had long enough to), ours where it does not yet.
    pub fn reconcile(&mut self, track: &str, raw: Reading, now: Instant) -> Reading {
        if self.track != track {
            // a new track: nothing we asked for applies to it
            self.clear();
            self.track = track.to_string();
            return raw;
        }
        let mut out = raw;

        if let Some(p) = &self.play {
            if raw.playing == p.playing || now.duration_since(p.at) > PLAY_PATIENCE {
                self.play = None;
            } else {
                out.playing = p.playing;
            }
        }

        if let Some(s) = &self.seek {
            let ran = now.duration_since(s.at).as_secs_f64();
            // a seek made while playing keeps moving from where it landed
            let expected = s.target + if out.playing { ran } else { 0.0 };
            let expected = match raw.end {
                Some(end) => expected.min(end),
                None => expected,
            };
            let agrees = raw.pos.is_some_and(|p| (p - expected).abs() <= AGREE);
            if agrees || now.duration_since(s.at) > SEEK_PATIENCE {
                self.seek = None;
            } else {
                out.pos = Some(expected);
            }
        } else if let (Some(p), Some(_)) = (&self.play, raw.pos) {
            // paused from here, but the player still says it is moving:
            // hold the bar where the user stopped it
            if !p.playing {
                if let Some(at) = p.pos {
                    out.pos = Some(at);
                }
            }
        }

        out
    }
}

/// Whether a player's `LastUpdatedTime` follows its `Position`.
#[derive(Default, Debug)]
pub struct StampTrust {
    track: String,
    last: Option<(f64, i64)>,
    broken: bool,
}

impl StampTrust {
    /// Feed one raw (position, stamp) pair; true while extrapolating from
    /// the stamp is safe for this track.
    pub fn observe(&mut self, track: &str, raw_pos: f64, stamp: i64) -> bool {
        if self.track != track {
            *self = StampTrust { track: track.to_string(), ..Default::default() };
        }
        if let Some((pos, st)) = self.last {
            // the position moved but its stamp did not: the stamp is stale
            if st == stamp && (raw_pos - pos).abs() > 0.5 {
                self.broken = true;
            }
        }
        self.last = Some((raw_pos, stamp));
        !self.broken
    }
}

pub fn pending() -> &'static Mutex<Pending> {
    static P: std::sync::OnceLock<Mutex<Pending>> = std::sync::OnceLock::new();
    P.get_or_init(|| Mutex::new(Pending::default()))
}

pub fn stamps() -> &'static Mutex<StampTrust> {
    static S: std::sync::OnceLock<Mutex<StampTrust>> = std::sync::OnceLock::new();
    S.get_or_init(|| Mutex::new(StampTrust::default()))
}

#[cfg(test)]
mod tests {
    use super::*;

    const T: &str = "spotify\u{1f}song";

    fn r(playing: bool, pos: f64) -> Reading {
        Reading { playing, pos: Some(pos), end: Some(200.0) }
    }

    #[test]
    fn a_stale_report_after_a_seek_is_overridden() {
        let t0 = Instant::now();
        let mut p = Pending::default();
        p.reconcile(T, r(true, 30.0), t0);
        p.seek(T, 120.0, t0);
        // the player still reports the old spot a second later
        let out = p.reconcile(T, r(true, 31.0), t0 + Duration::from_secs(1));
        assert!((out.pos.unwrap() - 121.0).abs() < 0.01, "{out:?}");
    }

    #[test]
    fn a_confirmed_seek_hands_back_to_the_player() {
        let t0 = Instant::now();
        let mut p = Pending::default();
        p.seek(T, 120.0, t0);
        let out = p.reconcile(T, r(true, 121.4), t0 + Duration::from_secs(1));
        assert_eq!(out.pos, Some(121.4));
        // and after that, the player's word stands even if it drifts
        let out = p.reconcile(T, r(true, 140.0), t0 + Duration::from_secs(2));
        assert_eq!(out.pos, Some(140.0));
    }

    #[test]
    fn a_seek_the_player_ignored_gives_up() {
        let t0 = Instant::now();
        let mut p = Pending::default();
        p.seek(T, 120.0, t0);
        let out = p.reconcile(T, r(true, 36.0), t0 + Duration::from_secs(6));
        assert_eq!(out.pos, Some(36.0));
    }

    #[test]
    fn a_seek_while_paused_stays_put() {
        let t0 = Instant::now();
        let mut p = Pending::default();
        p.seek(T, 50.0, t0);
        let out = p.reconcile(T, r(false, 10.0), t0 + Duration::from_secs(2));
        assert_eq!(out.pos, Some(50.0));
    }

    #[test]
    fn a_new_track_drops_what_was_pending() {
        let t0 = Instant::now();
        let mut p = Pending::default();
        p.seek(T, 120.0, t0);
        let out = p.reconcile("spotify\u{1f}other", r(true, 2.0), t0 + Duration::from_secs(1));
        assert_eq!(out.pos, Some(2.0));
    }

    #[test]
    fn pause_shows_at_once_and_freezes_the_bar() {
        let t0 = Instant::now();
        let mut p = Pending::default();
        p.play(T, false, Some(60.0), t0);
        let out = p.reconcile(T, r(true, 60.8), t0 + Duration::from_millis(800));
        assert!(!out.playing);
        assert_eq!(out.pos, Some(60.0));
        // confirmed: the player's state and position take over
        let out = p.reconcile(T, r(false, 60.3), t0 + Duration::from_millis(1600));
        assert!(!out.playing);
        assert_eq!(out.pos, Some(60.3));
    }

    #[test]
    fn a_stamp_that_does_not_follow_the_position_is_distrusted() {
        let mut s = StampTrust::default();
        assert!(s.observe(T, 10.0, 100));
        assert!(s.observe(T, 10.0, 100), "nothing moved yet");
        assert!(s.observe(T, 15.0, 200), "both moved together");
        assert!(!s.observe(T, 20.0, 200), "position moved, stamp did not");
        assert!(!s.observe(T, 25.0, 300), "stays distrusted for the track");
        assert!(s.observe("next", 0.0, 400), "a new track starts fresh");
    }
}
