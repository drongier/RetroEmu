//! RetroEmu Debugger : un tableau de bord egui pour voir tout ce qui se passe dans la console.
//!
//! Hors évaluation : il n'existe qu'avec `cargo run --release --features dashboard --bin dashboard`.
//! Le programme évalué (`retro_emu`, SDL2 seul) ne le compile pas.

mod apu_tab;
mod cart_tab;
mod cpu_tab;
mod ppu_tab;
mod session;
mod side;
mod theme;
mod view;

use std::path::{Path, PathBuf};

use eframe::egui::{self, Key, RichText};
use session::{Run, Session};
use theme::{ACCENT, BORDER, DIM, STRONG};

#[derive(Debug, Clone, Copy, PartialEq)]
enum Tab {
    Cpu,
    Ppu,
    Apu,
    Cart,
}

const TABS: [(Tab, &str); 4] =
    [(Tab::Cpu, "⚙ CPU"), (Tab::Ppu, "🖵 PPU"), (Tab::Apu, "♫ APU"), (Tab::Cart, "▣ Cartouche")];

/// Touches du clavier → bits de `Session::set_buttons` (même ordre que `session::BUTTONS`).
const KEYS: [Key; 8] =
    [Key::ArrowRight, Key::ArrowLeft, Key::ArrowUp, Key::ArrowDown, Key::X, Key::Z, Key::Backspace, Key::Enter];

struct Dashboard {
    session: Session,
    tab: Tab,
    textures: view::Textures,
    side: side::SideView,
    cpu: cpu_tab::CpuView,
    ppu: ppu_tab::PpuView,
    /// Dernière erreur de chargement, affichée dans la barre d'état.
    error: Option<String>,
}

impl Dashboard {
    fn open(&mut self, path: &Path) {
        match self.session.load(path) {
            Ok(()) => self.error = None,
            Err(error) => self.error = Some(format!("{error:#}")),
        }
    }

    fn pick_rom(&mut self) {
        let start = self
            .session
            .rom_path
            .as_ref()
            .and_then(|p| p.parent().map(Path::to_path_buf))
            .unwrap_or_else(|| PathBuf::from("."));
        if let Some(path) = rfd::FileDialog::new()
            .add_filter("ROM Game Boy", &["gb", "gbc"])
            .set_directory(start)
            .pick_file()
        {
            self.open(&path);
        }
    }

    fn top_bar(&mut self, ui: &mut egui::Ui) {
        egui::Panel::top("onglets")
            .frame(egui::Frame::new().fill(theme::BG).inner_margin(egui::Margin::symmetric(10, 7)))
            .show(ui, |ui| {
                ui.horizontal(|ui| {
                    for (tab, label) in TABS {
                        let on = self.tab == tab;
                        let text = RichText::new(label).strong().color(if on { STRONG } else { DIM });
                        let button = egui::Button::new(text)
                            .fill(if on { theme::ACCENT_BG } else { egui::Color32::TRANSPARENT })
                            .stroke(egui::Stroke::new(1.0, if on { ACCENT } else { egui::Color32::TRANSPARENT }));
                        if ui.add(button).clicked() {
                            self.tab = tab;
                        }
                    }
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui.button("Ouvrir une ROM…").clicked() {
                            self.pick_rom();
                        }
                        ui.add_space(12.0);
                        ui.label(RichText::new("RetroEmu Debugger").strong().color(STRONG));
                    });
                });
            });
    }

    fn status_bar(&self, ui: &mut egui::Ui) {
        egui::Panel::bottom("etat")
            .frame(
                egui::Frame::new()
                    .fill(theme::BG)
                    .stroke(egui::Stroke::new(1.0, BORDER))
                    .inner_margin(egui::Margin::symmetric(10, 5)),
            )
            .show(ui, |ui| {
                ui.horizontal(|ui| {
                    let s = &self.session;
                    let Some(gb) = &s.gb else {
                        let text = self.error.as_deref().unwrap_or(
                            "Aucune ROM : ouvre-en une, ou glisse un fichier .gb sur la fenêtre.",
                        );
                        ui.label(RichText::new(text).color(if self.error.is_some() { theme::CHANGED } else { DIM }));
                        return;
                    };
                    let cart = gb.bus().cartridge();
                    let banks = cart.banks();
                    let (state, color) = match s.run {
                        Run::Paused => ("en pause", theme::WARN),
                        Run::Running => ("en marche", theme::GOOD),
                        Run::Until(t) => (t.label(), ACCENT),
                    };
                    ui.label(RichText::new(state).strong().color(color));
                    for item in [
                        cart.header.title.clone(),
                        cart.header.cartridge_type_name().to_string(),
                        format!("ROM {:02X}:{:02X}", banks.rom0, banks.romx),
                        match banks.ram {
                            Some(bank) => format!("RAM {bank:02X}"),
                            None => "RAM fermée".to_string(),
                        },
                        format!("{:.1} images/s", s.fps),
                    ] {
                        ui.label(RichText::new("·").color(BORDER));
                        ui.label(theme::mono(item).color(DIM));
                    }
                    if let Some(reason) = s.stop_reason.as_ref().or(self.error.as_ref()) {
                        ui.label(RichText::new("·").color(BORDER));
                        ui.label(RichText::new(reason).color(theme::CHANGED));
                    }
                });
            });
    }
}

