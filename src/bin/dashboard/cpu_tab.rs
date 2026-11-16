//! Onglet CPU : désassemblage, mémoire, pile d'appels, registres, interruptions, timer, I/O.

use std::collections::BTreeSet;

use eframe::egui::{self, Align2, Color32, FontId, RichText, Sense, Stroke, StrokeKind, Ui, Vec2};
use retro_emu::bus::Bus;
use retro_emu::cpu::{Registers, disassemble};

use crate::session::{CallKind, Session};
use crate::side::parse_addr;
use crate::theme::{self, ACCENT, ACCENT_BG, BORDER, CHANGED, DIM, RAISED, STRONG, TEXT, chip, dim, mono};
use crate::view;

/// Lignes affichées par le désassemblage, et combien avant PC.
const DISASM_LINES: usize = 22;
const DISASM_BEFORE: usize = 5;
/// Rafraîchissements pendant lesquels un octet modifié reste coloré.
const FADE_TICKS: u32 = 40;

const REGIONS: [(&str, u16); 8] = [
    ("ROM0", 0x0000),
    ("ROMX", 0x4000),
    ("VRAM", 0x8000),
    ("SRAM", 0xA000),
    ("WRAM", 0xC000),
    ("OAM", 0xFE00),
    ("I/O", 0xFF00),
    ("HRAM", 0xFF80),
];

#[derive(Default)]
pub struct CpuView {
    /// Adresse affichée par le désassemblage ; `None` = suivre PC.
    disasm_at: Option<u16>,
    disasm_field: String,
    memory_field: String,
    /// Ligne de mémoire vers laquelle défiler au prochain affichage.
    memory_jump: Option<u16>,
    /// Registres I/O dépliés.
    open_io: BTreeSet<u16>,
}

impl CpuView {
    pub fn show(&mut self, ui: &mut Ui, session: &mut Session) {
        view::columns(ui, &[1.75, 0.95, 1.15], |column, ui| match column {
            0 => {
                self.disassembly(ui, session);
                self.memory(ui, session);
            }
            1 => {
                self.call_stack(ui, session);
                history(ui, session);
            }
            _ => {
                registers(ui, session);
                interrupts(ui, session);
                timer(ui, session);
                self.io_registers(ui, session);
            }
        });
    }

