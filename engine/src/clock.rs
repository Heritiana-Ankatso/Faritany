//! Milliseconds since an arbitrary origin. Native builds use the OS clock;
//! WebAssembly builds (wasm32-unknown-unknown has no clock: `Instant::now`
//! panics there) import `env.now_ms` from JavaScript, `() => performance.now()`.

#[cfg(not(target_arch = "wasm32"))]
pub fn now_ms() -> f64 {
    use std::sync::OnceLock;
    use std::time::Instant;
    static START: OnceLock<Instant> = OnceLock::new();
    START.get_or_init(Instant::now).elapsed().as_secs_f64() * 1000.0
}

#[cfg(target_arch = "wasm32")]
mod imp {
    #[link(wasm_import_module = "env")]
    extern "C" {
        pub fn now_ms() -> f64;
    }
}

#[cfg(target_arch = "wasm32")]
pub fn now_ms() -> f64 {
    // SAFETY: a plain import with no arguments, supplied by the JavaScript loader.
    unsafe { imp::now_ms() }
}
