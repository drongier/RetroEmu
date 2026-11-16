//! Onglet PPU : tuiles, cartes du fond, sprites, chronologie d'une image, registres, palettes.

use eframe::egui::{self, Align2, Color32, FontId, Rect, RichText, Sense, Stroke, StrokeKind, Ui, Vec2, pos2};
use retro_emu::ppu::{SCREEN_HEIGHT, SCREEN_WIDTH};

use crate::session::Session;
use crate::theme::{self, ACCENT, BORDER, CHANGED, DIM, DMG, MODE_COLORS, RAISED, STRONG, chip, dim, mono};
use crate::view::{self, Textures, shade, tile_color};

const MODE_NAMES: [&str; 4] = ["HBlank", "VBlank", "OAM scan", "Dessin"];

#[derive(Debug, Clone, Copy, PartialEq, Default)]
enum TilePalette {
    #[default]
    Bgp,
    Obp0,
    Obp1,
    Raw,
}

#[derive(Default)]
pub struct PpuView {
    palette: TilePalette,
    /// Tuile sélectionnée (0 à 383).
    tile: Option<usize>,
    /// Carte affichée : `None` = celle du fond selon LCDC, sinon 0x9800 ou 0x9C00.
    map: Option<u16>,
    sprite: Option<usize>,
}

impl PpuView {
    pub fn show(&mut self, ui: &mut Ui, session: &Session, textures: &mut Textures) {
        view::columns(ui, &[1.15, 1.25, 1.0], |column, ui| match column {
            0 => {
                self.tiles(ui, session, textures);
                self.sprites(ui, session);
            }
            1 => {
                self.map(ui, session, textures);
                timeline(ui, session);
            }
            _ => {
                state(ui, session);
                palettes(ui, session);
            }
        });
    }

    fn tiles(&mut self, ui: &mut Ui, session: &Session, textures: &mut Textures) {
        let Some(gb) = &session.gb else { return };
        let bus = gb.bus();
        let vram = bus.ppu().vram();
        theme::card(ui, "Tuiles", "384 × 8×8 · 2 bits/pixel", |ui| {
            ui.horizontal(|ui| {
                for (p, name) in [
                    (TilePalette::Bgp, "BGP"),
                    (TilePalette::Obp0, "OBP0"),
                    (TilePalette::Obp1, "OBP1"),
                    (TilePalette::Raw, "brut"),
                ] {
                    if chip(ui, name, self.palette == p).interact(Sense::click()).clicked() {
                        self.palette = p;
                    }
                }
            });
            let palette = match self.palette {
                TilePalette::Bgp => bus.read8(0xFF47),
                TilePalette::Obp0 => bus.read8(0xFF48),
                TilePalette::Obp1 => bus.read8(0xFF49),
                TilePalette::Raw => 0xE4, // 0→0, 1→1, 2→2, 3→3
            };
            let texture = textures.set(ui.ctx(), "tuiles", view::tiles_image(vram, palette));
            ui.horizontal_top(|ui| {
                let (rect, response) = ui.scope(|ui| {
                    ui.set_max_width(ui.available_width() * 0.62);
                    view::image(ui, texture, 3.0)
                }).inner;
                let cell = rect.width() / 16.0;
                for block in 1..3 {
                    // 8000, 8800, 9000 : les trois blocs de 128 tuiles.
                    let y = rect.top() + block as f32 * 8.0 * cell;
                    ui.painter().line_segment([pos2(rect.left(), y), pos2(rect.right(), y)], Stroke::new(1.0, ACCENT));
                }
                let hovered = response.hover_pos().map(|p| tile_at(rect, cell, p));
                if response.clicked() {
                    self.tile = hovered;
                }
                if let Some(tile) = self.tile {
                    let r = tile_rect(rect, cell, tile);
                    ui.painter().rect_stroke(r, 0, Stroke::new(2.0, CHANGED), StrokeKind::Outside);
                }
                ui.vertical(|ui| match hovered.or(self.tile) {
                    Some(tile) => tile_inspector(ui, vram, tile, palette),
                    None => {
                        ui.label(dim("Clique sur une tuile pour l'inspecter."));
                    }
                });
            });
        });
    }

