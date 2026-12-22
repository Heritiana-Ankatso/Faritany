//! Faritany engine, first draft: rules (`board`) and search (`search`).
pub mod board;
pub mod clock;
pub mod encircle;
pub mod nn;
pub mod protocol;
pub mod puct;
pub mod search;
pub mod tactics;
#[cfg(target_arch = "wasm32")]
pub mod wasm;
