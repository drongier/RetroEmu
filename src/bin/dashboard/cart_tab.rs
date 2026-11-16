//! Onglet Cartouche : le header, et les banques que le MBC montre au CPU.

use eframe::egui::{self, Align2, FontId, Rect, RichText, Sense, Stroke, StrokeKind, Ui, Vec2, pos2};

use crate::session::Session;
use crate::theme::{self, ACCENT, ACCENT_BG, BORDER, CHANGED, DIM, GOOD, RAISED, STRONG, mono};
use crate::view;

pub fn show(ui: &mut Ui, session: &Session) {
    let Some(gb) = &session.gb else { return };
    let cart = gb.bus().cartridge();
    let h = &cart.header;
    let banks = cart.banks();
    view::columns(ui, &[1.0, 1.4], |column, ui| match column {
        0 => {
            theme::card(ui, "En-tête", "0134–014F", |ui| {
                ui.label(RichText::new(&h.title).size(20.0).strong().color(ACCENT));
                ui.add_space(4.0);
                theme::kv(ui, "type (0147)", mono(format!("{:02X} · {}", h.cartridge_type, h.cartridge_type_name())));
                theme::kv(ui, "ROM (0148)", mono(format!("{:02X} · {} Kio", h.rom_size_code, h.rom_size() / 1024)));
                theme::kv(ui, "RAM (0149)", mono(format!("{:02X} · {} Kio", h.ram_size_code, h.ram_size() / 1024)));
                theme::kv(
                    ui,
                    "CGB (0143)",
                    mono(match h.cgb_flag {
                        0xC0 => "C0 · Game Boy Color uniquement".to_string(),
                        0x80 => "80 · compatible couleur".to_string(),
                        flag => format!("{flag:02X} · Game Boy classique"),
                    }),
                );
                theme::kv(ui, "pile", mono(if h.has_battery() { "oui" } else { "non" }));
                let ok = h.checksum_ok();
                theme::kv(
                    ui,
                    "checksum (014D)",
                    mono(format!(
                        "lu {:02X} · calculé {:02X} {}",
                        h.header_checksum,
                        h.computed_checksum,
                        if ok { "✔" } else { "✘" }
                    ))
                    .color(if ok { GOOD } else { CHANGED }),
                );
            });
            theme::card(ui, "Fichiers", "", |ui| {
                if let Some(path) = &session.rom_path {
                    ui.label(theme::dim("ROM"));
                    ui.label(mono(path.display().to_string()).size(11.0));
                }
                ui.label(theme::dim("Sauvegarde"));
                match cart.save_path() {
                    Some(path) => ui.label(mono(path.display().to_string()).size(11.0)),
                    None => ui.label(theme::dim("aucune (pas de pile ou pas de RAM)")),
                };
            });
        }
        _ => {
            let rom_banks = (h.rom_size() / 0x4000).max(2);
            theme::card(ui, "Banques de ROM", format!("{rom_banks} × 16 Kio"), |ui| {
                ui.horizontal(|ui| {
                    theme::kv(ui, "0000–3FFF", mono(format!("banque {:02X}", banks.rom0)).color(STRONG));
                });
                ui.horizontal(|ui| {
                    theme::kv(ui, "4000–7FFF", mono(format!("banque {:02X}", banks.romx)).color(ACCENT));
                });
                bank_grid(ui, rom_banks, |i| {
                    if i == banks.romx {
                        Some(ACCENT)
                    } else if i == banks.rom0 {
                        Some(STRONG)
                    } else {
                        None
                    }
                });
            });
            let ram_banks = h.ram_size() / 0x2000;
            theme::card(ui, "RAM de la cartouche", format!("A000–BFFF · {} Kio", h.ram_size() / 1024), |ui| {
                match banks.ram {
                    Some(bank) => theme::kv(ui, "état", mono(format!("ouverte · banque {bank:02X}")).color(GOOD)),
                    None => theme::kv(ui, "état", mono("fermée : lecture FF, écriture perdue").color(DIM)),
                }
                if ram_banks > 0 {
                    bank_grid(ui, ram_banks, |i| (banks.ram == Some(i)).then_some(ACCENT));
                }
                ui.label(theme::dim("Le jeu l'ouvre en écrivant 0x0A en 0000–1FFF, et la referme après.").size(10.5));
            });
        }
    });
}

/// Une case par banque ; `color(i)` colore celles qui sont visibles.
fn bank_grid(ui: &mut Ui, count: usize, color: impl Fn(usize) -> Option<egui::Color32>) {
    let per_row = 16;
    let gap = 3.0;
    let cell = ((ui.available_width() - gap * (per_row as f32 - 1.0)) / per_row as f32).min(34.0);
    let rows = count.div_ceil(per_row);
    let (rect, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), rows as f32 * (cell + gap)), Sense::hover());
    let p = ui.painter_at(rect);
    for i in 0..count {
        let r = Rect::from_min_size(
            pos2(rect.left() + (i % per_row) as f32 * (cell + gap), rect.top() + (i / per_row) as f32 * (cell + gap)),
            Vec2::splat(cell),
        );
        let c = color(i);
        p.rect_filled(r, 3, if c.is_some() { ACCENT_BG } else { RAISED });
        p.rect_stroke(r, 3, Stroke::new(1.0, c.unwrap_or(BORDER)), StrokeKind::Inside);
        p.text(
            r.center(),
            Align2::CENTER_CENTER,
            format!("{i:02X}"),
            FontId::monospace((cell * 0.38).min(11.0)),
            c.unwrap_or(DIM),
        );
    }
}