    fn map(&mut self, ui: &mut Ui, session: &Session, textures: &mut Textures) {
        let Some(gb) = &session.gb else { return };
        let bus = gb.bus();
        let lcdc = bus.read8(0xFF40);
        let bg_map = if lcdc & 0x08 != 0 { 0x9C00 } else { 0x9800 };
        let win_map = if lcdc & 0x40 != 0 { 0x9C00 } else { 0x9800 };
        let shown = self.map.unwrap_or(bg_map);
        let mode_8000 = lcdc & 0x10 != 0;
        theme::card(ui, "Carte du décor", format!("{shown:04X} · 32×32 tuiles"), |ui| {
            ui.horizontal(|ui| {
                if chip(ui, "fond (LCDC)", self.map.is_none()).interact(Sense::click()).clicked() {
                    self.map = None;
                }
                for map in [0x9800u16, 0x9C00] {
                    if chip(ui, &format!("{map:04X}"), self.map == Some(map)).interact(Sense::click()).clicked() {
                        self.map = Some(map);
                    }
                }
                ui.label(dim(if mode_8000 { "tuiles en 8000" } else { "tuiles en 8800 (signées)" }).size(10.5));
            });
            let image = view::map_image(bus.ppu().vram(), shown, mode_8000, bus.read8(0xFF47));
            let texture = textures.set(ui.ctx(), "carte", image);
            let (rect, response) = view::image(ui, texture, 2.5);
            let scale = rect.width() / 256.0;
            let painter = ui.painter_at(rect);

            // La partie que l'écran montre : 160×144 à (SCX, SCY), qui fait le tour de la carte.
            if shown == bg_map {
                let (scx, scy) = (bus.read8(0xFF43) as f32, bus.read8(0xFF42) as f32);
                for dx in [0.0, -256.0] {
                    for dy in [0.0, -256.0] {
                        let r = Rect::from_min_size(
                            pos2(rect.left() + (scx + dx) * scale, rect.top() + (scy + dy) * scale),
                            Vec2::new(SCREEN_WIDTH as f32, SCREEN_HEIGHT as f32) * scale,
                        );
                        painter.rect_stroke(r, 0, Stroke::new(2.0, ACCENT), StrokeKind::Inside);
                    }
                }
            }
            // La window : son coin haut gauche est toujours la case (0, 0) de sa carte.
            let (wx, wy) = (bus.read8(0xFF4B), bus.read8(0xFF4A));
            if shown == win_map && lcdc & 0x20 != 0 && wx < 167 && wy < 144 {
                let size = Vec2::new(160.0 - (wx as f32 - 7.0).max(0.0), 144.0 - wy as f32);
                painter.rect_stroke(
                    Rect::from_min_size(rect.min, size * scale),
                    0,
                    Stroke::new(2.0, CHANGED),
                    StrokeKind::Inside,
                );
            }
            ui.horizontal(|ui| {
                swatch(ui, ACCENT);
                ui.label(dim("écran (SCX, SCY)").size(10.5));
                swatch(ui, CHANGED);
                ui.label(dim("window (WX − 7, WY)").size(10.5));
            });
            if let Some(p) = response.hover_pos() {
                let (cx, cy) = (((p.x - rect.left()) / scale / 8.0) as u16, ((p.y - rect.top()) / scale / 8.0) as u16);
                let (cx, cy) = (cx.min(31), cy.min(31));
                let addr = shown + cy * 32 + cx;
                let tile = bus.ppu().vram()[(addr - 0x8000) as usize];
                let data = 0x8000 + view::tile_offset(tile, mode_8000) as u16;
                ui.label(mono(format!("case ({cx}, {cy}) · {addr:04X} = tuile {tile:02X} · dessin en {data:04X}")));
            } else {
                ui.label(dim("Survole la carte : case, adresse et tuile.").size(10.5));
            }
        });
    }

