//! A thread that exists only while somebody is asking it things.
//!
//! It builds what it needs on the first question, keeps it for the next ones,
//! and a few seconds after the last one drops it all and ends. A page that
//! polls gets warm answers; a closed one costs nothing.

use std::sync::{mpsc, Mutex};
use std::time::Duration;

type Job<S> = Box<dyn FnOnce(&mut S) + Send>;

/// Longer than any page's pause between two looks.
const LINGER: Duration = Duration::from_secs(4);

pub struct Worker<S: 'static> {
    name: &'static str,
    make: fn() -> Option<S>,
    thread: Mutex<Option<mpsc::Sender<Job<S>>>>,
}

impl<S: 'static> Worker<S> {
    pub const fn new(name: &'static str, make: fn() -> Option<S>) -> Self {
        Self { name, make, thread: Mutex::new(None) }
    }

    fn serve(&self, jobs: &mpsc::Receiver<Job<S>>) {
        let Some(mut state) = (self.make)() else { return };
        loop {
            let job = jobs.recv_timeout(LINGER).or_else(|_| {
                // a question that came as we were leaving is still answered
                let mut thread = self.thread.lock().unwrap_or_else(|e| e.into_inner());
                let last = jobs.try_recv();
                if last.is_err() {
                    *thread = None;
                }
                last
            });
            match job {
                Ok(job) => job(&mut state),
                Err(_) => return,
            }
        }
    }

    /// Runs `f` with the state and waits for it. Err when the state could not
    /// be built.
    pub fn ask<T: Send + 'static>(
        &'static self,
        f: impl FnOnce(&mut S) -> T + Send + 'static,
    ) -> Result<T, String> {
        let (tx, rx) = mpsc::channel();
        let job: Job<S> = Box::new(move |s| {
            let _ = tx.send(f(s));
        });
        {
            let mut thread = self.thread.lock().unwrap_or_else(|e| e.into_inner());
            let left = match thread.as_ref() {
                Some(open) => open.send(job).err().map(|e| e.0),
                None => Some(job),
            };
            if let Some(job) = left {
                let (open, jobs) = mpsc::channel();
                std::thread::Builder::new()
                    .name(self.name.into())
                    .spawn(move || self.serve(&jobs))
                    .map_err(|e| e.to_string())?;
                open.send(job).map_err(|_| self.name)?;
                *thread = Some(open);
            }
        }
        // the answer's sender goes with a thread that could not start
        rx.recv().map_err(|_| self.name.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_its_state_between_questions() {
        static W: Worker<u32> = Worker::new("test", || Some(0));
        let add = |n: &mut u32| {
            *n += 1;
            *n
        };
        assert_eq!(W.ask(add), Ok(1));
        assert_eq!(W.ask(add), Ok(2));
    }

    #[test]
    fn says_so_when_it_cannot_start() {
        static W: Worker<u32> = Worker::new("test", || None);
        assert!(W.ask(|n| *n).is_err());
        assert!(W.ask(|n| *n).is_err());
    }
}