    fn disassembly(&mut self, ui: &mut Ui, session: &mut Session) {
        let Some(gb) = &session.gb else { return };
        let bus = gb.bus();
        let pc = gb.cpu().pc();
        let center = self.disasm_at.unwrap_or(pc);
        let banks = bus.cartridge().banks();
        theme::card(ui, "Désassemblage", format!("{} {:04X}", bank_label(center, banks), center), |ui| {
            ui.horizontal(|ui| {
                let field = ui.add(
                    egui::TextEdit::singleline(&mut self.disasm_field)
                        .hint_text("aller à…")
                        .font(egui::TextStyle::Monospace)
                        .desired_width(90.0),
                );
                if field.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter)) {
                    self.disasm_at = parse_addr(&self.disasm_field);
                }
                let follow = self.disasm_at.is_none();
                if chip(ui, "suivre PC", follow).interact(Sense::click()).clicked() {
                    self.disasm_at = None;
                    self.disasm_field.clear();
                }
            });
            ui.add_space(2.0);

            let mut toggle = None;
            let mut addr = start_before(bus, center, DISASM_BEFORE);
            for _ in 0..DISASM_LINES {
                let (text, len) = disassemble(bus, addr);
                let row_h = 19.0;
                let (rect, response) =
                    ui.allocate_exact_size(Vec2::new(ui.available_width(), row_h), Sense::click());
                let p = ui.painter_at(rect);
                if addr == pc {
                    p.rect_filled(rect, 3, ACCENT_BG);
                } else if response.hovered() {
                    p.rect_filled(rect, 3, RAISED);
                }
                let y = rect.center().y;
                let font = FontId::monospace(12.5);
                if session.breakpoints.contains(&addr) {
                    p.circle_filled(egui::pos2(rect.left() + 8.0, y), 4.5, CHANGED);
                } else if addr == pc {
                    p.text(egui::pos2(rect.left() + 8.0, y), Align2::CENTER_CENTER, "›", font.clone(), STRONG);
                }
                let addr_text = format!("{}:{addr:04X}", bank_label(addr, banks));
                p.text(egui::pos2(rect.left() + 20.0, y), Align2::LEFT_CENTER, addr_text, font.clone(), DIM);
                let bytes: Vec<String> =
                    (0..len).map(|i| format!("{:02X}", bus.read8(addr.wrapping_add(i)))).collect();
                p.text(
                    egui::pos2(rect.left() + 100.0, y),
                    Align2::LEFT_CENTER,
                    bytes.join(" "),
                    font.clone(),
                    Color32::from_rgb(0x55, 0x58, 0x6C),
                );
                let color = if addr == pc { STRONG } else { mnemonic_color(&text) };
                p.text(egui::pos2(rect.left() + 182.0, y), Align2::LEFT_CENTER, &text, font.clone(), color);
                if let Some(note) = annotation(bus, addr, gb.cpu().registers()) {
                    p.text(
                        egui::pos2(rect.right() - 6.0, y),
                        Align2::RIGHT_CENTER,
                        note,
                        FontId::monospace(11.5),
                        DIM,
                    );
                }
                if response.clicked() {
                    toggle = Some(addr);
                }
                response.on_hover_text("Clic : poser ou retirer un point d'arrêt");
                addr = addr.wrapping_add(len);
            }
            if let Some(addr) = toggle {
                if !session.breakpoints.remove(&addr) {
                    session.breakpoints.insert(addr);
                }
            }
        });
    }

    fn memory(&mut self, ui: &mut Ui, session: &Session) {
        let Some(gb) = &session.gb else { return };
        let bus = gb.bus();
        let regs = gb.cpu().registers();
        theme::card(ui, "Mémoire", "0000–FFFF", |ui| {
            ui.horizontal_wrapped(|ui| {
                for (name, addr) in REGIONS {
                    if chip(ui, name, false).interact(Sense::click()).clicked() {
                        self.memory_jump = Some(addr);
                    }
                }
                let field = ui.add(
                    egui::TextEdit::singleline(&mut self.memory_field)
                        .hint_text("aller à…")
                        .font(egui::TextStyle::Monospace)
                        .desired_width(80.0),
                );
                if field.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter)) {
                    self.memory_jump = parse_addr(&self.memory_field);
                }
            });
            ui.horizontal(|ui| {
                legend(ui, ACCENT_BG, "PC");
                legend(ui, BORDER, "SP");
                legend(ui, CHANGED, "vient de changer");
            });

            let row_h = 17.0;
            let mut area = egui::ScrollArea::vertical().id_salt("memoire").max_height(330.0).auto_shrink(false);
            if let Some(addr) = self.memory_jump.take() {
                let spacing = ui.spacing().item_spacing.y;
                area = area.vertical_scroll_offset((addr / 16) as f32 * (row_h + spacing));
            }
            area.show_rows(ui, row_h, 0x1000, |ui, rows| {
                for row in rows {
                    let base = (row * 16) as u16;
                    let (rect, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), row_h), Sense::hover());
                    let p = ui.painter_at(rect);
                    let font = FontId::monospace(12.0);
                    let y = rect.center().y;
                    p.text(egui::pos2(rect.left(), y), Align2::LEFT_CENTER, format!("{base:04X}"), font.clone(), DIM);
                    let cell = 21.0;
                    let x0 = rect.left() + 46.0;
                    let mut ascii = String::with_capacity(16);
                    for i in 0..16u16 {
                        let addr = base + i;
                        let value = bus.peek8(addr);
                        let x = x0 + i as f32 * cell + if i >= 8 { 6.0 } else { 0.0 };
                        let r = egui::Rect::from_min_size(egui::pos2(x - 2.0, rect.top()), Vec2::new(cell - 2.0, row_h));
                        if addr == regs.pc {
                            p.rect_filled(r, 2, ACCENT_BG);
                        }
                        if addr == regs.sp {
                            p.rect_stroke(r, 2, Stroke::new(1.0, TEXT), StrokeKind::Inside);
                        }
                        let age = session.tick.wrapping_sub(session.changed_at[addr as usize]);
                        let color = if session.changed_at[addr as usize] != 0 && age < FADE_TICKS {
                            lerp(CHANGED, TEXT, age as f32 / FADE_TICKS as f32)
                        } else if value == 0 {
                            Color32::from_rgb(0x4A, 0x4D, 0x60)
                        } else {
                            TEXT
                        };
                        p.text(egui::pos2(x, y), Align2::LEFT_CENTER, format!("{value:02X}"), font.clone(), color);
                        ascii.push(if value.is_ascii_graphic() { value as char } else { '.' });
                    }
                    p.text(
                        egui::pos2(x0 + 16.0 * cell + 14.0, y),
                        Align2::LEFT_CENTER,
                        ascii,
                        font,
                        DIM,
                    );
                }
            });
        });
    }

    fn call_stack(&mut self, ui: &mut Ui, session: &Session) {
        let Some(gb) = &session.gb else { return };
        let calls = &session.trace.calls;
        theme::card(ui, "Pile d'appels", (calls.len() + 1).to_string(), |ui| {
            let mut goto = None;
            egui::Grid::new("pile").num_columns(4).spacing([10.0, 3.0]).show(ui, |ui| {
                ui.label(dim("0"));
                ui.label(mono(format!("{:04X}", gb.cpu().pc())).color(STRONG));
                chip(ui, "PC", true);
                ui.label("");
                ui.end_row();
                for (depth, frame) in calls.iter().rev().enumerate() {
                    ui.label(dim((depth + 1).to_string()));
                    if ui.link(mono(format!("{:04X}", frame.to))).clicked() {
                        goto = Some(frame.to);
                    }
                    let kind = match frame.kind {
                        CallKind::Call => "CALL",
                        CallKind::Rst => "RST",
                        CallKind::Irq => irq_name(frame.to),
                    };
                    chip(ui, kind, frame.kind == CallKind::Irq);
                    if ui.link(mono(format!("depuis {:04X}", frame.from)).color(DIM)).clicked() {
                        goto = Some(frame.from);
                    }
                    ui.end_row();
                }
            });
            if goto.is_some() {
                self.disasm_at = goto;
            }
            ui.add_space(2.0);
            ui.label(
                RichText::new("Reconstruite en regardant chaque CALL, RST, interruption et RET.")
                    .size(10.5)
                    .color(DIM),
            );
        });
    }

    fn io_registers(&mut self, ui: &mut Ui, session: &Session) {
        let Some(gb) = &session.gb else { return };
        let bus = gb.bus();
        theme::card(ui, "Registres I/O", format!("{}", IO.len()), |ui| {
            let mut section = "";
            for reg in IO {
                if reg.section != section {
                    section = reg.section;
                    ui.add_space(3.0);
                    ui.label(RichText::new(section).size(10.5).strong().color(DIM));
                }
                let value = bus.read8(reg.addr);
                let open = self.open_io.contains(&reg.addr);
                let response = ui
                    .horizontal(|ui| {
                        let arrow = if reg.bits.is_empty() { " " } else if open { "⏷" } else { "⏵" };
                        ui.label(dim(arrow));
                        ui.label(mono(reg.name).color(STRONG));
                        ui.label(mono(format!("{:04X}", reg.addr)).color(DIM).size(11.0));
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            ui.label(mono(format!("{value:02X}")).color(ACCENT));
                        });
                    })
                    .response
                    .interact(Sense::click())
                    .on_hover_text(reg.about);
                if response.clicked() && !reg.bits.is_empty() && !self.open_io.remove(&reg.addr) {
                    self.open_io.insert(reg.addr);
                }
                if open {
                    theme::bits(ui, value as u32, 8, reg.bits, 0);
                }
            }
        });
    }
}