    fn sprites(&mut self, ui: &mut Ui, session: &Session) {
        let Some(gb) = &session.gb else { return };
        let bus = gb.bus();
        let oam = bus.ppu().oam();
        let vram = bus.ppu().vram();
        let lcdc = bus.read8(0xFF40);
        let tall = lcdc & 0x04 != 0;
        let ly = bus.read8(0xFF44) as i16;
        theme::card(ui, "Sprites", format!("40 fiches · {}", if tall { "8×16" } else { "8×8" }), |ui| {
            let per_row = 10;
            let gap = 4.0;
            let cell_w = ((ui.available_width() - gap * (per_row as f32 - 1.0)) / per_row as f32).max(20.0);
            let px = (cell_w - 6.0) / 8.0;
            let cell_h = px * if tall { 16.0 } else { 8.0 } + 18.0;
            let rows = 40 / per_row;
            let (rect, response) = ui.allocate_exact_size(
                Vec2::new(ui.available_width(), rows as f32 * (cell_h + gap)),
                Sense::click(),
            );
            let painter = ui.painter_at(rect);
            for i in 0..40 {
                let (y, x, tile, attrs) = (oam[i * 4], oam[i * 4 + 1], oam[i * 4 + 2], oam[i * 4 + 3]);
                let cell = Rect::from_min_size(
                    pos2(rect.left() + (i % per_row) as f32 * (cell_w + gap), rect.top() + (i / per_row) as f32 * (cell_h + gap)),
                    Vec2::new(cell_w, cell_h),
                );
                let visible = y > 0 && y < 160 && x > 0 && x < 168;
                let on_line = ly >= y as i16 - 16 && ly < y as i16 - 16 + if tall { 16 } else { 8 };
                painter.rect_filled(cell, 3, RAISED);
                if Some(i) == self.sprite {
                    painter.rect_stroke(cell, 3, Stroke::new(2.0, CHANGED), StrokeKind::Inside);
                } else if on_line && visible {
                    painter.rect_stroke(cell, 3, Stroke::new(1.0, ACCENT), StrokeKind::Inside);
                }
                let palette = bus.read8(if attrs & 0x10 != 0 { 0xFF49 } else { 0xFF48 });
                let origin = pos2(cell.left() + 3.0, cell.top() + 15.0);
                let height = if tall { 16 } else { 8 };
                for row in 0..height {
                    for col in 0..8 {
                        let (sr, sc) = (
                            if attrs & 0x40 != 0 { height - 1 - row } else { row },
                            if attrs & 0x20 != 0 { 7 - col } else { col },
                        );
                        let t = if tall { (tile & 0xFE) as usize + sr / 8 } else { tile as usize };
                        let color = tile_color(vram, t * 16, sr % 8, sc);
                        if color == 0 {
                            continue; // transparent
                        }
                        let mut c = DMG[shade(palette, color) as usize];
                        if !visible {
                            c = c.gamma_multiply(0.35);
                        }
                        painter.rect_filled(
                            Rect::from_min_size(origin + Vec2::new(col as f32 * px, row as f32 * px), Vec2::splat(px)),
                            0,
                            c,
                        );
                    }
                }
                painter.text(
                    pos2(cell.left() + 4.0, cell.top() + 7.0),
                    Align2::LEFT_CENTER,
                    format!("{i:02}"),
                    FontId::monospace(9.5),
                    if visible { STRONG } else { DIM },
                );
            }
            if response.clicked() {
                if let Some(p) = response.interact_pointer_pos() {
                    let col = ((p.x - rect.left()) / (cell_w + gap)) as usize;
                    let row = ((p.y - rect.top()) / (cell_h + gap)) as usize;
                    let i = row * per_row + col.min(per_row - 1);
                    self.sprite = (i < 40).then_some(i);
                }
            }
            ui.horizontal(|ui| {
                swatch(ui, ACCENT);
                ui.label(dim("croise la ligne LY").size(10.5));
                ui.label(dim("· pâle : hors écran").size(10.5));
            });
            if let Some(i) = self.sprite {
                let (y, x, tile, attrs) = (oam[i * 4], oam[i * 4 + 1], oam[i * 4 + 2], oam[i * 4 + 3]);
                ui.separator();
                ui.label(RichText::new(format!("Sprite {i} · OAM {:04X}", 0xFE00 + i * 4)).strong().color(STRONG));
                theme::kv(ui, "Y", mono(format!("{y:02X}  → ligne {}", y as i16 - 16)));
                theme::kv(ui, "X", mono(format!("{x:02X}  → colonne {}", x as i16 - 8)));
                theme::kv(ui, "tuile", mono(format!("{tile:02X}  → {:04X}", 0x8000 + tile as u16 * 16)));
                ui.label(dim("attributs").size(10.5));
                theme::bits(ui, attrs as u32, 8, &["derrière", "miroir Y", "miroir X", "OBP1", "–", "–", "–", "–"], 0);
            } else {
                ui.label(dim("Clique sur un sprite pour lire sa fiche.").size(10.5));
            }
        });
    }
}

fn tile_at(rect: Rect, cell: f32, p: egui::Pos2) -> usize {
    let col = (((p.x - rect.left()) / cell) as usize).min(15);
    let row = (((p.y - rect.top()) / cell) as usize).min(23);
    row * 16 + col
}

