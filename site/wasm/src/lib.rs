//! RetroEmu dans le navigateur : le cœur de `src/`, compilé tel quel en WebAssembly.
//!
//! Ce crate n'ajoute aucune émulation. Il fait deux choses :
//! - exposer la console à JavaScript, par une interface C (des nombres et des adresses,
//!   sans wasm-bindgen) ;
//! - observer le CPU (`trace.rs`) : quels accès mémoire chaque instruction fait-elle ?
//!   Le site s'en sert pour animer le bus, la carte mémoire et la puce.

mod trace;

use std::cell::RefCell;

use retro_emu::cartridge::Cartridge;
use retro_emu::cpu::disassemble;
use retro_emu::gameboy::GameBoy;
use retro_emu::joypad::Button;

use trace::{Access, Kind, REGIONS, region};

/// Nombre de cases du tableau `probe` lu par JavaScript (l'ordre est celui de `refresh`).
const PROBE_SIZE: usize = 48;
/// Nombre d'accès gardés dans le journal du bus.
const LOG_SIZE: usize = 64;
/// Lignes d'un bus : A0-A15, D0-D7, /WR, /CS, puis le nombre d'accès.
const LINES: usize = 27;

struct Machine {
    gb: Option<GameBoy>,
    /// L'état visible de la console, recopié après chaque exécution.
    probe: [u32; PROBE_SIZE],
    /// Accès de la dernière instruction : adresse | valeur << 16 | genre << 24.
    trace: Vec<u32>,
    accesses: Vec<Access>,
    /// Lectures et écritures par zone de la carte mémoire, depuis le dernier `run`.
    reads: [u32; REGIONS],
    writes: [u32; REGIONS],
    /// Un octet par adresse, depuis le dernier `run` : 1 programme lu, 2 donnée lue, 4 donnée écrite.
    touched: Vec<u8>,
    /// Pour chaque ligne du bus, le nombre d'accès où elle était active depuis le dernier `run`
    /// (niveau haut pour A et D, niveau bas pour /WR et /CS). La dernière case est le total.
    /// D'abord le bus externe (connecteur de cartouche), puis celui du CPU, à l'intérieur de la puce.
    lines: [[u32; LINES]; 2],
    /// Les derniers accès du CPU, en anneau : même codage que `trace`.
    log: [u32; LOG_SIZE],
    logged: u32,
    /// Combien de fois chaque opcode a été exécuté : 256 cases, puis 256 pour le préfixe CB.
    ops: [u32; 512],
    cycles: u64,
    instructions: u64,
    /// Cycles exécutés en trop par le dernier `run` : le suivant en fera d'autant moins.
    surplus: u32,
    /// Dernier texte produit : message d'erreur ou instruction désassemblée.
    text: String,
}

thread_local! {
    /// La seule console de la page. Un module WebAssembly n'a qu'un fil d'exécution.
    static MACHINE: RefCell<Machine> = const { RefCell::new(Machine {
        gb: None,
        probe: [0; PROBE_SIZE],
        trace: Vec::new(),
        accesses: Vec::new(),
        reads: [0; REGIONS],
        writes: [0; REGIONS],
        touched: Vec::new(),
        lines: [[0; LINES]; 2],
        log: [0; LOG_SIZE],
        logged: 0,
        ops: [0; 512],
        cycles: 0,
        instructions: 0,
        surplus: 0,
        text: String::new(),
    }) };
}

fn with<R>(f: impl FnOnce(&mut Machine) -> R) -> R {
    MACHINE.with_borrow_mut(f)
}

