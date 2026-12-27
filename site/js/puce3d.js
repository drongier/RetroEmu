/* La puce DMG-CPU B : cellules et liaisons aux positions relevées par M. Singer et Furrtek.
   De loin, une image du silicium ; de près, le plan lui-même, dessiné segment par segment. */
(() => {
  "use strict";
  const R = (window.RETRO = window.RETRO || {});
  const T3 = window.THREE;
  if (!T3) return;
  const lin = (hex) => new T3.Color().setStyle(hex, T3.SRGBColorSpace);

  /** Blocs fonctionnels, du plus spécifique au plus général. */
  R.BLOCS = [
    { id: "cpu", nom: "CPU SM83", re: /^cpu\//, teinte: "#6d84a6" },
    { id: "dma", nom: "DMA", re: /^ppu-dma/, teinte: "#5b8c8c" },
    { id: "oam", nom: "OAM", re: /^ppu-oam/, teinte: "#7b8f5c" },
    { id: "ppu", nom: "PPU", re: /^ppu-/, teinte: "#5f8a72" },
    { id: "apu", nom: "APU", re: /^apu-/, teinte: "#83709b" },
    { id: "timer", nom: "Timer", re: /^timer/, teinte: "#a5845a" },
    { id: "int", nom: "Interruptions", re: /^int$/, teinte: "#a56e62" },
    { id: "serie", nom: "Port série", re: /^serial/, teinte: "#688fa0" },
    { id: "manette", nom: "Manette", re: /^joypad/, teinte: "#9b7589" },
    { id: "hram", nom: "HRAM", re: /^hram/, teinte: "#8c8a5a" },
    { id: "bootrom", nom: "ROM de démarrage", re: /^bootrom/, teinte: "#8a7a6c" },
    { id: "horloges", nom: "Horloges", re: /^(clocks|test)/, teinte: "#7c7f88" },
    { id: "bus", nom: "Bus et décodage", re: /./, teinte: "#74777d" },
  ];

  const FIN_FRAG = "\n#include <colorspace_fragment>\n}";

  class Puce {
    /**
     * @param d  paquet data/puce.js  @param u1  repère de la puce dans le modèle
     * @param parent  groupe three.js où poser la puce
     */
    constructor(renderer, d, u1, parent, opts) {
      this.d = d;
      this.r = renderer;
      this.opts = Object.assign({ res: 2048 }, opts);
      this.noms = d.names.split("\n");
      this.fils = d.wires.split("\n");
      this.nCell = this.noms.length;
      this.k = u1.um / 1000; // mm par unité du plan
      this.u1 = u1;
      const [x0, y0, x1, y1] = u1.ext;
      this.C = [(x0 + x1) / 2, (y0 + y1) / 2];
      this.dim = [x1 - x0, y1 - y0];
      this.blocDe = Uint8Array.from(d.cats, (c) => R.BLOCS.findIndex((b) => b.re.test(c)));

      const g = (this.groupe = new T3.Group());
      g.position.set(u1.centre[0], u1.centre[1], u1.zpuce - 0.01); // 10 µm au-dessus du silicium, qui serait sinon dans le même plan
      g.rotation.x = Math.PI; // la puce regarde l'arrière de la console
      g.scale.setScalar(this.k);
      parent.add(g);

      this.communs = {
        uC: { value: new T3.Vector2(this.C[0], this.C[1]) }, uEcran: { value: new T3.Vector2(1, 1) }, uVif: { value: lin("#cfe23c") },
        uPlan: { value: 0 }, uPx: { value: 1 }, uNet: { value: 0 },
      };
      this.etats();
      this.cellules();
      this.liaisons();
      this.matrices();
      this.fond();
      this.signaux();
    }

    /* --- États : un octet par cellule et par liaison -------------------------------------- */

    etats() {
      const tex = (n) => {
        const h = Math.ceil(n / 128), data = new Uint8Array(128 * h * 4);
        const t = new T3.DataTexture(data, 128, h);
        t.needsUpdate = true;
        return t;
      };
      this.tCell = tex(this.nCell);
      this.tFil = tex(this.fils.length);
      this.vCell = new Float32Array(this.nCell);
      this.vFil = new Float32Array(this.fils.length);
      const pal = new Float32Array(128 * 4);
      this.d.cats.forEach((c, i) => {
        const t = lin(R.BLOCS[this.blocDe[i]].teinte);
        pal.set([t.r, t.g, t.b, 1], i * 4);
      });
      this.tPal = new T3.DataTexture(pal, 128, 1, T3.RGBAFormat, T3.FloatType);
      this.tPal.needsUpdate = true;
    }

    /* --- Cellules : un rectangle par instance --------------------------------------------- */

    cellules() {
      const T = this.d.T, n = this.nCell;
      const g = new T3.InstancedBufferGeometry();
      g.setAttribute("position", new T3.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      // Les grandes cellules d'abord : les petites restent visibles quand deux boîtes se recouvrent.
      const aire = (i) => (T.box[i * 4 + 2] - T.box[i * 4]) * (T.box[i * 4 + 3] - T.box[i * 4 + 1]);
      const ordre = Array.from({ length: n }, (_, i) => i).sort((a, b) => aire(b) - aire(a));
      const box = new Int16Array(n * 4), id = new Float32Array(n), cat = new Float32Array(n);
      ordre.forEach((c, i) => { box.set(T.box.subarray(c * 4, c * 4 + 4), i * 4); id[i] = c; cat[i] = T.cat[c]; });
      g.setAttribute("aBox", new T3.InstancedBufferAttribute(box, 4));
      g.setAttribute("aId", new T3.InstancedBufferAttribute(id, 1));
      g.setAttribute("aCat", new T3.InstancedBufferAttribute(cat, 1));
      g.instanceCount = n;
      const m = (this.mCell = new T3.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { ...this.communs, uEtat: { value: this.tCell }, uPal: { value: this.tPal }, uOpaque: { value: 1 } },
        vertexShader: `attribute vec4 aBox; attribute float aId; attribute float aCat;
uniform sampler2D uEtat, uPal; uniform vec2 uC;
varying vec2 vP; varying vec2 vT; varying vec4 vE; varying vec4 vCol;
void main() {
  vec4 b = aBox / 128.;
  vT = b.zw - b.xy; vP = position.xy * vT;
  int i = int(aId + .5);
  vE = texelFetch(uEtat, ivec2(i % 128, i / 128), 0);
  vCol = texelFetch(uPal, ivec2(int(aCat + .5), 0), 0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(b.xy + vP - uC, .04, 1.);
}`,
        fragmentShader: `uniform vec3 uVif; uniform float uPlan, uOpaque;
varying vec2 vP; varying vec2 vT; varying vec4 vE; varying vec4 vCol;
void main() {
  vec2 px = max(fwidth(vP), vec2(1e-6));
  vec2 m = min(vP, vT - vP) / px;
  float e = min(m.x, m.y);
  float gros = smoothstep(5., 14., min(vT.x / px.x, vT.y / px.y));
  float bord = (1. - smoothstep(.7, 1.7, e)) * gros;
  float w = vCol.a;
  vec3 c = vCol.rgb * mix(.62, .36, gros);
  c = mix(c, vCol.rgb * 1.25, bord);
  c = mix(vec3(dot(c, vec3(.3, .5, .2))) * .5, c, w);
  c = mix(c, uVif * mix(.78, 1.05, bord), vE.r * .92);
  float sel = vE.g * (1. - smoothstep(1.6, 2.6, e));
  c = mix(c, vec3(.95), sel);
  gl_FragColor = vec4(c, max(max(mix(.8, .94, bord), vE.r), sel) * uPlan * uOpaque);${FIN_FRAG}`,
      }));
      const mesh = (this.meshCell = new T3.Mesh(g, m));
      mesh.frustumCulled = false; mesh.renderOrder = 6;
      this.groupe.add(mesh);
    }

    /* --- Liaisons : un quadrilatère orienté par segment, large d'au moins un pixel ---------- */

    liaisons() {
      const T = this.d.T;
      const seg = [], fil = [], cls = [];
      this.lon = new Float64Array(this.fils.length);
      for (let i = 0, k = 0; i < T.pln.length; i++) {
        let x = 0, y = 0;
        const w = T.plw[i];
        for (let j = 0; j < T.pln[i]; j++, k++) {
          const a = x, b = y;
          x += T.dx[k]; y += T.dy[k];
          if (j) { seg.push(a, b, x, y); fil.push(w); cls.push(T.wcls[w]); this.lon[w] += Math.hypot(x - a, y - b) / 128; }
        }
      }
      this.nSeg = fil.length;
      this.segs = Int16Array.from(seg);
      this.segFil = Uint16Array.from(fil);
      const g = new T3.InstancedBufferGeometry();
      g.setAttribute("position", new T3.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      g.setAttribute("aSeg", new T3.InstancedBufferAttribute(this.segs, 4));
      g.setAttribute("aFil", new T3.InstancedBufferAttribute(Float32Array.from(fil), 1));
      g.setAttribute("aCls", new T3.InstancedBufferAttribute(Uint8Array.from(cls), 1));
      g.instanceCount = this.nSeg;
      const c = this.d.classes;
      const m = (this.mFil = new T3.ShaderMaterial({
        transparent: true, depthWrite: false, side: T3.DoubleSide,
        uniforms: { ...this.communs, uEtat: { value: this.tFil }, uHorloge: { value: c.indexOf("clk") }, uMin: { value: 1 } },
        vertexShader: `attribute vec4 aSeg; attribute float aFil; attribute float aCls;
uniform sampler2D uEtat; uniform vec2 uC, uEcran; uniform float uPx, uMin, uHorloge, uNet;
varying vec4 vC; varying float vVif;
void main() {
  vec4 s = aSeg / 128.;
  int i = int(aFil + .5);
  vec4 e = texelFetch(uEtat, ivec2(i % 128, i / 128), 0);
  float vif = max(e.r, e.g);
  mat4 M = projectionMatrix * modelViewMatrix;
  vec4 a = M * vec4(s.xy - uC, .08 + vif * .04, 1.), b = M * vec4(s.zw - uC, .08 + vif * .04, 1.);
  vec2 h = uEcran * .5, pa = a.xy / a.w * h, pb = b.xy / b.w * h, d = pb - pa;
  float L = length(d);
  vec2 t = L > 1e-4 ? d / L : vec2(1., 0.), n = vec2(-t.y, t.x);
  float w = mix(.115, .16, vif) * uPx, m = max(w, mix(uMin, uMin * 1.35, vif));
  vec4 q = position.x < .5 ? a : b;
  vec2 o = n * position.y * m * .5 + t * (position.x * 2. - 1.) * m * .5;
  gl_Position = vec4(q.xy + o / h * q.w, q.zw);
  float pale = mix(clamp(w / uMin, .12, 1.), 1., vif);
  vC = vec4(aCls == uHorloge ? vec3(.40, .37, .30) : vec3(.36, .37, .39), pale * mix(mix(.62, .2, uNet), 1., vif));
  vC.rgb = mix(vC.rgb, vec3(.95), e.g);
  vVif = e.r;
}`,
        fragmentShader: `uniform vec3 uVif; uniform float uPlan; varying vec4 vC; varying float vVif;
void main() {
  gl_FragColor = vec4(mix(vC.rgb, uVif, vVif), vC.a * uPlan);${FIN_FRAG}`,
      }));
      const mesh = (this.meshFil = new T3.Mesh(g, m));
      mesh.frustumCulled = false; mesh.renderOrder = 7;
      this.groupe.add(mesh);
    }

    /* --- Matrices de mémoire : HRAM et OAM, un point par bit ---------------------------------- */

    matrices() {
      this.mem = {};
      const T = this.d.T;
      const faire = (nom, col, lig) => {
        const c = this.noms.indexOf(nom);
        const [x0, y0, x1, y1] = [0, 1, 2, 3].map((k) => T.box[c * 4 + k] / 128);
        const data = new Uint8Array(col * lig), t = new T3.DataTexture(data, col, lig, T3.RedFormat, T3.UnsignedByteType);
        t.unpackAlignment = 1; t.needsUpdate = true;
        const g = new T3.PlaneGeometry(x1 - x0 - 1.2, y1 - y0 - 1.2);
        g.translate((x0 + x1) / 2 - this.C[0], (y0 + y1) / 2 - this.C[1], 0.06);
        const m = new T3.ShaderMaterial({
          transparent: true, depthWrite: false,
          uniforms: { ...this.communs, uBits: { value: t }, uDim: { value: new T3.Vector2(col, lig) } },
          vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
          fragmentShader: `uniform sampler2D uBits; uniform vec2 uDim; uniform vec3 uVif; uniform float uPlan; varying vec2 vUv;
void main() {
  vec2 p = vUv * uDim, f = fwidth(p), c = abs(fract(p) - .5);
  float v = texture2D(uBits, (floor(p) + .5) / uDim).r;
  float net = clamp(1.6 - max(f.x, f.y) * 3., 0., 1.);
  vec2 b = 1. - smoothstep(vec2(.36) - f, vec2(.36) + f, c);
  float k = mix(.52, b.x * b.y, net);
  gl_FragColor = vec4(mix(vec3(.10, .105, .11), uVif, v * .92), uPlan * k);${FIN_FRAG}`,
        });
        const mesh = new T3.Mesh(g, m);
        mesh.renderOrder = 8;
        this.groupe.add(mesh);
        return (this.mem[nom] = { data, t, col, lig, cell: c, lisse: new Float32Array(col * lig) });
      };
      faire("high_ram", 32, 32);
      faire("oam_a", 32, 20);
      faire("oam_b", 32, 20);
    }

    /* --- De loin : la surface du silicium, tirée une fois du plan ----------------------------- */

    fond() {
      const [w, h] = this.dim, res = this.opts.res;
      const W = res, H = Math.round((res * h) / w);
      const rt = new T3.WebGLRenderTarget(W, H, { type: T3.HalfFloatType, generateMipmaps: true, minFilter: T3.LinearMipmapLinearFilter, samples: 4, depthBuffer: false });
      const sc = new T3.Scene(), cam = new T3.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, -10, 10);
      const g = new T3.Group();
      sc.add(g);
      const a = new T3.Mesh(this.meshCell.geometry, this.mCell), b = new T3.Mesh(this.meshFil.geometry, this.mFil);
      a.frustumCulled = b.frustumCulled = false; b.renderOrder = 1;
      g.add(a, b);
      const c = this.communs;
      c.uEcran.value.set(W, H); c.uPlan.value = 1; c.uPx.value = W / w;
      const avant = this.r.getRenderTarget(), fondA = new T3.Color(), alphaA = this.r.getClearAlpha();
      this.r.getClearColor(fondA);
      this.r.setRenderTarget(rt); this.r.setClearColor(lin("#17191d"), 1); this.r.clear();
      this.r.render(sc, cam);
      this.r.setRenderTarget(avant); this.r.setClearColor(fondA, alphaA);
      c.uPlan.value = 0;
      rt.texture.anisotropy = 8;
      this.image = rt.texture;
      const pg = new T3.PlaneGeometry(w, h);
      const mat = new T3.MeshPhysicalMaterial({ map: rt.texture, color: lin("#ffffff").multiplyScalar(1.5), roughness: 0.34, metalness: 0.82, iridescence: 0.3, iridescenceIOR: 1.6, iridescenceThicknessRange: [310, 310] });
      this.meshFond = new T3.Mesh(pg, mat);
      this.meshFond.renderOrder = 1;
      this.groupe.add(this.meshFond);
      // Même image, sans éclairage : prend le relais quand le plan apparaît.
      this.voile = new T3.Mesh(pg.clone(), new T3.MeshBasicMaterial({ color: lin("#101215"), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
      this.voile.position.z = 0.02; this.voile.renderOrder = 5;
      this.groupe.add(this.voile);
    }

    /* --- Signaux connus de l'émulateur ------------------------------------------------------------ */

    signaux() {
      const P = R.P, reg = this.d.regs;
      const val = {
        DIV16: (m) => m.p[P.DIV], LX: (m) => m.p[P.DOTS] >> 2, DMA: (m) => m.lis(0xff46), IR: (m) => m.p[P.OP0],
        SPL: (m) => m.p[P.SP] & 255, SPH: (m) => m.p[P.SP] >> 8, PCL: (m) => m.p[P.PC] & 255, PCH: (m) => m.p[P.PC] >> 8,
      };
      for (const n of "TIMA TMA TAC IF LCDC STAT SCY SCX LY LYC BGP OBP0 OBP1 WY WX SB P1 F A B C D E H L IE".split(" ")) val[n] = (m) => m.p[P[n]];
      // W, Z et les bascules internes des automates ne sont pas modélisés par RetroEmu : elles restent éteintes.
      this.lectures = val;
      this.connus = [];
      for (const [n, lire] of Object.entries(val)) if (reg[n]) this.connus.push([lire, reg[n]]);
      this.nConnus = new Set(this.connus.flatMap(([, c]) => c.filter((i) => i >= 0))).size;

      const src = this.d.T.wsrc, connue = new Set(this.connus.flatMap(([, c]) => c));
      this.filDe = []; // liaisons issues d'une bascule connue : [fil, cellule, inversée]
      this.fils.forEach((n, i) => { if (src[i] !== 65535 && connue.has(src[i])) this.filDe.push([i, src[i], n[0] === "~"]); });
      const f = (n) => this.fils.indexOf(n);
      this.busA = Array.from({ length: 16 }, (_, i) => f("a" + i));
      this.busD = Array.from({ length: 8 }, (_, i) => f("d" + i));
      this.fMode3 = f("mode3"); this.fRd = f("cpu_rd"); this.fWr = f("cpu_wr");
    }

    /** Relit l'émulateur. `tau` : constante de temps du lissage, en secondes. */
    maj(m, dt, tau, reel) {
      const k = 1 - Math.exp(-dt / tau), V = this.vCell, F = this.vFil, P = R.P;
      const dc = this.tCell.image.data, df = this.tFil.image.data;
      for (const [lire, cel] of this.connus) {
        const v = lire(m);
        for (let b = 0; b < cel.length; b++) {
          const c = cel[b];
          if (c < 0) continue;
          V[c] += (((v >> b) & 1) - V[c]) * k;
          dc[c * 4] = V[c] * 255;
        }
      }
      for (const [f, c, inv] of this.filDe) df[f * 4] = (inv ? 1 - V[c] : V[c]) * 255;
      const pose = (f, x) => { if (f >= 0) { F[f] += (x - F[f]) * k; df[f * 4] = F[f] * 255; } };
      const l = m.internes, n = l[26];
      if (reel && n) {
        for (let i = 0; i < 16; i++) pose(this.busA[i], l[i] / n);
        for (let i = 0; i < 8; i++) pose(this.busD[i], l[16 + i] / n);
        pose(this.fRd, 1 - l[24] / n); pose(this.fWr, l[24] / n);
      } else {
        const [e] = m.derniers(1);
        if (e) {
          for (let i = 0; i < 16; i++) pose(this.busA[i], (e.a >> i) & 1);
          for (let i = 0; i < 8; i++) pose(this.busD[i], (e.v >> i) & 1);
          pose(this.fRd, e.g === 2 ? 0 : 1); pose(this.fWr, e.g === 2 ? 1 : 0);
        }
      }
      pose(this.fMode3, m.p[P.MODE] === 3 ? 1 : 0);
      this.tCell.needsUpdate = this.tFil.needsUpdate = true;
      if (this.meshCell.visible) this.memoires(m, k);
    }

    memoires(m, k) {
      const ecrit = (g, lire) => {
        const n = g.col * g.lig;
        for (let i = 0; i < n; i++) {
          const v = (lire(i >> 3) >> (7 - (i & 7))) & 1;
          g.lisse[i] += (v - g.lisse[i]) * k;
          g.data[i] = g.lisse[i] * 255;
        }
        g.t.needsUpdate = true;
      };
      const h = new Uint8Array(128);
      for (let i = 0; i < 127; i++) h[i] = m.lis(0xff80 + i);
      ecrit(this.mem.high_ram, (o) => h[o]);
      ecrit(this.mem.oam_a, (o) => m.oam[o * 2]);
      ecrit(this.mem.oam_b, (o) => m.oam[o * 2 + 1]);
    }

    /* --- Mise au point -------------------------------------------------------------------------------- */

    /** Règle le passage de l'image au plan selon l'échelle : `px` pixels du rendu et `css` pixels CSS par unité du plan. */
    echelle(px, largeur, hauteur, css = px) {
      const c = this.communs;
      c.uPx.value = px; c.uEcran.value.set(largeur, hauteur);
      const t = Math.max(0, Math.min(1, (css - 0.75) / 0.4)), p = t * t * (3 - 2 * t);
      c.uPlan.value = p;
      this.plan = p;
      this.meshCell.visible = this.meshFil.visible = p > 0.002;
      for (const m of this.groupe.children) if (m.renderOrder === 8) m.visible = p > 0.002;
      this.voile.visible = p > 0.002;
      this.voile.material.opacity = p;
    }

    /** Met en avant certains blocs (tableau d'identifiants), ou tous si `ids` est nul. */
    accentue(ids) {
      const pal = this.tPal.image.data;
      this.d.cats.forEach((c, i) => { pal[i * 4 + 3] = !ids || ids.includes(R.BLOCS[this.blocDe[i]].id) ? 1 : 0; });
      this.tPal.needsUpdate = true;
    }

    /** Entoure des cellules et fait ressortir les liaisons qu'elles commandent. */
    choisis(cellules) {
      const dc = this.tCell.image.data, df = this.tFil.image.data, src = this.d.T.wsrc;
      const s = new Set(cellules || []);
      for (let i = 0; i < this.nCell; i++) dc[i * 4 + 1] = s.has(i) ? 255 : 0;
      for (let i = 0; i < this.fils.length; i++) df[i * 4 + 1] = src[i] !== 65535 && s.has(src[i]) ? 255 : 0;
      this.communs.uNet.value = s.size ? 1 : 0;
      this.tCell.needsUpdate = this.tFil.needsUpdate = true;
      this.choix = s;
    }

    /**
     * Connexions d'une cellule : ce qui arrive sur chaque entrée, et ce que commande chaque sortie.
     * Rend { entrees, sorties }, des listes de { broche, fil, autres: ["cellule.broche", …] }.
     */
    liens(c) {
      const { lnb, lcel, lbro } = this.d.T, sortie = (j) => (lbro[j] & 0x8000) !== 0, broche = (j) => this.d.broches[lbro[j] & 0x7fff];
      const r = { entrees: [], sorties: [] };
      for (let i = 0, k = 0; i < lnb.length; k += lnb[i++]) {
        for (let j = k; j < k + lnb[i]; j++) {
          if (lcel[j] !== c) continue;
          const autres = [];
          for (let q = k; q < k + lnb[i]; q++) if (q !== j && sortie(q) !== sortie(j)) autres.push(`${this.noms[lcel[q]]}.${broche(q)}`);
          (sortie(j) ? r.sorties : r.entrees).push({ broche: broche(j), fil: i, autres });
        }
      }
      return r;
    }

    /** Niveau d'une liaison entre 0 et 1, ou null si l'émulateur ne le connaît pas. */
    niveau(fil) {
      if (!this.filsConnus) this.filsConnus = new Set([...this.filDe.map(([f]) => f), ...this.busA, ...this.busD, this.fMode3, this.fRd, this.fWr]);
      return this.filsConnus.has(fil) ? this.tFil.image.data[fil * 4] / 255 : null;
    }

    boite(c) {
      const b = this.d.T.box;
      return [b[c * 4] / 128, b[c * 4 + 1] / 128, b[c * 4 + 2] / 128, b[c * 4 + 3] / 128];
    }

    /** Point du plan (unités) vers le monde. */
    monde(x, y, v = new T3.Vector3()) {
      return this.groupe.localToWorld(v.set(x - this.C[0], y - this.C[1], 0));
    }

    /** Emprise d'un ensemble de cellules, en unités du plan. */
    emprise(cellules) {
      const e = [1e9, 1e9, -1e9, -1e9];
      for (const c of cellules) {
        if (c < 0) continue;
        const b = this.boite(c);
        e[0] = Math.min(e[0], b[0]); e[1] = Math.min(e[1], b[1]); e[2] = Math.max(e[2], b[2]); e[3] = Math.max(e[3], b[3]);
      }
      return e;
    }

    /** La plus petite cellule sous un point du plan. */
    sous(x, y) {
      let r = -1, s = 1e9;
      for (let c = 0; c < this.nCell; c++) {
        const b = this.boite(c);
        if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
        const a = (b[2] - b[0]) * (b[3] - b[1]);
        if (a < s) { s = a; r = c; }
      }
      return r;
    }
  }

  R.Puce = Puce;
})();
