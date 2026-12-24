//! Work that nobody waits for, such as developing RAW photos after an import.
//!
//! Usually all requests share the threads of `rayon`, so one that takes seconds holds up
//! the thumbnail of the next photo. Work in the background has threads of its own, and
//! the system runs them only when nothing else needs the processor.

use rayon::{ThreadPool, ThreadPoolBuilder};
use std::cell::Cell;
use std::sync::OnceLock;

/// Of 19. Enough to give way without standing still beside another program.
#[cfg(target_os = "linux")]
const NICENESS: i32 = 10;

thread_local! {
    static IN_BACKGROUND: Cell<bool> = const { Cell::new(false) };
}

/// Only Linux has a priority for each thread.
fn give_way() {
    #[cfg(target_os = "linux")]
    // SAFETY: Changes nothing but the priority of the calling thread. If the system
    // refuses, the work is done with the usual one.
    unsafe {
        libc::setpriority(libc::PRIO_PROCESS, 0, NICENESS);
    }
}

pub fn enter() {
    IN_BACKGROUND.set(true);
    give_way();
}

fn threads() -> Option<&'static ThreadPool> {
    static THREADS: OnceLock<Option<ThreadPool>> = OnceLock::new();
    THREADS
        .get_or_init(|| {
            ThreadPoolBuilder::new()
                .thread_name(|index| format!("background-{index}"))
                .start_handler(|_| give_way())
                .build()
                .ok()
        })
        .as_ref()
}

pub fn run<T: Send>(work: impl FnOnce() -> T + Send) -> T {
    match IN_BACKGROUND.get().then(threads).flatten() {
        Some(threads) => threads.install(work),
        None => work(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn thread_name() -> Option<String> {
        std::thread::current().name().map(str::to_owned)
    }

    #[test]
    fn only_threads_that_ask_for_it_work_in_the_background() {
        let here = thread_name();
        assert_eq!(run(thread_name), here);
        let name = std::thread::spawn(|| {
            enter();
            run(thread_name)
        });
        let name = name.join().unwrap().unwrap();
        assert!(name.starts_with("background-"), "{name}");
        assert_eq!(run(thread_name), here);
    }
}
