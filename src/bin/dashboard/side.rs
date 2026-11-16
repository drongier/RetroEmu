//! La colonne de gauche, visible dans tous les onglets : contrôles, points d'arrêt, écran.

use eframe::egui::{self, RichText};

use crate::session::{Run, Session, Target};
use crate::theme::{self, ACCENT, DIM, chip, dim, mono};
use crate::view::{self, Textures};

const TARGETS: [Target; 5] = [Target::Line, Target::VBlank, Target::Interrupt, Target::Frame, Target::Return];

#[derive(Default)]
pub struct SideView {
    /// Le champ « adresse » des points d'arrêt.
    new_breakpoint: String,
}

pub fn toggle_pause(session: &mut Session) {
    if session.is_running() {
        session.pause();
    } else {
        session.resume(Run::Running);
    }
}

/// Parse une adresse tapée en hexadécimal (« 0150 », « $0150 », « 0x0150 »).
pub fn parse_addr(text: &str) -> Option<u16> {
    let t = text.trim().trim_start_matches('$').trim_start_matches("0x").trim_start_matches("0X");
    u16::from_str_radix(t, 16).ok()
}

impl SideView {
    /// Renvoie `true` si l'utilisateur demande à ouvrir une ROM.
    pub fn show(&mut self, ui: &mut egui::Ui, session: &mut Session, textures: &mut Textures) -> bool {
        let mut open = false;
        let loaded = session.gb.is_some();

        theme::card(ui, "Contrôles", "", |ui| {
            ui.horizontal(|ui| {
                ui.add_enabled_ui(loaded, |ui| {
                    let (icon, tip) = if session.is_running() { ("⏸", "Pause (P)") } else { ("⏵", "Lecture (P)") };
                    if ui.button(RichText::new(icon).size(16.0)).on_hover_text(tip).clicked() {
                        toggle_pause(session);
                    }
                    if ui.button(RichText::new("⏭").size(16.0)).on_hover_text("Une instruction (N)").clicked() {
                        session.step();
                    }
                    if ui.button(RichText::new("⟲").size(16.0)).on_hover_text("Recharger la ROM").clicked() {
                        if let Some(path) = session.rom_path.clone() {
                            let _ = session.load(&path);
                        }
                    }
                });
                if ui.button("Ouvrir…").on_hover_text("Ouvrir une ROM").clicked() {
                    open = true;
                }
            });
            ui.add_space(4.0);
            ui.horizontal_wrapped(|ui| {
                ui.label(dim("jusqu'à"));
                for target in TARGETS {
                    let on = session.run == Run::Until(target);
                    if chip(ui, target.label(), on).interact(egui::Sense::click()).clicked() && loaded {
                        session.resume(Run::Until(target));
                    }
                }
            });
            if let Some(reason) = &session.stop_reason {
                ui.label(RichText::new(reason).color(theme::CHANGED));
            }
        });

        theme::card(ui, "Points d'arrêt", session.breakpoints.len().to_string(), |ui| {
            ui.horizontal(|ui| {
                let field = ui.add(
                    egui::TextEdit::singleline(&mut self.new_breakpoint)
                        .hint_text("adresse… (0150)")
                        .font(egui::TextStyle::Monospace)
                        .desired_width(120.0),
                );
                let enter = field.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter));
                if ui.button("Ajouter").clicked() || enter {
                    if let Some(addr) = parse_addr(&self.new_breakpoint) {
                        session.breakpoints.insert(addr);
                        self.new_breakpoint.clear();
                    }
                }
            });
            if session.breakpoints.is_empty() {
                ui.label(dim("Aucun. Clique sur une ligne du désassemblage pour en poser un."));
            }
            let mut remove = None;
            for &addr in &session.breakpoints {
                ui.horizontal(|ui| {
                    ui.label(RichText::new("●").color(theme::CHANGED));
                    ui.label(mono(format!("PC = {addr:04X}")));
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui.small_button("✕").clicked() {
                            remove = Some(addr);
                        }
                    });
                });
            }
            if let Some(addr) = remove {
                session.breakpoints.remove(&addr);
            }
        });

        theme::card(ui, "Écran", "160×144", |ui| {
            if let Some(gb) = &session.gb {
                let texture = textures.set(ui.ctx(), "ecran", view::screen_image(gb.framebuffer()));
                view::image(ui, texture, 4.0);
                ui.label(
                    RichText::new("Flèches · X = A · Z = B · Entrée = Start · Retour arrière = Select · P = pause · N = pas")
                        .size(10.5)
                        .color(DIM),
                );
            } else {
                ui.label(dim("Pas de ROM chargée."));
            }
        });

        if let Some(gb) = &session.gb {
            theme::card(ui, "Cartouche", "", |ui| {
                let header = &gb.bus().cartridge().header;
                ui.label(RichText::new(&header.title).strong().size(15.0).color(ACCENT));
                theme::kv(ui, "Type", mono(header.cartridge_type_name()));
                theme::kv(ui, "ROM", mono(format!("{} Kio", header.rom_size() / 1024)));
                theme::kv(ui, "RAM", mono(format!("{} Kio", header.ram_size() / 1024)));
            });
        }
        open
    }
}