impl eframe::App for Dashboard {
    fn logic(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        // Fichier glissé sur la fenêtre.
        let dropped = ctx.input(|i| i.raw.dropped_files.iter().find_map(|f| f.path.clone()));
        if let Some(path) = dropped {
            self.open(&path);
        }

        // Le clavier va à la console, sauf quand on tape dans un champ du dashboard.
        if !ctx.egui_wants_keyboard_input() {
            let pressed = ctx.input(|i| {
                KEYS.iter().enumerate().fold(0u8, |acc, (bit, key)| acc | ((i.key_down(*key) as u8) << bit))
            });
            self.session.set_buttons(pressed);
            let (pause, step) = ctx.input(|i| (i.key_pressed(Key::P), i.key_pressed(Key::N)));
            if pause {
                side::toggle_pause(&mut self.session);
            }
            if step {
                self.session.step();
            }
        }

        self.session.update();
        if self.session.is_running() {
            ctx.request_repaint();
        }
    }

    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        self.top_bar(ui);
        self.status_bar(ui);
        let mut open_rom = false;
        egui::Panel::left("controles")
            .resizable(true)
            .default_size(300.0)
            .size_range(240.0..=460.0)
            .frame(egui::Frame::new().fill(theme::BG).inner_margin(egui::Margin::symmetric(8, 8)))
            .show(ui, |ui| {
                egui::ScrollArea::vertical().auto_shrink(false).show(ui, |ui| {
                    open_rom = self.side.show(ui, &mut self.session, &mut self.textures);
                });
            });
        if open_rom {
            self.pick_rom();
        }
        egui::CentralPanel::default()
            .frame(egui::Frame::new().fill(theme::BG).inner_margin(egui::Margin::symmetric(4, 8)))
            .show(ui, |ui| {
                if self.session.gb.is_none() {
                    ui.centered_and_justified(|ui| {
                        ui.label(
                            RichText::new("Ouvre une ROM (bouton en haut à droite, ou glisser-déposer).")
                                .size(16.0)
                                .color(DIM),
                        );
                    });
                    return;
                }
                match self.tab {
                    Tab::Cpu => self.cpu.show(ui, &mut self.session),
                    Tab::Ppu => self.ppu.show(ui, &self.session, &mut self.textures),
                    Tab::Apu => apu_tab::show(ui, &self.session),
                    Tab::Cart => cart_tab::show(ui, &self.session),
                }
            });
    }
}

fn main() -> eframe::Result {
    let rom = std::env::args().nth(1);
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_title("RetroEmu Debugger")
            .with_inner_size([1560.0, 940.0])
            .with_min_inner_size([1100.0, 680.0]),
        ..Default::default()
    };
    eframe::run_native(
        "RetroEmu Debugger",
        options,
        Box::new(move |cc| {
            theme::apply(&cc.egui_ctx);
            let mut app = Dashboard {
                session: Session::new(),
                tab: Tab::Cpu,
                textures: view::Textures::default(),
                side: side::SideView::default(),
                cpu: cpu_tab::CpuView::default(),
                ppu: ppu_tab::PpuView::default(),
                error: None,
            };
            if let Some(path) = rom {
                app.open(Path::new(&path));
            }
            Ok(Box::new(app))
        }),
    )
}
