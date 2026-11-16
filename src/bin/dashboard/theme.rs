//! L'allure du dashboard : couleurs, style egui, et les petits éléments répétés partout
//! (panneau repliable, puce, bande de bits, ligne clé → valeur).

use eframe::egui::{
    self, Color32, CornerRadius, FontId, Margin, RichText, Sense, Stroke, StrokeKind, Ui, Vec2,
};

pub const BG: Color32 = Color32::from_rgb(0x0E, 0x0F, 0x14);
pub const PANEL: Color32 = Color32::from_rgb(0x16, 0x17, 0x1F);
pub const RAISED: Color32 = Color32::from_rgb(0x20, 0x22, 0x2E);
pub const BORDER: Color32 = Color32::from_rgb(0x2A, 0x2C, 0x3C);
pub const TEXT: Color32 = Color32::from_rgb(0xC9, 0xCB, 0xD6);
pub const STRONG: Color32 = Color32::from_rgb(0xEE, 0xEF, 0xF5);
pub const DIM: Color32 = Color32::from_rgb(0x70, 0x73, 0x88);
pub const ACCENT: Color32 = Color32::from_rgb(0x8B, 0x6C, 0xFF);
pub const ACCENT_BG: Color32 = Color32::from_rgb(0x34, 0x2A, 0x6E);
/// Une valeur qui vient de changer.
pub const CHANGED: Color32 = Color32::from_rgb(0xFF, 0x8A, 0x7A);
pub const GOOD: Color32 = Color32::from_rgb(0x7F, 0xCC, 0x99);
pub const WARN: Color32 = Color32::from_rgb(0xE8, 0xB0, 0x4A);

/// Les 4 verts de l'écran DMG, de la teinte 0 (la plus claire) à la teinte 3 (comme `main.rs`).
pub const DMG: [Color32; 4] = [
    Color32::from_rgb(224, 248, 208),
    Color32::from_rgb(136, 192, 112),
    Color32::from_rgb(52, 104, 86),
    Color32::from_rgb(8, 24, 32),
];

/// Couleur de chaque mode de la PPU (0 HBlank, 1 VBlank, 2 OAM scan, 3 dessin).
pub const MODE_COLORS: [Color32; 4] = [
    Color32::from_rgb(0x2F, 0x6E, 0x55),
    Color32::from_rgb(0x4A, 0x3F, 0x7A),
    Color32::from_rgb(0x8A, 0x63, 0x1E),
    Color32::from_rgb(0x2E, 0x55, 0x9E),
];

pub fn apply(ctx: &egui::Context) {
    ctx.all_styles_mut(|style| {
        let v = &mut style.visuals;
        *v = egui::Visuals::dark();
        v.panel_fill = BG;
        v.window_fill = PANEL;
        v.extreme_bg_color = BG;
        v.faint_bg_color = RAISED;
        v.override_text_color = Some(TEXT);
        v.selection.bg_fill = ACCENT_BG;
        v.selection.stroke = Stroke::new(1.0, ACCENT);
        v.hyperlink_color = ACCENT;
        v.widgets.noninteractive.bg_stroke = Stroke::new(1.0, BORDER);
        for w in [&mut v.widgets.inactive, &mut v.widgets.hovered, &mut v.widgets.active] {
            w.corner_radius = CornerRadius::same(4);
        }
        v.widgets.inactive.weak_bg_fill = RAISED;
        v.widgets.inactive.bg_fill = RAISED;
        v.widgets.hovered.weak_bg_fill = Color32::from_rgb(0x2C, 0x2F, 0x40);
        v.widgets.active.weak_bg_fill = ACCENT_BG;
        style.spacing.item_spacing = Vec2::new(6.0, 4.0);
        style.spacing.button_padding = Vec2::new(8.0, 3.0);
        style.text_styles.insert(egui::TextStyle::Body, FontId::proportional(13.0));
        style.text_styles.insert(egui::TextStyle::Button, FontId::proportional(13.0));
        style.text_styles.insert(egui::TextStyle::Monospace, FontId::monospace(12.5));
        style.text_styles.insert(egui::TextStyle::Small, FontId::proportional(10.5));
    });
}

/// Texte à chasse fixe.
pub fn mono(text: impl Into<String>) -> RichText {
    RichText::new(text).monospace()
}

