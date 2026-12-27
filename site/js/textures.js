/* Textures dessinées au chargement : cuivre et sérigraphie des cartes, relief des coques, étiquette. */
(() => {
  "use strict";
  const R = (window.RETRO = window.RETRO || {});
  const toile = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
  const TAU = Math.PI * 2;
  const POLICE = '"Barlow Semi Condensed", "Arial Narrow", Arial, sans-serif';

  const V = {
    nu: "#1b4d2d",
    cuivre: "#417f3f",
    etain: "#c6c7c4",
    or: "#c79a48",
    trou: "#0c1410",
    soie: "#e6e8df",
    carbone: "#191a1c",
  };

  /* --- Carte mère ------------------------------------------------------------ */

  // Repère du scan : 23,622 pixels par millimètre, vue côté composants.
  const PP = 600 / 25.4;
  const CM = { x0: 30.3, y0: 40.9, w: 1889.4, h: 1851.1, cx: 975, cy: 966.7, yc: 30.31 };
  R.CM = CM;
  R.scanVersMonde = (x, y) => [(CM.cx - x) / PP, (CM.cy - y) / PP + CM.yc];
  R.uvCarte = (x, y) => [(CM.cx - x * PP - CM.x0) / CM.w, 1 - (CM.cy - (y - CM.yc) * PP - CM.y0) / CM.h];

  /** Polygones de cuivre par net, en pixels du scan. */
  R.polygones = (carte) => {
    const { plen, pnet, pface, dx, dy } = carte.T;
    const out = [];
    let k = 0;
    for (let i = 0; i < plen.length; i++) {
      const p = new Float32Array(plen[i] * 2);
      let x = 0, y = 0;
      for (let j = 0; j < plen[i]; j++, k++) {
        x += dx[k]; y += dy[k];
        p[j * 2] = x / carte.q; p[j * 2 + 1] = y / carte.q;
      }
      out.push({ net: pnet[i], face: pface[i], p });
    }
    return out;
  };

  const S2 = 3900 / 2576; // mes relevés sont faits sur l'image réduite à 2576 px

  function plagesCMS(c) {
    // Plages des boîtiers montés en surface, au pas exact.
    const r = (x, y, w, h) => c.fillRect(x * S2 - w / 2, y * S2 - h / 2, w, h);
    const p8 = 0.8 * PP, p127 = 1.27 * PP;
    for (let i = 0; i < 24; i++) {
      const x = 577.5 + ((i - 11.5) * p8) / S2;
      r(x, 285, 9.5, 58); r(x, 561, 9.5, 58);
    }
    for (let i = 0; i < 16; i++) {
      const y = 423 + ((i - 7.5) * p8) / S2;
      r(392, y, 58, 9.5); r(762, y, 58, 9.5);
    }
    for (let i = 0; i < 14; i++) {
      const d = ((i - 6.5) * p127) / S2;
      r(836, 346 + d, 54, 14); r(1020, 346 + d, 54, 14);
      r(935 + d, 625, 14, 58); r(935 + d, 812, 14, 58);
    }
    for (let i = 0; i < 9; i++) {
      const x = 1170 + ((i - 4) * p8) / S2;
      r(x, 542, 9.5, 54); r(x, 677, 9.5, 58);
    }
  }

  const REPERES = [
    ["U1", 392, 232, 32], ["DMG CPU", 577, 252, 26], ["U2", 800, 196, 30], ["64K S-RAM", 928, 505, 24], ["U3", 782, 600, 30],
    ["64K S-RAM", 685, 647, 22], ["U4", 1256, 610, 26], ["DMG AMP", 1212, 512, 22], ["X1", 352, 470, 28],
    ["C1", 130, 42, 24], ["DA1", 180, 82, 20], ["DA2", 226, 82, 20], ["DA3", 272, 82, 20], ["DA4", 318, 82, 20], ["R1", 345, 337, 22],
    ["R2", 345, 375, 22], ["R3", 345, 413, 22], ["R4", 650, 122, 22], ["R7", 993, 104, 22], ["C6", 800, 160, 22], ["C12", 655, 60, 22],
    ["C13", 930, 62, 22], ["C14", 870, 594, 22], ["C3", 540, 640, 22], ["C4", 521, 772, 22], ["R5", 225, 676, 20], ["R6", 300, 686, 20],
    ["D1", 1032, 190, 22], ["C20", 1140, 175, 20], ["C9", 1080, 306, 20], ["C8", 1080, 432, 20], ["C7", 1184, 492, 20], ["C2", 1245, 532, 22],
    ["C5", 1203, 706, 22], ["VR1", 230, 590, 22], ["R8", 235, 480, 20], ["D2", 190, 480, 20], ["J2", 1105, 345, 22], ["SW1", 955, 100, 22],
    ["P2", 195, 300, 24], ["C10", 45, 595, 20], ["C11", 100, 595, 20], ["P1", 118, 1190, 26],
  ];

  R.texCarte = (carte, polys, face, res) => {
    const k = res / CM.w;
    const cv = toile(res, Math.round(CM.h * k));
    const orm = toile(res >> 1, cv.height >> 1);
    const c = cv.getContext("2d"), o = orm.getContext("2d");
    const vue = (ctx, e) => ctx.setTransform(k * e, 0, 0, k * e, -CM.x0 * k * e, -CM.y0 * k * e);
    c.fillStyle = V.nu;
    c.fillRect(0, 0, cv.width, cv.height);
    o.fillStyle = "rgb(255,112,0)";
    o.fillRect(0, 0, orm.width, orm.height);
    vue(c, 1); vue(o, 0.5);

    // Tissu de verre, à peine visible sous le vernis.
    c.globalAlpha = 0.05;
    c.fillStyle = "#fff";
    for (let x = 0; x < 1950; x += 11) c.fillRect(x, 0, 4, 1950);
    for (let y = 0; y < 1950; y += 11) c.fillRect(0, y, 1950, 4);
    c.globalAlpha = 1;

    const chemin = new Path2D();
    for (const q of polys) {
      if (q.face !== face) continue;
      const p = q.p;
      chemin.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) chemin.lineTo(p[i], p[i + 1]);
      chemin.closePath();
    }
    c.fillStyle = V.cuivre;
    c.fill(chemin, "evenodd");
    c.strokeStyle = "rgba(8,30,16,.35)";
    c.lineWidth = 1.2;
    c.stroke(chemin);

    // Étamage : pastilles traversantes, plages, vias.
    const { vx, vy, vr } = carte.T;
    for (const ctx of [c, o]) {
      const m = ctx === o;
      for (let i = 0; i < vx.length; i++) {
        const x = vx[i] / carte.q, y = vy[i] / carte.q, r = vr[i] / 4, via = r < 17;
        ctx.fillStyle = m ? "rgb(255,80,255)" : via ? V.or : V.etain;
        ctx.beginPath(); ctx.arc(x, y, via ? 9.5 : r * 0.9, 0, TAU); ctx.fill();
        ctx.fillStyle = m ? "rgb(255,240,0)" : V.trou;
        ctx.beginPath(); ctx.arc(x, y, via ? 5 : 6, 0, TAU); ctx.fill();
      }
      if (face === 0) {
        ctx.fillStyle = m ? "rgb(255,84,255)" : V.etain;
        plagesCMS(ctx);
      }
      // Vias rapprochés du plan de masse.
      ctx.fillStyle = m ? "rgb(255,80,255)" : V.or;
    }

    if (face === 0) {
      c.fillStyle = c.strokeStyle = V.soie;
      c.lineWidth = 4;
      c.textAlign = "center"; c.textBaseline = "middle";
      const cadre = (x0, y0, x1, y1) => c.strokeRect(x0 * S2, y0 * S2, (x1 - x0) * S2, (y1 - y0) * S2);
      cadre(424, 318, 731, 528); cadre(868, 209, 990, 483); cadre(799, 656, 1071, 778); cadre(1118, 574, 1222, 646);
      cadre(1137, 290, 1262, 422); cadre(997, 47, 1248, 155); cadre(264, 466, 356, 658);
      for (const x of [167, 213, 259, 305]) cadre(x, 95, x + 42, 205);
      c.beginPath(); c.arc(75 * S2, 87 * S2, 58 * S2, 0, TAU); c.stroke();
      c.beginPath(); c.arc(1200 * S2, 592 * S2, 52 * S2, 0, TAU); c.stroke();
      for (const [t, x, y, s] of REPERES) {
        c.font = `600 ${s * S2}px ${POLICE}`;
        c.fillText(t, x * S2, y * S2);
      }
      c.font = `600 ${40 * S2}px ${POLICE}`;
      c.fillText("DMG-CPU-06", 644 * S2, 1212 * S2);
      for (const [x, s] of [[440, "−"], [870, "+"]]) {
        c.beginPath(); c.arc(x * S2, 1205 * S2, 19 * S2, 0, TAU); c.stroke();
        c.fillText(s, x * S2, 1203 * S2);
      }
      // Repère de la broche 1.
      c.beginPath();
      c.moveTo(398 * S2, 590 * S2); c.lineTo(420 * S2, 575 * S2); c.lineTo(420 * S2, 605 * S2);
      c.closePath(); c.fill();
    }
    return { map: cv, orm };
  };

  /* --- Carte de l'écran --------------------------------------------------------- */

  const CE = { x0: 55, y0: 225, w: 837, h: 1223 };
  R.uvEcran = (x, y) => [(x * 10 + 477 - CE.x0) / CE.w, 1 - (922 - y * 10 - CE.y0) / CE.h];

  const faisceau = (c, pts, n, pas) => {
    // Piste répétée n fois, décalée perpendiculairement : angles conservés.
    for (let i = 0; i < n; i++) {
      c.beginPath();
      for (let j = 0; j < pts.length; j++) {
        const a = pts[Math.max(0, j - 1)], b = pts[j], d = pts[Math.min(pts.length - 1, j + 1)];
        const u = [b[0] - a[0], b[1] - a[1]], v = [d[0] - b[0], d[1] - b[1]];
        const lu = Math.hypot(...u) || 1, lv = Math.hypot(...v) || 1;
        let nx, ny;
        if (j === 0) { nx = -v[1] / lv; ny = v[0] / lv; }
        else if (j === pts.length - 1) { nx = -u[1] / lu; ny = u[0] / lu; }
        else {
          const n1 = [-u[1] / lu, u[0] / lu], n2 = [-v[1] / lv, v[0] / lv];
          const q = 1 + n1[0] * n2[0] + n1[1] * n2[1];
          nx = (n1[0] + n2[0]) / q; ny = (n1[1] + n2[1]) / q;
        }
        const x = b[0] + nx * pas * i, y = b[1] + ny * pas * i;
        j ? c.lineTo(x, y) : c.moveTo(x, y);
      }
      c.stroke();
    }
  };

  R.texEcran = (dos, res) => {
    const k = res / CE.w;
    const cv = toile(res, Math.round(CE.h * k));
    const c = cv.getContext("2d");
    c.fillStyle = dos ? "#2c6b3a" : V.nu;
    c.fillRect(0, 0, cv.width, cv.height);
    // Le dos se regarde par derrière : la photo de référence a son propre repère.
    if (dos) c.setTransform((-k * 10) / 10.42, 0, 0, (k * 10) / 10.42, (477 + 502 * (10 / 10.42) - CE.x0) * k, (922 - 697 - 248 * (10 / 10.42) - CE.y0) * k);
    else c.setTransform(k, 0, 0, k, -CE.x0 * k, -CE.y0 * k);
    c.lineJoin = "round"; c.lineCap = "round";
    if (!dos) {
      c.strokeStyle = V.cuivre; c.lineWidth = 3.4;
      faisceau(c, [[196, 800], [150, 870], [150, 960], [220, 1040], [300, 1040], [380, 1120], [440, 1120]], 12, 7);
      faisceau(c, [[835, 800], [880, 870], [880, 940], [800, 1010], [700, 1010]], 9, 7);
      faisceau(c, [[440, 1130], [440, 1230], [500, 1290], [600, 1290], [700, 1210]], 6, 8);
      faisceau(c, [[240, 1230], [300, 1290], [300, 1360], [350, 1400]], 4, 8);
      faisceau(c, [[620, 1130], [620, 1080], [700, 1050]], 5, 8);
      faisceau(c, [[84, 240], [84, 290], [180, 290]], 4, 8);
      faisceau(c, [[700, 1290], [860, 1290], [880, 1220]], 3, 9);
      // Plages de carbone des touches.
      c.fillStyle = V.carbone;
      for (const [x, y, a] of [[210, 1072, 0], [210, 1268, 0], [112, 1170, 1], [308, 1170, 1]]) {
        for (const s of [-1, 1]) {
          c.beginPath();
          const b = a ? 0 : Math.PI / 2;
          c.ellipse(x + (a ? 0 : s * 3), y + (a ? s * 3 : 0), 25, 25, 0, b + (s > 0 ? -Math.PI / 2 - (a ? -Math.PI / 2 : 0) : Math.PI / 2 - (a ? -Math.PI / 2 : 0)), b + (s > 0 ? Math.PI / 2 - (a ? -Math.PI / 2 : 0) : (3 * Math.PI) / 2 - (a ? -Math.PI / 2 : 0)));
          c.closePath(); c.fill();
        }
      }
      for (const [x, y] of [[813.5, 1123], [665, 1193]]) {
        c.lineWidth = 9; c.strokeStyle = V.carbone;
        for (let i = -2; i <= 2; i++) {
          c.beginPath();
          const h = Math.sqrt(1 - (i / 2.9) ** 2) * 38;
          c.moveTo(x + i * 15, y - h); c.lineTo(x + i * 15, y + h); c.stroke();
        }
        c.lineWidth = 7;
        c.beginPath(); c.arc(x, y, 44, Math.PI * 1.08, Math.PI * 1.92); c.stroke();
        c.beginPath(); c.arc(x, y, 44, Math.PI * 0.08, Math.PI * 0.92); c.stroke();
      }
      for (const [x, y] of [[350, 1396], [510, 1396]]) {
        c.save(); c.translate(x, y); c.rotate(-0.44);
        for (const dx of [-32, 32]) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) c.fillRect(dx + a * 11 - 9.5, b * 11 - 9.5, 19, 19);
        c.restore();
      }
      c.fillStyle = V.etain;
      for (const [x, y] of [[152, 264], [200, 264], [280, 264], [152, 341], [167, 375], [167, 428], [80, 545], [80, 648], [376, 1104], [429, 1104], [376, 1256], [429, 1256], [418, 1303], [569, 1303], [490, 1062], [542, 1062], [567, 1046], [618, 1046], [805, 1280], [848, 1280], [92, 925], [250, 925]]) {
        c.beginPath(); c.arc(x, y, 9, 0, TAU); c.fill();
      }
      c.fillRect(822, 912, 38, 30); c.fillRect(818, 962, 38, 30);
      for (let i = 0; i < 17; i++) c.fillRect(742, 878 + i * 8.6, 24, 4.6);
    } else {
      c.fillStyle = "#35803f"; c.fillRect(300, 250, 400, 260);
      c.fillStyle = c.strokeStyle = V.soie;
      c.textAlign = "center"; c.textBaseline = "middle"; c.lineWidth = 3;
      const T = (t, x, y, s = 24) => { c.font = `600 ${s}px ${POLICE}`; c.fillText(t, x, y); };
      // Épargnes du plan de masse autour des composants traversants.
      c.fillStyle = "#1d5229";
      for (const [x, y, w, h] of [[468, 896, 246, 36], [494, 974, 72, 76], [722, 942, 202, 46], [538, 1142, 42, 200], [592, 1142, 42, 200], [392, 1352, 194, 44], [592, 768, 66, 50], [566, 430, 28, 178], [782, 286, 148, 200], [354, 1080, 160, 56], [286, 834, 100, 30], [240, 900, 16, 108], [248, 992, 16, 100]]) c.fillRect(x, y, w, h);
      c.strokeStyle = "#1d5229"; c.lineWidth = 5;
      for (const q of [[[700, 260], [700, 420], [640, 430]], [[782, 486], [782, 560]], [[320, 1010], [320, 1080]], [[683, 1010], [560, 1010]], [[88, 1100], [330, 1100]], [[930, 760], [760, 760], [700, 800]]]) { c.beginPath(); q.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); }
      c.fillStyle = c.strokeStyle = V.soie; c.lineWidth = 3;
      T("DMG LCD-06", 317, 408, 28);
      for (const [t, x, y] of [["C1", 172, 555], ["100µ 10V", 105, 400], ["DA1", 722, 470], ["DA2", 722, 523], ["DA3", 722, 621], ["DA4", 722, 671], ["R1", 700, 320], ["D1", 785, 375], ["C3", 795, 430], ["VR1", 768, 710], ["C4", 750, 780], ["Q1", 568, 792], ["C6", 484, 832], ["C7", 565, 832], ["C8", 732, 884], ["R2", 333, 880], ["E1", 620, 314], ["E2", 525, 772], ["E3", 118, 930], ["C9", 430, 988], ["C10", 610, 1048], ["J2", 823, 926], ["C2", 545, 1086], ["C5", 316, 1168], ["J5", 520, 1270], ["J4", 655, 1272], ["J3", 477, 1330], ["SP1", 78, 1365], ["SP2", 128, 1350]]) T(t, x, y);
      for (const [x, y, w, h] of [[618, 450, 78, 40], [618, 503, 78, 40], [618, 601, 78, 40], [618, 651, 78, 40], [595, 772, 64, 42]]) c.strokeRect(x, y, w, h);
      for (const [x, y] of [[115, 803], [105, 1000], [870, 803], [910, 1045], [330, 1115], [610, 1115], [83, 1307], [620, 1370], [785, 1222]]) {
        c.beginPath(); c.arc(x, y, 26, 0, TAU); c.stroke();
      }
    }
    return cv;
  };

  /* --- Circuit de la cartouche ------------------------------------------------------ */

  const CC = { x0: 10, y0: 10, w: 1280, h: 1520 };
  // Repère local de la cartouche : centre (-0,7 ; 40,7), vue côté étiquette.
  R.uvCircuit = (x, y) => [(-(x + 0.7) * 25.44 + 656 - CC.x0) / CC.w, 1 - (771 - (y - 40.7 + 1.35) * 25.44 - CC.y0) / CC.h];

  R.texCircuit = (dos, res) => {
    const k = res / CC.w;
    const cv = toile(res, Math.round(CC.h * k));
    const orm = toile(res >> 1, cv.height >> 1);
    const c = cv.getContext("2d"), o = orm.getContext("2d");
    c.fillStyle = V.nu; c.fillRect(0, 0, cv.width, cv.height);
    o.fillStyle = "rgb(255,110,0)"; o.fillRect(0, 0, orm.width, orm.height);
    c.setTransform(k, 0, 0, k, -CC.x0 * k, -CC.y0 * k);
    o.setTransform(k / 2, 0, 0, k / 2, (-CC.x0 * k) / 2, (-CC.y0 * k) / 2);
    c.lineJoin = "round"; c.lineCap = "round";
    c.fillStyle = c.strokeStyle = V.cuivre;
    const aire = (...p) => { c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };
    if (!dos) {
      aire([40, 25], [1165, 25], [1165, 130], [700, 130], [640, 170], [640, 260], [560, 260], [360, 210], [40, 210]);
      aire([1100, 120], [1275, 120], [1275, 1300], [1190, 1340], [1130, 1300], [1170, 1200], [1170, 760], [1210, 720], [1210, 400], [1100, 400]);
      aire([690, 560], [900, 560], [1090, 600], [1090, 720], [930, 720], [830, 610], [690, 610]);
      aire([30, 660], [120, 660], [120, 700], [70, 720], [70, 1180], [90, 1260], [90, 1330], [30, 1330]);
      c.lineWidth = 5.4;
      const contact = (i) => 62 + i * 38.16;
      for (let i = 0; i < 11; i++) {
        const x0 = 270 + i * 20.5;
        faisceau(c, [[x0, 1262], [x0, 1280 + (i % 6) * 6], [contact(3 + i), 1322], [contact(3 + i), 1345]], 1, 0);
      }
      for (let i = 0; i < 9; i++) {
        const x0 = 850 + i * 22;
        faisceau(c, [[x0, 1250], [x0, 1276 + (8 - i) * 5], [contact(17 + i * 1.02), 1320], [contact(17 + i), 1345]], 1, 0);
      }
      faisceau(c, [[515, 480], [600, 480], [700, 600], [840, 640], [930, 735]], 11, 10.5);
      faisceau(c, [[130, 652], [92, 690], [92, 1130], [150, 1215], [200, 1290], [250, 1330]], 7, 9.5);
      faisceau(c, [[548, 885], [600, 885], [640, 845], [640, 720]], 9, 10.5);
      faisceau(c, [[222, 750], [300, 795]], 1, 0);
      faisceau(c, [[760, 1040], [700, 1010], [600, 960]], 5, 12);
    } else {
      aire([30, 30], [1240, 30], [1260, 600], [1180, 640], [1180, 780], [700, 780], [560, 690], [420, 690], [300, 740], [250, 760], [250, 1050], [180, 1130], [180, 1320], [560, 1330], [620, 1360], [780, 1360], [940, 1225], [1190, 1225], [1190, 1500], [40, 1500]);
      c.lineWidth = 5.4; c.strokeStyle = V.cuivre;
      faisceau(c, [[210, 1280], [210, 1120], [320, 1080], [500, 1080], [560, 1200], [640, 1300], [760, 1300], [880, 1180], [1030, 1140]], 9, 11);
      faisceau(c, [[600, 720], [430, 890], [320, 990]], 6, 12);
      faisceau(c, [[600, 890], [750, 890], [860, 800], [1010, 820], [1060, 900], [1060, 1140], [1130, 1200]], 8, 11);
    }
    // Contacts dorés, 32 au pas de 1,5 mm.
    for (const [ctx, col] of [[c, V.or], [o, "rgb(255,70,255)"]]) {
      if (!dos) {
        ctx.fillStyle = col;
        for (let i = 0; i < 32; i++) ctx.fillRect(62 + i * 38.16 - 13, 1352, 26, 168);
      }
    }
    const vias = dos
      ? [[640, 1000], [675, 998], [718, 1020], [600, 720], [600, 757], [600, 790], [575, 820], [570, 853], [570, 887], [600, 910], [570, 932], [600, 953], [570, 982], [570, 1016], [836, 823], [870, 823], [914, 823], [948, 823], [982, 823], [1016, 823], [1016, 936], [1016, 970], [1016, 1004], [1016, 1038], [1016, 1072], [1016, 1106], [1016, 1140], [210, 1278], [237, 1260], [260, 1232], [260, 1197], [260, 1163], [278, 1135], [294, 1106], [312, 1073]]
      : [[660, 724], [692, 728], [692, 762], [692, 797], [716, 826], [720, 858], [720, 888], [692, 916], [720, 938], [692, 961], [720, 988], [720, 1022], [576, 1028], [620, 1006], [654, 1006], [580, 1232], [614, 1249], [156, 1175], [156, 1210], [156, 1245], [156, 1277], [190, 1273], [257, 1278], [122, 1278], [218, 1313], [153, 58], [264, 58], [376, 58], [487, 58], [600, 58], [1228, 142], [1228, 234], [1160, 234], [1228, 818], [1228, 932], [1232, 1045], [1232, 1160], [1056, 1268], [1086, 1285], [1172, 1290], [1183, 1326]];
    for (const [x, y] of vias) {
      c.fillStyle = V.or; c.beginPath(); c.arc(x, y, 11, 0, TAU); c.fill();
      o.fillStyle = "rgb(255,70,255)"; o.beginPath(); o.arc(x, y, 11, 0, TAU); o.fill();
      c.fillStyle = V.trou; c.beginPath(); c.arc(x, y, 5.5, 0, TAU); c.fill();
    }
    if (!dos) {
      // Plages d'étain des boîtiers.
      for (const [ctx, col] of [[c, V.etain], [o, "rgb(255,80,255)"]]) {
        ctx.fillStyle = col;
        const p = 1.27 * 25.44;
        for (let i = 0; i < 16; i++) for (const x of [777, 1122]) ctx.fillRect(x - 26, 996 + (i - 7.5) * p - 9, 52, 18);
        for (let i = 0; i < 12; i++) for (const y of [430, 718]) ctx.fillRect(321 + (i - 5.5) * p - 9, y - 30, 18, 60);
        for (let i = 0; i < 14; i++) for (const x of [232, 522]) ctx.fillRect(x - 32, 1031 + (i - 6.5) * p - 9, 64, 18);
        for (let i = 0; i < 4; i++) for (const x of [190, 364]) ctx.fillRect(x - 28, 288 + (i - 1.5) * p - 9, 56, 18);
        for (const [x, y, w, h] of [[66, 168, 50, 58], [322, 168, 50, 58], [428, 168, 50, 58], [680, 168, 50, 58], [1190, 432, 58, 50], [1190, 690, 58, 50], [150, 822, 50, 50], [150, 1085, 50, 50]]) ctx.fillRect(x - w / 2, y - h / 2, w, h);
      }
      c.fillStyle = "#8d6b2f"; c.textAlign = "center"; c.textBaseline = "middle";
      const T = (t, x, y, s = 30, a = 0) => { c.save(); c.translate(x, y); c.rotate(a); c.font = `600 ${s}px ${POLICE}`; c.fillText(t, 0, 0); c.restore(); };
      T("DMG-DECN-02", 1090, 60, 36); T("CR1616", 905, 90, 34); T("C2 103", 210, 100); T("R1 10K", 552, 100); T("U2 MBC1", 75, 560, 28, -Math.PI / 2);
      T("U3 RAM", 48, 1130, 28, -Math.PI / 2); T("U1 PRG", 1010, 690); T("VDD", 78, 1262, 28, -Math.PI / 2); T("GND 32", 1252, 1130, 28, -Math.PI / 2);
    }
    return { map: cv, orm };
  };

  /* --- Relief des coques ----------------------------------------------------------- */

  /** Carte de hauteur 8 bits : 128 = surface, 1 unité = 5 µm. */
  function relief(w, h, x0, y1, ppmm, dessine) {
    const cv = toile(Math.round(w * ppmm), Math.round(h * ppmm));
    const c = cv.getContext("2d", { willReadFrequently: true });
    c.fillStyle = "rgb(128,0,0)"; c.fillRect(0, 0, cv.width, cv.height);
    c.setTransform(ppmm, 0, 0, -ppmm, -x0 * ppmm, y1 * ppmm);
    const niv = (mm) => `rgb(${Math.max(0, Math.min(255, Math.round(128 + mm / 0.005)))},0,0)`;
    dessine(c, niv);
    const src = c.getImageData(0, 0, cv.width, cv.height).data;
    const W = cv.width, H = cv.height;
    let a = new Float32Array(W * H);
    for (let i = 0; i < a.length; i++) a[i] = src[i * 4];
    const flou = (g, r) => {
      const t = new Float32Array(W * H), n = 2 * r + 1;
      for (let y = 0; y < H; y++) {
        let s = 0;
        for (let x = -r; x <= r; x++) s += g[y * W + Math.min(W - 1, Math.max(0, x))];
        for (let x = 0; x < W; x++) {
          t[y * W + x] = s / n;
          s += g[y * W + Math.min(W - 1, x + r + 1)] - g[y * W + Math.max(0, x - r)];
        }
      }
      const u = new Float32Array(W * H);
      for (let x = 0; x < W; x++) {
        let s = 0;
        for (let y = -r; y <= r; y++) s += t[Math.min(H - 1, Math.max(0, y)) * W + x];
        for (let y = 0; y < H; y++) {
          u[y * W + x] = s / n;
          s += t[Math.min(H - 1, y + r + 1) * W + x] - t[Math.max(0, y - r) * W + x];
        }
      }
      return u;
    };
    const f = flou(flou(a, 1), 1);
    const g = flou(flou(f, Math.round(ppmm * 0.5)), Math.round(ppmm * 0.4));
    const out = new Uint8Array(W * H * 2);
    for (let i = 0; i < W * H; i++) {
      out[i * 2] = f[i];
      out[i * 2 + 1] = Math.max(0, Math.min(255, 128 + (g[i] - f[i]) * 1.6));
    }
    return { data: out, w: W, h: H, zone: [x0, y1 - h, w, h] };
  }

  const texte = (c, t, x, y, h, ang = 0, align = "center", graisse = 600, esp = "") => {
    c.save(); c.translate(x, y); c.rotate(ang); c.scale(1, -1);
    c.font = `${graisse} ${h / 0.7}px ${POLICE}`; c.textAlign = align; c.textBaseline = "alphabetic";
    if (esp && "letterSpacing" in c) c.letterSpacing = esp;
    c.fillText(t, 0, h / 2); c.restore();
  };
  const pilule = (c, x, y, w, h) => { c.beginPath(); c.roundRect(x - w / 2, y - h / 2, w, h, h / 2); };

  R.reliefs = {
    avant: () => relief(92, 150, -46, 75, 13, (c, n) => {
      c.fillStyle = n(-0.42);
      c.fillRect(-46, 66.25, 92, 0.55);
      for (const x of [-38.2, 38.2]) c.fillRect(x - 0.27, 66.3, 0.55, 9);
      c.fillStyle = n(-0.22); pilule(c, -26.1, 71.1, 17.2, 3.5); c.fill();
      c.fillStyle = n(0.06); texte(c, "OFF · ON", -26.1, 71.1, 1.6, 0, "center", 600, "0.04em");
      for (const s of [-1, 1]) { c.beginPath(); c.moveTo(-26.1 + s * 7.9, 71.1); c.lineTo(-26.1 + s * 6.5, 72.1); c.lineTo(-26.1 + s * 6.5, 70.1); c.closePath(); c.fill(); }
      c.fillStyle = n(-0.22); pilule(c, -4.8, -70.4, 16, 4.1); c.fill();
      c.fillStyle = n(0.06); texte(c, "PHONES", -3.0, -70.4, 1.65, 0, "center", 600, "0.05em");
      c.strokeStyle = n(0.06); c.lineWidth = 0.34; c.beginPath(); c.arc(-10.2, -70.5, 0.95, 0, Math.PI); c.stroke();
      c.fillRect(-11.4, -71.2, 0.55, 0.9); c.fillRect(-9.55, -71.2, 0.55, 0.9);
      c.fillStyle = n(0.3);
      for (let q = 0; q < 4; q++) {
        c.save(); c.translate(-26.9, -24.8); c.rotate((q * Math.PI) / 2);
        c.beginPath(); c.moveTo(0, 13.9); c.lineTo(0.85, 12.6); c.lineTo(-0.85, 12.6); c.closePath(); c.fill(); c.restore();
      }
    }),
    arriere: () => relief(92, 150, -46, 75, 10, (c, n) => {
      // Cannelures de prise, au pas de 5 mm, sur les flancs et de part et d'autre du verrou.
      c.fillStyle = n(-0.6);
      for (let i = 0; i < 11; i++) {
        const y = 1.2 - i * 5;
        c.fillRect(-46, y - 1.9, 11.6, 1.9); c.fillRect(33.2, y - 1.9, 13, 1.9);
        if (i < 2) { c.fillRect(-35, y - 1.9, 25.4, 1.9); c.fillRect(8.4, y - 1.9, 26, 1.9); }
      }
      // Cadre de la plaque et logement du numéro de série.
      c.strokeStyle = n(-0.3); c.lineWidth = 0.35; c.strokeRect(-22.6, 6.4, 45.2, 20.4);
      c.fillStyle = n(-0.3); c.fillRect(-13.4, 29.6, 26.4, 5.4);
    }),
    cartouche: () => relief(60, 68, -30.7, 74.7, 14, (c, n) => {
      c.fillStyle = n(-0.55);
      for (let i = 0; i < 5; i++) {
        const y = 40.7 + 26.4 - i * 2.05;
        c.fillRect(-31, y - 0.85, 9.3, 0.95); c.fillRect(20.6, y - 0.85, 10, 0.95);
      }
    }),
  };

  /* --- Étiquette de la cartouche ------------------------------------------------------ */

  R.uvEtiquette = (x, y) => [(-(x + 0.7) + 20.97) / 41.81, (y - 40.7 + 23.28) / 36.98];

  R.texEtiquette = () => {
    const W = 1046, H = 925;
    const cv = toile(W, H);
    const c = cv.getContext("2d");
    c.fillStyle = "#d9d8d2"; c.fillRect(0, 0, W, H);
    c.fillStyle = "#17181a"; c.fillRect(0, 0, W, 132);
    c.fillStyle = "#e8e8e2"; c.textBaseline = "middle";
    c.font = `600 62px ${POLICE}`; c.fillText("RetroEmu", 44, 68);
    c.textAlign = "right"; c.font = `500 40px ${POLICE}`; c.fillText("MIRE 01", W - 44, 70); c.textAlign = "left";
    // Mire : quatre teintes, cercle, réticule.
    const x0 = 300, y0 = 190, w = 446, h = 401;
    c.fillStyle = "#98a336"; c.fillRect(x0, y0, w, h);
    ["#98a336", "#73823a", "#4b6038", "#273c2b"].forEach((q, i) => { c.fillStyle = q; c.fillRect(x0 + (i * w) / 4, y0 + h * 0.72, w / 4 + 1, h * 0.28); });
    c.strokeStyle = "#273c2b"; c.lineWidth = 3;
    for (let i = 1; i < 10; i++) { c.beginPath(); c.moveTo(x0 + (i * w) / 10, y0); c.lineTo(x0 + (i * w) / 10, y0 + h * 0.72); c.globalAlpha = 0.35; c.stroke(); }
    for (let i = 1; i < 7; i++) { c.beginPath(); c.moveTo(x0, y0 + (i * h) / 9.7); c.lineTo(x0 + w, y0 + (i * h) / 9.7); c.stroke(); }
    c.globalAlpha = 1; c.lineWidth = 7; c.beginPath(); c.arc(x0 + w / 2, y0 + h / 2, h * 0.42, 0, TAU); c.stroke();
    c.fillStyle = "#17181a"; c.font = `600 44px ${POLICE}`; c.fillText("Cartouche de mesure", 44, 690);
    c.font = `500 33px ${POLICE}`;
    c.fillText("MBC1 + RAM + PILE     ROM 512 Kbit     RAM 64 Kbit", 44, 752);
    c.fillText("Cœur d'émulation en Rust, compilé en WebAssembly", 44, 800);
    c.fillRect(44, 846, W - 88, 3);
    c.font = `500 27px ${POLICE}`; c.fillText("42 Advanced", 44, 880);
    c.textAlign = "right"; c.fillText("DMG-RE-01", W - 44, 880);
    return cv;
  };
})();