fn tile_rect(rect: Rect, cell: f32, tile: usize) -> Rect {
    Rect::from_min_size(
        pos2(rect.left() + (tile % 16) as f32 * cell, rect.top() + (tile / 16) as f32 * cell),
        Vec2::splat(cell),
    )
}

/// Une tuile en grand, ses 16 octets et ses numéros.
fn tile_inspector(ui: &mut Ui, vram: &[u8], tile: usize, palette: u8) {
    let addr = 0x8000 + tile as u16 * 16;
    ui.label(RichText::new(format!("Tuile {tile}")).strong().color(STRONG));
    ui.label(mono(format!("{addr:04X}–{:04X}", addr + 15)).color(DIM));
    let number = match tile {
        0..=127 => format!("n° {tile:02X} (mode 8000)"),
        128..=255 => format!("n° {tile:02X} (les deux modes)"),
        _ => format!("n° {:02X} (mode 8800)", tile - 256),
    };
    ui.label(mono(number).size(11.0).color(DIM));
    let size = (ui.available_width().min(140.0) / 8.0).floor();
    let (rect, _) = ui.allocate_exact_size(Vec2::splat(size * 8.0), Sense::hover());
    for row in 0..8 {
        for col in 0..8 {
            let color = tile_color(vram, tile * 16, row, col);
            ui.painter().rect_filled(
                Rect::from_min_size(rect.min + Vec2::new(col as f32, row as f32) * size, Vec2::splat(size)),
                0,
                DMG[shade(palette, color) as usize],
            );
        }
    }
    ui.add_space(2.0);
    for row in 0..8 {
        let (lo, hi) = (vram[tile * 16 + row * 2], vram[tile * 16 + row * 2 + 1]);
        let colors: String = (0..8).map(|c| char::from(b'0' + tile_color(vram, tile * 16, row, c))).collect();
        ui.label(mono(format!("{lo:02X} {hi:02X}  {colors}")).size(11.0));
    }
}

/// Une image entière : 154 lignes de 456 dots, colorées par mode, et où en est la PPU.
fn timeline(ui: &mut Ui, session: &Session) {
    let Some(gb) = &session.gb else { return };
    let bus = gb.bus();
    let ppu = bus.ppu();
    let (ly, dots, mode) = (bus.read8(0xFF44), ppu.dots(), ppu.mode_number());
    theme::card(ui, "Chronologie d'une image", "154 lignes × 456 dots = 70 224", |ui| {
        let width = ui.available_width();
        let height = (width * 154.0 / 456.0).max(90.0);
        let (rect, response) = ui.allocate_exact_size(Vec2::new(width, height), Sense::hover());
        let p = ui.painter_at(rect);
        let x = |dot: f32| rect.left() + dot / 456.0 * width;
        let y = |line: f32| rect.top() + line / 154.0 * height;
        let band = |a: f32, b: f32, top: f32, bottom: f32, m: usize, label: &str| {
            let r = Rect::from_min_max(pos2(x(a), y(top)), pos2(x(b), y(bottom)));
            p.rect_filled(r, 0, MODE_COLORS[m]);
            p.text(r.center(), Align2::CENTER_CENTER, label, FontId::proportional(11.0), STRONG);
        };
        band(0.0, 80.0, 0.0, 144.0, 2, "2");
        band(80.0, 252.0, 0.0, 144.0, 3, "3 · dessin");
        band(252.0, 456.0, 0.0, 144.0, 0, "0 · HBlank");
        band(0.0, 456.0, 144.0, 154.0, 1, "1 · VBlank");
        // LYC et WY.
        let lyc = bus.read8(0xFF45) as f32;
        p.line_segment([pos2(rect.left(), y(lyc + 0.5)), pos2(rect.right(), y(lyc + 0.5))], Stroke::new(1.0, CHANGED));
        // La PPU en ce moment.
        let here = pos2(x(dots as f32), y(ly as f32 + 0.5));
        p.line_segment([pos2(here.x, rect.top()), pos2(here.x, rect.bottom())], Stroke::new(1.0, Color32::WHITE));
        p.line_segment([pos2(rect.left(), here.y), pos2(rect.right(), here.y)], Stroke::new(1.0, Color32::WHITE));
        p.circle_filled(here, 4.0, Color32::WHITE);
        if let Some(pos) = response.hover_pos() {
            let line = ((pos.y - rect.top()) / height * 154.0) as u32;
            let dot = ((pos.x - rect.left()) / width * 456.0) as u32;
            response.on_hover_text(format!("ligne {line}, dot {dot} : T-cycle {} de l'image", line * 456 + dot));
        }
        ui.horizontal_wrapped(|ui| {
            ui.label(mono(format!("LY {ly} · dot {dots} · mode {mode} ({})", MODE_NAMES[mode as usize])).color(STRONG));
            swatch(ui, CHANGED);
            ui.label(dim(format!("LYC = {}", lyc as u8)).size(10.5));
        });
    });
}

