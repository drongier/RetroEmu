//! Les accès mémoire d'une instruction, déduits de son opcode et des registres.
//!
//! Le cœur n'est pas modifié : on regarde la console juste avant `step`, et on applique les
//! mêmes règles de décodage que le CPU. Les tests comparent ces déductions à ce que le CPU
//! fait vraiment.

use retro_emu::bus::Bus;
use retro_emu::cpu::Registers;
use retro_emu::gameboy::GameBoy;

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Kind {
    /// Un octet du programme : l'opcode ou son opérande.
    Fetch = 0,
    Read = 1,
    Write = 2,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Access {
    pub addr: u16,
    /// `None` : la valeur ne sera connue qu'une fois l'instruction exécutée.
    pub value: Option<u8>,
    pub kind: Kind,
}

/// Zones de la carte mémoire comptées séparément (voir `region`).
pub const REGIONS: usize = 10;

/// ROM 0, ROM n, VRAM, RAM cartouche, WRAM (et son echo), OAM, registres, HRAM, IE, rien.
pub fn region(addr: u16) -> usize {
    match addr {
        0x0000..=0x3FFF => 0,
        0x4000..=0x7FFF => 1,
        0x8000..=0x9FFF => 2,
        0xA000..=0xBFFF => 3,
        0xC000..=0xFDFF => 4,
        0xFE00..=0xFE9F => 5,
        0xFEA0..=0xFEFF => 9,
        0xFF00..=0xFF7F => 6,
        0xFF80..=0xFFFE => 7,
        0xFFFF => 8,
    }
}

/// Longueur d'une instruction en octets.
pub fn length(op: u8) -> u16 {
    match op {
        0x01 | 0x11 | 0x21 | 0x31 | 0x08 | 0xC3 | 0xCD | 0xEA | 0xFA => 3,
        0xC2 | 0xCA | 0xD2 | 0xDA | 0xC4 | 0xCC | 0xD4 | 0xDC => 3,
        0x06 | 0x0E | 0x16 | 0x1E | 0x26 | 0x2E | 0x36 | 0x3E => 2,
        0xC6 | 0xCE | 0xD6 | 0xDE | 0xE6 | 0xEE | 0xF6 | 0xFE => 2,
        0x18 | 0x20 | 0x28 | 0x30 | 0x38 | 0xE0 | 0xF0 | 0xE8 | 0xF8 | 0xCB | 0x10 => 2,
        _ => 1,
    }
}

/// Note dans `out` les accès que le prochain `step` va faire, dans l'ordre. Renvoie la case de
/// l'opcode exécuté (0 à 255, ou 256 + le second octet après CB), ou `None` si le CPU dort ou
/// sert une interruption.
pub fn accesses(gb: &GameBoy, out: &mut Vec<Access>) -> Option<usize> {
    let (r, bus) = (gb.cpu().registers(), gb.bus());
    let pending = bus.pending_interrupts() != 0;
    if r.halted && !pending {
        return None; // il dort : aucun accès
    }
    if r.ime && pending {
        push(out, r.sp, r.pc); // l'interruption empile PC
        return None;
    }
    let op = bus.read8(r.pc);
    for i in 0..length(op) {
        fetch(bus, out, r.pc.wrapping_add(i));
    }
    operands(bus, &r, op, out);
    Some(if op == 0xCB { 256 + bus.read8(r.pc.wrapping_add(1)) as usize } else { op as usize })
}

/// Les accès aux données, une fois l'instruction lue.
fn operands(bus: &Bus, r: &Registers, op: u8, out: &mut Vec<Access>) {
    let pair = |high: u8, low: u8| (high as u16) << 8 | low as u16;
    let (bc, de, hl) = (pair(r.b, r.c), pair(r.d, r.e), pair(r.h, r.l));
    let n8 = bus.read8(r.pc.wrapping_add(1));
    let n16 = bus.read16(r.pc.wrapping_add(1));
    let next = r.pc.wrapping_add(length(op)); // l'adresse de retour d'un CALL
    let (y, z) = (op >> 3 & 7, op & 7);
    let r8 = [r.b, r.c, r.d, r.e, r.h, r.l, 0, r.a];
    // La condition NZ, Z, NC, C des sauts, appels et retours.
    let taken = match y & 3 {
        0 => r.f & 0x80 == 0,
        1 => r.f & 0x80 != 0,
        2 => r.f & 0x10 == 0,
        _ => r.f & 0x10 != 0,
    };

    match op {
        0x76 => {}
        0x40..=0x7F if z == 6 => read(bus, out, hl),
        0x40..=0x7F if y == 6 => write(out, hl, Some(r8[z as usize])),
        0x80..=0xBF if z == 6 => read(bus, out, hl),
        0x34 | 0x35 => {
            read(bus, out, hl);
            write(out, hl, None);
        }
        0x36 => write(out, hl, Some(n8)),
        0x02 => write(out, bc, Some(r.a)),
        0x12 => write(out, de, Some(r.a)),
        0x22 | 0x32 => write(out, hl, Some(r.a)),
        0x0A => read(bus, out, bc),
        0x1A => read(bus, out, de),
        0x2A | 0x3A => read(bus, out, hl),
        0xE0 => write(out, 0xFF00 | n8 as u16, Some(r.a)),
        0xF0 => read(bus, out, 0xFF00 | n8 as u16),
        0xE2 => write(out, 0xFF00 | r.c as u16, Some(r.a)),
        0xF2 => read(bus, out, 0xFF00 | r.c as u16),
        0xEA => write(out, n16, Some(r.a)),
        0xFA => read(bus, out, n16),
        0x08 => {
            write(out, n16, Some(r.sp as u8));
            write(out, n16.wrapping_add(1), Some((r.sp >> 8) as u8));
        }
        0xC5 => push(out, r.sp, bc),
        0xD5 => push(out, r.sp, de),
        0xE5 => push(out, r.sp, hl),
        0xF5 => push(out, r.sp, pair(r.a, r.f)),
        0xC1 | 0xD1 | 0xE1 | 0xF1 | 0xC9 | 0xD9 => pop(bus, out, r.sp),
        0xC0 | 0xC8 | 0xD0 | 0xD8 if taken => pop(bus, out, r.sp),
        0xCD => push(out, r.sp, next),
        0xC4 | 0xCC | 0xD4 | 0xDC if taken => push(out, r.sp, next),
        0xC7 | 0xCF | 0xD7 | 0xDF | 0xE7 | 0xEF | 0xF7 | 0xFF => push(out, r.sp, next),
        0xCB if n8 & 7 == 6 => {
            read(bus, out, hl);
            if n8 >> 6 != 1 {
                write(out, hl, None); // BIT ne fait que lire
            }
        }
        _ => {}
    }
}

fn fetch(bus: &Bus, out: &mut Vec<Access>, addr: u16) {
    out.push(Access { addr, value: Some(bus.read8(addr)), kind: Kind::Fetch });
}

fn read(bus: &Bus, out: &mut Vec<Access>, addr: u16) {
    out.push(Access { addr, value: Some(bus.read8(addr)), kind: Kind::Read });
}

fn write(out: &mut Vec<Access>, addr: u16, value: Option<u8>) {
    out.push(Access { addr, value, kind: Kind::Write });
}

fn push(out: &mut Vec<Access>, sp: u16, value: u16) {
    write(out, sp.wrapping_sub(1), Some((value >> 8) as u8));
    write(out, sp.wrapping_sub(2), Some(value as u8));
}

fn pop(bus: &Bus, out: &mut Vec<Access>, sp: u16) {
    read(bus, out, sp);
    read(bus, out, sp.wrapping_add(1));
}

#[cfg(test)]
mod tests {
    use super::*;
    use retro_emu::cartridge::Cartridge;
    use retro_emu::cpu::disassemble;

    /// Une console dont la ROM contient `code` en 0x0100.
    fn console(code: &[u8]) -> GameBoy {
        let mut rom = vec![0; 0x8000];
        rom[0x100..0x100 + code.len()].copy_from_slice(code);
        GameBoy::new(Cartridge::from_bytes(rom).unwrap())
    }

    #[test]
    fn les_longueurs_sont_celles_du_desassembleur() {
        for op in 0..=255u8 {
            let gb = console(&[op, 0, 0]);
            assert_eq!(length(op), disassemble(gb.bus(), 0x100).1, "opcode {op:#04X}");
        }
    }

    /// Pour chaque instruction, SP et HL pointent en WRAM : les octets modifiés par le CPU
    /// doivent être exactement ceux que la trace annonce, avec les mêmes valeurs.
    #[test]
    fn les_ecritures_annoncees_sont_celles_du_cpu() {
        // LD SP, 0xC800 ; LD HL, 0xC123 ; LD BC, 0xC234 ; LD DE, 0xC345 ; LD (HL), 0x5A
        let setup = [0x31, 0x00, 0xC8, 0x21, 0x23, 0xC1, 0x01, 0x34, 0xC2, 0x11, 0x45, 0xC3, 0x36, 0x5A];
        let mut programs: Vec<[u8; 3]> = (0..=255u8).map(|op| [op, 0x80, 0xC4]).collect();
        programs.extend((0..=255u8).map(|cb| [0xCB, cb, 0]));
        for program in programs {
            if matches!(program[0], 0xD3 | 0xDB | 0xDD | 0xE3 | 0xE4 | 0xEB | 0xEC | 0xED | 0xF4 | 0xFC | 0xFD) {
                continue; // opcode illégal
            }
            let mut code = setup.to_vec();
            code.extend(program);
            let mut gb = console(&code);
            for _ in 0..5 {
                gb.step().unwrap();
            }
            let before: Vec<u8> = (0xC000..=0xDFFF).map(|a| gb.bus().read8(a)).collect();
            let mut out = Vec::new();
            accesses(&gb, &mut out);
            gb.step().unwrap();

            let written: Vec<&Access> = out.iter().filter(|a| a.kind == Kind::Write).collect();
            for (i, old) in before.iter().enumerate() {
                let addr = 0xC000 + i as u16;
                let new = gb.bus().read8(addr);
                if new != *old {
                    assert!(written.iter().any(|a| a.addr == addr), "{program:02X?} écrit {addr:#06X} sans l'annoncer");
                }
            }
            for access in written.iter().filter(|a| (0xC000..=0xDFFF).contains(&a.addr)) {
                if let Some(value) = access.value {
                    assert_eq!(gb.bus().read8(access.addr), value, "{program:02X?} en {:#06X}", access.addr);
                }
            }
        }
    }

    #[test]
    fn les_lectures_de_quelques_instructions() {
        let read_at = |code: &[u8]| {
            let mut out = Vec::new();
            accesses(&console(code), &mut out);
            out.iter().filter(|a| a.kind == Kind::Read).map(|a| a.addr).collect::<Vec<_>>()
        };
        assert_eq!(read_at(&[0x7E]), [0x014D]); // LD A, (HL) : HL = 0x014D au démarrage
        assert_eq!(read_at(&[0xF0, 0x44]), [0xFF44]); // LDH A, (LY)
        assert_eq!(read_at(&[0xC9]), [0xFFFE, 0xFFFF]); // RET dépile 2 octets
        assert_eq!(read_at(&[0xC0]), []); // RET NZ avec Z = 1 : pas de retour
        assert_eq!(read_at(&[0x78]), []); // LD A, B
    }
}