fn history(ui: &mut Ui, session: &Session) {
    let Some(gb) = &session.gb else { return };
    let bus = gb.bus();
    theme::card(ui, "Historique", "dernières instructions", |ui| {
        for (i, &addr) in session.trace.history.iter().rev().take(32).enumerate() {
            let (text, _) = disassemble(bus, addr);
            ui.horizontal(|ui| {
                ui.label(mono(format!("{addr:04X}")).color(if i == 0 { STRONG } else { DIM }));
                ui.label(mono(text).color(if i == 0 { STRONG } else { TEXT }));
            });
        }
    });
}

fn registers(ui: &mut Ui, session: &Session) {
    let Some(gb) = &session.gb else { return };
    let r = gb.cpu().registers();
    // Les changements depuis l'arrêt précédent, seulement quand on regarde à l'arrêt.
    let before = if session.is_running() { None } else { session.regs_before };
    theme::card(ui, "SM83", "Sharp LR35902", |ui| {
        let cells8 = [("A", r.a), ("F", r.f), ("B", r.b), ("C", r.c), ("D", r.d), ("E", r.e), ("H", r.h), ("L", r.l)];
        let old8 = before.map(|b| [b.a, b.f, b.b, b.c, b.d, b.e, b.h, b.l]);
        egui::Grid::new("registres").num_columns(2).spacing([6.0, 6.0]).show(ui, |ui| {
            for (i, (name, value)) in cells8.iter().enumerate() {
                let changed = old8.is_some_and(|o| o[i] != *value);
                reg_cell(ui, name, &format!("${value:02X}"), changed);
                if i % 2 == 1 {
                    ui.end_row();
                }
            }
            reg_cell(ui, "SP", &format!("${:04X}", r.sp), before.is_some_and(|b| b.sp != r.sp));
            reg_cell(ui, "PC", &format!("${:04X}", r.pc), before.is_some_and(|b| b.pc != r.pc));
            ui.end_row();
        });
        ui.add_space(4.0);
        ui.horizontal_wrapped(|ui| {
            for (i, flag) in ["Z", "N", "H", "C"].iter().enumerate() {
                chip(ui, flag, r.f & (0x80 >> i) != 0);
            }
            ui.add_space(6.0);
            chip(ui, "IME", r.ime);
            chip(ui, "HALT", r.halted);
        });
        ui.add_space(2.0);
        let hl = u16::from_be_bytes([r.h, r.l]);
        theme::kv(ui, "(HL)", mono(format!("[{hl:04X}] = {:02X}", gb.bus().peek8(hl))));
        theme::kv(ui, "pile", mono(stack_preview(gb.bus(), r)));
    });
}