pub fn dim(text: impl Into<String>) -> RichText {
    RichText::new(text).color(DIM)
}

/// Un panneau repliable, comme ceux de Sly : un titre en capitales, une précision en gris.
pub fn card<R>(ui: &mut Ui, title: &str, detail: impl Into<String>, add: impl FnOnce(&mut Ui) -> R) {
    let detail = detail.into();
    egui::Frame::new()
        .fill(PANEL)
        .stroke(Stroke::new(1.0, BORDER))
        .corner_radius(6)
        .inner_margin(Margin::symmetric(10, 8))
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            let id = ui.make_persistent_id(("card", title));
            egui::collapsing_header::CollapsingState::load_with_default_open(ui.ctx(), id, true)
                .show_header(ui, |ui| {
                    ui.label(RichText::new(title.to_uppercase()).strong().size(11.5).color(STRONG));
                    if !detail.is_empty() {
                        ui.label(mono(detail).color(DIM).size(11.5));
                    }
                })
                .body_unindented(|ui| {
                    ui.add_space(4.0);
                    add(ui)
                });
        });
    ui.add_space(6.0);
}

/// Une petite étiquette arrondie, allumée ou éteinte (drapeaux, bits de LCDC…).
/// Dessinée d'un bloc pour que les rangées d'étiquettes passent à la ligne proprement.
pub fn chip(ui: &mut Ui, text: &str, on: bool) -> egui::Response {
    let (fill, color) = if on { (ACCENT_BG, STRONG) } else { (RAISED, DIM) };
    let galley = ui.painter().layout_no_wrap(text.to_string(), FontId::monospace(11.5), color);
    let (rect, response) = ui.allocate_exact_size(galley.size() + Vec2::new(12.0, 4.0), Sense::click());
    let painter = ui.painter();
    painter.rect(rect, 4, fill, Stroke::new(1.0, if on { ACCENT } else { BORDER }), StrokeKind::Inside);
    painter.galley(rect.center() - galley.size() / 2.0, galley, color);
    response
}

/// Une ligne « clé  valeur », la valeur alignée à droite.
pub fn kv(ui: &mut Ui, key: &str, value: RichText) {
    ui.horizontal(|ui| {
        ui.label(dim(key));
        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| ui.label(value));
    });
}

/// Les `n` bits de `value`, du plus fort au plus faible, comme sur la page Game Boy éclatée.
/// `labels` (facultatif) nomme chaque bit, dans le même ordre ; `mark` encadre certains bits.
pub fn bits(ui: &mut Ui, value: u32, n: u32, labels: &[&str], mark: u32) {
    let gap = 2.0;
    let width = ui.available_width();
    let cell = ((width - gap * (n as f32 - 1.0)) / n as f32).clamp(10.0, 26.0);
    let label_h = if labels.is_empty() { 0.0 } else { 12.0 };
    let (rect, _) =
        ui.allocate_exact_size(Vec2::new(width, 11.0 + cell + label_h), Sense::hover());
    let p = ui.painter_at(rect);
    for i in 0..n {
        let bit = n - 1 - i;
        let on = (value >> bit) & 1 == 1;
        let x = rect.left() + i as f32 * (cell + gap);
        let idx = egui::pos2(x + cell / 2.0, rect.top() + 5.0);
        p.text(idx, egui::Align2::CENTER_CENTER, bit.to_string(), FontId::monospace(9.0), DIM);
        let r = egui::Rect::from_min_size(egui::pos2(x, rect.top() + 11.0), Vec2::splat(cell));
        p.rect_filled(r, 3, if on { DMG[3] } else { DMG[0] });
        p.text(
            r.center(),
            egui::Align2::CENTER_CENTER,
            if on { "1" } else { "0" },
            FontId::monospace((cell * 0.55).min(13.0)),
            if on { DMG[0] } else { DMG[2] },
        );
        if (mark >> bit) & 1 == 1 {
            p.rect_stroke(r.expand(1.5), 3, Stroke::new(2.0, ACCENT), StrokeKind::Outside);
        }
        if let Some(label) = labels.get(i as usize) {
            p.text(
                egui::pos2(r.center().x, r.bottom() + 7.0),
                egui::Align2::CENTER_CENTER,
                *label,
                FontId::proportional(9.0),
                DIM,
            );
        }
    }
}
