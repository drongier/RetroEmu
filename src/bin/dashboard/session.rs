//! La session : la console en cours, et tout ce que le dashboard retient autour d'elle
//! (marche ou pause, points d'arrêt, pile d'appels, historique, mémoire qui change).

use std::collections::{BTreeSet, VecDeque};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use anyhow::Result;
use retro_emu::cartridge::Cartridge;
use retro_emu::cpu::Registers;
use retro_emu::gameboy::{CYCLES_PER_FRAME, GameBoy};
use retro_emu::joypad::Button;

/// Durée réelle d'une image : 70 224 cycles à 4 194 304 Hz ≈ 16,74 ms.
pub const FRAME_DURATION: Duration =
    Duration::from_nanos(CYCLES_PER_FRAME as u64 * 1_000_000_000 / 4_194_304);
/// Instructions gardées dans l'historique.
const HISTORY_LEN: usize = 48;
/// Au-delà, la pile d'appels n'est plus fiable (le jeu manipule SP lui-même) : on oublie le bas.
const MAX_CALL_DEPTH: usize = 64;
/// Images émulées au plus par rafraîchissement, quand on cherche une condition d'arrêt.
const MAX_FRAMES_PER_UPDATE: u32 = 8;

/// Jusqu'où avancer avant de se remettre en pause.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Target {
    /// La prochaine ligne de l'écran (LY change).
    Line,
    /// Le début du prochain VBlank (LY passe à 144).
    VBlank,
    /// La prochaine interruption servie.
    Interrupt,
    /// Une image complète de 70 224 cycles.
    Frame,
    /// La sortie de la fonction en cours (RET).
    Return,
}