fn interrupts(ui: &mut Ui, session: &Session) {
    let Some(gb) = &session.gb else { return };
    let bus = gb.bus();
    let (ie, iflag) = (bus.read8(0xFFFF), bus.read8(0xFF0F));
    let ime = gb.cpu().registers().ime;
    theme::card(ui, "Interruptions", if ime { "IME = 1" } else { "IME = 0" }, |ui| {
        egui::Grid::new("interruptions").num_columns(5).spacing([10.0, 3.0]).show(ui, |ui| {
            for head in ["", "IE", "IF", "vecteur", ""] {
                ui.label(dim(head).size(10.5));
            }
            ui.end_row();
            for (bit, name) in ["VBlank", "STAT", "Timer", "Série", "Joypad"].iter().enumerate() {
                let (e, f) = (ie >> bit & 1 == 1, iflag >> bit & 1 == 1);
                ui.label(mono(*name));
                ui.label(mono(if e { "1" } else { "·" }).color(if e { STRONG } else { DIM }));
                ui.label(mono(if f { "1" } else { "·" }).color(if f { CHANGED } else { DIM }));
                ui.label(mono(format!("{:04X}", 0x40 + 8 * bit)).color(DIM));
                if e && f {
                    ui.label(RichText::new(if ime { "va sonner" } else { "attend IME" }).size(10.5).color(CHANGED));
                } else {
                    ui.label("");
                }
                ui.end_row();
            }
        });
    });
}

fn timer(ui: &mut Ui, session: &Session) {
    let Some(gb) = &session.gb else { return };
    let bus = gb.bus();
    let counter = bus.timer().counter();
    let tac = bus.read8(0xFF07);
    let (bit, hz) = match tac & 3 {
        0 => (9, "4 096 Hz"),
        1 => (3, "262 144 Hz"),
        2 => (5, "65 536 Hz"),
        _ => (7, "16 384 Hz"),
    };
    let on = tac & 4 != 0;
    theme::card(ui, "Timer", if on { hz } else { "arrêté" }, |ui| {
        ui.label(dim("Compteur interne : DIV = 8 bits du haut, encadré = bit suivi par TIMA").size(10.5));
        theme::bits(ui, counter as u32, 16, &[], if on { 1 << bit } else { 0 });
        egui::Grid::new("timer").num_columns(4).spacing([14.0, 2.0]).show(ui, |ui| {
            for (name, addr) in [("DIV", 0xFF04), ("TIMA", 0xFF05), ("TMA", 0xFF06), ("TAC", 0xFF07)] {
                ui.vertical(|ui| {
                    ui.label(dim(name).size(10.5));
                    ui.label(mono(format!("{:02X}", bus.read8(addr))).color(STRONG));
                });
            }
            ui.end_row();
        });
    });
}

