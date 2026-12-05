//! WebAssembly interface: one engine, protocol commands in, text out.
//!
//! JavaScript side (`engine/wasm/faritany-engine.js`):
//!   ptr = fe_alloc(len); write the UTF-8 command bytes at ptr;
//!   out = fe_command(ptr, len); the answer is fe_output_len() bytes at out.
//! The module imports `env.now_ms` (`() => performance.now()`), see `clock.rs`.

use crate::protocol::Engine;
use std::cell::RefCell;

thread_local! {
    static ENGINE: RefCell<Engine> = RefCell::new(Engine::new());
    static INPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static OUTPUT: RefCell<String> = const { RefCell::new(String::new()) };
}

/// Reserve `len` bytes for the next command and return where to write them.
#[no_mangle]
pub extern "C" fn fe_alloc(len: usize) -> *mut u8 {
    INPUT.with_borrow_mut(|input| {
        input.clear();
        input.resize(len, 0);
        input.as_mut_ptr()
    })
}

/// Run the command lines written by the caller after `fe_alloc`; returns a
/// pointer to the answers (UTF-8, `fe_output_len` bytes).
#[no_mangle]
pub extern "C" fn fe_command() -> *const u8 {
    let text = INPUT.with_borrow(|input| String::from_utf8_lossy(input).into_owned());
    OUTPUT.with_borrow_mut(|output| {
        output.clear();
        ENGINE.with_borrow_mut(|engine| {
            for line in text.lines() {
                if let Some(reply) = engine.handle(line) {
                    output.push_str(&reply.render());
                }
            }
        });
        output.as_ptr()
    })
}

/// Length in bytes of the last answer.
#[no_mangle]
pub extern "C" fn fe_output_len() -> usize {
    OUTPUT.with_borrow(|output| output.len())
}
