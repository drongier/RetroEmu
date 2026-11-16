//! Le cœur de RetroEmu : la console, sans fenêtre ni terminal.
//!
//! Deux programmes s'en servent : `retro_emu` (la fenêtre SDL2 et le debugger du terminal,
//! le programme évalué) et `dashboard` (le tableau de bord egui, hors évaluation).

pub mod bus;
pub mod cartridge;
pub mod cpu;
pub mod gameboy;
pub mod joypad;
pub mod mbc;
pub mod ppu;
pub mod timer;