fn reg_cell(ui: &mut Ui, name: &str, value: &str, changed: bool) {
    egui::Frame::new().fill(RAISED).corner_radius(4).inner_margin(egui::Margin::symmetric(8, 4)).show(ui, |ui| {
        ui.set_min_width(96.0);
        ui.horizontal(|ui| {
            ui.label(dim(name));
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                ui.label(mono(value).size(14.0).color(if changed { CHANGED } else { STRONG }));
            });
        });
    });
}

fn legend(ui: &mut Ui, color: Color32, text: &str) {
    let (rect, _) = ui.allocate_exact_size(Vec2::splat(10.0), Sense::hover());
    ui.painter().rect_filled(rect, 2, color);
    ui.label(RichText::new(text).size(10.5).color(DIM));
}

/// Les 4 mots du haut de la pile.
fn stack_preview(bus: &Bus, r: Registers) -> String {
    (0..4u16)
        .map(|i| format!("{:04X}", bus.read16(r.sp.wrapping_add(i * 2))))
        .collect::<Vec<_>>()
        .join(" ")
}

/// La banque d'où vient une adresse de ROM (« 00 », « 05 »), ou la zone sinon.
fn bank_label(addr: u16, banks: retro_emu::mbc::Banks) -> String {
    match addr {
        0x0000..=0x3FFF => format!("{:02X}", banks.rom0),
        0x4000..=0x7FFF => format!("{:02X}", banks.romx),
        0x8000..=0x9FFF => "VR".to_string(),
        0xC000..=0xDFFF => "WR".to_string(),
        0xFF80..=0xFFFE => "HR".to_string(),
        _ => "--".to_string(),
    }
}

/// Une adresse un peu avant `addr` d'où le décodage retombe pile sur `addr`
/// (on ne peut pas désassembler à l'envers : on essaie plusieurs départs).
fn start_before(bus: &Bus, addr: u16, lines: usize) -> u16 {
    for back in (1..=lines as u16 * 3).rev() {
        let start = addr.wrapping_sub(back);
        let mut at = start;
        let mut count = 0;
        while count <= lines && at != addr && addr.wrapping_sub(at) <= back {
            at = at.wrapping_add(disassemble(bus, at).1);
            count += 1;
        }
        if at == addr && count == lines {
            return start;
        }
    }
    addr
}

/// Une précision à droite de la ligne : destination d'un saut, valeur lue en mémoire.
fn annotation(bus: &Bus, addr: u16, r: Registers) -> Option<String> {
    let op = bus.read8(addr);
    let n8 = bus.read8(addr.wrapping_add(1));
    let n16 = bus.read16(addr.wrapping_add(1));
    match op {
        0x18 | 0x20 | 0x28 | 0x30 | 0x38 => {
            Some(format!("→ {:04X}", addr.wrapping_add(2).wrapping_add(n8 as i8 as i16 as u16)))
        }
        0xC3 | 0xC2 | 0xCA | 0xD2 | 0xDA | 0xCD | 0xC4 | 0xCC | 0xD4 | 0xDC => Some(format!("→ {n16:04X}")),
        0xC7 | 0xCF | 0xD7 | 0xDF | 0xE7 | 0xEF | 0xF7 | 0xFF => Some(format!("→ {:04X}", op & 0x38)),
        0xE0 | 0xF0 => {
            let port = 0xFF00 | n8 as u16;
            let name = IO.iter().find(|reg| reg.addr == port).map_or("", |reg| reg.name);
            Some(format!("{name} = {:02X}", bus.peek8(port)))
        }
        0xEA | 0xFA => Some(format!("[{n16:04X}] = {:02X}", bus.peek8(n16))),
        _ if addr == r.pc && disassemble(bus, addr).0.contains("(HL") => {
            let hl = u16::from_be_bytes([r.h, r.l]);
            Some(format!("HL = {hl:04X}"))
        }
        _ => None,
    }
}

