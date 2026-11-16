//! Ce qui fabrique des images à partir de la mémoire vidéo (écran, tuiles, cartes),
//! et la mise en colonnes des onglets.

use eframe::egui::{
    self, Color32, ColorImage, Layout, Rect, ScrollArea, Sense, TextureHandle, TextureOptions, Ui,
    UiBuilder, Vec2,
};
use retro_emu::ppu::{SCREEN_HEIGHT, SCREEN_WIDTH};

use crate::theme::DMG;

/// Les textures du dashboard, recréées à chaque rafraîchissement.
#[derive(Default)]
pub struct Textures {
    handles: std::collections::HashMap<&'static str, TextureHandle>,
}

impl Textures {
    /// Envoie `image` à la carte graphique sous le nom `name`, et renvoie la texture.
    pub fn set(&mut self, ctx: &egui::Context, name: &'static str, image: ColorImage) -> &TextureHandle {
        let handle = self
            .handles
            .entry(name)
            .or_insert_with(|| ctx.load_texture(name, ColorImage::example(), TextureOptions::NEAREST));
        handle.set(image, TextureOptions::NEAREST);
        handle
    }
}

/// L'écran : une teinte (0 à 3) par pixel.
pub fn screen_image(framebuffer: &[u8]) -> ColorImage {
    let pixels = framebuffer.iter().map(|&shade| DMG[shade as usize & 3]).collect();
    ColorImage::new([SCREEN_WIDTH, SCREEN_HEIGHT], pixels)
}

/// Numéro de couleur (0 à 3) du pixel (`col`, `row`) de la tuile qui commence à `offset`
/// dans la VRAM.
pub fn tile_color(vram: &[u8], offset: usize, row: usize, col: usize) -> u8 {
    let low = vram[offset + row * 2];
    let high = vram[offset + row * 2 + 1];
    let bit = 7 - col;
    ((high >> bit) & 1) << 1 | ((low >> bit) & 1)
}

/// Teinte d'un numéro de couleur dans une palette DMG (BGP, OBP0, OBP1).
pub fn shade(palette: u8, color: u8) -> u8 {
    (palette >> (color * 2)) & 3
}

/// Les 384 tuiles de la VRAM, 16 par ligne : 128 × 192 pixels.
pub fn tiles_image(vram: &[u8], palette: u8) -> ColorImage {
    let mut pixels = vec![Color32::BLACK; 128 * 192];
    for tile in 0..384 {
        let (tx, ty) = (tile % 16, tile / 16);
        for row in 0..8 {
            for col in 0..8 {
                let color = tile_color(vram, tile * 16, row, col);
                pixels[(ty * 8 + row) * 128 + tx * 8 + col] = DMG[shade(palette, color) as usize];
            }
        }
    }
    ColorImage::new([128, 192], pixels)
}

/// Position dans la VRAM de la tuile `tile`, selon le bit 4 de LCDC (comme la PPU).
pub fn tile_offset(tile: u8, mode_8000: bool) -> usize {
    if mode_8000 {
        tile as usize * 16
    } else {
        (0x1000 + (tile as i8 as isize) * 16) as usize
    }
}

/// Une carte de 32 × 32 tuiles (en 0x9800 ou 0x9C00) : 256 × 256 pixels.
pub fn map_image(vram: &[u8], map: u16, mode_8000: bool, palette: u8) -> ColorImage {
    let mut pixels = vec![Color32::BLACK; 256 * 256];
    let base = (map - 0x8000) as usize;
    for cell in 0..1024 {
        let (cx, cy) = (cell % 32, cell / 32);
        let offset = tile_offset(vram[base + cell], mode_8000);
        for row in 0..8 {
            for col in 0..8 {
                let color = tile_color(vram, offset, row, col);
                pixels[(cy * 8 + row) * 256 + cx * 8 + col] = DMG[shade(palette, color) as usize];
            }
        }
    }
    ColorImage::new([256, 256], pixels)
}

/// Découpe la place disponible en colonnes de largeurs proportionnelles à `weights`.
/// Chaque colonne défile seule.
pub fn columns(ui: &mut Ui, weights: &[f32], mut add: impl FnMut(usize, &mut Ui)) {
    let rect = ui.available_rect_before_wrap();
    let gap = 8.0;
    let total: f32 = weights.iter().sum();
    let usable = rect.width() - gap * (weights.len() as f32 - 1.0);
    let mut x = rect.left();
    for (i, weight) in weights.iter().enumerate() {
        let width = usable * weight / total;
        let column = Rect::from_min_size(egui::pos2(x, rect.top()), Vec2::new(width, rect.height()));
        let mut child = ui.new_child(
            UiBuilder::new().max_rect(column).layout(Layout::top_down(egui::Align::Min)).id_salt(i),
        );
        ScrollArea::vertical().id_salt(("column", i)).auto_shrink(false).show(&mut child, |ui| {
            add(i, ui);
        });
        x += width + gap;
    }
    ui.allocate_rect(rect, Sense::hover());
}

/// Affiche une texture à la largeur disponible (au plus `max_scale` fois sa taille),
/// et renvoie le rectangle occupé et la réponse (survol, clic).
pub fn image(ui: &mut Ui, texture: &TextureHandle, max_scale: f32) -> (Rect, egui::Response) {
    let size = texture.size_vec2();
    let scale = (ui.available_width() / size.x).min(max_scale).max(0.5);
    let (rect, response) = ui.allocate_exact_size(size * scale, Sense::click());
    ui.painter().image(
        texture.id(),
        rect,
        Rect::from_min_max(egui::pos2(0.0, 0.0), egui::pos2(1.0, 1.0)),
        Color32::WHITE,
    );
    (rect, response)
}
