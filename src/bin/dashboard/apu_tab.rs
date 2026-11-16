//! Onglet APU : la place du son. Le son n'est pas encore émulé : pour l'instant, l'onglet
//! montre ses registres (qui se lisent 0xFF) et ce qui viendra s'afficher ici.

use eframe::egui::{RichText, Sense, Stroke, StrokeKind, Ui, Vec2};

use crate::session::Session;
use crate::theme::{self, ACCENT, BORDER, DIM, RAISED, STRONG, dim, mono};
use crate::view;

/// Les registres du son : adresse, nom, rôle.
const REGISTERS: [(u16, &str, &str); 21] = [
    (0xFF10, "NR10", "voie 1 · balayage"),
    (0xFF11, "NR11", "voie 1 · durée, rapport cyclique"),
    (0xFF12, "NR12", "voie 1 · enveloppe"),
    (0xFF13, "NR13", "voie 1 · période (bas)"),
    (0xFF14, "NR14", "voie 1 · période (haut), départ"),
    (0xFF16, "NR21", "voie 2 · durée, rapport cyclique"),
    (0xFF17, "NR22", "voie 2 · enveloppe"),
    (0xFF18, "NR23", "voie 2 · période (bas)"),
    (0xFF19, "NR24", "voie 2 · période (haut), départ"),
    (0xFF1A, "NR30", "voie 3 · marche"),
    (0xFF1B, "NR31", "voie 3 · durée"),
    (0xFF1C, "NR32", "voie 3 · volume"),
    (0xFF1D, "NR33", "voie 3 · période (bas)"),
    (0xFF1E, "NR34", "voie 3 · période (haut), départ"),
    (0xFF20, "NR41", "voie 4 · durée"),
    (0xFF21, "NR42", "voie 4 · enveloppe"),
    (0xFF22, "NR43", "voie 4 · fréquence du bruit"),
    (0xFF23, "NR44", "voie 4 · départ"),
    (0xFF24, "NR50", "volume général G/D"),
    (0xFF25, "NR51", "voies vers gauche et droite"),
    (0xFF26, "NR52", "marche générale, voies actives"),
];

const VOICES: [(&str, &str); 4] = [
    ("Voie 1", "onde carrée + balayage"),
    ("Voie 2", "onde carrée"),
    ("Voie 3", "onde libre (Wave RAM)"),
    ("Voie 4", "bruit"),
];

pub fn show(ui: &mut Ui, session: &Session) {
    let Some(gb) = &session.gb else { return };
    let bus = gb.bus();
    view::columns(ui, &[1.6, 1.0], |column, ui| match column {
        0 => {
            theme::card(ui, "Son", "pas encore émulé", |ui| {
                ui.label(
                    RichText::new("L'APU est la prochaine étape de RetroEmu.")
                        .size(15.0)
                        .strong()
                        .color(STRONG),
                );
                ui.label(
                    "Pour l'instant, le bus ne branche rien entre FF10 et FF3F : chaque lecture renvoie 0xFF \
                     et chaque écriture est perdue. Les jeux tournent quand même, en silence.",
                );
                ui.add_space(4.0);
                ui.label(dim("Ici viendront s'afficher, voie par voie :"));
            });
            for (name, kind) in VOICES {
                theme::card(ui, name, kind, |ui| {
                    // L'emplacement de l'oscilloscope de la voie.
                    let (rect, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 46.0), Sense::hover());
                    let p = ui.painter_at(rect);
                    p.rect_filled(rect, 4, RAISED);
                    p.line_segment(
                        [egui_pos(rect.left(), rect.center().y), egui_pos(rect.right(), rect.center().y)],
                        Stroke::new(1.0, BORDER),
                    );
                    p.text(
                        rect.center(),
                        eframe::egui::Align2::CENTER_CENTER,
                        "oscilloscope · période · volume · enveloppe",
                        eframe::egui::FontId::proportional(11.0),
                        DIM,
                    );
                });
            }
        }
        _ => {
            theme::card(ui, "Registres audio", "FF10–FF26", |ui| {
                for (addr, name, about) in REGISTERS {
                    ui.horizontal(|ui| {
                        ui.label(mono(name).color(STRONG));
                        ui.label(mono(format!("{addr:04X}")).color(DIM).size(11.0));
                        ui.label(dim(about).size(10.5));
                        ui.with_layout(eframe::egui::Layout::right_to_left(eframe::egui::Align::Center), |ui| {
                            ui.label(mono(format!("{:02X}", bus.read8(addr))).color(ACCENT));
                        });
                    });
                }
            });
            theme::card(ui, "Wave RAM", "FF30–FF3F · 32 échantillons de 4 bits", |ui| {
                let (rect, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 70.0), Sense::hover());
                let p = ui.painter_at(rect);
                p.rect_stroke(rect, 4, Stroke::new(1.0, BORDER), StrokeKind::Inside);
                let w = rect.width() / 32.0;
                for i in 0..32u16 {
                    let byte = bus.read8(0xFF30 + i / 2);
                    let sample = if i % 2 == 0 { byte >> 4 } else { byte & 0x0F };
                    let h = (sample as f32 + 1.0) / 16.0 * (rect.height() - 6.0);
                    p.rect_filled(
                        eframe::egui::Rect::from_min_size(
                            egui_pos(rect.left() + i as f32 * w + 1.0, rect.bottom() - 3.0 - h),
                            Vec2::new(w - 2.0, h),
                        ),
                        1,
                        ACCENT,
                    );
                }
            });
        }
    });
}

fn egui_pos(x: f32, y: f32) -> eframe::egui::Pos2 {
    eframe::egui::pos2(x, y)
}
