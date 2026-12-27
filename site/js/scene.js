/* La figure 3D : vues successives, caméra, repères et cotes, touches et survol. */
(() => {
  "use strict";
  const R = (window.RETRO = window.RETRO || {});
  const T3 = window.THREE;
  if (!T3) return;

  const RAD = Math.PI / 180;
  const mix = (a, b, t) => a + (b - a) * t;
  const borne = (x, a, b) => Math.max(a, Math.min(b, x));
  const lisse = (t) => t * t * (3 - 2 * t);

  /* --- Vues ------------------------------------------------------------------------------
     az, el : direction de la caméra en degrés (0 = face avant, ±180 = dos).
     p : point visé, en mm. boite : étendue à cadrer, en mm. pos : décalage des groupes.
     fov : ouverture verticale sur le cadre de référence ; ailleurs la caméra garde sa distance,
     et l'ouverture s'adapte : la perspective ne dépend pas du format de l'écran. */

  const CADRE = { l: 834, h: 764, H: 852 }; // zone libre et hauteur du canvas de référence, en px

  const HAUT = 330; // hors du champ
  const ECLATE = {
    vitre: [0, 0, 204], avant: [0, 0, 166], touches: [0, 0, 97], gomme: [0, 0, 74], ecran: [0, 0, 34], jack: [0, 0, 34],
    carte: [0, 0, -13], couvercle: [0, 0, -13], puce: [0, 0, -13], alim: [0, 0, -13], arriere: [0, 0, -60],
    cartouche_arriere: [0, 0, -90], circuit: [0, 0, -104], cartouche_avant: [0, 0, -118], piles: [0, 0, -96], trappe: [0, 0, -146], vis: [0, 0, -178],
  };
  const face = { vitre: [0, HAUT, 204], avant: [0, HAUT, 166], touches: [0, HAUT, 97], gomme: [0, HAUT, 74] };
  const dos = { arriere: [0, -HAUT, -62], piles: [0, -HAUT, -96], trappe: [0, -HAUT, -146], vis: [0, -HAUT, -176], alim: [0, -HAUT, -14] };
  const cart = { cartouche_arriere: [0, HAUT, -40], circuit: [0, HAUT, -40], cartouche_avant: [0, HAUT, -60] };
  const seule = { ...face, ...dos, ...cart, ecran: [0, -HAUT, 60], jack: [0, -HAUT, 60] };

  R.VUES = {
    console: { az: -27, el: 10, fov: 22, p: [0, 0, 0], boite: [118, 172], pos: {} },
    commandes: { az: 0, el: 0, fov: 7, p: [3, -3, 0], boite: [128, 182], pos: {} },
    nomenclature: { az: -51, el: 17, fov: 15, p: [7.7, 5, 22.6], boite: [376, 252], pos: ECLATE },
    affichage: { az: -15, el: 9, fov: 20, p: [0.3, 34.2, 47], boite: [62, 56], pos: { ...ECLATE, ...face, ...dos, ...cart, carte: [0, 0, -30], couvercle: [0, 0, -30], puce: [0, 0, -30] } },
    carte: { az: -166, el: 13, fov: 20, p: [0, 31.5, -3], boite: [118, 97], pos: seule },
    cartouche: { az: -152, el: 15, fov: 20, p: [0, 33, -9], boite: [118, 102], pos: { ...seule, circuit: [0, 0, 0] }, attenue: 0.45 },
    boitier: { az: -180, el: 20, fov: 20, p: [4.26, 44.12, -3.6], boite: [32, 26], pos: { ...seule, couvercle: [0, 60, -40] }, attenue: 0.86 },
    puce: { az: -180, el: 0, fov: 20, p: [4.26, 44.12, -4.12], boite: [7.7, 6.9], pos: { ...seule, couvercle: [0, 90, -60] }, attenue: 0.86, plan: true },
    bascule: { az: -180, el: 0, fov: 20, p: [4.26, 44.12, -4.12], boite: [1, 1], pos: { ...seule, couvercle: [0, 90, -60] }, attenue: 0.86, plan: true, registre: true },
  };

  /* --- Repères de la vue éclatée --------------------------------------------------------------
     Numéro, groupe, point désigné (repère du groupe), rangée (1 au-dessus, -1 au-dessous) et place
     du numéro sur la rangée, une droite parallèle à l'axe d'éclatement (z en mm). */

  R.REPERES = [
    [1, "vitre", [-6, 65, 15.9], 1, 214],
    [2, "avant", [10, 72, 12], 1, 172],
    [3, "touches", [-30.5, -32, 16.1], -1, 108],
    [4, "touches", [15.2, -29, 17.4], -1, 131],
    [5, "gomme", [33, -17, 11.6], 1, 98],
    [6, "ecran", [20, 66, 12], 1, 40],
    [7, "ecran", [26, -64, 10.4], -1, 74],
    [8, "jack", [-30, -73, 6], -1, 26],
    [9, "carte", [10, 69, -2], 1, -14],
    [10, "alim", [-42.2, -47.3, -7.1], -1, -34],
    [11, "arriere", [30, 73, -8], 1, -62],
    [12, "piles", [-30.4, -57.6, -3], -1, -98],
    [13, "cartouche_arriere", [16.8, 72.8, -9.2], 1, -102],
    [14, "circuit", [2.1, 68.9, -10.4], 1, -122],
    [15, "cartouche_avant", [-14.9, 70, -13], 1, -146],
    [16, "trappe", [-10, -71, -15], -1, -150],
    [17, "vis", [37, 60, -11.3], 1, -186],
  ];
  const RANGEE = 100; // hauteur des deux rangées, en mm de part et d'autre du centre

  /** Repères de la carte mère et de la cartouche : texte, point désigné, place de l'étiquette (mm), alignement. */
  const CARTE = [
    ["U1", "DMG-CPU B", [4.3, 51.6, -4.5], [9, 83], "center"],
    ["U2", "VRAM", [-18.2, 56, -4.5], [-15, 83], "center"],
    ["U4", "ampli audio", [-37, 30, -4], [-51, 33], "left"],
    ["U3", "WRAM", [-23, 19.5, -4.5], [-51, 14], "left"],
    ["P2", "port série", [42, 46, -7], [52, 49], "right"],
    ["X1", "quartz", [21.4, 29.5, -5.5], [52, 21], "right"],
    ["P1", "cartouche", [0, 3, -13], [0, -20], "center"],
  ];
  const CART = [
    ["BT1", "CR1616", [-8, 64, -13.2], [-6, 87], "center"],
    ["U2", "MBC1", [14.5, 50, -13.2], [48, 60], "right"],
    ["U3", "RAM 8 Kio", [18.4, 27, -13.4], [48, 28], "right"],
    ["U1", "ROM", [-21.4, 27, -13.5], [-52, 20], "left"],
    ["P1", "32 contacts", [4, 4, -14], [4, -22], "center"],
  ];

  // Brochage du DMG-CPU B, broches 1 à 80.
  const BROCHES = ("A0 A1 A2 A3 A4 A5 A6 A7 A8 A9 A10 A11 A12 A13 A14 A15 D0 D1 D2 D3 D4 D5 D6 D7 MD7 MD6 MD5 MD4 MD3 MD2 MD1 GND MD0 " +
    "MA0 MA1 MA2 MA3 MA4 MA5 MA6 MA7 MA12 /MCS MA10 /MRD MA11 MA9 MA8 /MWR LD1 LD0 CPG CP ST CPL FR S VDD SO2 SO1 VIN P15 P14 P13 P12 P11 P10 " +
    "SCK SIN SOUT /RES GND CK2 CK1 PHI T2 T1 /WR /RD /CS").split(" ");
  const NET_DE = { "/MCS": "nMCS", "/MRD": "nMRD", "/MWR": "nMWR", "/RES": "nRES", "/WR": "nWR", "/RD": "nRD", "/CS": "nCS" };

  class Scene {
    /**
     * @param o.toile, o.traits  canvas WebGL et canvas des annotations
     * @param o.pas  sections de texte, avec data-vue
     * @param o.zone  () => {x, y, l, h} : partie du canvas laissée libre par le texte
     */
    constructor(o) {
      Object.assign(this, o);
      const r = (this.r = new T3.WebGLRenderer({ canvas: this.toile, antialias: true, alpha: true, powerPreference: "high-performance" }));
      r.shadowMap.enabled = true;
      r.shadowMap.type = T3.PCFSoftShadowMap;
      r.shadowMap.autoUpdate = false;
      r.toneMapping = T3.CustomToneMapping;
      r.toneMappingExposure = 1;
      r.debug.checkShaderErrors = /[?&]controle\b/.test(location.search); // lire les erreurs bloque la compilation parallèle
      this.ctx = this.traits.getContext("2d");
      this.C = new R.Console3D(r, o.modele, o.carte, o.leger ? { res: 2048, resDos: 1024, ombre: 1024 } : {});
      this.P = new R.Puce(r, o.puce, o.modele.u1, this.C.groupes.puce, o.leger ? { res: 1024 } : {});
      this.parts = o.modele.parts;
      this.boites = o.modele.boites;
      this.cam = new T3.PerspectiveCamera(20, 1, 1, 4000);
      this.cible = new T3.Vector3();
      this.main = { az: 0, el: 0, x: 0, y: 0, z: 1 }; // réglage à la main, oublié en changeant de vue
      this.t = 0; // position courante dans la suite de vues
      this.vues = this.pas.map((s) => R.VUES[s.dataset.vue]);
      this.registre = "TIMA";
      this.appuis = new Float32Array(8);
      this.enfonce = new Uint8Array(8);
      this.lent = false;
      this.v = new T3.Vector3();
      this.w = new T3.Vector3();
      this.dpr = Math.min(window.devicePixelRatio || 1, o.leger ? 1.75 : 2);
      this.couleurs = {};
      this.taille();
      this.choisisRegistre(this.registre);
      this.gestes();
      this.sale = true;
    }

    /** Compile les shaders sans bloquer la page ; à attendre avant la première image. */
    async prepare(m) {
      this.C.image(m.ecran, 1, true);
      this.cadre(0);
      this.C.eclaire(this.cam, this.cible, 100);
      await Promise.race([this.r.compileAsync(this.C.scene, this.cam), new Promise((ok) => setTimeout(ok, 12000))]);
    }

    /* --- Taille et thème ------------------------------------------------------------------ */

    taille() {
      const b = this.toile.parentElement.getBoundingClientRect();
      const L = Math.max(1, Math.round(b.width)), H = Math.max(1, Math.round(b.height));
      if (L !== this.L || H !== this.H || this.dpr !== this.dprPose) {
        this.L = L; this.H = H; this.dprPose = this.dpr;
        this.r.setPixelRatio(this.dpr);
        this.r.setSize(L, H, false);
        const k = Math.min(window.devicePixelRatio || 1, 2);
        this.traits.width = L * k; this.traits.height = H * k;
        this.kTraits = k;
      }
      this.z = this.zone(L, H);
      this.reperesScroll();
      this.sale = true;
    }

    /** Intervalles de défilement où chaque vue est tenue. */
    reperesScroll() {
      const y0 = window.scrollY, vh = window.innerHeight, haut = this.etroit() ? this.H + 48 : 48;
      this.tenues = this.pas.map((s) => {
        const b = (s.querySelector(".texte") || s).getBoundingClientRect();
        const debut = b.top + y0 - mix(haut, vh, this.etroit() ? 0.62 : 0.55);
        const fin = b.bottom + y0 - mix(haut, vh, this.etroit() ? 0.45 : 0.62);
        return [debut, Math.max(debut, fin)];
      });
      this.tenues[0][0] = -1e9;
      for (let i = 1; i < this.tenues.length; i++) {
        const a = this.tenues[i - 1], b = this.tenues[i], min = vh * 0.42;
        if (b[0] - a[1] < min) { const m = (a[1] + b[0]) / 2; a[1] = Math.max(a[0], m - min / 2); b[0] = a[1] + min; b[1] = Math.max(b[0], b[1]); }
      }
    }

    etroit() { return this.z.bas; }

    /** Position dans la suite de vues : 2,35 = entre la vue 2 et la vue 3. */
    position() {
      const y = window.scrollY, t = this.tenues;
      for (let i = 0; i < t.length; i++) {
        if (y <= t[i][1]) return y >= t[i][0] || i === 0 ? i : i - 1 + borne((y - t[i - 1][1]) / (t[i][0] - t[i - 1][1]), 0, 1);
      }
      return t.length - 1;
    }

    theme(sombre, couleurs) {
      this.C.theme(sombre);
      this.couleurs = couleurs;
      this.sombre = sombre;
      this.sale = true;
    }

    /* --- Caméra -------------------------------------------------------------------------------- */

    vue(i) {
      const v = this.vues[i];
      if (!v.registre) return v;
      const e = this.empriseReg, k = this.P.k, c = this.P.monde((e[0] + e[2]) / 2, (e[1] + e[3]) / 2, this.w);
      v.p = [c.x, c.y, c.z];
      v.boite = [(e[2] - e[0]) * k * 1.32, (e[3] - e[1]) * k * 1.45];
      return v;
    }

    champ(v) {
      // Hauteur de monde visible sur tout le canvas pour que la boîte tienne dans la zone libre.
      const { l, h } = this.z;
      return Math.max(v.boite[1] / h, v.boite[0] / l) * this.H;
    }

    cadre(dt) {
      const but = this.position();
      const fixe = this.immobile;
      if (fixe) this.t = Math.round(but);
      else {
        const k = 1 - Math.exp(-dt / 0.13);
        this.t += (but - this.t) * k;
        if (Math.abs(but - this.t) < 0.0004) this.t = but;
      }
      const i = Math.min(Math.floor(this.t), this.vues.length - 1), j = Math.min(i + 1, this.vues.length - 1);
      const f = lisse(this.t - i);
      const A = this.vue(i), pA = [...A.p], bA = [...A.boite];
      const B = this.vue(j);
      const hA = this.champ({ boite: bA }), hB = this.champ(B);
      const h0 = Math.exp(mix(Math.log(hA), Math.log(hB), f));
      const ref = (b) => Math.log(Math.max(b[1] / CADRE.h, b[0] / CADRE.l) * CADRE.H);
      const hRef = Math.exp(mix(ref(bA), ref(B.boite), f)); // hauteur vue si le canvas avait le format de référence
      // La visée glisse au rythme de l'échelle : le détail visé ne quitte jamais le champ.
      const g = Math.abs(hA - hB) > hA * 0.02 ? (hA - h0) / (hA - hB) : f;
      const fov = mix(A.fov, B.fov, f);
      const actif = Math.round(this.t);
      if (actif !== this.actif) { this.actif = actif; this.surVue && this.surVue(this.pas[actif].dataset.vue); this.sorti = true; }
      const loin = Math.abs(this.t - actif);
      const m = this.main;
      if (this.sorti || loin > 0.02) {
        const k = fixe ? 1 : 1 - Math.exp(-dt / 0.16);
        if (!this.tient) { m.az -= m.az * k; m.el -= m.el * k; m.x -= m.x * k; m.y -= m.y * k; m.z = Math.exp(Math.log(m.z) * (1 - k)); }
        if (loin < 0.001) this.sorti = false;
      }
      const h = h0 / m.z;
      const plan = this.vues[actif].plan;
      const az = (mix(A.az, B.az, f) + (plan ? 0 : m.az)) * RAD, el = borne(mix(A.el, B.el, f) + (plan ? 0 : m.el), -80, 80) * RAD;
      const c = this.cible.set(mix(pA[0], B.p[0], g), mix(pA[1], B.p[1], g), mix(pA[2], B.p[2], g));
      if (plan) { c.x += m.x; c.y += m.y; }
      const cam = this.cam, d = hRef / m.z / 2 / Math.tan((fov / 2) * RAD);
      cam.position.set(c.x + Math.sin(az) * Math.cos(el) * d, c.y + Math.sin(el) * d, c.z + Math.cos(az) * Math.cos(el) * d);
      cam.up.set(0, 1, 0);
      cam.lookAt(c);
      cam.fov = (2 * Math.atan(h / 2 / d)) / RAD; cam.aspect = this.L / this.H; cam.near = d * 0.06; cam.far = d + 1400;
      cam.updateProjectionMatrix();
      // Centre la figure dans la zone libre.
      const z = this.z, e = cam.projectionMatrix.elements;
      e[8] = -(((z.x + z.l / 2) / this.L) * 2 - 1);
      e[9] = -(1 - ((z.y + z.h / 2) / this.H) * 2);
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      cam.updateMatrixWorld();
      this.d = d; this.h = h; this.ppm = this.H / h; // pixels CSS par millimètre au point visé

      const nul = [0, 0, 0];
      let bouge = 0;
      for (const [nom, G] of Object.entries(this.C.groupes)) {
        const a = A.pos[nom] || nul, b = B.pos[nom] || nul, p = G.position;
        const x = mix(a[0], b[0], f), y = mix(a[1], b[1], f), zz = mix(a[2], b[2], f);
        bouge += Math.abs(p.x - x) + Math.abs(p.y - y) + Math.abs(p.z - zz);
        p.set(x, y, zz);
        const ouvert = Math.min(1, (Math.abs(x) + Math.abs(y) + Math.abs(zz)) / 14 + (nom === "circuit" || nom === "carte" || nom === "puce" ? Math.min(1, this.t / 3) : 0));
        this.C.isole(nom, ouvert);
      }
      this.C.attenue("carte", mix(A.attenue || 0, B.attenue || 0, f));
      const ecart = Math.abs(this.C.groupes.ecran.position.y - this.C.groupes.carte.position.y);
      this.C.groupes.ecran.visible = ecart < HAUT * 0.98;
      this.C.poseNappe();
      this.C.ruban.visible = this.C.ruban.visible && ecart < 30;
      this.C.racine.updateMatrixWorld(true);

      const s = [cam.position.x, cam.position.y, cam.position.z, h, bouge].map((v) => v.toFixed(5)).join();
      if (s !== this.etatCam) { this.etatCam = s; this.sale = true; }
      return { A, B, f, i, j };
    }

    /* --- Une image -------------------------------------------------------------------------------- */

    maj(m, dt, avance) {
      const vue = this.cadre(dt);
      const reel = m.allure.hz >= 1e6;
      const nom = this.pas[this.actif].dataset.vue;
      // Dalle : la ligne en cours de tracé n'est visible qu'au ralenti.
      this.C.image(m.ecran, dt, (m.p[R.P.LCDC] & 0x80) !== 0);
      this.C.lcd.uLigne.value = !reel && m.p[R.P.MODE] !== 1 ? m.p[R.P.LY] : -1;
      this.touches3d(dt);

      const px = this.ppm * this.dpr * this.P.k;
      const pres = this.t > 4.5;
      if (pres) {
        this.P.echelle(px, this.L * this.dpr, this.H * this.dpr, this.ppm * this.P.k);
        this.P.maj(m, dt, reel ? 0.14 : 0.03, reel);
      }
      if (this.t > 3.2 && this.t < 6.6) this.pistes(m, dt, reel);

      const rayon = Math.max(this.h * 0.62 * Math.max(1, (this.z.l / this.z.h) * 0.8), 8);
      this.C.eclaire(this.cam, this.cible, rayon);
      if (this.sale || this.bougeTouche) { this.r.shadowMap.needsUpdate = this.h > 9; this.sale = false; }
      this.r.render(this.C.scene, this.cam);
      this.annote(vue, nom, m);
      this.regle();
    }

    /** Pistes du circuit : un 1 éclaire le net. En temps réel, l'intensité est la part du temps passée à 1. */
    pistes(m, dt, reel) {
      const C = this.C, P = R.P, k = 1 - Math.exp(-dt / (reel ? 0.12 : 0.025));
      const v = (this.vNet = this.vNet || {});
      const pose = (net, x) => {
        const y = (v[net] = (v[net] || 0) + (x - (v[net] || 0)) * k);
        C.allume(net, net === this.netSurvol ? 1 : y * 0.92, net === this.netSurvol ? [1, 1, 1] : undefined);
      };
      const l = m.lignes, n = l[26];
      const ext = (e) => e.a < 0x8000 || (e.a >= 0xa000 && e.a < 0xfe00);
      const d = reel ? null : m.derniers(1)[0];
      for (let i = 0; i < 16; i++) pose("A" + i, reel ? (n ? l[i] / n : 0) : d && ext(d) ? (d.a >> i) & 1 : 0);
      for (let i = 0; i < 8; i++) pose("D" + i, reel ? (n ? l[16 + i] / n : 0) : d && ext(d) ? (d.v >> i) & 1 : 0);
      pose("nRD", reel ? (n ? l[24] / n : 1) : d && ext(d) && d.g !== 2 ? 0 : 1);
      pose("nWR", reel ? (n ? 1 - l[24] / n : 1) : d && ext(d) && d.g === 2 ? 0 : 1);
      pose("nCS", reel ? (n ? 1 - l[25] / n : 1) : d && ext(d) && d.a >= 0xa000 ? 0 : 1);
      // Bus vidéo : l'émulateur ne détaille pas les lectures de la PPU, seule l'activité est montrée.
      const mode3 = m.p[P.MODE] === 3, vid = (m.p[P.LCDC] & 0x80) === 0 ? 0 : reel ? 0.35 : mode3 ? 0.6 : 0;
      for (let i = 0; i < 13; i++) pose("MA" + i, vid);
      for (let i = 0; i < 8; i++) pose("MD" + i, vid);
      pose("nMCS", 1 - vid); pose("nMRD", 1 - vid);
      for (const s of ["LD0", "LD1", "CP"]) pose(s, vid * 0.9);
      pose("CPL", 0); pose("PHI", reel ? 0.5 : 0);
      const b = this.enfonce, p1 = m.p[P.P1];
      pose("P14", (p1 >> 4) & 1); pose("P15", (p1 >> 5) & 1);
      for (let i = 0; i < 4; i++) pose("P1" + i, 1 - Math.min(1, b[i] + b[i + 4]));
      if (this.netSurvol && !(this.netSurvol in v)) C.allume(this.netSurvol, 1, [1, 1, 1]);
    }

    /* --- Projection et annotations -------------------------------------------------------------------- */

    ecranDe(x, y, z, groupe) {
      const v = this.v.set(x, y, z);
      if (groupe) v.add(this.C.groupes[groupe].position);
      v.project(this.cam);
      return [(v.x * 0.5 + 0.5) * this.L, (0.5 - v.y * 0.5) * this.H];
    }

    annote({ i, f }, nom, m) {
      const c = this.ctx, k = this.kTraits;
      c.setTransform(k, 0, 0, k, 0, 0);
      c.clearRect(0, 0, this.L, this.H);
      const ecart = Math.abs(this.t - this.actif);
      const a = borne(1 - ecart * 9, 0, 1);
      if (a <= 0) return;
      const sombre = this.sombre || this.pas[this.actif].classList.contains("nuit");
      this.enc = sombre ? "#ecece8" : "#17181a";
      this.fon = sombre ? "#131415" : this.couleurs.fond;
      this.vif = sombre ? "#cfe23c" : "#5f6b00";
      c.globalAlpha = a;
      c.lineWidth = 1; c.lineJoin = "round";
      c.textBaseline = "middle";
      if (nom === "commandes") this.cotes();
      else if (nom === "nomenclature") this.numeros();
      else if (nom === "carte") this.renvois(CARTE, "carte");
      else if (nom === "cartouche") this.renvois(CART, "circuit");
      else if (nom === "boitier") this.broches();
      else if (nom === "puce") this.blocs();
      else if (nom === "bascule") this.bits(m);
      c.globalAlpha = 1;
    }

    /** Texte posé sur un cache de la couleur du fond, pour rester lisible sur le modèle. */
    mot(s, x, y, align = "center", police = "13px 'Overpass Mono', monospace", couleur = this.enc, fond = this.fon) {
      const c = this.ctx;
      c.font = police;
      const l = c.measureText(s).width;
      const g = align === "center" ? x - l / 2 : align === "right" ? x - l : x;
      const X = borne(g, 6, Math.max(6, this.L - l - 6)), Y = borne(y, 10, this.H - 10);
      if (fond) { c.fillStyle = fond; const a = c.globalAlpha; c.globalAlpha = a * 0.94; c.fillRect(X - 4, Y - 9, l + 8, 18); c.globalAlpha = a; }
      c.fillStyle = couleur; c.textAlign = "left";
      c.fillText(s, X, Y + 1);
      return [X, Y, l];
    }

    trait(pts, couleur = this.enc) {
      const c = this.ctx;
      c.strokeStyle = couleur;
      c.beginPath();
      pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.stroke();
    }

    point(x, y, r = 2) {
      const c = this.ctx;
      c.fillStyle = this.enc; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    }

    /** Cote entre deux points écran, texte au milieu. */
    cote(a, b, s) {
      const d = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(...d), u = [d[0] / L, d[1] / L], n = [-u[1], u[0]];
      this.trait([a, b]);
      for (const [p, q] of [[a, 1], [b, -1]]) {
        const c = this.ctx;
        c.fillStyle = this.enc; c.beginPath(); c.moveTo(p[0], p[1]);
        c.lineTo(p[0] + q * u[0] * 9 + n[0] * 2.6, p[1] + q * u[1] * 9 + n[1] * 2.6);
        c.lineTo(p[0] + q * u[0] * 9 - n[0] * 2.6, p[1] + q * u[1] * 9 - n[1] * 2.6);
        c.fill();
      }
      const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      this.mot(s, m[0], m[1]);
    }

    cotes() {
      const e = (x, y) => this.ecranDe(x, y, 16);
      const g = 6 / this.ppm; // jeu entre la pièce et la ligne d'attache
      const yb = -74 - 26 / this.ppm, xd = 45 + 48 / this.ppm;
      this.trait([e(-45, -74 - g), e(-45, yb - g)]); this.trait([e(45, -74 - g), e(45, yb - g)]);
      this.cote(e(-45, yb), e(45, yb), "90");
      this.trait([e(45 + g, 74), e(xd + g, 74)]); this.trait([e(45 + g, -74), e(xd + g, -74)]);
      this.cote(e(xd, 74), e(xd, -74), "148");
      // Surface active de la dalle.
      const l = this.C.modele.lcd, [cx, cy] = l.centre, [w, h] = l.taille;
      const y1 = cy - h / 2 - 13 / this.ppm;
      this.trait([e(cx - w / 2, cy - h / 2), e(cx - w / 2, y1 - g)], "#f4f4f0"); this.trait([e(cx + w / 2, cy - h / 2), e(cx + w / 2, y1 - g)], "#f4f4f0");
      const enc = this.enc, fon = this.fon;
      this.enc = "#f4f4f0"; this.fon = "#565763";
      this.cote(e(cx - w / 2, y1), e(cx + w / 2, y1), "46,4");
      this.enc = enc; this.fon = fon;
      // Inclinaison de l'axe A-B.
      const A = [33.65, -20.1], B = [18.8, -27.1], ang = 25.2 * RAD, r = 27;
      const p = e(B[0] - 9 * Math.cos(ang), B[1] - 9 * Math.sin(ang)), q = e(A[0] + 9 * Math.cos(ang), A[1] + 9 * Math.sin(ang));
      this.trait([p, q]);
      this.trait([e(B[0], B[1]), e(B[0] + r, B[1])]);
      const c = this.ctx, o = e(B[0], B[1]);
      c.strokeStyle = this.enc; c.beginPath(); c.arc(o[0], o[1], (r - 3) * this.ppm, -ang, 0); c.stroke();
      const t = e(B[0] + r + 0.8, B[1] + (r / 2) * Math.tan(ang) * 0.9);
      this.mot("25°", t[0] + 4, t[1], "left");
    }

    /** Numéros de la nomenclature, rangés sur deux droites parallèles à l'axe d'éclatement. */
    numeros() {
      const c = this.ctx, serre = this.z.l < 560, r = serre ? 9.5 : 11, pas = 2 * r + (serre ? 3 : 8);
      for (const rang of [1, -1]) {
        const d = this.ecranDe(0, rang * RANGEE, -190), f = this.ecranDe(0, rang * RANGEE, 220);
        const pente = Math.abs(f[0] - d[0]) < 1 ? 0 : borne((f[1] - d[1]) / (f[0] - d[0]), -1, 1);
        const l = R.REPERES.filter((q) => q[3] === rang).map(([n, g, p, , z]) => ({ n, a: this.ecranDe(...p, g), x: this.ecranDe(0, rang * RANGEE, z)[0] }));
        l.sort((u, v) => u.x - v.x);
        for (let tour = 0; tour < 40; tour++) { // numéros trop proches : on les écarte le long de la rangée
          for (let i = 1; i < l.length; i++) { const e = (pas - l[i].x + l[i - 1].x) / 2; if (e > 0) { l[i].x += e; l[i - 1].x -= e; } }
          const g = this.z.x + r + 2 - l[0].x, h = l[l.length - 1].x - (this.z.x + this.z.l - r - 2);
          if (g > 0) l[0].x += g;
          if (h > 0) l[l.length - 1].x -= h;
        }
        for (const { n, a, x } of l) {
          const y = d[1] + (x - d[0]) * pente, vif = this.repere === n, L = Math.hypot(a[0] - x, a[1] - y) || 1;
          this.trait([a, [x + ((a[0] - x) / L) * r, y + ((a[1] - y) / L) * r]]);
          this.point(a[0], a[1], 1.8);
          c.beginPath(); c.arc(x, y, r, 0, 7);
          c.fillStyle = vif ? this.enc : this.fon; c.fill();
          c.strokeStyle = this.enc; c.stroke();
          c.font = `${serre ? 12 : 13}px 'Overpass Mono', monospace`; c.textAlign = "center"; c.fillStyle = vif ? this.fon : this.enc;
          c.fillText(n, x, y + 1);
        }
      }
    }

    /** Trait de rappel : un liseré de la couleur du fond le détache du modèle. */
    rappel(a, b) {
      const c = this.ctx, g = c.globalAlpha;
      c.globalAlpha = g * 0.75; c.lineWidth = 3.5; this.trait([a, b], this.fon);
      c.globalAlpha = g; c.lineWidth = 1; this.trait([a, b]);
      this.point(a[0], a[1], 2.4);
    }

    /** Étiquettes rangées dans les marges, reliées au composant. */
    renvois(liste, groupe) {
      const c = this.ctx, serre = this.etroit();
      for (const [rep, nom, p, e, align] of liste) {
        const a = this.ecranDe(...p, groupe), b = this.ecranDe(e[0], e[1], p[2], groupe);
        const bas = align === "center" && e[1] < 0, haut = align === "center" && !bas;
        c.font = "13px 'Overpass Mono', monospace";
        const l = Math.max(c.measureText(rep).width, serre ? 0 : c.measureText(nom).width);
        const x = align === "left" ? borne(b[0], 4, this.L - l - 6) : align === "right" ? borne(b[0], l + 6, this.L - 4) : borne(b[0], l / 2 + 6, this.L - l / 2 - 6);
        const y = borne(b[1], 26, this.H - 28);
        this.rappel(a, align === "left" ? [x - 6, y] : align === "right" ? [x + 6, y] : [x, y + (haut ? 12 : -12)]);
        const y1 = serre ? y : haut ? y - 12 : bas ? y + 2 : y - 8;
        c.fillStyle = this.enc; c.textAlign = align;
        c.font = "700 13px 'Overpass Mono', monospace"; c.fillText(rep, x, y1);
        if (!serre) { c.font = "13px 'Overpass Mono', monospace"; c.fillText(nom, x, y1 + 16); }
      }
    }

    /** Les 80 broches de U1, vues côté composants : la broche 1 est en bas à gauche. */
    broches() {
      const c = this.ctx, police = "13px 'Overpass Mono', monospace", pas = 0.8 * this.ppm;
      BROCHES.forEach((nom, i) => {
        const n = i + 1, cote = n <= 24 ? 0 : n <= 40 ? 1 : n <= 64 ? 2 : 3;
        const [x, y, dx, dy] = [
          [4.26 + (11.5 - i) * 0.8, 44.12 - 8.3, 0, -1], [4.26 - 11.3, 44.12 + (i - 24 - 7.5) * 0.8, -1, 0],
          [4.26 + (i - 40 - 11.5) * 0.8, 44.12 + 8.3, 0, 1], [4.26 + 11.3, 44.12 + (7.5 - (i - 64)) * 0.8, 1, 0],
        ][cote];
        const p = this.ecranDe(x, y, -2.4, "carte"), q = this.ecranDe(x + dx, y + dy, -2.4, "carte");
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
        if (pas < 15) { // trop serré pour les noms : seuls les angles sont numérotés
          if (n === 1 || n === 24 || n === 41 || n === 64) this.mot(String(n), p[0], p[1] + (dy < 0 ? 14 : -14));
          return;
        }
        // Le nom se place au-delà de la pastille, dans la couleur du signal quand il est à 1.
        const k = this.vNet && this.vNet[NET_DE[nom] || nom], vif = k > 0.02, d = 2.1 * this.ppm;
        c.save();
        c.font = police;
        c.translate(p[0] + u[0] * d, p[1] + u[1] * d);
        const l1 = c.measureText(nom).width, droite = cote === 0 || cote === 3; // le nom se termine contre la broche
        if (cote === 0 || cote === 2) c.rotate(-Math.PI / 2);
        c.textAlign = droite ? "right" : "left";
        c.fillStyle = "rgba(10,11,12,.78)"; c.fillRect(droite ? -l1 - 4 : -4, -pas / 2 + 0.5, l1 + 8, pas - 1);
        c.fillStyle = vif ? this.vif : this.enc;
        if (vif) c.globalAlpha *= 0.55 + 0.45 * k;
        c.fillText(nom, 0, 1);
        c.restore();
      });
    }

    /** Noms des blocs, du plus grand au plus petit ; un nom qui en recouvrirait un autre attend un grossissement plus fort. */
    blocs() {
      const vus = [], police = "500 14px 'Barlow Semi Condensed', 'Arial Narrow', sans-serif";
      this.ctx.font = police;
      for (const b of this.reperesBlocs()) {
        const a = this.P.monde(b.x, b.y, this.v), v = a.project(this.cam);
        const X = (v.x * 0.5 + 0.5) * this.L, Y = (0.5 - v.y * 0.5) * this.H;
        if (this.bloc && this.bloc !== b.id) continue;
        const l = this.ctx.measureText(b.nom).width / 2 + 5;
        if (vus.some((q) => Math.abs(q[0] - X) < q[2] + l && Math.abs(q[1] - Y) < 19)) continue;
        vus.push([X, Y, l]);
        this.mot(b.nom, X, Y, "center", police, "#f2f2ee", "#0d0e10");
      }
    }

    /** Position des noms de blocs : centre de gravité des cellules, pondéré par leur aire. */
    reperesBlocs() {
      if (this._blocs) return this._blocs;
      const T = this.P.d.T, S = R.BLOCS.map(() => [0, 0, 0]);
      for (let c = 0; c < this.P.nCell; c++) {
        const b = this.P.boite(c), a = (b[2] - b[0]) * (b[3] - b[1]), s = S[this.P.blocDe[T.cat[c]]];
        if (b[2] - b[0] > 8 && b[3] - b[1] > 8 && a < 170) continue; // plots de connexion
        s[0] += ((b[0] + b[2]) / 2) * a; s[1] += ((b[1] + b[3]) / 2) * a; s[2] += a;
      }
      const fixe = { ppu: [55, -165], horloges: [160, -60], serie: [168, -77], timer: [131, -68], int: [117, -84], dma: [119, -101], bootrom: [168, -106], manette: [184, -138] };
      return (this._blocs = R.BLOCS.map((b, i) => {
        const [x, y] = fixe[b.id] || [S[i][0] / S[i][2], S[i][1] / S[i][2]];
        return { id: b.id, nom: b.nom, x, y, aire: S[i][2] };
      }).filter((b) => b.id !== "bus").sort((p, q) => q.aire - p.aire));
    }

    choisisRegistre(nom) {
      this.registre = nom;
      const regs = this.P.d.regs, noms = nom === "PC" ? ["PCH", "PCL"] : nom === "SP" ? ["SPH", "SPL"] : [nom];
      this.cellulesReg = noms.flatMap((n) => [...regs[n]].reverse());
      this.empriseReg = this.P.emprise(this.cellulesReg);
      this.P.choisis(this.cellulesReg.filter((c) => c >= 0));
      this.main.x = this.main.y = 0; this.main.z = 1;
      this.sale = true;
    }

    bits() {
      const n = this.cellulesReg.length;
      this.cellulesReg.forEach((c, i) => {
        if (c < 0) return;
        const b = this.P.boite(c), v = this.P.monde((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, this.v).project(this.cam);
        const X = (v.x * 0.5 + 0.5) * this.L, Y = (0.5 - v.y * 0.5) * this.H;
        const h = (b[3] - b[1]) * this.P.k * this.ppm, w = (b[2] - b[0]) * this.P.k * this.ppm;
        const bit = n - 1 - i, val = this.P.vCell[c];
        const fond = val > 0.5 ? null : "rgba(13,14,16,.72)", enc = val > 0.5 ? "#15180a" : "#f2f2ee";
        if (w > 34 && h > 26) {
          this.mot(String(bit), X, Y - (h > 44 ? 8 : 0), "center", "600 15px 'Overpass Mono', monospace", enc, null);
          if (h > 44) this.mot(this.P.noms[c].replace(/^reg_/, ""), X, Y + 10, "center", "13px 'Overpass Mono', monospace", enc, null);
        } else this.mot(String(bit), X, Y, "center", "13px 'Overpass Mono', monospace", enc, fond);
      });
    }

    /** Barre d'échelle : longueur ronde entre 60 et 150 px. */
    regle() {
      if (!this.barre) return;
      let mm = 60 / this.ppm;
      const p = Math.pow(10, Math.floor(Math.log10(mm)));
      mm = [1, 2, 5, 10].map((x) => x * p).find((x) => x >= mm);
      const px = mm * this.ppm, g = this.ppm * 0.26458;
      const t = mm >= 1 ? `${mm} mm` : `${Math.round(mm * 1000)} µm`;
      const s = `${t}|× ${g < 10 ? g.toFixed(1).replace(".", ",") : Math.round(g).toLocaleString("fr-FR")}|${px.toFixed(0)}`;
      if (s === this.txtRegle) return;
      this.txtRegle = s;
      const [a, b, c] = s.split("|");
      this.barre.trait.style.width = c + "px"; this.barre.longueur.textContent = a; this.barre.gross.textContent = b;
    }

    /* --- Touches du modèle ---------------------------------------------------------------------------- */

    touches3d(dt) {
      const u = this.C.communs, k = 1 - Math.exp(-dt / 0.028);
      let b = false;
      for (let i = 0; i < 8; i++) {
        const v = this.appuis[i] + (this.enfonce[i] - this.appuis[i]) * k;
        if (Math.abs(v - this.appuis[i]) > 0.001) b = true;
        this.appuis[i] = v;
      }
      this.bougeTouche = b;
      const a = this.appuis;
      u.uCroix.value.set(a[0] - a[1], a[2] - a[3]);
      u.uBoutons.value.set(a[4], a[5], a[6], a[7]);
    }

    appuie(i, bas) {
      if (this.enfonce[i] === (bas ? 1 : 0)) return;
      this.enfonce[i] = bas ? 1 : 0;
      this.machine().bouton(i, bas);
      this.surTouche && this.surTouche();
    }

    relache() { for (let i = 0; i < 8; i++) this.appuie(i, false); }

    /** Bouton de la console sous un point du modèle (mm), ou -1. */
    boutonA(x, y) {
      const d = (a, b) => Math.hypot(x - a, y - b);
      if (d(-26.9, -24.8) < 15) {
        const dx = x + 26.9, dy = y + 24.8;
        if (Math.hypot(dx, dy) < 2.4) return -1;
        return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 1) : dy > 0 ? 2 : 3;
      }
      if (d(33.65, -20.1) < 8.5) return 4;
      if (d(18.8, -27.1) < 8.5) return 5;
      if (d(-12.6, -48) < 6.5) return 6;
      if (d(3.2, -47.9) < 6.5) return 7;
      return -1;
    }

    /* --- Pointeur : tourner, déplacer, survoler -------------------------------------------------------- */

    rayon(ev) {
      const b = this.toile.getBoundingClientRect();
      const x = ((ev.clientX - b.left) / b.width) * 2 - 1, y = 1 - ((ev.clientY - b.top) / b.height) * 2;
      const o = new T3.Vector3(x, y, -1).unproject(this.cam), q = new T3.Vector3(x, y, 1).unproject(this.cam);
      return { o, d: q.sub(o).normalize(), px: ev.clientX - b.left, py: ev.clientY - b.top };
    }

    /** Intersection du rayon avec le plan z = cste. */
    surPlan(r, z) {
      const t = (z - r.o.z) / r.d.z;
      return t > 0 ? [r.o.x + r.d.x * t, r.o.y + r.d.y * t] : null;
    }

    gestes() {
      const c = this.toile;
      let avant = null, bouton = -1;
      c.addEventListener("pointerdown", (ev) => {
        if (ev.button) return;
        const nom = this.pas[this.actif].dataset.vue;
        bouton = -1;
        if ((nom === "console" || nom === "commandes") && Math.abs(this.t - this.actif) < 0.2) {
          const p = this.surPlan(this.rayon(ev), 16.6);
          if (p) bouton = this.boutonA(...p);
        }
        c.setPointerCapture(ev.pointerId);
        if (bouton >= 0) { c.focus({ preventScroll: true }); this.appuie(bouton, true); ev.preventDefault(); return; }
        avant = [ev.clientX, ev.clientY];
        this.tient = true;
        c.classList.add("tient");
      });
      c.addEventListener("pointermove", (ev) => {
        if (bouton >= 0) return;
        if (avant) {
          const dx = ev.clientX - avant[0], dy = ev.clientY - avant[1];
          avant = [ev.clientX, ev.clientY];
          const m = this.main;
          if (this.vues[this.actif].plan) { m.x += dx / this.ppm; m.y += dy / this.ppm; } // vu de dos : x inversé
          else { m.az = borne(m.az - dx * 0.35, -170, 170); m.el = borne(m.el + dy * 0.3, -70, 70); }
          this.sale = true;
          return;
        }
        this.dernier = ev;
        if (!this.attend) this.attend = setTimeout(() => { this.attend = 0; this.survole(this.dernier); }, 40);
      });
      const fin = () => {
        if (bouton >= 0) this.appuie(bouton, false);
        bouton = -1; avant = null; this.tient = false; c.classList.remove("tient");
      };
      c.addEventListener("pointerup", fin);
      c.addEventListener("pointercancel", fin);
      c.addEventListener("pointerleave", () => { this.dernier = null; this.netSurvol = null; this.info(null); this.C.communs.uSelK.value = 0; });
    }

    /** Nom de ce qui est sous le pointeur : pièce, signal du circuit ou cellule de la puce. */
    survole(ev) {
      if (!ev || this.tient) return;
      const nom = this.pas[this.actif].dataset.vue, r = this.rayon(ev);
      const net0 = this.netSurvol;
      this.netSurvol = null;
      let txt = null;
      if (Math.abs(this.t - this.actif) < 0.1) {
        if (nom === "puce" || nom === "bascule") {
          const p = this.surPlan(r, this.modele.u1.zpuce);
          if (p) {
            const P = this.P, x = (p[0] - P.u1.centre[0]) / P.k + P.C[0], y = P.C[1] - (p[1] - P.u1.centre[1]) / P.k;
            const c = P.sous(x, y);
            if (c >= 0) txt = this.decrisCellule(c);
          }
        } else if (nom === "carte") {
          const p = this.surPlan(r, -2.2);
          const n = p && this.netA(p[0], p[1]);
          const piece = this.piece(r);
          if (piece !== null && piece !== "pcb") txt = [R.PIECES[piece] || piece];
          else if (n) { this.netSurvol = n; txt = R.decrisNet(n); }
        } else if (nom !== "boitier") {
          const t = this.touche(r), piece = t && t.cle;
          if (piece) txt = [R.PIECES[piece] || piece];
          const u = this.C.communs;
          u.uSel.value = piece === null ? -1 : this.parts[piece]; u.uSelK.value = nom === "nomenclature" && piece ? 0.5 : 0;
          const n = nom !== "nomenclature" || !piece ? null : piece === "cartouche" ? (t.groupe === "cartouche_arriere" ? 13 : 15) : R.REPERE_DE[piece] || null;
          if (n !== this.repere) { this.repere = n; this.surRepere && this.surRepere(n); }
        }
      }
      if (net0 && net0 !== this.netSurvol) this.C.allume(net0, 0);
      this.info(txt, r.px, r.py);
      const b = (nom === "console" || nom === "commandes") && (() => { const p = this.surPlan(r, 16.6); return p && this.boutonA(...p) >= 0; })();
      this.toile.style.cursor = b ? "pointer" : "";
    }

    info(lignes, x, y) { this.surInfo && this.surInfo(lignes, x, y); }

    /** Première pièce rencontrée par le rayon : { cle, point, groupe }, ou null. */
    touche(r) {
      const ray = (this.ray = this.ray || new T3.Raycaster());
      ray.set(r.o, r.d); ray.far = 1e5;
      const liste = [];
      for (const [nom, g] of Object.entries(this.C.groupes)) if (g.visible) for (const m of g.children) if (m.geometry && m.geometry.attributes.aMat && m.name !== "glace") { m.userData.groupe = nom; liste.push(m); }
      const [t] = ray.intersectObjects(liste, false);
      if (!t) return null;
      if (!this.cles) this.cles = Object.fromEntries(Object.entries(this.parts).map(([k, v]) => [v, k]));
      const cle = this.cles[t.object.geometry.attributes.aMat.getY(t.face.a)];
      return cle ? { cle, point: t.point, groupe: t.object.userData.groupe } : null;
    }

    piece(r) { const t = this.touche(r); return t && t.cle; }

    /** Net du circuit sous un point (mm), face composants puis face soudures. */
    netA(x, y) {
      const px = 975 - x * 23.622, py = 966.7 - (y - 30.31) * 23.622;
      if (!this.boxNet) {
        this.boxNet = this.C.polys.map((q) => {
          const b = [1e9, 1e9, -1e9, -1e9];
          for (let i = 0; i < q.p.length; i += 2) { b[0] = Math.min(b[0], q.p[i]); b[1] = Math.min(b[1], q.p[i + 1]); b[2] = Math.max(b[2], q.p[i]); b[3] = Math.max(b[3], q.p[i + 1]); }
          return b;
        });
      }
      let r = null, aire = 1e12;
      this.C.polys.forEach((q, n) => {
        const b = this.boxNet[n];
        if (q.face || px < b[0] || px > b[2] || py < b[1] || py > b[3]) return;
        const p = q.p;
        let d = false;
        for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
          if (p[i + 1] > py !== p[j + 1] > py && px < ((p[j] - p[i]) * (py - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) d = !d;
        const s = (b[2] - b[0]) * (b[3] - b[1]);
        if (d && s < aire) { aire = s; r = this.carte.noms[q.net]; }
      });
      return r;
    }

    decrisCellule(c) {
      const P = this.P, type = P.d.types[P.d.T.typ[c]], b = P.boite(c), um = P.d.um;
      const bloc = R.BLOCS[P.blocDe[P.d.T.cat[c]]];
      const l = [`${P.noms[c]}  ·  ${R.typeCellule(type)}`, `${bloc.nom}, ${Math.round((b[2] - b[0]) * um)} × ${Math.round((b[3] - b[1]) * um)} µm`];
      for (const [n, cel] of Object.entries(P.d.regs)) {
        const bit = cel.indexOf(c);
        if (bit >= 0 && P.lectures[n]) l.push(`${n === "DIV16" ? "Compteur de DIV" : n}, bit ${bit} = ${P.vCell[c] > 0.5 ? 1 : 0}`);
      }
      return l;
    }

    zoome(k) {
      const m = this.main;
      m.z = borne(m.z * k, 0.4, 24);
      this.sale = true;
    }
  }

  R.Scene = Scene;
})();