impl Target {
    pub fn label(self) -> &'static str {
        match self {
            Target::Line => "Ligne",
            Target::VBlank => "VBlank",
            Target::Interrupt => "IRQ",
            Target::Frame => "Image",
            Target::Return => "RET",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Run {
    Paused,
    Running,
    Until(Target),
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum CallKind {
    Call,
    Rst,
    Irq,
}

/// Un étage de la pile d'appels.
#[derive(Debug, Clone, Copy)]
pub struct CallFrame {
    pub kind: CallKind,
    /// L'instruction qui a appelé (ou que l'interruption a coupée).
    pub from: u16,
    /// L'adresse appelée.
    pub to: u16,
}

/// L'état juste avant une instruction, pour comprendre ce qu'elle a fait.
#[derive(Debug, Clone, Copy)]
struct Before {
    pc: u16,
    sp: u16,
    opcode: u8,
    ly: u8,
}

/// Ce qu'on suit instruction par instruction pendant que la console tourne.
#[derive(Default)]
pub struct Trace {
    pub calls: Vec<CallFrame>,
    pub history: VecDeque<u16>,
    before: Option<Before>,
    /// Une interruption vient d'être servie (pour `Target::Interrupt`).
    irq_served: bool,
    /// LY vient de changer / d'atteindre 144.
    line_changed: bool,
    vblank_started: bool,
}

impl Trace {
    /// Regarde la console avant une instruction, et déduit ce qu'a fait la précédente.
    fn observe(&mut self, gb: &GameBoy) {
        let r = gb.cpu().registers();
        let bus = gb.bus();
        let ly = bus.read8(0xFF44);
        self.irq_served = false;
        self.line_changed = false;
        self.vblank_started = false;
        if let Some(b) = self.before {
            if r.sp == b.sp.wrapping_sub(2) {
                // Deux octets empilés : l'adresse de retour dit qui l'a fait.
                let ret = bus.read16(r.sp);
                if ret == b.pc && matches!(r.pc, 0x40 | 0x48 | 0x50 | 0x58 | 0x60) {
                    self.push(CallFrame { kind: CallKind::Irq, from: b.pc, to: r.pc });
                    self.irq_served = true;
                } else if is_call(b.opcode) {
                    self.push(CallFrame { kind: CallKind::Call, from: b.pc, to: r.pc });
                } else if is_rst(b.opcode) {
                    self.push(CallFrame { kind: CallKind::Rst, from: b.pc, to: r.pc });
                }
            } else if r.sp == b.sp.wrapping_add(2) && is_ret(b.opcode) {
                self.calls.pop();
            }
            self.line_changed = ly != b.ly;
            self.vblank_started = ly == 144 && b.ly != 144;
        }
        if self.history.back() != Some(&r.pc) {
            if self.history.len() == HISTORY_LEN {
                self.history.pop_front();
            }
            self.history.push_back(r.pc);
        }
        self.before = Some(Before { pc: r.pc, sp: r.sp, opcode: bus.read8(r.pc), ly });
    }

    fn push(&mut self, frame: CallFrame) {
        if self.calls.len() == MAX_CALL_DEPTH {
            self.calls.remove(0);
        }
        self.calls.push(frame);
    }
}

fn is_call(op: u8) -> bool {
    matches!(op, 0xCD | 0xC4 | 0xCC | 0xD4 | 0xDC)
}

fn is_rst(op: u8) -> bool {
    matches!(op, 0xC7 | 0xCF | 0xD7 | 0xDF | 0xE7 | 0xEF | 0xF7 | 0xFF)
}

fn is_ret(op: u8) -> bool {
    matches!(op, 0xC9 | 0xC0 | 0xC8 | 0xD0 | 0xD8 | 0xD9)
}

pub struct Session {
    pub gb: Option<GameBoy>,
    pub rom_path: Option<PathBuf>,
    pub run: Run,
    pub breakpoints: BTreeSet<u16>,
    pub trace: Trace,
    /// Pourquoi la console s'est arrêtée toute seule (point d'arrêt, erreur…).
    pub stop_reason: Option<String>,
    /// Les registres au précédent arrêt : ce qui a changé depuis est surligné.
    pub regs_before: Option<Registers>,
    regs_now: Option<Registers>,
    /// Quand chaque octet de la mémoire a changé pour la dernière fois (en rafraîchissements).
    pub changed_at: Vec<u32>,
    pub tick: u32,
    snapshot: Vec<u8>,
    /// Le point d'arrêt sur lequel on vient de reprendre : on ne s'y arrête pas tout de suite.
    skip_breakpoint: Option<u16>,
    /// Profondeur de la pile d'appels au moment de demander « jusqu'au RET ».
    return_depth: usize,
    lag: Duration,
    last_update: Instant,
    /// Images émulées dans la dernière seconde, pour l'affichage.
    pub fps: f32,
    fps_frames: u32,
    fps_since: Instant,
    pressed: u8,
}

impl Session {
    pub fn new() -> Session {
        Session {
            gb: None,
            rom_path: None,
            run: Run::Paused,
            breakpoints: BTreeSet::new(),
            trace: Trace::default(),
            stop_reason: None,
            regs_before: None,
            regs_now: None,
            changed_at: vec![0; 0x10000],
            tick: 0,
            snapshot: vec![0; 0x10000],
            skip_breakpoint: None,
            return_depth: 0,
            lag: Duration::ZERO,
            last_update: Instant::now(),
            fps: 0.0,
            fps_frames: 0,
            fps_since: Instant::now(),
            pressed: 0,
        }
    }

    /// Charge une ROM. La partie en cours est sauvegardée d'abord.
    pub fn load(&mut self, path: &Path) -> Result<()> {
        let cartridge = Cartridge::load(path)?;
        self.save();
        self.gb = Some(GameBoy::new(cartridge));
        self.rom_path = Some(path.to_path_buf());
        self.trace = Trace::default();
        self.stop_reason = None;
        self.regs_before = None;
        self.regs_now = None;
        self.changed_at.fill(0);
        self.tick = 0;
        self.take_snapshot(false);
        self.resume(Run::Running);
        Ok(())
    }

    pub fn save(&self) {
        if let Some(gb) = &self.gb {
            if let Err(error) = gb.save() {
                eprintln!("{error:#}");
            }
        }
    }

    pub fn is_running(&self) -> bool {
        self.run != Run::Paused
    }

    /// Repart (en continu, ou jusqu'à une cible).
    pub fn resume(&mut self, run: Run) {
        let Some(gb) = &self.gb else { return };
        self.skip_breakpoint = Some(gb.cpu().pc());
        self.return_depth = self.trace.calls.len();
        self.stop_reason = None;
        self.lag = Duration::ZERO;
        self.last_update = Instant::now();
        self.run = run;
    }

    pub fn pause(&mut self) {
        if self.run != Run::Paused {
            self.run = Run::Paused;
            self.mark_stop();
        }
    }

    /// Exécute une seule instruction.
    pub fn step(&mut self) {
        let Some(gb) = self.gb.as_mut() else { return };
        self.run = Run::Paused;
        self.trace.observe(gb);
        if let Err(error) = gb.step() {
            self.stop_reason = Some(format!("Erreur : {error}"));
        }
        self.trace.observe(gb);
        self.take_snapshot(true);
        self.mark_stop();
    }

    /// Met à jour les boutons de la console d'après le clavier (un bit par `Button`).
    pub fn set_buttons(&mut self, pressed: u8) {
        let Some(gb) = self.gb.as_mut() else { return };
        for (bit, button) in BUTTONS.iter().enumerate() {
            let mask = 1 << bit;
            if pressed & mask != 0 && self.pressed & mask == 0 {
                gb.press(*button);
            } else if pressed & mask == 0 && self.pressed & mask != 0 {
                gb.release(*button);
            }
        }
        self.pressed = pressed;
    }

    /// Fait avancer la console selon le temps réel écoulé. Appelé à chaque rafraîchissement.
    pub fn update(&mut self) {
        let now = Instant::now();
        let elapsed = now - self.last_update;
        self.last_update = now;
        if now - self.fps_since >= Duration::from_secs(1) {
            self.fps = self.fps_frames as f32 / (now - self.fps_since).as_secs_f32();
            self.fps_frames = 0;
            self.fps_since = now;
        }
        if self.gb.is_none() || self.run == Run::Paused {
            return;
        }
        // En continu : autant d'images que le temps écoulé en demande (au plus 3, sinon
        // une fenêtre restée cachée ferait accélérer le jeu). Vers une cible : au plus vite.
        let frames = if self.run == Run::Running {
            self.lag = (self.lag + elapsed).min(FRAME_DURATION * 3);
            let n = (self.lag.as_nanos() / FRAME_DURATION.as_nanos()) as u32;
            self.lag -= FRAME_DURATION * n;
            n
        } else {
            MAX_FRAMES_PER_UPDATE
        };
        for _ in 0..frames {
            if !self.run_frame() {
                break;
            }
        }
        self.take_snapshot(true);
    }

    /// Avance jusqu'à la fin de l'image en cours, ou jusqu'à une raison de s'arrêter.
    /// Renvoie `false` si la console s'est mise en pause.
    fn run_frame(&mut self) -> bool {
        let Some(gb) = self.gb.as_mut() else { return false };
        let trace = &mut self.trace;
        let breakpoints = &self.breakpoints;
        let skip = &mut self.skip_breakpoint;
        let target = match self.run {
            Run::Until(t) => Some(t),
            _ => None,
        };
        let return_depth = self.return_depth;
        let mut hit: Option<String> = None;

        let result = gb.run_frame_until(|gb| {
            trace.observe(gb);
            let pc = gb.cpu().pc();
            if skip.take() != Some(pc) && breakpoints.contains(&pc) {
                hit = Some(format!("Point d'arrêt en {pc:04X}"));
                return true;
            }
            let reached = match target {
                Some(Target::Line) => trace.line_changed,
                Some(Target::VBlank) => trace.vblank_started,
                Some(Target::Interrupt) => trace.irq_served,
                Some(Target::Return) => trace.calls.len() < return_depth,
                Some(Target::Frame) | None => false,
            };
            if reached {
                hit = Some(String::new());
            }
            reached
        });
        self.fps_frames += 1;

        match result {
            Err(error) => {
                self.stop_reason = Some(format!("Erreur : {error}"));
                self.pause();
                false
            }
            Ok(true) => {
                self.stop_reason = hit.filter(|reason| !reason.is_empty());
                self.pause();
                false
            }
            Ok(false) if target == Some(Target::Frame) => {
                // L'image en cours au moment de la demande se termine : on s'arrête là.
                self.pause();
                false
            }
            Ok(false) => true,
        }
    }

    /// Retient les registres à chaque arrêt, pour surligner ce qui change au suivant.
    fn mark_stop(&mut self) {
        if let Some(gb) = &self.gb {
            let now = gb.cpu().registers();
            self.regs_before = Some(self.regs_now.unwrap_or(now));
            self.regs_now = Some(now);
        }
    }

    /// Compare toute la mémoire avec la fois précédente, et date ce qui a changé.
    fn take_snapshot(&mut self, record: bool) {
        let Some(gb) = &self.gb else { return };
        self.tick = self.tick.wrapping_add(1);
        let bus = gb.bus();
        for addr in 0..=0xFFFFu16 {
            let value = bus.peek8(addr);
            let i = addr as usize;
            if record && self.snapshot[i] != value {
                self.changed_at[i] = self.tick;
            }
            self.snapshot[i] = value;
        }
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        self.save();
    }
}

/// L'ordre des bits passés à `set_buttons`.
pub const BUTTONS: [Button; 8] = [
    Button::Right,
    Button::Left,
    Button::Up,
    Button::Down,
    Button::A,
    Button::B,
    Button::Select,
    Button::Start,
];
