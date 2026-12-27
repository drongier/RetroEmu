/* Rendu 3D : matières, éclairage de studio, dalle LCD, cuivre actif. */
(() => {
  "use strict";
  const R = (window.RETRO = window.RETRO || {});
  const T3 = window.THREE;
  if (!T3) return;

  // Courbe « PBR Neutral » de Khronos : elle garde les teintes, contrairement aux courbes filmiques.
  T3.ShaderChunk.tonemapping_pars_fragment = T3.ShaderChunk.tonemapping_pars_fragment.replace(
    "vec3 CustomToneMapping( vec3 color ) { return color; }",
    `vec3 CustomToneMapping( vec3 color ) {
  color *= toneMappingExposure;
  float x = min(color.r, min(color.g, color.b));
  float o = x < .08 ? x - 6.25 * x * x : .04;
  color -= o;
  float p = max(color.r, max(color.g, color.b));
  if (p < .76) return color;
  float d = .24;
  float np = 1. - d * d / (p + d - .76);
  color *= np / p;
  float g = 1. - 1. / (.15 * (p - np) + 1.);
  return mix(color, vec3(np), g);
}`);

  const lin = (hex) => new T3.Color().setStyle(hex, T3.SRGBColorSpace);

  /* --- Éclairage : une pièce blanche et trois boîtes à lumière ------------------- */

  function environnement(renderer, sombre) {
    const sc = new T3.Scene();
    const boite = (w, h, d, x, y, z, v, cible) => {
      const m = new T3.Mesh(new T3.BoxGeometry(w, h, d), new T3.MeshBasicMaterial({ color: new T3.Color(v, v, v) }));
      m.position.set(x, y, z);
      if (cible) m.lookAt(...cible);
      sc.add(m);
    };
    const f = sombre ? 0.42 : 1;
    const mur = new T3.Mesh(new T3.SphereGeometry(40, 48, 24), new T3.ShaderMaterial({
      side: T3.BackSide,
      uniforms: { k: { value: f } },
      vertexShader: "varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: "varying vec3 d;uniform float k;void main(){float h=normalize(d).y*.5+.5;gl_FragColor=vec4(vec3((mix(.05,.34,smoothstep(.15,1.,h))+.95*pow(abs(normalize(d).z),2.6)*smoothstep(-.75,.5,normalize(d).y+.25*normalize(d).x))*k),1.);}",
    }));
    sc.add(mur);
    const q = sombre ? 0.72 : 1;
    boite(13, 13, 0.2, -10, 24, 9, 9.5 * q, [0, 0, 0]);
    boite(13, 13, 0.2, 9, 22, -14, 8 * q, [0, 0, 0]);
    boite(3, 22, 0.2, 24, 2, 9, 4.2 * q, [0, 0, 0]);
    boite(3, 22, 0.2, -24, 2, -9, 4.2 * q, [0, 0, 0]);
    boite(2, 16, 0.2, -23, 3, 12, 1.6 * q, [0, 0, 0]);
    boite(2, 16, 0.2, 23, 3, -12, 1.6 * q, [0, 0, 0]);
    const g = new T3.PMREMGenerator(renderer);
    const t = g.fromScene(sc, 0.025).texture;
    g.dispose();
    sc.traverse((o) => { if (o.geometry) { o.geometry.dispose(); o.material.dispose(); } });
    return t;
  }

  /* --- Matière commune ------------------------------------------------------------- */

  const SOMMET_DECL = `
attribute vec4 aMat;
uniform sampler2D uPal;
uniform float uIsole;
uniform float uSel;
uniform vec2 uCroix;
uniform vec4 uBoutons;
uniform vec3 uPidTouches;
uniform float uSauf;
varying vec4 vPalA; varying vec4 vPalB; varying vec3 vObj; varying vec3 vObjN; varying float vAo; varying float vSel; varying float vPlein;
`;
  const SOMMET = `
{
  int mi = int(aMat.x + .5);
  vPalA = texelFetch(uPal, ivec2(mi, 0), 0);
  vPalB = texelFetch(uPal, ivec2(mi, 1), 0);
  vObj = position; vObjN = normal;
  vAo = mix(aMat.w, aMat.z, uIsole) / 255.;
  vSel = abs(aMat.y - uSel) < .5 ? 1. : 0.;
  vPlein = abs(aMat.y - uSauf) < .5 ? 1. : 0.; // pièce épargnée par l'atténuation
  // Touches enfoncées : la croix bascule autour de son centre, les autres descendent.
  vec3 t = step(abs(uPidTouches - aMat.y), vec3(.5));
  vec2 q = position.xy - vec2(-26.9, -24.8);
  transformed.z -= t.x * (dot(q, uCroix) * .075 + length(uCroix) * .25);
  transformed.z -= t.y * 1.3 * (position.x > 26.2 ? uBoutons.x : uBoutons.y);
  transformed.z -= t.z * .8 * (position.x < -4.7 ? uBoutons.z : uBoutons.w);
}
`;
  const FRAG_DECL = `
uniform mat3 normalMatrix;
uniform sampler2D uGrain;
uniform sampler2D uRelief;
uniform vec4 uZone;
uniform float uReliefK;
uniform vec3 uAccent;
uniform float uSelK;
varying vec4 vPalA; varying vec4 vPalB; varying vec3 vObj; varying vec3 vObjN; varying float vAo; varying float vSel; varying float vPlein;
float gCreux = 1.;
`;
  const FRAG_NORMALE = `
{
  vec3 on = normalize(vObjN), an = abs(on), g = vec3(0.);
  vec2 q = an.z > .6 ? vObj.xy : an.x > an.y ? vObj.yz : vObj.xz;
  vec2 gr = (texture2D(uGrain, q * .21).rg + texture2D(uGrain, q.yx * .083).rg - 1.) * vPalB.y;
  if (an.z > .6) g.xy = gr; else if (an.x > an.y) g.yz = gr; else g.xz = gr;
  g *= .11;
  if (uReliefK > 0. && vPalB.w > .5) {
    vec2 uv = (vObj.xy - uZone.xy) / uZone.zw;
    vec2 e = vec2(.09) / uZone.zw;
    float h1 = texture2D(uRelief, uv + vec2(e.x, 0.)).r, h2 = texture2D(uRelief, uv - vec2(e.x, 0.)).r;
    float h3 = texture2D(uRelief, uv + vec2(0., e.y)).r, h4 = texture2D(uRelief, uv - vec2(0., e.y)).r;
    g.xy += vec2(h1 - h2, h3 - h4) * 1.275 / .18 * uReliefK;
    gCreux = 1. - .75 * clamp((texture2D(uRelief, uv).g - .502) * 2.4, 0., 1.);
  }
  g -= on * dot(on, g);
  normal = normalize(normalMatrix * normalize(on - g));
  if (!gl_FrontFacing) normal = -normal;
}
`;

  function tuile() {
    // Bruit de surface de l'ABS : grain moulé, sans direction.
    const n = 256, h = new Float32Array(n * n);
    let s = 7;
    const al = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
    for (let k = 0; k < 5200; k++) {
      const x = al() * n, y = al() * n, r = 1.6 + al() * 3.4, a = (al() - 0.45) * 0.9;
      const R0 = Math.ceil(r * 1.6);
      for (let j = -R0; j <= R0; j++) for (let i = -R0; i <= R0; i++) {
        const d = (i * i + j * j) / (r * r);
        if (d < 2.4) h[((Math.floor(y) + j + n) % n) * n + ((Math.floor(x) + i + n) % n)] += a * Math.exp(-d * 1.8);
      }
    }
    const d = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const gx = h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)], gy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x];
      const i = (y * n + x) * 4;
      d[i] = Math.max(0, Math.min(255, 127.5 + gx * 105)); d[i + 1] = Math.max(0, Math.min(255, 127.5 + gy * 105)); d[i + 2] = 255; d[i + 3] = 255;
    }
    const t = new T3.DataTexture(d, n, n);
    t.wrapS = t.wrapT = T3.RepeatWrapping; t.generateMipmaps = true;
    t.minFilter = T3.LinearMipmapLinearFilter; t.magFilter = T3.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
    return t;
  }

  /** Pièce à laquelle appartient chaque surface texturée, pour le survol et la surbrillance. */
  const PIECE_DE = {
    cuivre_composants: "pcb", cuivre_soudures: "pcb", ecran_face: "pcb_ecran", ecran_dos: "pcb_ecran", dalle: "afficheur",
    cartouche_face: "circuit", cartouche_dos: "circuit", etiquette: "cartouche", silicium: "U1",
  };

  class Console3D {
    constructor(renderer, modele, carte, opts) {
      this.r = renderer;
      this.opts = Object.assign({ res: 4096, resDos: 2048 }, opts);
      this.scene = new T3.Scene();
      this.racine = new T3.Group();
      this.scene.add(this.racine);
      this.groupes = {};
      this.mats = [];
      this.modele = modele;
      this.carte = carte;
      this.communs = {
        uPal: { value: this.palette(modele.matieres) }, uGrain: { value: tuile() },
        uAccent: { value: lin("#a9b63a") }, uSel: { value: -1 }, uSelK: { value: 0 }, uSauf: { value: modele.parts.U1 },
        uCroix: { value: new T3.Vector2() }, uBoutons: { value: new T3.Vector4() },
        uPidTouches: { value: new T3.Vector3(modele.parts.croix, modele.parts.ab, modele.parts.select_start) },
      };
      this.neutre = new T3.DataTexture(new Uint8Array([128, 128, 0, 255]), 1, 1); this.neutre.needsUpdate = true;
      this.polys = R.polygones(carte);
      this.lumieres();
      this.construire();
    }

    palette(mats) {
      const n = 64, d = new Float32Array(n * 2 * 4);
      const relief = new Set(["abs", "cartouche"]);
      mats.forEach(([nom, hex, rug, met, grain, vernis], i) => {
        const c = lin(hex);
        d.set([c.r, c.g, c.b, rug], i * 4);
        d.set([met, grain, vernis, relief.has(nom) ? 1 : 0], (n + i) * 4);
      });
      const t = new T3.DataTexture(d, n, 2, T3.RGBAFormat, T3.FloatType);
      t.needsUpdate = true;
      return t;
    }

    lumieres() {
      const s = this.scene;
      const cle = (this.cle = new T3.DirectionalLight(0xffffff, 2.2));
      cle.castShadow = true;
      cle.shadow.mapSize.set(this.opts.ombre || 2048, this.opts.ombre || 2048);
      cle.shadow.radius = 3.2; cle.shadow.bias = -0.0004; cle.shadow.normalBias = 0.12;
      s.add(cle, cle.target);
      this.contre = new T3.DirectionalLight(0xffffff, 0.5);
      s.add(this.contre, this.contre.target);
    }

    /** Oriente les lumières par rapport à la caméra : la face observée est toujours éclairée. */
    eclaire(cam, cible, rayon) {
      const v = new T3.Vector3();
      const m = cam.matrixWorld.elements;
      const x = new T3.Vector3(m[0], m[1], m[2]), y = new T3.Vector3(m[4], m[5], m[6]), z = new T3.Vector3(m[8], m[9], m[10]);
      v.copy(cible).addScaledVector(x, -0.62 * rayon * 2).addScaledVector(y, 0.95 * rayon * 2).addScaledVector(z, 1.05 * rayon * 2);
      this.cle.position.copy(v); this.cle.target.position.copy(cible); this.cle.target.updateMatrixWorld();
      const c = this.cle.shadow.camera;
      const r = rayon * 1.12;
      if (Math.abs(c.right - r) > r * 0.02) { c.left = c.bottom = -r; c.right = c.top = r; c.near = 0.1 * rayon; c.far = rayon * 6; c.updateProjectionMatrix(); }
      this.cle.shadow.normalBias = 0.0009 * rayon;
      v.copy(cible).addScaledVector(x, 1.5 * rayon).addScaledVector(y, 0.2 * rayon).addScaledVector(z, 0.8 * rayon);
      this.contre.position.copy(v); this.contre.target.position.copy(cible); this.contre.target.updateMatrixWorld();
    }

    theme(sombre) {
      const e = (this.envs = this.envs || {});
      const k = sombre ? "s" : "c";
      e[k] = e[k] || environnement(this.r, sombre);
      this.scene.environment = e[k];
      this.cle.intensity = sombre ? 2.0 : 2.5;
      this.contre.intensity = sombre ? 0.5 : 0.3;
    }

    matiere({ relief, map, orm, extra, vernis = true } = {}) {
      const m = new T3.MeshPhysicalMaterial({ color: 0xffffff, roughness: 1, metalness: 1, clearcoat: vernis ? 1 : 0, clearcoatRoughness: 0.12, envMapIntensity: 1 });
      const u = { uIsole: { value: 1 }, uAttenue: { value: 0 }, uRelief: { value: relief ? relief.tex : this.neutre }, uZone: { value: new T3.Vector4(...(relief ? relief.zone : [0, 0, 1, 1])) }, uReliefK: { value: relief ? 1 : 0 }, ...(extra ? extra.uniformes : {}) };
      m.userData.u = u;
      if (map) m.map = map;
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, this.communs, u);
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>" + SOMMET_DECL).replace("#include <begin_vertex>", "#include <begin_vertex>" + SOMMET);
        let f = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uAttenue;" + FRAG_DECL + (extra ? extra.decl || "" : ""));
        if (map) {
          f = f.replace("#include <roughnessmap_fragment>", orm ? "vec4 tOrm = texture2D(uOrm, vMapUv); float roughnessFactor = tOrm.g;" : "float roughnessFactor = .46;");
          f = f.replace("#include <metalnessmap_fragment>", orm ? "float metalnessFactor = tOrm.b;" : "float metalnessFactor = 0.;");
          if (orm) f = f.replace("#include <common>", "#include <common>\nuniform sampler2D uOrm;");
          f = f.replace("#include <normal_fragment_maps>", `
{ vec2 e = 1. / vec2(textureSize(map, 0));
  float h0 = texture2D(map, vMapUv).g, hx = texture2D(map, vMapUv + vec2(e.x, 0.)).g, hy = texture2D(map, vMapUv + vec2(0., e.y)).g;
  vec3 on = normalize(vObjN); vec3 g = vec3((hx - h0) * sign(on.z), hy - h0, 0.) * .42;
  normal = normalize(normalMatrix * normalize(on - g)); }`);
        } else {
          f = f.replace("#include <color_fragment>", "diffuseColor.rgb = vPalA.rgb;");
          f = f.replace("#include <roughnessmap_fragment>", "float roughnessFactor = vPalA.a;");
          f = f.replace("#include <metalnessmap_fragment>", "float metalnessFactor = vPalB.x;");
          f = f.replace("#include <normal_fragment_maps>", FRAG_NORMALE);
        }
        f = f.replace("#include <lights_physical_fragment>", `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
material.clearcoat = ${map ? (extra && extra.vernis) || "0." : "vPalB.z"};
#endif`);
        f = f.replace("#include <aomap_fragment>", `
{ float ao = pow(clamp(vAo, 0., 1.), 1.15) * gCreux;
  reflectedLight.indirectDiffuse *= ao; reflectedLight.directDiffuse *= mix(1., gCreux, .8);
  float nv = saturate(dot(geometryNormal, geometryViewDir));
  reflectedLight.indirectSpecular *= computeSpecularOcclusion(nv, ao, material.roughness) * mix(ao, 1., .35);
  #ifdef USE_CLEARCOAT
  clearcoatSpecularIndirect *= mix(ao, 1., .3);
  #endif
}`);
        f = f.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
{ float s = vSel * uSelK; diffuseColor.rgb = mix(diffuseColor.rgb, uAccent, s * .55); totalEmissiveRadiance += uAccent * s * .16; }`);
        f = f.replace("#include <opaque_fragment>", "outgoingLight *= 1. - uAttenue * (1. - vPlein);\n#include <opaque_fragment>");
        if (extra && extra.frag) f = extra.frag(f);
        sh.fragmentShader = f;
        if (orm) sh.uniforms.uOrm = { value: orm };
      };
      m.customProgramCacheKey = () => (map ? (orm ? "carte-orm" : "carte") : "pal") + (vernis ? "v" : "") + (extra ? extra.cle : "");
      this.mats.push(m);
      return m;
    }

    groupe(nom) {
      if (!this.groupes[nom]) {
        const g = new T3.Group();
        g.name = nom;
        this.racine.add(g);
        this.groupes[nom] = g;
      }
      return this.groupes[nom];
    }

    geometrie(i, mc) {
      const T = this.modele.T, n = mc.n;
      const pos = new Float32Array(n * 3), nor = new Int8Array(n * 3), mat = new Uint8Array(n * 4);
      const N = T[i + "n"], M = T[i + "m"];
      for (let a = 0; a < 3; a++) {
        const p = T[i + "p" + a], k = mc.ext[a] / 65535, o = mc.min[a];
        let v = 0;
        for (let j = 0; j < n; j++) {
          v = (v + p[j]) & 65535;
          pos[j * 3 + a] = v * k + o;
          nor[j * 3 + a] = N[a * n + j];
        }
      }
      for (let a = 0; a < 4; a++) for (let j = 0; j < n; j++) mat[j * 4 + a] = M[a * n + j];
      const D = T[i + "i"], idx = new Uint32Array(D.length);
      let v = 0;
      for (let j = 0; j < D.length; j++) idx[j] = v += D[j];
      const g = new T3.BufferGeometry();
      g.setAttribute("position", new T3.BufferAttribute(pos, 3));
      g.setAttribute("normal", new T3.BufferAttribute(nor, 3, true));
      g.setAttribute("aMat", new T3.BufferAttribute(mat, 4));
      g.setIndex(new T3.BufferAttribute(n < 65536 ? new Uint16Array(idx) : idx, 1));
      return g;
    }

    planUV(g, f) {
      const p = g.attributes.position, uv = new Float32Array(p.count * 2);
      for (let i = 0; i < p.count; i++) uv.set(f(p.getX(i), p.getY(i)), i * 2);
      g.setAttribute("uv", new T3.BufferAttribute(uv, 2));
    }

    texture(cv, srgb = true) {
      const t = new T3.CanvasTexture(cv);
      if (srgb) t.colorSpace = T3.SRGBColorSpace;
      t.anisotropy = Math.min(8, this.r.capabilities.getMaxAnisotropy());
      return t;
    }

    relief(nom) {
      const h = R.reliefs[nom]();
      const t = new T3.DataTexture(h.data, h.w, h.h, T3.RGFormat, T3.UnsignedByteType);
      t.flipY = true; t.unpackAlignment = 1;
      t.minFilter = T3.LinearMipmapLinearFilter; t.magFilter = T3.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
      // DataTexture ignore flipY sur certaines plates-formes : on retourne les lignes.
      const d = new Uint8Array(h.data.length), L = h.w * 2;
      for (let y = 0; y < h.h; y++) d.set(h.data.subarray(y * L, y * L + L), (h.h - 1 - y) * L);
      t.image.data = d; t.flipY = false; t.needsUpdate = true;
      return { tex: t, zone: h.zone };
    }

    construire() {
      const rel = { avant: this.relief("avant"), arriere: this.relief("arriere") };
      const relC = this.relief("cartouche");
      const parGroupe = { avant: rel.avant, arriere: rel.arriere, trappe: rel.arriere, cartouche_avant: relC, cartouche_arriere: relC };
      const { res, resDos } = this.opts;
      this.surfaces = {};
      this.modele.morceaux.forEach((mc, i) => {
        const g = this.geometrie(i, mc);
        let mesh;
        if (mc.type === "groupe") {
          mesh = new T3.Mesh(g, this.matiere({ relief: parGroupe[mc.nom] }));
        } else {
          mesh = this.faireSurface(mc.nom, g, res, resDos);
        }
        if (!mesh) return;
        mesh.name = mc.nom;
        const piece = this.modele.parts[PIECE_DE[mc.nom]];
        if (piece !== undefined) for (let a = g.attributes.aMat.array, k = 1; k < a.length; k += 4) a[k] = piece;
        mesh.castShadow = !["glace", "silicium", "dalle"].includes(mc.nom);
        mesh.receiveShadow = mc.nom !== "glace";
        this.groupe(mc.groupe).add(mesh);
        this.surfaces[mc.nom] = mesh;
      });
      this.cuivreActif();
      this.nappe();
    }

    faireSurface(nom, g, res, resDos) {
      if (nom === "cuivre_composants" || nom === "cuivre_soudures") {
        const face = nom === "cuivre_composants" ? 0 : 1;
        this.planUV(g, R.uvCarte);
        const t = R.texCarte(this.carte, this.polys, face, face ? resDos : res);
        return new T3.Mesh(g, this.matiere({ map: this.texture(t.map), orm: this.texture(t.orm, false), vernis: false }));
      }
      if (nom === "ecran_face" || nom === "ecran_dos") {
        this.planUV(g, R.uvEcran);
        return new T3.Mesh(g, this.matiere({ map: this.texture(R.texEcran(nom === "ecran_dos", resDos)), vernis: false }));
      }
      if (nom === "cartouche_face" || nom === "cartouche_dos") {
        this.planUV(g, R.uvCircuit);
        const t = R.texCircuit(nom === "cartouche_dos", resDos);
        return new T3.Mesh(g, this.matiere({ map: this.texture(t.map), orm: this.texture(t.orm, false), vernis: false }));
      }
      if (nom === "etiquette") {
        this.planUV(g, R.uvEtiquette);
        return new T3.Mesh(g, this.matiere({ map: this.texture(R.texEtiquette()), vernis: false }));
      }
      if (nom === "dalle") return this.dalle(g);
      if (nom === "glace") {
        const m = new T3.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.04, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 1,
          // Le reflet s'ajoute sans boucher le fond transparent de la figure.
          blending: T3.CustomBlending, blendSrc: T3.OneFactor, blendDst: T3.OneFactor, blendSrcAlpha: T3.ZeroFactor, blendDstAlpha: T3.OneFactor });
        const mesh = new T3.Mesh(g, m);
        mesh.renderOrder = 5;
        return mesh;
      }
      if (nom === "silicium") {
        const m = new T3.MeshPhysicalMaterial({ color: lin("#4a5361"), roughness: 0.22, metalness: 0.9, iridescence: 0.7, iridescenceIOR: 1.7, iridescenceThicknessRange: [240, 240] });
        return new T3.Mesh(g, m);
      }
      return null;
    }

    /* --- Dalle LCD --------------------------------------------------------------- */

    dalle(g) {
      const W = 160, H = 144;
      this.pix = new Uint8Array(W * H);
      this.reman = new Float32Array(W * H);
      const t = (this.texPix = new T3.DataTexture(this.pix, W, H, T3.RedFormat, T3.UnsignedByteType));
      t.unpackAlignment = 1; t.minFilter = t.magFilter = T3.LinearFilter; t.needsUpdate = true;
      const { centre: c, taille: s } = this.modele.lcd;
      const extra = {
        cle: "lcd", vernis: "0.",
        uniformes: {
          uPix: { value: t }, uLcd: { value: new T3.Vector4(c[0] - s[0] / 2, c[1] + s[1] / 2, s[0] / W, s[1] / H) },
          uFond: { value: lin("#adb54e") }, uEncre: { value: lin("#1e3429") }, uMarche: { value: 1 }, uLigne: { value: -1 },
        },
        decl: `uniform sampler2D uPix; uniform vec4 uLcd; uniform vec3 uFond; uniform vec3 uEncre; uniform float uMarche; uniform float uLigne;
float pixLcd(vec2 p, vec2 f) {
  vec2 b = floor(p - .5) + .5, d = p - b;
  vec2 k = clamp((d - .5) / max(f, vec2(1e-4)) + .5, 0., 1.);
  vec2 q = b + k;
  vec2 dedans = step(vec2(0.), p) * step(p, vec2(160., 144.));
  return texture2D(uPix, q / vec2(160., 144.)).r * dedans.x * dedans.y;
}`,
        frag: (f) => f.replace("#include <color_fragment>", `
{
  vec2 p = vec2(vObj.x - uLcd.x, uLcd.y - vObj.y) / uLcd.zw;
  vec2 fw = fwidth(p);
  float s = pixLcd(p, fw) * uMarche;
  vec2 c = abs(fract(p) - .5);
  vec2 bord = smoothstep(vec2(.5), vec2(.5) - max(fw, vec2(.02)), c + .055);
  float net = clamp(1.5 - max(fw.x, fw.y) * 2.2, 0., 1.);
  float maille = mix(.9, bord.x * bord.y, net);
  float ombre = pixLcd(p - vec2(.42, .5), fw + .55) * uMarche;
  vec2 zone = step(vec2(-.5), p) * step(p, vec2(160.5, 144.5));
  vec3 fond = uFond * (1. - .13 * ombre);
  fond *= mix(1., .965, zone.x * zone.y * (1. - maille) * net);
  diffuseColor.rgb = mix(fond, uEncre, s * maille * .95);
  float l = floor(p.y);
  if (uLigne >= 0. && zone.x * zone.y > .5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55, .62, .1), l == uLigne ? .5 : 0.);
}`).replace("#include <roughnessmap_fragment>", "float roughnessFactor = .5;").replace("float roughnessFactor = vPalA.a;", "float roughnessFactor = .5;")
          .replace("float metalnessFactor = vPalB.x;", "float metalnessFactor = 0.;"),
      };
      // La couleur est calculée : on remplace après le passage commun.
      const base = extra.frag;
      extra.frag = (f) => base(f.replace("diffuseColor.rgb = vPalA.rgb;", "#include <color_fragment>").replace("diffuseColor.rgb = vPalA.rgb", "#include <color_fragment>"));
      const m = this.matiere({ extra, vernis: false });
      this.lcd = m.userData.u;
      return new T3.Mesh(g, m);
    }

    /** Copie l'image du PPU (teintes 0 à 3) avec la rémanence de la dalle. */
    image(src, dt, allume = true) {
      const a = 1 - Math.exp(-dt / 0.034), d = 1 - Math.exp(-dt / 0.05);
      const r = this.reman, p = this.pix;
      const niv = [0, 0.34, 0.68, 1];
      for (let i = 0; i < p.length; i++) {
        const v = allume ? niv[src[i]] : 0;
        const e = v - r[i];
        r[i] += e * (e > 0 ? a : d);
        p[i] = r[i] * 255;
      }
      this.texPix.needsUpdate = true;
    }

    /* --- Cuivre actif : une surface par net, au tracé exact ----------------------------- */

    cuivreActif() {
      const noms = this.carte.noms;
      this.net = Object.fromEntries(noms.map((n, i) => [n, i]));
      this.niveaux = new Uint8Array(128 * 4);
      const t = (this.texNiv = new T3.DataTexture(this.niveaux, 128, 1));
      t.needsUpdate = true;
      const parNet = new Map();
      for (const q of this.polys) {
        const k = q.net * 2 + q.face;
        if (!parNet.has(k)) parNet.set(k, []);
        parNet.get(k).push(q.p);
      }
      const dedans = (p, x, y) => {
        let r = false;
        for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
          if (p[i + 1] > y !== p[j + 1] > y && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) r = !r;
        }
        return r;
      };
      this.cuivre = [0, 1].map((face) => {
        const pos = [], id = [];
        for (const [k, liste] of parNet) {
          if ((k & 1) !== face) continue;
          const net = k >> 1;
          if (["GND", "VDD"].includes(noms[net])) continue;
          const niv = liste.map((p, i) => liste.reduce((n, q, j) => n + (i !== j && dedans(q, p[0], p[1]) ? 1 : 0), 0));
          liste.forEach((p, i) => {
            if (niv[i] % 2) return;
            const pts = (q) => { const o = []; for (let a = 0; a < q.length; a += 2) o.push(new T3.Vector2(q[a], q[a + 1])); return o; };
            const ext = pts(p), trous = liste.filter((q, j) => niv[j] === niv[i] + 1 && dedans(p, q[0], q[1])).map(pts);
            if (T3.ShapeUtils.isClockWise(ext)) ext.reverse();
            trous.forEach((h) => { if (!T3.ShapeUtils.isClockWise(h)) h.reverse(); });
            const tous = ext.concat(...trous);
            for (const f of T3.ShapeUtils.triangulateShape(ext, trous)) for (const a of f) {
              const [x, y] = R.scanVersMonde(tous[a].x, tous[a].y);
              pos.push(x, y, face ? -0.985 : -2.215); id.push(net);
            }
          });
        }
        const g = new T3.BufferGeometry();
        g.setAttribute("position", new T3.Float32BufferAttribute(pos, 3));
        g.setAttribute("aNet", new T3.Float32BufferAttribute(id, 1));
        const m = new T3.ShaderMaterial({
          transparent: true, depthWrite: false, side: T3.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
          uniforms: { uNiv: { value: t }, uA: { value: lin("#d4e24a") }, uK: { value: 1 } },
          vertexShader: `attribute float aNet; uniform sampler2D uNiv; varying vec4 vC;
