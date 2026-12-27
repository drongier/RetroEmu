/* La page : chargement des données, horloge, clavier, thème et liens entre les parties. */
(() => {
  "use strict";
  const R = window.RETRO;
  const $ = (s, e = document) => e.querySelector(s);
  const $$ = (s, e = document) => [...e.querySelectorAll(s)];
  const calme = window.matchMedia("(prefers-reduced-motion: reduce)");
  const chaud = window.claude && window.claude.hot;

  /* --- Données : cinq paquets, suivis à l'octet près quand la page est servie par HTTP ---------- */

  const TAILLES = { noyau: 62828, rom: 7841, modele: 921241, carte: 33089, puce: 336530 }; // octets, pour l'avancement
  const TOTAL = Object.values(TAILLES).reduce((a, b) => a + b);
  let recu = 0;

  const avance = () => {
    const z = $("#attente"), k = Math.min(1, recu / TOTAL);
    z.style.setProperty("--k", k.toFixed(3));
    z.firstElementChild.textContent = k < 1 ? `Chargement du modèle, ${Math.round(recu / 1024)} / ${Math.round(TOTAL / 1024)} Kio` : "Préparation du modèle";
  };

  const parBalise = (nom) => new Promise((ok, non) => {
    const s = document.createElement("script");
    s.src = `data/${nom}.js`;
    s.onload = () => { recu += TAILLES[nom]; avance(); ok(); };
    s.onerror = () => non(new Error(`data/${nom}.js introuvable`));
    document.head.append(s);
  });

  const charge = async (nom) => {
    if (!location.protocol.startsWith("http")) return parBalise(nom);
    let lu = 0;
    try {
      const r = await fetch(`data/${nom}.js`);
      if (!r.ok) throw new Error(`réponse ${r.status}`);
      const bouts = [], lecteur = r.body.getReader();
      for (;;) {
        const { done, value } = await lecteur.read();
        if (done) break;
        bouts.push(value); lu += value.length; recu += value.length; avance();
      }
      const texte = await new Blob(bouts).text(), a = texte.indexOf('"') + 1;
      R[nom] = texte.slice(a, texte.lastIndexOf('"'));
    } catch { // fetch refusé ou interrompu : chargement ordinaire
      recu -= lu;
      await parBalise(nom);
    }
  };

  const polices = () => Promise.race([
    Promise.all(["600 20px 'Barlow Semi Condensed'", "500 20px 'Barlow Semi Condensed'", "400 17px Barlow", "500 17px Barlow", "400 13px 'Overpass Mono'", "700 13px 'Overpass Mono'"].map((f) => document.fonts.load(f))),
    new Promise((ok) => setTimeout(ok, 2500)),
  ]).catch(() => {});

  /* --- Thème ------------------------------------------------------------------------------------- */

  const sombre = () => {
    const t = document.documentElement.dataset.theme;
    return t === "dark" || (t !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  };

  /* --- Démarrage ------------------------------------------------------------------------------------ */

  async function demarre(etat) {
    const vitrine = $("#vitrine"), toile = $("#toile"), attente = $("#attente");
    let m, scene = null, ins;
    avance();
    try {
      await Promise.all([charge("noyau"), charge("rom")]);
      m = await R.Machine.ouvre();
    } catch (e) {
      attente.firstElementChild.textContent = `L'émulateur n'a pas démarré : ${e.message}`;
      return;
    }
    const mire = m.rom;

    // Partie du canvas où cadrer la figure, marges déduites.
    const zone = (L, H) => {
      if (window.innerWidth <= 960) return { x: 12, y: 10, l: L - 24, h: H - 46, bas: true };
      return { x: 20, y: 26, l: L - 20 - Math.min(window.innerWidth * 0.05, 48), h: H - 26 - 62, bas: false };
    };

    const liens = $$(".barre nav a");
    const SECTION = { commandes: "console", boitier: "puce", bascule: "puce" };
    const menu = $(".barre nav");
    const situe = (id) => {
      const ici = "#" + (SECTION[id] || id);
      for (const a of liens) {
        if (a.hash !== ici) a.removeAttribute("aria-current");
        else if (!a.hasAttribute("aria-current")) {
          a.setAttribute("aria-current", "true");
          if (menu.scrollWidth > menu.clientWidth) menu.scrollLeft = a.offsetLeft - menu.offsetLeft - menu.clientWidth / 3; // barre étroite : le lien reste en vue
        }
      }
    };
    /** La section courante est celle qui passe à mi-hauteur de la fenêtre. */
    const courante = () => {
      const y = window.innerHeight * 0.45, r = (s) => s.getBoundingClientRect();
      const b = $$(".bande").find((s) => r(s).top <= y && r(s).bottom > y);
      if (b) situe(b.id); else if (scene && scene.actif !== undefined) situe($$(".pas")[scene.actif].dataset.vue);
    };

    const bulle = $("#bulle");
    try {
      await Promise.all([charge("modele"), charge("carte"), charge("puce"), polices()]);
      attente.firstElementChild.textContent = "Préparation du modèle";
      await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0)));
      const [modele, carte, puce] = await Promise.all([R.ouvre("modele"), R.ouvre("carte"), R.ouvre("puce")]);
      const leger = Math.min(window.innerWidth, window.innerHeight) < 700 || (navigator.deviceMemory || 8) < 4;
      if (!R.Scene) throw new Error("bibliothèque three.js absente");
      scene = new R.Scene({
        toile, traits: $("#traits"), pas: $$(".pas"), zone, modele, carte, puce, leger, machine: () => m,
        barre: { trait: $("#echelle i"), longueur: $("#echelle div span"), gross: $("#echelle > span") },
        immobile: calme.matches,
        surVue: (nom) => {
          vitrine.dataset.vue = nom;
          vitrine.classList.toggle("nuit", $("#" + nom).classList.contains("nuit"));
          $("#zoom").hidden = nom === "console" || nom === "commandes" || nom === "affichage";
          courante();
        },
        surRepere: (n) => { for (const tr of $$("#pieces tbody tr")) tr.classList.toggle("vif", +tr.dataset.n === n); },
        surInfo: (lignes, x, y) => {
          bulle.hidden = !lignes;
          if (!lignes) return;
          bulle.replaceChildren(...lignes.map((t) => R.cree("div", "", t)));
          const l = bulle.offsetWidth, h = bulle.offsetHeight;
          bulle.style.transform = `translate(${Math.max(8, Math.min(x + 16, scene.L - l - 8))}px, ${y + 20 + h > scene.H ? y - h - 12 : y + 20}px)`;
        },
      });
      scene.theme(sombre(), { fond: getComputedStyle(document.body).backgroundColor });
      await scene.prepare(m);
      $("#echelle").hidden = false;
    } catch (e) {
      console.error(e);
      secours(vitrine, () => m, e);
    }
    attente.hidden = true;
    ins = new R.Instruments(scene);
    m.mnemoniques().then((t) => { ins.mnemo = t; });

    const theme = () => {
      if (scene) scene.theme(sombre(), { fond: getComputedStyle(document.body).backgroundColor });
      ins.theme();
    };
    theme();
    new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", theme);
    calme.addEventListener("change", () => { if (scene) scene.immobile = calme.matches; });
    if (scene) {
      let attend = 0;
      const mesure = () => { cancelAnimationFrame(attend); attend = requestAnimationFrame(() => scene.taille()); };
      new ResizeObserver(mesure).observe(vitrine);
      new ResizeObserver(mesure).observe($("#scene"));
      window.addEventListener("resize", mesure);
    }

    /* Horloge */
    const regle = (id) => {
      m.allure = R.ALLURES.find((a) => a.id === id) || R.ALLURES[0];
      m.reste = 0;
      const b = $("#allure-" + m.allure.id);
      if (b) b.checked = true;
    };
    $("#horloge").addEventListener("change", (ev) => regle(ev.target.value));
    $("#horloge").addEventListener("submit", (ev) => ev.preventDefault());
    $("#instr").addEventListener("click", () => { regle("pas"); m.pas(); ins.force = true; });
    document.addEventListener("click", (ev) => { const b = ev.target.closest("[data-allure]"); if (b) regle(b.dataset.allure); });

    /* Cartouche */
    const statut = $("#cartouche-inseree");
    const insere = (octets, nom) => {
      const r = m.charge(octets);
      if (r.ok) {
        const k = octets.length >> 10;
        statut.textContent = octets === mire ? "Cartouche insérée : MIRE 01, programme de mesure écrit pour cette page." : `Cartouche insérée : ${r.texte || nom}, ${R.nomType(octets[0x147])}, ${R.nombre(k)} Kio.`;
        ins.force = true;
        if (!m.allure.hz) m.cours(R.IMAGE * 30);
      } else statut.textContent = `Cartouche refusée : ${r.texte}`;
      return r.ok;
    };
    $("#fichier-rom").addEventListener("change", async (ev) => {
      const f = ev.target.files[0];
      ev.target.value = "";
      if (!f) return;
      if (f.size > 8 << 20) { statut.textContent = `Cartouche refusée : ${f.name} dépasse 8 Mio.`; return; }
      if (insere(new Uint8Array(await f.arrayBuffer()), f.name) && scene) toile.focus({ preventScroll: true });
    });
    $("#mire").addEventListener("click", () => insere(mire));

    /* Clavier : seulement quand la console a le focus. Mêmes touches que la version de bureau. */
    const TOUCHES = { ArrowRight: 0, ArrowLeft: 1, ArrowUp: 2, ArrowDown: 3, KeyX: 4, KeyZ: 5, Backspace: 6, Enter: 7 };
    const PAR_LETTRE = { x: 4, z: 5 }; // la touche gravée Z, quelle que soit la disposition du clavier
    const touche = (ev) => PAR_LETTRE[ev.key.toLowerCase()] ?? (/^Key[XZ]$/.test(ev.code) ? undefined : TOUCHES[ev.code]);
    if (scene) {
      toile.addEventListener("keydown", (ev) => {
        if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
        if (ev.key === "Escape") { toile.blur(); return; }
        const i = touche(ev);
        if (i === undefined) return;
        ev.preventDefault();
        scene.appuie(i, true);
      });
      toile.addEventListener("keyup", (ev) => { const i = touche(ev); if (i !== undefined) { ev.preventDefault(); scene.appuie(i, false); } });
      toile.addEventListener("blur", () => scene.relache());
      toile.addEventListener("click", () => toile.focus({ preventScroll: true }));
      $("#zoom-plus").addEventListener("click", () => scene.zoome(1.6));
      $("#zoom-moins").addEventListener("click", () => scene.zoome(1 / 1.6));
      for (const tr of $$("#pieces tbody tr")) {
        tr.addEventListener("pointerenter", () => { scene.repere = +tr.dataset.n; });
        tr.addEventListener("pointerleave", () => { scene.repere = null; });
      }
      $("#registre").addEventListener("change", (ev) => ins.registre(ev.target.value));
    }

    /* Liens : une fiche s'ouvre avec son adresse, un renvoi règle la vue qu'il montre. */
    document.addEventListener("click", (ev) => {
      const a = ev.target.closest("a[data-bloc], a[data-choix]");
      if (!a || !scene) return;
      if (a.dataset.bloc) ins.bloc(a.dataset.bloc);
      if (a.dataset.choix) { $("#registre").value = a.dataset.choix; ins.registre(a.dataset.choix); }
    });
    const ouvre = () => {
      const d = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (d && d.tagName === "DETAILS") { d.open = true; d.scrollIntoView(); }
    };
    window.addEventListener("hashchange", ouvre);
    const tout = $("#tout-ouvrir");
    tout.addEventListener("click", () => {
      const o = tout.getAttribute("aria-pressed") !== "true";
      for (const d of $$(".fiches details")) d.open = o;
      tout.setAttribute("aria-pressed", String(o));
      tout.textContent = o ? "Tout fermer" : "Tout ouvrir";
    });

    /* Section courante sous la scène */
    const bandes = new IntersectionObserver(courante, { rootMargin: "-45% 0px -54% 0px" });
    for (const s of $$(".bande")) bandes.observe(s);
    let sceneVue = true;
    new IntersectionObserver((l) => { sceneVue = l[l.length - 1].isIntersecting; courante(); }).observe($("#scene"));

    /* État conservé quand la page est remplacée par une nouvelle version */
    if (etat.allure) regle(etat.allure);
    if (etat.registre && scene) { $("#registre").value = etat.registre; ins.registre(etat.registre); }
    if (chaud && chaud.snapshot) chaud.snapshot(() => ({ allure: m.allure.id, registre: scene ? scene.registre : null }));

    // Mouvement réduit : l'image est calculée, puis l'horloge attend. Les moyennes portent sur les six dernières images.
    if (calme.matches && !etat.allure) {
      m.cours(R.IMAGE * 84); ins.cumule(m, 0);
      m.cours(R.IMAGE * 6); ins.cumule(m, 0);
      regle("pas");
    }

    ouvre();

    /* Boucle principale */
    let avant = performance.now(), lent = 0, images = 0;
    const boucle = (t) => {
      requestAnimationFrame(boucle);
      const dt = Math.min(0.1, Math.max(0.001, (t - avant) / 1000));
      avant = t;
      if (document.hidden) return;
      const a = performance.now(), cycles = m.avance(dt), ms = performance.now() - a;
      if (m.fige && !boucle.dit) { boucle.dit = true; statut.textContent = `Console figée : ${m.fige}.`; } else if (!m.fige) boucle.dit = false;
      if (scene && sceneVue) {
        scene.maj(m, dt);
        // Une image sur deux trop longue pendant une seconde : la définition du rendu baisse d'un cran.
        lent += dt > 0.026 ? 1 : 0;
        if (++images >= 60) { if (lent > 34 && scene.dpr > 0.8) { scene.dpr = Math.max(0.75, scene.dpr * 0.8); scene.taille(); } images = lent = 0; }
      }
      ins.maj(m, dt, ms, cycles);
    };
    requestAnimationFrame(boucle);
    R.page = { m: () => m, scene, ins, regle };
  }

  /** Sans WebGL : l'écran de l'émulateur seul, à plat. */
  function secours(vitrine, machine, erreur) {
    const cv = document.createElement("canvas"), c = cv.getContext("2d"), image = c.createImageData(160, 144);
    cv.width = 160; cv.height = 144; cv.className = "secours";
    cv.setAttribute("role", "img"); cv.setAttribute("aria-label", "Écran de l'émulateur");
    const note = R.cree("p", "note secours-note", `Le modèle 3D n'a pas pu s'afficher (${erreur.message.replace(/[.\s]+$/, "")}). L'émulateur et les relevés fonctionnent.`);
    vitrine.append(cv, note);
    const T = [[173, 181, 78], [125, 141, 70], [78, 98, 58], [30, 52, 41]];
    const trace = () => {
      requestAnimationFrame(trace);
      const e = machine().ecran;
      for (let i = 0; i < e.length; i++) { const t = T[e[i]]; image.data.set([t[0], t[1], t[2], 255], i * 4); }
      c.putImageData(image, 0, 0);
    };
    trace();
  }

  const depart = (data) => demarre(data || {});
  if (chaud && chaud.ready) chaud.ready(depart); else depart(chaud && chaud.data);
})();