fn mnemonic_color(text: &str) -> Color32 {
    let word = text.split_whitespace().next().unwrap_or("");
    match word {
        "JP" | "JR" | "CALL" | "RET" | "RETI" | "RST" => Color32::from_rgb(0xE8, 0xB0, 0x4A),
        "LD" | "LDH" | "PUSH" | "POP" => TEXT,
        "HALT" | "STOP" | "DI" | "EI" => CHANGED,
        _ => Color32::from_rgb(0x9F, 0xC8, 0xF0),
    }
}

fn irq_name(vector: u16) -> &'static str {
    match vector {
        0x40 => "VBLANK",
        0x48 => "STAT",
        0x50 => "TIMER",
        0x58 => "SÉRIE",
        _ => "JOYPAD",
    }
}

fn lerp(a: Color32, b: Color32, t: f32) -> Color32 {
    let mix = |x: u8, y: u8| (x as f32 + (y as f32 - x as f32) * t) as u8;
    Color32::from_rgb(mix(a.r(), b.r()), mix(a.g(), b.g()), mix(a.b(), b.b()))
}

pub struct IoReg {
    pub addr: u16,
    pub name: &'static str,
    pub section: &'static str,
    pub about: &'static str,
    /// Nom de chaque bit, du bit 7 au bit 0 (vide : pas de détail par bit).
    pub bits: &'static [&'static str],
}

const fn io(addr: u16, name: &'static str, section: &'static str, about: &'static str, bits: &'static [&'static str]) -> IoReg {
    IoReg { addr, name, section, about, bits }
}

pub const IO: [IoReg; 21] = [
    io(0xFF00, "P1", "JOYPAD", "Boutons : rangée choisie (bits 4-5), état (bits 0-3), 0 = enfoncé", &["–", "–", "actions", "directions", "Bas", "Haut", "Gauche", "Droite"]),
    io(0xFF01, "SB", "SÉRIE", "Octet à envoyer sur le câble Link", &[]),
    io(0xFF02, "SC", "SÉRIE", "Contrôle du port série", &["départ", "–", "–", "–", "–", "–", "–", "horloge"]),
    io(0xFF04, "DIV", "TIMER", "Octet haut du compteur interne", &[]),
    io(0xFF05, "TIMA", "TIMER", "Compteur du timer", &[]),
    io(0xFF06, "TMA", "TIMER", "Valeur de rechargement de TIMA", &[]),
    io(0xFF07, "TAC", "TIMER", "Marche et vitesse du timer", &["–", "–", "–", "–", "–", "marche", "vit.", "vit."]),
    io(0xFF0F, "IF", "INTERRUPTIONS", "Interruptions en attente", &["–", "–", "–", "Joypad", "Série", "Timer", "STAT", "VBlank"]),
    io(0xFFFF, "IE", "INTERRUPTIONS", "Interruptions autorisées", &["–", "–", "–", "Joypad", "Série", "Timer", "STAT", "VBlank"]),
    io(0xFF40, "LCDC", "PPU", "Contrôle de l'écran", &["écran", "carte W", "window", "tuiles", "carte BG", "8×16", "sprites", "fond"]),
    io(0xFF41, "STAT", "PPU", "État de la PPU et sources de l'interruption STAT", &["1", "LYC", "mode 2", "mode 1", "mode 0", "LY=LYC", "mode", "mode"]),
    io(0xFF42, "SCY", "PPU", "Défilement vertical du fond", &[]),
    io(0xFF43, "SCX", "PPU", "Défilement horizontal du fond", &[]),
    io(0xFF44, "LY", "PPU", "Ligne en cours (0 à 153)", &[]),
    io(0xFF45, "LYC", "PPU", "Ligne comparée à LY", &[]),
    io(0xFF46, "DMA", "PPU", "Copie de 160 octets vers l'OAM", &[]),
    io(0xFF47, "BGP", "PPU", "Palette du fond", &["c3", "c3", "c2", "c2", "c1", "c1", "c0", "c0"]),
    io(0xFF48, "OBP0", "PPU", "Palette 0 des sprites", &["c3", "c3", "c2", "c2", "c1", "c1", "c0", "c0"]),
    io(0xFF49, "OBP1", "PPU", "Palette 1 des sprites", &["c3", "c3", "c2", "c2", "c1", "c1", "c0", "c0"]),
    io(0xFF4A, "WY", "PPU", "Ligne où commence la window", &[]),
    io(0xFF4B, "WX", "PPU", "Colonne de la window + 7", &[]),
];