void main() { vC = texelFetch(uNiv, ivec2(int(aNet + .5), 0), 0); gl_Position = vC.a > .004 ? projectionMatrix * modelViewMatrix * vec4(position, 1.) : vec4(2., 2., 2., 1.); }`,
          fragmentShader: `varying vec4 vC; uniform float uK;
void main() { gl_FragColor = vec4(vC.rgb, vC.a * uK); 
#include <colorspace_fragment>
}`,
        });
        const mesh = new T3.Mesh(g, m);
        mesh.renderOrder = 2; mesh.name = "cuivre_actif";
        this.groupe("carte").add(mesh);
        return mesh;
      });
    }

    /** Allume un net : intensité 0 à 1, couleur optionnelle (linéaire). */
    allume(net, k, rgb = [0.72, 0.84, 0.12]) {
      const i = typeof net === "string" ? this.net[net] : net;
      if (i === undefined) return;
      this.niveaux.set([rgb[0] * 255, rgb[1] * 255, rgb[2] * 255, Math.max(0, Math.min(1, k)) * 235], i * 4);
      this.texNiv.needsUpdate = true;
    }

    /* --- Nappe : 21 conducteurs entre les deux cartes ------------------------------------- */

    nappe() {
      const cv = document.createElement("canvas"); cv.width = 256; cv.height = 8;
      const c = cv.getContext("2d");
      c.fillStyle = "#dcdcd4"; c.fillRect(0, 0, 256, 8);
      for (let i = 0; i < 21; i++) { c.fillStyle = "#a7a9a6"; c.fillRect(((i + 0.5) / 21.8 + 0.018) * 256 - 3, 0, 6, 8); }
      const n = 40, g = new T3.BufferGeometry();
      g.setAttribute("position", new T3.BufferAttribute(new Float32Array((n + 1) * 2 * 3), 3));
      const uv = [], ix = [];
      for (let i = 0; i <= n; i++) uv.push(0, i / n, 1, i / n);
      for (let i = 0; i < n; i++) { const a = i * 2; ix.push(a, a + 1, a + 3, a, a + 3, a + 2); }
      g.setAttribute("uv", new T3.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
      const m = new T3.MeshPhysicalMaterial({ map: this.texture(cv), roughness: 0.38, side: T3.DoubleSide, clearcoat: 0.4 });
      this.ruban = new T3.Mesh(g, m);
      this.ruban.castShadow = this.ruban.receiveShadow = true; this.ruban.frustumCulled = false;
      this.racine.add(this.ruban);
    }

    poseNappe() {
      const e = this.groupes.ecran.position, c = this.groupes.carte.position;
      const x0 = -5.1 + e.x, x1 = 5.9 + c.x, l = 13.6;
      const A = [66.4 + e.y, 7.25 + e.z], D = [53.0 + c.y, 1.9 + c.z];
      const ec = Math.max(0, A[1] - D[1]);
      const h = 4.2 + Math.min(16, ec * 0.16);
      const P = [A, [A[0] + h, A[1] - 0.6], [Math.max(A[0], D[0]) + h, D[1] + 1.2 + ec * 0.1], [D[0] + 0.0, D[1]]];
      const p = this.ruban.geometry.attributes.position, n = p.count / 2 - 1;
      for (let i = 0; i <= n; i++) {
        const t = i / n, u = 1 - t, b = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
        const y = b[0] * P[0][0] + b[1] * P[1][0] + b[2] * P[2][0] + b[3] * P[3][0];
        const z = b[0] * P[0][1] + b[1] * P[1][1] + b[2] * P[2][1] + b[3] * P[3][1];
        const s = t * t * (3 - 2 * t), xc = 0.4 + (x0 + 5.1) * (1 - s) + 0.4 + (x1 - 0.8) * s * 1.0;
        p.setXYZ(i * 2, xc - l, y, z); p.setXYZ(i * 2 + 1, xc + l, y, z);
      }
      p.needsUpdate = true;
      this.ruban.geometry.computeVertexNormals();
      this.ruban.visible = this.groupes.ecran.visible && this.groupes.carte.visible;
    }

    /** Règle une variable de tous les matériaux d'un groupe. */
    regle(nom, variable, k) {
      const g = this.groupes[nom];
      if (g) for (const m of g.children) if (m.material && m.material.userData.u && m.material.userData.u[variable]) m.material.userData.u[variable].value = k;
    }

    /** Part d'occlusion propre à chaque groupe : 0 = console fermée, 1 = pièce isolée. */
    isole(nom, k) { this.regle(nom, "uIsole", k); }

    /** Assombrit un groupe qui sert seulement de contexte : 0 = éclairage normal, 1 = noir. */
    attenue(nom, k) { this.regle(nom, "uAttenue", k); }
  }

  R.Console3D = Console3D;
})();
