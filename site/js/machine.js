/* L'émulateur : le cœur Rust de src/, compilé en WebAssembly (voir wasm/), et son horloge. */
(() => {
  "use strict";
  const R = (window.RETRO = window.RETRO || {});

  const HZ = 4194304; // T-cycles par seconde
  R.HZ = HZ;
  R.IMAGE = 70224; // T-cycles par image
  R.LIGNE = 456; // T-cycles par ligne

  // Cases du tableau `probe` (même ordre que Machine::refresh dans wasm/src/lib.rs).
  R.P = Object.fromEntries(("A F B C D E H L SP PC IME HALT IE IF LY DOTS MODE DIV TIMA TMA TAC LCDC STAT SCY SCX LYC BGP OBP0 OBP1 WY WX P1 SB SC " +
    "ROM0 ROMN RAMN CYC CYCH INS INSH LWIN OP0 OP1 OP2").split(" ").map((n, i) => [n, i]));

  /** Allures d'horloge proposées, en T-cycles par seconde. */
  R.ALLURES = [
    { id: "reel", hz: HZ },
    { id: "image", hz: R.IMAGE },
    { id: "ligne", hz: R.LIGNE },
    { id: "pas", hz: 0 },
  ];

  class Machine {
    static async ouvre() {
      const [code, rom] = await Promise.all([R.degonfle(R.noyau), R.degonfle(R.rom)]);
      const { module, instance } = await WebAssembly.instantiate(code, {});
      const m = new Machine(instance.exports);
      m.module = module;
      const r = m.charge(new Uint8Array(rom));
      if (!r.ok) throw new Error(r.texte);
      return m;
    }

    constructor(x) {
      this.x = x;
      this.allure = R.ALLURES[0];
      this.reste = 0;
      this.fige = "";
      this.tampon = null;
    }

    /** Vues typées sur la mémoire du module, refaites quand celle-ci a grandi. */
    vues() {
      const b = this.x.memory.buffer;
      if (b === this.tampon) return;
      this.tampon = b;
      const x = this.x;
      this.p = new Uint32Array(b, x.probe_ptr(), 48);
      this.lus = new Uint32Array(b, x.reads_ptr(), 10);
      this.ecrits = new Uint32Array(b, x.writes_ptr(), 10);
      this.lignes = new Uint32Array(b, x.lines_ptr(), 27); // bus externe
      this.internes = new Uint32Array(b, x.lines_ptr() + 108, 27); // bus du CPU, dans la puce
      this.journal = new Uint32Array(b, x.log_ptr(), 64);
      this.ops = new Uint32Array(b, x.ops_ptr(), 512);
      this.touches = new Uint8Array(b, x.touched_ptr(), 65536);
      this.ecran = new Uint8Array(b, x.screen_ptr(), 160 * 144);
      this.vram = new Uint8Array(b, x.vram_ptr(), 8192);
      this.oam = new Uint8Array(b, x.oam_ptr(), 160);
    }

    texte() {
      return new TextDecoder().decode(new Uint8Array(this.x.memory.buffer, this.x.text_ptr(), this.x.text_len()));
    }

    /** Insère une cartouche. En cas de refus, la console garde la précédente. */
    charge(octets) {
      const p = this.x.alloc(octets.length);
      new Uint8Array(this.x.memory.buffer, p, octets.length).set(octets);
      const ok = this.x.load(p, octets.length) === 1;
      const texte = this.texte();
      if (ok) {
        this.rom = octets;
        this.titre = texte;
        this.fige = "";
        this.reste = 0;
        this.tampon = null;
      }
      this.vues();
      return { ok, texte };
    }

    relance() {
      return this.charge(this.rom);
    }

    /** Avance l'horloge de `dt` secondes à l'allure choisie. Rend le nombre de T-cycles demandés. */
    avance(dt) {
      if (!this.allure.hz || this.fige) return 0;
      this.reste += Math.min(dt, 0.1) * this.allure.hz;
      const n = Math.floor(this.reste);
      if (n < 1) return 0;
      this.reste -= n;
      this.cours(n);
      return n;
    }

    cours(cycles) {
      if (this.fige) return;
      if (!this.x.run(cycles)) this.fige = this.texte();
      this.vues();
    }

    /** Une instruction. Rend sa durée en T-cycles. */
    pas() {
      if (this.fige) return 0;
      const n = this.x.step();
      if (!n) this.fige = this.texte();
      this.vues();
      return n;
    }

    /** Les `n` derniers accès, du plus ancien au plus récent : { a, v, g } (g : 0 programme, 1 lecture, 2 écriture). */
    derniers(n) {
      const total = this.x.log_len(), r = [];
      for (let i = Math.max(0, total - Math.min(n, 64)); i < total; i++) {
        const e = this.journal[i % 64];
        r.push({ a: e & 0xffff, v: (e >>> 16) & 0xff, g: e >>> 24, n: i });
      }
      return r;
    }

    lis(a) { return this.x.peek(a & 0xffff); }

    desassemble(a) {
      const n = this.x.disasm(a & 0xffff);
      return { texte: this.texte(), n };
    }

    /**
     * Le texte des 256 instructions, puis des 256 à préfixe CB, produit par le désassembleur de RetroEmu :
     * une seconde console lit une ROM où elles sont rangées de quatre en quatre octets. "" : case vide.
     */
    async mnemoniques() {
      const { exports } = await WebAssembly.instantiate(this.module, {}), t = new Machine(exports), rom = new Uint8Array(0x8000);
      for (let i = 0; i < 256; i++) { rom[0x200 + i * 4] = i; rom.set([0xcb, i], 0x600 + i * 4); }
      rom[0x14d] = 0xe7; // somme de contrôle d'un en-tête vide
      if (!t.charge(rom).ok) return null;
      return Array.from({ length: 512 }, (_, i) => {
        const s = t.desassemble(0x200 + i * 4).texte;
        if (i === 0xcb) return "préfixe CB";
        if (i > 255 || (i & 0xc7) === 0xc7) return s; // CB et RST : pas d'opérande
        if ([0x18, 0x20, 0x28, 0x30, 0x38].includes(i)) return s.replace(/0x\w{4}/, "e8");
        if (i === 0xe8 || i === 0xf8) return s.replace(/\+?0$/, i === 0xe8 ? "e8" : "+e8");
        if (R.VIDES.includes(i)) return "";
        return s.replace("0xFF00)", "0xFF00+n8)").replace("0x0000", "n16").replace("0x00", "n8");
      });
    }

    bouton(i, bas) { this.x.button(i, bas ? 1 : 0); }
  }

  /** Les 11 octets qui ne codent aucune instruction. */
  R.VIDES = [0xd3, 0xdb, 0xdd, 0xe3, 0xe4, 0xeb, 0xec, 0xed, 0xf4, 0xfc, 0xfd];
  R.Machine = Machine;
  R.hex = (v, n = 2) => v.toString(16).toUpperCase().padStart(n, "0");
  R.bin = (v, n = 8) => v.toString(2).padStart(n, "0");
})();