fn state(ui: &mut Ui, session: &Session) {
    let Some(gb) = &session.gb else { return };
    let bus = gb.bus();
    let lcdc = bus.read8(0xFF40);
    let stat = bus.read8(0xFF41);
    theme::card(ui, "PPU", MODE_NAMES[(stat & 3) as usize], |ui| {
        egui::Grid::new("ppu").num_columns(4).spacing([14.0, 4.0]).show(ui, |ui| {
            for (i, (name, addr)) in [
                ("LY", 0xFF44),
                ("LYC", 0xFF45),
                ("SCX", 0xFF43),
                ("SCY", 0xFF42),
                ("WX", 0xFF4B),
                ("WY", 0xFF4A),
            ]
            .iter()
            .enumerate()
            {
                let v = bus.read8(*addr);
                ui.vertical(|ui| {
                    ui.label(dim(*name).size(10.5));
                    ui.add(egui::Label::new(mono(format!("{v:02X} ({v})")).color(STRONG)).extend());
                });
                if i % 3 == 2 {
                    ui.end_row();
                }
            }
        });
        theme::kv(ui, "ligne de la window", mono(bus.ppu().window_line().to_string()));
        ui.add_space(4.0);
        ui.label(dim(format!("LCDC {lcdc:02X}")).size(10.5));
        ui.horizontal_wrapped(|ui| {
            for (bit, name) in [
                (7, "écran"),
                (6, "carte W 9C00"),
                (5, "window"),
                (4, "tuiles 8000"),
                (3, "carte BG 9C00"),
                (2, "8×16"),
                (1, "sprites"),
                (0, "fond"),
            ] {
                chip(ui, name, lcdc >> bit & 1 == 1);
            }
        });
        ui.add_space(4.0);
        ui.label(dim(format!("STAT {stat:02X} · sources de l'interruption")).size(10.5));
        ui.horizontal_wrapped(|ui| {
            for (bit, name) in [(6, "LY = LYC"), (5, "mode 2"), (4, "mode 1"), (3, "mode 0")] {
                chip(ui, name, stat >> bit & 1 == 1);
            }
            chip(ui, "LYC égal", stat & 0x04 != 0);
        });
    });
}

fn palettes(ui: &mut Ui, session: &Session) {
    let Some(gb) = &session.gb else { return };
    let bus = gb.bus();
    theme::card(ui, "Palettes", "couleur → teinte", |ui| {
        for (name, addr) in [("BGP", 0xFF47), ("OBP0", 0xFF48), ("OBP1", 0xFF49)] {
            let value = bus.read8(addr);
            ui.horizontal(|ui| {
                ui.label(mono(name).color(STRONG));
                ui.label(mono(format!("{value:02X}")).color(DIM));
                for color in 0..4 {
                    let s = shade(value, color);
                    let (r, _) = ui.allocate_exact_size(Vec2::new(30.0, 22.0), Sense::hover());
                    ui.painter().rect_filled(r, 3, DMG[s as usize]);
                    ui.painter().rect_stroke(r, 3, Stroke::new(1.0, BORDER), StrokeKind::Inside);
                    ui.painter().text(
                        r.center(),
                        Align2::CENTER_CENTER,
                        format!("{color}→{s}"),
                        FontId::monospace(10.0),
                        if s >= 2 { DMG[0] } else { DMG[3] },
                    );
                }
            });
        }
        ui.label(dim("2 bits par couleur, la couleur 0 dans les bits 1-0. Pour les sprites, la couleur 0 est transparente.").size(10.5));
    });
}

fn swatch(ui: &mut Ui, color: Color32) {
    let (r, _) = ui.allocate_exact_size(Vec2::splat(10.0), Sense::hover());
    ui.painter().rect_filled(r, 2, color);
}