impl Machine {
    /// Exécute une instruction en notant ses accès. Renvoie les T-cycles, ou `None` si le CPU
    /// s'est figé (le message est dans `text`).
    fn step(&mut self) -> Option<u32> {
        let gb = self.gb.as_mut()?;
        self.accesses.clear();
        let opcode = trace::accesses(gb, &mut self.accesses);
        let spent = match gb.step() {
            Ok(spent) => spent,
            Err(error) => {
                self.text = format!("{error:#}");
                return None;
            }
        };
        if let Some(op) = opcode {
            self.ops[op] += 1;
            self.instructions += 1;
        }
        self.cycles += spent as u64;

        self.trace.clear();
        for access in &self.accesses {
            // La valeur écrite par INC (HL) et consorts n'est connue qu'après l'instruction.
            let value = access.value.unwrap_or_else(|| gb.bus().peek8(access.addr));
            let entry = access.addr as u32 | (value as u32) << 16 | (access.kind as u32) << 24;
            self.trace.push(entry);
            self.log[self.logged as usize % LOG_SIZE] = entry;
            self.logged = self.logged.wrapping_add(1);
            self.touched[access.addr as usize] |= 1 << access.kind as u8;
            drive(&mut self.lines, access, value);
            let zone = region(access.addr);
            match access.kind {
                Kind::Write => self.writes[zone] += 1,
                Kind::Fetch | Kind::Read => self.reads[zone] += 1,
            }
            if access.kind == Kind::Write && access.addr == 0xFF46 {
                // Le DMA copie 160 octets vers l'OAM.
                let source = (value as usize) << 8;
                self.reads[region(source as u16)] += 0xA0;
                self.writes[region(0xFE00)] += 0xA0;
                self.touched[source..source + 0xA0].iter_mut().for_each(|t| *t |= 2);
                self.touched[0xFE00..0xFEA0].iter_mut().for_each(|t| *t |= 4);
            }
        }
        Some(spent)
    }

    /// Oublie les accès du `run` précédent.
    fn clear_activity(&mut self) {
        (self.reads, self.writes, self.lines) = ([0; REGIONS], [0; REGIONS], [[0; LINES]; 2]);
        self.touched.fill(0);
    }

    /// Recopie l'état de la console dans `probe`.
    fn refresh(&mut self) {
        let Some(gb) = &self.gb else { return };
        let (r, bus) = (gb.cpu().registers(), gb.bus());
        let banks = bus.cartridge().banks();
        let io = |addr: u16| bus.peek8(addr) as u32;
        let state = [
            r.a as u32, r.f as u32, r.b as u32, r.c as u32, r.d as u32, r.e as u32, r.h as u32, r.l as u32, // 0-7
            r.sp as u32, r.pc as u32, r.ime as u32, r.halted as u32, io(0xFFFF), io(0xFF0F) & 0x1F, // 8-13
            io(0xFF44), bus.ppu().dots(), bus.ppu().mode_number() as u32, // 14-16
            bus.timer().counter() as u32, io(0xFF05), io(0xFF06), io(0xFF07) & 0x07, // 17-20
            io(0xFF40), io(0xFF41), io(0xFF42), io(0xFF43), io(0xFF45), // 21-25
            io(0xFF47), io(0xFF48), io(0xFF49), io(0xFF4A), io(0xFF4B), // 26-30
            io(0xFF00), io(0xFF01), io(0xFF02), // 31-33
            banks.rom0 as u32, banks.romx as u32, banks.ram.map_or(0, |bank| bank as u32 + 1), // 34-36
            self.cycles as u32, (self.cycles >> 32) as u32, // 37-38
            self.instructions as u32, (self.instructions >> 32) as u32, // 39-40
            bus.ppu().window_line() as u32, io(r.pc), io(r.pc.wrapping_add(1)), io(r.pc.wrapping_add(2)), // 41-44
        ];
        self.probe[..state.len()].copy_from_slice(&state);
    }
}

/// Compte les lignes activées par un accès. La VRAM a son propre bus, et l'intérieur de la puce
/// (0xFE00 et au-delà) ne sort pas : ces accès n'apparaissent pas sur le bus externe.
fn drive(lines: &mut [[u32; LINES]; 2], access: &Access, value: u8) {
    let addr = access.addr;
    let write = access.kind == Kind::Write;
    let external = !(0x8000..0xA000).contains(&addr) && addr < 0xFE00;
    let bits = addr as u32 | (value as u32) << 16 | (write as u32) << 24 | ((addr >= 0xA000 && external) as u32) << 25 | 1 << 26;
    for bus in &mut lines[if external { 0 } else { 1 }..] {
        for (i, count) in bus.iter_mut().enumerate() {
            *count += bits >> i & 1;
        }
    }
}

