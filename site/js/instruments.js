/* Les instruments de la page : relevés du bus, position de la PPU, bascules, mémoire, instructions.
   Tout est lu dans l'émulateur ; rien n'est simulé ici. */
(() => {
  "use strict";
  const R = (window.RETRO = window.RETRO || {});
  const P = R.P;

  const $ = (s, e = document) => e.querySelector(s);
  const $$ = (s, e = document) => [...e.querySelectorAll(s)];
  const cree = (nom, classe, ...contenu) => {
    const e = document.createElement(nom);
    if (classe) e.className = classe;
    e.append(...contenu);
    return e;
  };
  const ecris = (e, t) => { if (e && e.textContent !== t) e.textContent = t; };
  const MONO = "13px 'Overpass Mono', monospace";
  const nombre = (x, d = 0) => x.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/\u202f/g, "\u00a0");

  /** Met le canvas à la taille CSS × densité de l'écran. Rend son contexte, à l'échelle CSS. */
  const prepare = (cv, h) => {
    const l = cv.clientWidth, k = Math.min(window.devicePixelRatio || 1, 2), W = Math.round(l * k), H = Math.round(h * k);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const c = cv.getContext("2d");
    c.setTransform(k, 0, 0, k, 0, 0);
    c.clearRect(0, 0, l, h);
    c.font = MONO; c.textBaseline = "middle"; c.textAlign = "left"; c.lineWidth = 1;
    return [c, l, h];
  };

  /** Couleurs de la feuille de style, telles qu'elles s'appliquent à l'élément `e`. */
  const couleurs = (e) => {
    const s = cree("i");
    s.hidden = true;
    e.append(s);
    const lis = (nom) => { s.style.color = `var(--${nom})`; return getComputedStyle(s).color; };
    const r = { fond: lis("fond"), fond2: lis("fond2"), encre: lis("encre"), sourd: lis("sourd"), trait: lis("trait"), vif: lis("vif"), vifFond: lis("vif-fond"), vifEncre: lis("vif-encre") };
    s.remove();
    return r;
  };
  const rvb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
  const mele = (a, b, t) => { const p = rvb(a), q = rvb(b); return `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * t)).join()})`; };

  /** Zones de l'espace d'adressage ; `r` : compteurs de `lus` et `ecrits` à additionner. */
  const ZONES = [
    { a: 0x0000, nom: "ROM, banque 0", r: [0] }, { a: 0x4000, nom: "ROM, banque n", r: [1] }, { a: 0x8000, nom: "VRAM", r: [2] },
    { a: 0xa000, nom: "RAM de cartouche", r: [3] }, { a: 0xc000, nom: "WRAM", r: [4] }, { a: 0xe000, nom: "Écho de la WRAM", r: null },
    { a: 0xfe00, nom: "OAM, registres, HRAM", r: [5, 6, 7, 8, 9] },
  ];
  const NOMS_REG = {
    0xff00: "P1", 0xff01: "SB", 0xff02: "SC", 0xff04: "DIV", 0xff05: "TIMA", 0xff06: "TMA", 0xff07: "TAC", 0xff0f: "IF", 0xff40: "LCDC", 0xff41: "STAT",
    0xff42: "SCY", 0xff43: "SCX", 0xff44: "LY", 0xff45: "LYC", 0xff46: "DMA", 0xff47: "BGP", 0xff48: "OBP0", 0xff49: "OBP1", 0xff4a: "WY", 0xff4b: "WX", 0xffff: "IE",
  };
  const zoneDe = (a) => NOMS_REG[a] || (a >= 0xff80 ? "HRAM" : a >= 0xff00 ? "registre" : a >= 0xfea0 ? "sans mémoire" : a >= 0xfe00 ? "OAM" : ZONES.findLast((z) => a >= z.a).nom);

  /** Ce que montrent les liaisons d'un registre, quand il y a quelque chose à en dire. */
  const NOTES = {
    TIMA: "Compteur asynchrone : la sortie q d'un bit sert d'horloge au bit suivant. Au débordement, mexu commande l'entrée l et recharge les huit bits depuis TMA.",
    DIV16: "Chaque bascule divise par deux la fréquence de la précédente. L'octet haut est DIV.",
  };

  const TEINTES = [[173, 181, 78], [125, 141, 70], [78, 98, 58], [30, 52, 41]]; // la dalle du modèle

  class Instruments {
    constructor(scene) {
      this.scene = scene;
      this.tic = 1;
      this.bit = 0;
      this.vus = new Set();
      const obs = new IntersectionObserver((l) => l.forEach((e) => { if (e.isIntersecting) this.vus.add(e.target); else this.vus.delete(e.target); this.force = true; }), { rootMargin: "60px" });
      this.voir = (e) => { if (e) obs.observe(e); return e; };

      this.cvTrame = this.voir($("#trame"));
      this.trameVals = $$("#trame-vals b");
      this.cvBus = this.voir($("#chronogramme"));
      this.zMatrice = this.voir($("#matrice"));
      this.zBanques = this.voir($("#banques"));
      this.banquesVals = $$("#banques-vals b");
      this.zBits = this.voir($("#bits8"));
      this.zCellule = $("#cellule");
      this.zCpu = this.voir($("#etat-cpu"));
      this.zEspace = this.voir($("#espace"));
      this.zJeu = this.voir($("#jeu"));
      this.zVideo = this.voir($("#video"));
      this.zCout = $$("#cout b");
      this.valeurs = $$("[data-v]").map((e) => this.voir(e));
      for (const [cv, h] of [[this.cvTrame, 212], [this.cvBus, 204]]) cv.style.height = h + "px";

      this.poseCpu();
      this.poseEspace();
      this.poseJeu();
      this.poseVideo();
      this.poseFiches();
      this.theme();
      if (scene) { this.poseBlocs(); this.registre(scene.registre); }
      new ResizeObserver(() => { this.force = true; }).observe(document.body);
    }

    theme() {
      this.cT = couleurs(this.cvTrame.parentElement);
      this.cN = couleurs(this.zEspace);
      const base = rvb(this.cN.fond2), autre = rvb(mele(this.cN.fond2, this.cN.trait, 0.45)), vif = rvb(this.cN.vif);
      // Deux tons de fond, en alternance, délimitent les zones ; la couleur d'un accès s'y superpose.
      this.tons = ZONES.map((_, i) => (i % 2 ? autre : base));
      this.vifRvb = vif;
      this.force = true;
    }

    /** Appelée à chaque image. `ms` : temps passé à exécuter `cycles` T-cycles. */
    maj(m, dt, ms, cycles) {
      const reel = m.allure.hz >= 1e6, etat = m.p[P.INS] + m.p[P.INSH] * 4294967296;
      const bouge = etat !== this.etat;
      this.etat = etat;
      this.tic += dt;
      this.mesure(ms, cycles);
      this.cumule(m, dt);
      // Les nombres : cinq relevés par seconde à pleine vitesse, chaque changement au ralenti.
      const lis = this.force || (reel ? this.tic > 0.2 : bouge);
      if (lis) this.tic = 0;
      const vu = (e) => this.vus.has(e);

      if (vu(this.zMatrice)) this.matrice(m);
      if (vu(this.cvTrame) && (lis || !reel)) this.trame(m, reel);
      if (vu(this.cvBus) && (this.force || (reel ? (this.tBus = (this.tBus || 0) + dt) > 0.6 : bouge))) { this.tBus = 0; this.chronogramme(m); }
      if (vu(this.zBanques)) this.banques(m, dt, lis);
      if (vu(this.zBits) && this.scene) this.bits(lis);
      if (vu(this.zCpu) && lis) this.cpu(m);
      if (vu(this.zEspace)) this.espace(m, dt, lis);
      if (vu(this.zJeu) && lis) this.jeu();
      if (vu(this.zVideo) && (reel ? (this.pair = !this.pair) : bouge || this.force)) this.video(m, lis);
      if (lis) this.fiches(m);
      this.force = false;
    }

    /* --- Mesure du temps de calcul ------------------------------------------------------------ */

    mesure(ms, cycles) {
      if (cycles < 1e4) return;
      const q = (this.temps = this.temps || { ms: 0, c: 0, n: 0 });
      q.ms += ms; q.c += cycles; q.n++;
      if (q.n < 90) return;
      const x = (q.ms / q.c) * R.IMAGE;
      ecris(this.zCout[0], nombre(x, 2) + " ms");
      ecris(this.zCout[2], nombre((x / 16.742) * 100, x < 1.6 ? 1 : 0) + " %");
      this.temps = null;
    }

    /* --- Manette ------------------------------------------------------------------------------- */

    matrice() {
      const b = this.scene ? this.scene.enfonce : [];
      this.zCases = this.zCases || $$("[data-b]", this.zMatrice);
      for (const t of this.zCases) t.classList.toggle("on", !!b[t.dataset.b]);
      const quartet = (d) => 15 & ~[0, 1, 2, 3].reduce((v, i) => v | (b[d + i] ? 1 << i : 0), 0);
      this.zP1 = this.zP1 || $$("tbody td:last-child", this.zMatrice);
      ecris(this.zP1[0], R.hex(0xe0 | quartet(0)));
      ecris(this.zP1[1], R.hex(0xd0 | quartet(4)));
    }

    /* --- Position de la PPU dans l'image --------------------------------------------------------- */

    trame(m, reel) {
      const [c, L, H] = prepare(this.cvTrame, 212), k = this.cT;
      const x0 = 34, y0 = 20, w = L - x0 - 1, h = H - y0 - 21, X = (d) => x0 + (d / 456) * w, Y = (l) => y0 + (l / 154) * h;
      const pave = (d0, d1, l0, l1, f) => { c.fillStyle = f; c.fillRect(X(d0), Y(l0), X(d1) - X(d0), Y(l1) - Y(l0)); };
      pave(0, 80, 0, 144, k.fond2);
      pave(80, 252, 0, 144, mele(k.fond2, k.trait, 0.7));
      pave(252, 456, 0, 144, mele(k.fond, k.fond2, 0.4));
      pave(0, 456, 144, 154, k.trait);
      const on = (m.p[P.LCDC] & 0x80) !== 0, ly = m.p[P.LY], dot = m.p[P.DOTS];
      if (!reel && on) {
        c.globalAlpha = 0.3; pave(0, 456, 0, ly, k.vifFond); c.globalAlpha = 1;
        c.fillStyle = k.vif;
        c.fillRect(X(0), Y(ly) - 0.5, Math.max(1, X(dot) - X(0)), Math.max(2, h / 154));
      }
      c.fillStyle = k.sourd;
      for (const [d, a] of [[0, "left"], [80, "center"], [252, "center"], [456, "right"]]) { c.textAlign = a; c.fillText(d, X(d), 9); }
      c.textAlign = "right"; c.fillText("0", x0 - 7, Y(0) + 6); c.fillText("144", x0 - 7, Y(144)); c.fillText("154", x0 - 7, Y(154) + 6);
      c.fillStyle = k.encre; c.textAlign = "left"; c.fillText("mode 1", X(0), H - 8);
      if (!reel && on) {
        c.strokeStyle = k.encre; c.beginPath();
        const x = Math.round(X(dot)) + 0.5, y = Math.round(Y(ly)) + 0.5;
        c.moveTo(x, y0); c.lineTo(x, y - 5); c.moveTo(x, y + 5); c.lineTo(x, Y(154)); c.stroke();
        c.beginPath(); c.arc(x, y, 4.5, 0, 7); c.stroke();
      }
      c.textAlign = "center"; c.lineJoin = "round"; c.lineWidth = 5; // liseré : le nom reste lisible sous le balayage
      for (const [d, s, f] of [[40, "mode 2", k.fond2], [166, "mode 3", mele(k.fond2, k.trait, 0.7)], [354, "mode 0", mele(k.fond, k.fond2, 0.4)]]) {
        c.strokeStyle = f; c.strokeText(s, X(d), Y(72)); c.fillStyle = k.encre; c.fillText(s, X(d), Y(72));
      }
      c.lineWidth = 1; c.textAlign = "left";
      const v = this.trameVals, tir = "—";
      ecris(v[0], reel ? tir : String(ly).padStart(3, "0"));
      ecris(v[1], reel ? tir : String(dot).padStart(3, "0"));
      ecris(v[2], reel ? tir : String(m.p[P.MODE]));
      ecris(v[3], R.hex(m.p[P.SCX])); ecris(v[4], R.hex(m.p[P.LYC]));
    }

    /* --- Bus externe : chronogramme des derniers accès --------------------------------------------- */

    chronogramme(m) {
      const [c, L] = prepare(this.cvBus, 204), k = this.cT, x0 = 40;
      const n = Math.max(3, Math.floor((L - x0) / 54)), pas = (L - x0 - 1) / n;
      const externe = (e) => e.a < 0x8000 || (e.a >= 0xa000 && e.a < 0xfe00);
      const acces = m.derniers(64).filter(externe).slice(-n);
      const X = (i) => x0 + i * pas;
      c.strokeStyle = k.trait;
      c.beginPath();
      for (let i = 0; i <= n; i++) { const x = Math.round(X(i)) + 0.5; c.moveTo(x, 2); c.lineTo(x, 182); }
      c.stroke();
      c.fillStyle = k.sourd;
      const Y = { "/RD": 17, "/WR": 49, "/CS": 81, A: 117, D: 153 };
      for (const [s, y] of Object.entries(Y)) c.fillText(s, 0, y + 1);
      const signal = (y, niveaux) => { // [début, fin, niveau] en fractions de cycle
        c.beginPath();
        let avant = null;
        for (const [a, b, v] of niveaux) {
          const Yv = Math.round(y + (v ? -9 : 9)) + 0.5;
          if (avant === null) c.moveTo(X(a), Yv); else if (avant !== Yv) { c.lineTo(X(a) - 2, avant); c.lineTo(X(a) + 2, Yv); }
          c.lineTo(X(b) - 2, Yv);
          avant = Yv;
        }
        c.stroke();
      };
      const cellule = (i, y, s, vif) => {
        const a = X(i) + 1, b = X(i + 1) - 1, d = 5, r = 12;
        c.beginPath(); c.moveTo(a, y); c.lineTo(a + d, y - r); c.lineTo(b - d, y - r); c.lineTo(b, y); c.lineTo(b - d, y + r); c.lineTo(a + d, y + r); c.closePath();
        c.fillStyle = vif ? k.vifFond : k.fond; c.fill(); c.stroke();
        c.fillStyle = vif ? k.vifEncre : k.encre; c.textAlign = "center"; c.fillText(s, (a + b) / 2, y + 1);
      };
      c.strokeStyle = k.encre;
      signal(Y["/RD"], acces.map((e, i) => [i, i + 1, e.g === 2]));
      signal(Y["/WR"], acces.flatMap((e, i) => (e.g === 2 ? [[i, i + 0.4, true], [i + 0.4, i + 0.86, false], [i + 0.86, i + 1, true]] : [[i, i + 1, true]])));
      signal(Y["/CS"], acces.map((e, i) => [i, i + 1, e.a < 0xa000]));
      acces.forEach((e, i) => {
        const fin = i === acces.length - 1;
        cellule(i, Y.A, R.hex(e.a, 4), fin); cellule(i, Y.D, R.hex(e.v), fin);
        c.fillStyle = k.sourd; c.fillText(["prog.", "lect.", "écr."][e.g], X(i + 0.5), 193);
      });
      c.textAlign = "left";
    }

    /* --- Banques de la cartouche ------------------------------------------------------------------------ */

    banques(m, dt, lis) {
      const n = Math.max(2, m.rom.length >> 14), z = this.zBanques;
      if (this.nBanques !== n) {
        this.nBanques = n;
        this.parts = new Float32Array(n);
        const serre = n > 4;
        z.classList.toggle("serre", serre);
        z.style.setProperty("--col", serre ? Math.min(16, n) : n);
        z.replaceChildren(...Array.from({ length: n }, (_, i) => (serre ? cree("div", "", R.hex(i)) : cree("div", "", `Banque ${i}`, cree("small", "", i ? "4000–7FFF" : "0000–3FFF")))));
      }
      const k = 1 - Math.exp(-dt / 0.25), a = m.p[P.ROM0], b = m.p[P.ROMN];
      for (let i = 0; i < n; i++) {
        const v = (this.parts[i] += ((i === a || i === b ? 1 : 0) - this.parts[i]) * k), t = Math.round(v * 40) / 40, d = z.children[i];
        if (d.t !== t) { d.t = t; d.style.setProperty("--n", t); d.classList.toggle("on", t > 0.45); }
      }
      if (!lis) return;
      ecris(this.banquesVals[0], String(b));
      const r = m.p[P.RAMN];
      ecris(this.banquesVals[1], r > 255 ? "fermée ou absente" : `ouverte, banque ${r}`);
    }

    /* --- Bascules du registre choisi ----------------------------------------------------------------------- */

    registre(nom) {
      this.scene.choisisRegistre(nom);
      const cel = this.scene.cellulesReg, n = cel.length, vides = (8 - (n % 8)) % 8;
      this.zBits.replaceChildren(...Array.from({ length: vides }, () => cree("span", "vide")), ...cel.map((c, i) => {
        const bit = n - 1 - i;
        if (c < 0) return cree("span", "vide", String(bit));
        const b = cree("button", "", cree("span", "", cree("i", "lu", "Bit "), String(bit)), cree("b", "", "0"));
        b.type = "button"; b.c = c; b.bit = bit;
        b.addEventListener("click", () => this.cellule(b));
        return b;
      }));
      const b = [...this.zBits.children].findLast((e) => e.c !== undefined);
      if (b) this.cellule(b);
      this.force = true;
    }

    cellule(b) {
      const S = this.scene, U = S.P;
      for (const e of this.zBits.children) if (e.c !== undefined) e.setAttribute("aria-pressed", String(e === b));
      this.choix = b;
      const l = U.liens(b.c), type = U.d.types[U.d.T.typ[b.c]], bo = U.boite(b.c), um = U.d.um;
      const court = (t) => t.replace(/^reg_/, "").replace(/\{(\w+)\}/g, "$1");
      const ligne = (x) => {
        const suite = x.autres.length ? x.autres.slice(0, 3).map(court).join(", ") + (x.autres.length > 3 ? ` et ${x.autres.length - 3} autres` : "") : "non relié";
        const li = cree("li", "", cree("b", "", court(x.broche)), " " + suite);
        li.fil = x.fil;
        return li;
      };
      const e = cree("ul", "", ...l.entrees.map(ligne)), s = cree("ul", "s", ...l.sorties.map(ligne));
      this.valBit = cree("strong", "", "0");
      const corps = cree("div", "corps", cree("span", "", `bit ${b.bit}`), this.valBit, cree("span", "", court(U.noms[b.c])));
      this.zCellule.replaceChildren(e, corps, s);
      this.filsCellule = [...e.children, ...s.children];
      const note = NOTES[S.registre];
      $("#cellule-note").textContent = `${R.typeCellule(type).replace(/^./, (x) => x.toUpperCase())}, ${Math.round((bo[2] - bo[0]) * um)} × ${Math.round((bo[3] - bo[1]) * um)} µm. À gauche les entrées, à droite les sorties, avec les cellules reliées.` + (note ? " " + note : "");
      this.force = true;
    }

    bits(lis) {
      const U = this.scene.P;
      for (const b of this.zBits.children) {
        if (b.c === undefined) continue;
        const v = Math.round(U.vCell[b.c] * 20) / 20;
        if (b.v !== v) { b.v = v; b.style.setProperty("--n", v); b.classList.toggle("on", v > 0.5); }
        if (lis) ecris(b.lastChild, v > 0.5 ? "1" : "0");
      }
      if (lis && this.choix) {
        ecris(this.valBit, this.choix.v > 0.5 ? "1" : "0");
        for (const li of this.filsCellule) { const v = U.niveau(li.fil); li.classList.toggle("on", v !== null && v > 0.5); }
      }
    }

    /* --- Blocs de la puce ------------------------------------------------------------------------------------- */

    poseBlocs() {
      const U = this.scene.P, T = U.d.T, corps = $("#blocs tbody"), um = U.d.um / 1000;
      const s = R.BLOCS.map(() => [0, 0]);
      for (let c = 0; c < U.nCell; c++) {
        const b = U.boite(c), i = U.blocDe[T.cat[c]], type = U.d.types[T.typ[c]];
        if (/^pad/.test(type)) continue;
        s[i][0]++; s[i][1] += (b[2] - b[0]) * (b[3] - b[1]) * um * um;
      }
      R.BLOCS.forEach((b, i) => {
        const bt = cree("button", "", b.nom), tr = cree("tr", "", cree("td", "", bt), cree("td", "n", nombre(s[i][0])), cree("td", "n", nombre(s[i][1], 2) + " mm²"));
        bt.type = "button"; bt.style.setProperty("--c", b.teinte); bt.setAttribute("aria-pressed", "false");
        tr.dataset.bloc = b.id;
        bt.addEventListener("click", () => this.bloc(this.scene.bloc === b.id ? null : b.id));
        corps.append(tr);
      });
    }

    /** Isole un ou plusieurs blocs de la puce (« oam,dma »), ou les montre tous si `id` est nul. */
    bloc(id) {
      const l = id ? id.split(",") : null;
      this.scene.bloc = id;
      this.scene.P.accentue(l);
      for (const tr of $$("#blocs tbody tr")) {
        const on = !!l && l.includes(tr.dataset.bloc);
        tr.classList.toggle("choisi", on);
        $("button", tr).setAttribute("aria-pressed", String(on));
      }
    }

    /* --- État du CPU -------------------------------------------------------------------------------------------- */

    poseCpu() {
      const z = $("#regs");
      this.regs = {};
      for (const n of ["A", "F", "B", "C", "D", "E", "H", "L", "SP", "PC", "IME", "ÉTAT"]) {
        const b = cree("b", "", "—");
        z.append(cree("div", "", cree("i", "", n), b));
        this.regs[n] = b;
      }
      this.prog = $("#prog");
      this.prog.append(...Array.from({ length: 12 }, () => cree("div", "", cree("span"), cree("i"), cree("span"))));
    }

    cpu(m) {
      const p = m.p, r = this.regs;
      for (const n of "ABCDEHL") ecris(r[n], R.hex(p[P[n]]));
      const f = p[P.F];
      ecris(r.F, R.hex(f) + " " + [..."ZNHC"].map((x, i) => (f & (0x80 >> i) ? x : "·")).join(""));
      ecris(r.SP, R.hex(p[P.SP], 4)); ecris(r.PC, R.hex(p[P.PC], 4)); ecris(r.IME, String(p[P.IME]));
      ecris(r["ÉTAT"], m.fige ? "figé" : p[P.HALT] ? "HALT" : "marche");
      let a = p[P.PC];
      [...this.prog.children].forEach((d, i) => {
        const { texte, n } = m.desassemble(a), [x, y, z] = d.children;
        d.className = i ? "" : "ici";
        ecris(x, R.hex(a, 4)); ecris(y, Array.from({ length: n }, (_, j) => R.hex(m.lis(a + j))).join(" ")); ecris(z, texte);
        a = (a + n) & 0xffff;
      });
    }

    /* --- Espace d'adressage : trois cartes de 256 × 256 octets ----------------------------------------------------- */

    poseEspace() {
      const axe = $("#axe");
      this.zones = ZONES.map((z) => {
        const n = cree("small"), d = cree("div", "", cree("span", "m", R.hex(z.a, 4)), " " + z.nom, n);
        d.style.top = `${(z.a / 65536) * 100}%`;
        axe.append(d);
        return n;
      });
      this.cartes = $$("canvas", this.zEspace).map((cv, g) => {
        const c = cv.getContext("2d"), image = c.createImageData(256, 256);
        cv.addEventListener("pointermove", (ev) => {
          const b = cv.getBoundingClientRect(), x = Math.min(255, Math.max(0, Math.floor(((ev.clientX - b.left) / b.width) * 256))), y = Math.min(255, Math.max(0, Math.floor(((ev.clientY - b.top) / b.height) * 256)));
          const a = y * 256 + x;
          this.info([`${R.hex(a, 4)}  ·  ${zoneDe(a)}`, `contient ${R.hex(this.m.lis(a))}`], ev);
        });
        cv.addEventListener("pointerleave", () => this.info(null));
        return { c, image, g, trace: new Float32Array(65536) };
      });
      this.zoneDe = new Uint8Array(256);
      for (let y = 0; y < 256; y++) this.zoneDe[y] = ZONES.findLastIndex((z) => y * 256 >= z.a);
    }

    espace(m, dt, lis) {
      this.m = m;
      const q = m.allure.hz ? Math.exp(-dt / 0.45) : 1, t = m.touches, [r, v, b] = this.vifRvb;
      for (const { c, image, g, trace } of this.cartes) {
        const d = image.data, bit = 1 << g;
        for (let y = 0, i = 0; y < 256; y++) {
          const f = this.tons[this.zoneDe[y]], f0 = f[0], f1 = f[1], f2 = f[2];
          for (let x = 0; x < 256; x++, i++) {
            const k = (trace[i] = t[i] & bit ? 1 : trace[i] * q), j = i * 4;
            d[j] = f0 + (r - f0) * k; d[j + 1] = f1 + (v - f1) * k; d[j + 2] = f2 + (b - f2) * k; d[j + 3] = 255;
          }
        }
        c.putImageData(image, 0, 0);
      }
      if (!lis) return;
      const n = this.nAcces, par = (x) => nombre(Math.round((x / Math.max(1, n.c)) * R.IMAGE));
      ZONES.forEach((z, i) => ecris(this.zones[i], z.r ? `${par(z.r.reduce((s, j) => s + n.l[j], 0))} lect., ${par(z.r.reduce((s, j) => s + n.e[j], 0))} écr. par image` : ""));
    }

    /** Moyennes glissantes : accès par zone et exécutions par instruction. */
    cumule(m, dt) {
      const n = (this.nAcces = this.nAcces || { l: new Float64Array(10), e: new Float64Array(10), c: 0 });
      const o = (this.nOps = this.nOps || { n: new Float64Array(512), avant: null, c: 0 });
      const cyc = m.p[P.CYC] + m.p[P.CYCH] * 4294967296;
      if (this.cyc === undefined || cyc < this.cyc) { this.cyc = cyc; o.avant = null; }
      const d = cyc - this.cyc;
      this.cyc = cyc;
      if (!o.avant) { o.avant = new Uint32Array(m.ops); return; }
      if (!d) return;
      const q = Math.exp(-Math.min(1, Math.max(dt / 0.8, d / (R.IMAGE * 48))));
      for (let i = 0; i < 10; i++) { n.l[i] = n.l[i] * q + m.lus[i]; n.e[i] = n.e[i] * q + m.ecrits[i]; }
      n.c = n.c * q + d;
      for (let i = 0; i < 512; i++) { o.n[i] = o.n[i] * q + (m.ops[i] - o.avant[i]); o.avant[i] = m.ops[i]; }
      o.c = o.c * q + d;
    }

    /* --- Jeu d'instructions ------------------------------------------------------------------------------------------ */

    poseJeu() {
      this.cvOps = [$("#ops-base"), $("#ops-cb")];
      this.liste = $("#ops-liste tbody");
      this.cvOps.forEach((cv, cb) => {
        cv.addEventListener("pointermove", (ev) => {
          const b = cv.getBoundingClientRect(), k = this.pasOps, x = Math.floor((ev.clientX - b.left - 20) / k), y = Math.floor((ev.clientY - b.top - 20) / k);
          if (x < 0 || y < 0 || x > 15 || y > 15 || !this.mnemo) return this.info(null);
          const i = cb * 256 + y * 16 + x, t = this.mnemo[i];
          this.info([`${cb ? "CB " : ""}${R.hex(y * 16 + x)}  ·  ${t || "aucune instruction"}`, ...(t ? [`${nombre(this.parImage(i), this.parImage(i) >= 0.05 && this.parImage(i) < 10 ? 1 : 0)} par image`] : [])], ev);
        });
        cv.addEventListener("pointerleave", () => this.info(null));
      });
    }

    parImage(i) { return this.nOps ? (this.nOps.n[i] / Math.max(1, this.nOps.c)) * R.IMAGE : 0; }

    jeu() {
      const k = this.cN;
      this.cvOps.forEach((cv, cb) => {
        const l = cv.clientWidth, pas = (this.pasOps = Math.floor((l - 20) / 16)), h = 20 + pas * 16;
        if (cv.style.height !== h + "px") cv.style.height = h + "px";
        const [c] = prepare(cv, h);
        c.fillStyle = k.sourd; c.textAlign = "center";
        for (let i = 0; i < 16; i++) { c.fillText(R.hex(i, 1), 20 + (i + 0.5) * pas, 8); c.fillText(R.hex(i, 1), 7, 20 + (i + 0.5) * pas + 1); }
        for (let i = 0; i < 256; i++) {
          const x = 20 + (i & 15) * pas, y = 20 + (i >> 4) * pas, vide = !cb && this.mnemo && !this.mnemo[i];
          if (vide) { c.strokeStyle = k.trait; c.beginPath(); c.moveTo(x + 4, y + pas - 5); c.lineTo(x + pas - 5, y + 4); c.stroke(); continue; }
          const v = this.parImage(cb * 256 + i), t = v < 0.05 ? 0 : Math.min(1, 0.16 + (0.84 * Math.log10(1 + v)) / 3);
          c.fillStyle = t ? mele(k.fond2, k.vif, t) : k.fond2;
          c.fillRect(x, y, pas - 1, pas - 1);
        }
      });
      if (!this.mnemo) return;
      const top = Array.from({ length: 512 }, (_, i) => [this.parImage(i), i]).filter(([v]) => v >= 0.05).sort((a, b) => b[0] - a[0]).slice(0, 10);
      while (this.liste.children.length < 10) this.liste.append(cree("tr", "", cree("td", "m"), cree("td", "m"), cree("td", "n")));
      [...this.liste.children].forEach((tr, j) => {
        const [v, i] = top[j] || [0, -1], [a, b, n] = tr.children;
        ecris(a, i < 0 ? "" : (i > 255 ? "CB " : "") + R.hex(i & 255)); ecris(b, i < 0 ? "" : this.mnemo[i]); ecris(n, i < 0 ? "" : nombre(v, v < 10 ? 1 : 0));
      });
    }

    /* --- Mémoire vidéo ---------------------------------------------------------------------------------------------------- */

    poseVideo() {
      const image = (l, h) => { const cv = document.createElement("canvas"); cv.width = l; cv.height = h; const c = cv.getContext("2d"); return { cv, c, d: c.createImageData(l, h) }; };
      this.iTuiles = image(128, 192);
      this.iFonds = [image(256, 256), image(256, 256)];
      const corps = $("#ppu-regs tbody");
      this.zPpu = ["LCDC", "STAT", "SCY", "SCX", "LY", "LYC", "WY", "WX", "BGP", "OBP0", "OBP1"].map((n) => {
        const a = Object.keys(NOMS_REG).find((x) => NOMS_REG[x] === n), v = cree("td", "n", "—");
        corps.append(cree("tr", "", cree("td", "", n), cree("td", "m", R.hex(+a, 4)), v));
        return [n, v];
      });
    }

    video(m, lis) {
      const V = m.vram, p = m.p, k = this.cN, lcdc = p[P.LCDC], bgp = p[P.BGP];
      const pixel = (im, i, s) => { const t = TEINTES[s], d = im.d.data; i *= 4; d[i] = t[0]; d[i + 1] = t[1]; d[i + 2] = t[2]; d[i + 3] = 255; };
      /** Tuile `t` de la VRAM, en (x, y) de l'image, à travers la palette `pal`. */
      const tuile = (im, t, x, y, pal) => {
        for (let l = 0; l < 8; l++) {
          const a = V[t * 16 + l * 2], b = V[t * 16 + l * 2 + 1], i = (y + l) * im.cv.width + x;
          for (let c = 0; c < 8; c++) pixel(im, i + c, (pal >> ((((b >> (7 - c)) & 1) << 1 | ((a >> (7 - c)) & 1)) * 2)) & 3);
        }
      };
      for (let t = 0; t < 384; t++) tuile(this.iTuiles, t, (t & 15) * 8, (t >> 4) * 8, 0xe4);
      this.iFonds.forEach((im, c) => {
        for (let q = 0; q < 1024; q++) {
          const n = V[0x1800 + c * 0x400 + q];
          tuile(im, lcdc & 0x10 ? n : 256 + ((n << 24) >> 24), (q & 31) * 8, (q >> 5) * 8, bgp);
        }
      });
      const pose = (id, im, dessus) => {
        const cv = $(id), h = Math.round((cv.clientWidth * im.cv.height) / im.cv.width);
        if (cv.style.height !== h + "px") cv.style.height = h + "px";
        const [c, l] = prepare(cv, h);
        im.c.putImageData(im.d, 0, 0);
        c.imageSmoothingEnabled = false;
        c.drawImage(im.cv, 0, 0, l, h);
        dessus(c, l / im.cv.width);
      };
      pose("#tuiles", this.iTuiles, (c, e) => {
        c.strokeStyle = k.fond;
        const ligne = (x0, y0, x1, y1) => { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };
        const net = (v) => Math.round(v) + 0.5;
        for (let i = 1; i < 16; i++) ligne(net(i * 8 * e), 0, net(i * 8 * e), 192 * e);
        for (let i = 1; i < 24; i++) { c.lineWidth = i & 7 ? 1 : 3; ligne(0, net(i * 8 * e), 128 * e, net(i * 8 * e)); }
      });
      const cadre = (c, e, x, y, l, h) => { for (const [couleur, t] of [["#1e3429", 4], ["#f4f4f0", 2]]) { c.strokeStyle = couleur; c.lineWidth = t; c.strokeRect(x * e, y * e, l * e, h * e); } };
      this.iFonds.forEach((im, i) => {
        const fond = (lcdc >> 3 & 1) === i, win = lcdc & 0x20 && (lcdc >> 6 & 1) === i, l = 167 - p[P.WX], h = 144 - p[P.WY];
        pose("#carte-" + i, im, (c, e) => {
          if (fond) for (const dx of [0, -256]) for (const dy of [0, -256]) cadre(c, e, p[P.SCX] + dx, p[P.SCY] + dy, 160, 144);
          if (win && l > 0 && h > 0) cadre(c, e, 0, 0, Math.min(l, 160), h);
        });
        ecris($(`#carte-${i}-nom`), `Carte ${i ? "9C00–9FFF" : "9800–9BFF"} : ${[fond && "fond", win && "window"].filter(Boolean).join(" et ") || "inutilisée"}`);
      });
      if (lis) for (const [n, v] of this.zPpu) ecris(v, R.hex(p[P[n]]));
    }

    /* --- Fiches ------------------------------------------------------------------------------------------------------------- */

    poseFiches() {
      this.tables = $$("table.bits").map((t) => {
        const l = $$("tbody tr", t).map((tr) => {
          const [h, b = h] = $("th", tr).textContent.split("–").map(Number), td = cree("td");
          tr.append(td);
          return { td, b, masque: (1 << (h - b + 1)) - 1, long: h - b + 1 };
        });
        return { e: this.voir(t), reg: t.dataset.reg, l };
      });
      this.zTac = this.voir($("#tac"));
      this.zInts = this.voir($("#ints"));
      this.zEntete = this.voir($("#entete"));
      const lignes = (id, n) => { const z = this.voir($(id)); z.append(...Array.from({ length: n }, () => cree("div", "", cree("i"), cree("span")))); return z; };
      this.zOam = lignes("#dump-oam", 10);
      this.zHram = lignes("#dump-hram", 8);
    }

    fiches(m) {
      const p = m.p, vu = (e) => this.vus.has(e);
      for (const e of this.valeurs) if (vu(e)) ecris(e, R.hex(p[P[e.dataset.v]]));
      for (const t of this.tables) {
        if (!vu(t.e)) continue;
        const v = p[P[t.reg]];
        for (const l of t.l) { const x = (v >> l.b) & l.masque; ecris(l.td, R.bin(x, l.long)); l.td.classList.toggle("on", l.long === 1 && x === 1); }
      }
      if (vu(this.zTac)) $$("tbody tr", this.zTac).forEach((tr, i) => tr.classList.toggle("ici", (p[P.TAC] & 3) === i));
      if (vu(this.zInts)) $$("tbody tr", this.zInts).forEach((tr, i) => [P.IE, P.IF].forEach((r, j) => { const x = (p[r] >> i) & 1, td = tr.children[3 + j]; ecris(td, String(x)); td.classList.toggle("on", x === 1); }));
      if (vu(this.zOam)) [...this.zOam.children].forEach((d, i) => {
        ecris(d.firstChild, R.hex(0xfe00 + i * 16, 4));
        ecris(d.lastChild, [0, 1, 2, 3].map((j) => [0, 1, 2, 3].map((o) => R.hex(m.oam[i * 16 + j * 4 + o])).join(" ")).join("  "));
      });
      if (vu(this.zHram)) [...this.zHram.children].forEach((d, i) => {
        const a = 0xff80 + i * 16;
        ecris(d.firstChild, R.hex(a, 4));
        ecris(d.lastChild, [0, 8].map((o) => Array.from({ length: 8 }, (_, j) => (a + o + j === 0xffff ? "  " : R.hex(m.lis(a + o + j)))).join(" ")).join("  "));
      });
      if (vu(this.zEntete)) this.entete(m);
    }

    entete(m) {
      const r = m.rom, champ = (n, t) => ecris($(`[data-champ="${n}"]`, this.zEntete), t);
      const titre = [...r.subarray(0x134, r[0x143] & 0x80 ? 0x143 : 0x144)];
      const n = titre.indexOf(0);
      champ("entree", [0, 1, 2, 3].map((i) => R.hex(r[0x100 + i])).join(" "));
      champ("titre", String.fromCharCode(...titre.slice(0, n < 0 ? undefined : n)));
      champ("type", R.hex(r[0x147]) + ", " + R.nomType(r[0x147]));
      champ("rom", `${R.hex(r[0x148])}, ${nombre(32 << r[0x148])} Kio`);
      champ("ram", `${R.hex(r[0x149])}, ${["aucune", "aucune", "8 Kio", "32 Kio", "128 Kio", "64 Kio"][r[0x149]] || "inconnue"}`);
      let s = 0;
      for (let i = 0x134; i <= 0x14c; i++) s = (s - r[i] - 1) & 255;
      champ("somme", `${R.hex(r[0x14d])}, calculée ${R.hex(s)}`);
    }

    /* --- Bulle au survol ------------------------------------------------------------------------------------------------------- */

    info(lignes, ev) {
      const b = (this.bulle = this.bulle || $("#bulle-fixe"));
      b.hidden = !lignes;
      if (!lignes) return;
      b.replaceChildren(...lignes.map((t) => cree("div", "", t)));
      const l = b.offsetWidth, h = b.offsetHeight, x = ev.clientX + 16, y = ev.clientY + 18;
      b.style.transform = `translate(${Math.min(x, document.documentElement.clientWidth - l - 8)}px, ${y + h > window.innerHeight ? ev.clientY - h - 12 : y}px)`;
    }
  }

  R.Instruments = Instruments;
  R.ecris = ecris;
  R.cree = cree;
  R.nombre = nombre;
  R.nomType = (t) => ({ 0: "ROM seule", 1: "MBC1", 2: "MBC1 et RAM", 3: "MBC1, RAM et pile", 5: "MBC2", 6: "MBC2 et pile", 0x19: "MBC5", 0x1a: "MBC5 et RAM", 0x1b: "MBC5, RAM et pile", 0x1c: "MBC5 et vibreur", 0x1d: "MBC5, vibreur et RAM", 0x1e: "MBC5, vibreur, RAM et pile" })[t] || "autre type";
})();