// ───────────────────────────── Interface vue de JavaScript ─────────────────────────────

/// Réserve `len` octets pour que JavaScript y dépose une ROM ; `load` les reprend.
#[unsafe(no_mangle)]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()) as *mut u8
}

/// Insère la cartouche déposée en `rom` et allume la console. Renvoie 1, ou 0 si la ROM est
/// refusée (le message est dans `text`).
///
/// # Safety
/// `rom` et `len` doivent venir d'un appel à `alloc(len)`, et ne servir qu'une fois.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn load(rom: *mut u8, len: usize) -> u32 {
    let rom = unsafe { Vec::from_raw_parts(rom, len, len) };
    with(|m| match Cartridge::from_bytes(rom) {
        Ok(cartridge) => {
            m.text = cartridge.header.title.clone();
            m.gb = Some(GameBoy::new(cartridge));
            (m.cycles, m.instructions, m.surplus, m.logged) = (0, 0, 0, 0);
            (m.ops, m.log, m.touched) = ([0; 512], [0; LOG_SIZE], vec![0; 0x10000]);
            m.clear_activity();
            m.refresh();
            1
        }
        Err(error) => {
            m.text = format!("{error:#}");
            0
        }
    })
}

/// Avance la console de `cycles` T-cycles (en finissant l'instruction en cours).
/// Renvoie 1, ou 0 si le CPU s'est figé.
#[unsafe(no_mangle)]
pub extern "C" fn run(cycles: u32) -> u32 {
    with(|m| {
        m.clear_activity();
        let mut spent = m.surplus;
        while spent < cycles {
            match m.step() {
                Some(n) => spent += n,
                None => {
                    m.refresh();
                    return 0;
                }
            }
        }
        m.surplus = spent - cycles;
        m.refresh();
        1
    })
}

/// Exécute une seule instruction. Renvoie sa durée en T-cycles, ou 0 si le CPU s'est figé.
#[unsafe(no_mangle)]
pub extern "C" fn step() -> u32 {
    with(|m| {
        m.clear_activity();
        let spent = m.step().unwrap_or(0);
        m.refresh();
        spent
    })
}

/// L'octet vu à l'adresse `addr`, sans le verrou de la PPU.
#[unsafe(no_mangle)]
pub extern "C" fn peek(addr: u32) -> u32 {
    with(|m| m.gb.as_ref().map_or(0xFF, |gb| gb.bus().peek8(addr as u16) as u32))
}

/// Désassemble l'instruction en `addr` dans `text`. Renvoie sa longueur en octets.
#[unsafe(no_mangle)]
pub extern "C" fn disasm(addr: u32) -> u32 {
    with(|m| {
        let Some((text, len)) = m.gb.as_ref().map(|gb| disassemble(gb.bus(), addr as u16)) else { return 0 };
        m.text = text;
        len as u32
    })
}

/// Les boutons, dans l'ordre des bits de P1 : Droite, Gauche, Haut, Bas, A, B, Select, Start.
#[unsafe(no_mangle)]
pub extern "C" fn button(index: u32, down: u32) {
    const BUTTONS: [Button; 8] = [
        Button::Right, Button::Left, Button::Up, Button::Down,
        Button::A, Button::B, Button::Select, Button::Start,
    ];
    with(|m| {
        let (Some(gb), Some(&button)) = (m.gb.as_mut(), BUTTONS.get(index as usize)) else { return };
        if down != 0 { gb.press(button) } else { gb.release(button) }
    })
}

/// Une adresse dans la mémoire du module, pour les tableaux que JavaScript lit directement.
macro_rules! pointers {
    ($($name:ident: $type:ty = |$m:ident| $value:expr;)*) => {$(
        #[unsafe(no_mangle)]
        pub extern "C" fn $name() -> *const $type {
            with(|$m| $value)
        }
    )*};
}

pointers! {
    probe_ptr: u32 = |m| m.probe.as_ptr();
    trace_ptr: u32 = |m| m.trace.as_ptr();
    reads_ptr: u32 = |m| m.reads.as_ptr();
    writes_ptr: u32 = |m| m.writes.as_ptr();
    touched_ptr: u8 = |m| m.touched.as_ptr();
    lines_ptr: u32 = |m| m.lines.as_flattened().as_ptr();
    log_ptr: u32 = |m| m.log.as_ptr();
    ops_ptr: u32 = |m| m.ops.as_ptr();
    text_ptr: u8 = |m| m.text.as_ptr();
    screen_ptr: u8 = |m| m.gb.as_ref().map_or(std::ptr::null(), |gb| gb.framebuffer().as_ptr());
    vram_ptr: u8 = |m| m.gb.as_ref().map_or(std::ptr::null(), |gb| gb.bus().ppu().vram().as_ptr());
    oam_ptr: u8 = |m| m.gb.as_ref().map_or(std::ptr::null(), |gb| gb.bus().ppu().oam().as_ptr());
}

#[unsafe(no_mangle)]
pub extern "C" fn trace_len() -> usize {
    with(|m| m.trace.len())
}

#[unsafe(no_mangle)]
pub extern "C" fn text_len() -> usize {
    with(|m| m.text.len())
}

/// Nombre total d'accès notés dans `log` : le plus récent est à la case `(log_len - 1) % 64`.
#[unsafe(no_mangle)]
pub extern "C" fn log_len() -> u32 {
    with(|m| m.logged)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(addr: u16, value: u8, kind: Kind) -> [[u32; LINES]; 2] {
        let mut lines = [[0; LINES]; 2];
        drive(&mut lines, &Access { addr, value: Some(value), kind }, value);
        lines
    }

    #[test]
    fn le_bus_externe_suit_adresse_et_donnee() {
        let lines = at(0xC101, 0x80, Kind::Write);
        let actives: Vec<usize> = (0..LINES).filter(|&i| lines[0][i] == 1).collect();
        // A0, A8, A14, A15, D7, /WR, /CS et le total.
        assert_eq!(actives, [0, 8, 14, 15, 23, 24, 25, 26]);
        assert_eq!(lines[0], lines[1]);
    }

    #[test]
    fn la_vram_et_les_registres_ne_sortent_pas_sur_le_bus() {
        for addr in [0x8000, 0x9FFF, 0xFE00, 0xFF44, 0xFF80] {
            let [externe, interne] = at(addr, 0xFF, Kind::Read);
            assert_eq!(externe, [0; LINES], "{addr:#06X}");
            assert_eq!((interne[16], interne[LINES - 1]), (1, 1), "{addr:#06X}");
        }
    }

    #[test]
    fn une_instruction_laisse_ses_acces_dans_le_journal() {
        let mut rom = vec![0u8; 0x8000];
        rom[0x100..0x103].copy_from_slice(&[0xEA, 0x23, 0xC1]); // LD (0xC123), A
        let size = rom.len();
        let ptr = alloc(size);
        unsafe {
            std::slice::from_raw_parts_mut(ptr, size).copy_from_slice(&rom);
            assert_eq!(load(ptr, size), 1);
        }
        assert_eq!(step(), 16);
        with(|m| {
            assert_eq!(m.logged, 4);
            assert_eq!(m.log[3] & 0xFFFF, 0xC123);
            assert_eq!(m.log[3] >> 24, Kind::Write as u32);
            assert_eq!((m.touched[0x100], m.touched[0x102], m.touched[0xC123]), (1, 1, 4));
            assert_eq!(m.lines[0][LINES - 1], 4);
        });
    }
}
