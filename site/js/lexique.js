/* Désignations des pièces, des signaux et des cellules, telles qu'affichées au survol. */
(() => {
  "use strict";
  const R = (window.RETRO = window.RETRO || {});

  R.PIECES = {
    coque_avant: "Coque avant, ABS", vitre: "Vitre sérigraphiée", croix: "Croix directionnelle", ab: "Boutons A et B",
    select_start: "Select et Start, élastomère", membranes: "Membranes à pastilles conductrices", pcb: "Carte mère DMG-CPU-06",
    U1: "U1, DMG-CPU B", U2: "U2, VRAM 8 Kio", U3: "U3, WRAM 8 Kio", U4: "U4, amplificateur audio IR3R40", X1: "X1, quartz 4,194304 MHz",
    passifs: "Condensateurs, résistances, filtres", SW1: "SW1, interrupteur", J2: "J2, prise d'alimentation 6 V", P2: "P2, port série",
    VR1: "VR1, volume", P1: "P1, connecteur de cartouche, 32 contacts", bornes: "Contacts des piles", P3: "P3, connecteur de nappe, 21 contacts",
    blindage: "Blindage en cuivre", pcb_ecran: "Carte écran DMG-LCD-06", afficheur: "Afficheur STN, 160 × 144", DEL: "Témoin d'alimentation",
    haut_parleur: "Haut-parleur, 8 Ω", passifs_ecran: "Composants de la carte écran", contraste: "Molette de contraste", carte_jack: "Carte de la prise casque",
    carte_alim: "Convertisseur d'alimentation", coque_arriere: "Coque arrière, ABS", trappe: "Trappe à piles", piles: "Quatre piles LR6",
    cartouche: "Boîtier de cartouche", circuit: "Circuit de la cartouche", rom: "ROM, 64 Kio", mbc: "MBC1, contrôleur de banques", sram: "RAM, 8 Kio",
    reset: "Commutateur pile / alimentation", pile_sauvegarde: "Pile de sauvegarde CR1616", vis: "Vis de fermeture",
  };

  /** Pièce du modèle vers numéro de la nomenclature. */
  R.REPERE_DE = {
    vitre: 1, coque_avant: 2, croix: 3, ab: 4, select_start: 5, membranes: 5, pcb_ecran: 6, afficheur: 6, DEL: 6, passifs_ecran: 6, contraste: 6,
    haut_parleur: 7, carte_jack: 8, pcb: 9, U1: 9, U2: 9, U3: 9, U4: 9, X1: 9, passifs: 9, SW1: 9, J2: 9, P2: 9, VR1: 9, P1: 9, bornes: 9, P3: 9, blindage: 9,
    carte_alim: 10, coque_arriere: 11, piles: 12, circuit: 14, rom: 14, mbc: 14, sram: 14, reset: 14, pile_sauvegarde: 14, trappe: 16, vis: 17,
  };

  const NETS = {
    nRD: ["/RD", "lecture, actif à 0"], nWR: ["/WR", "écriture, actif à 0"], nCS: ["/CS", "sélection de RAM, A000–FDFF"],
    nMCS: ["/MCS", "sélection de la VRAM"], nMRD: ["/MRD", "lecture de la VRAM"], nMWR: ["/MWR", "écriture dans la VRAM"],
    PHI: ["PHI", "horloge du bus, 1,048576 MHz"], CK1: ["CK1", "quartz"], CK2: ["CK2", "quartz"], nRES: ["/RES", "remise à zéro"],
    LD0: ["LD0", "teinte du pixel, bit 0"], LD1: ["LD1", "teinte du pixel, bit 1"], CP: ["CP", "horloge des pixels"], S: ["S", "synchronisation verticale"],
    ST: ["ST", "commande de l'afficheur"], CPL: ["CPL", "commande de l'afficheur"], CPG: ["CPG", "commande de l'afficheur"], FR: ["FR", "commande de l'afficheur"],
    SCK: ["SCK", "port série, horloge"], SIN: ["SIN", "port série, entrée"], SOUT: ["SOUT", "port série, sortie"], VIN: ["VIN", "audio venant de la cartouche"],
    SO1: ["SO1", "sortie audio"], SO2: ["SO2", "sortie audio"], SP: ["SP", "haut-parleur"], VDD: ["VDD", "+5 V"], GND: ["GND", "masse"], VEE: ["VEE", "tension de l'afficheur"],
    P14: ["P14", "sélection de la croix, actif à 0"], P15: ["P15", "sélection des boutons, actif à 0"],
    P10: ["P10", "Droite, A"], P11: ["P11", "Gauche, B"], P12: ["P12", "Haut, Select"], P13: ["P13", "Bas, Start"],
  };
  const FAMILLES = [[/^A\d+$/, "bus externe, adresse"], [/^D\d$/, "bus externe, donnée"], [/^MA\d+$/, "bus vidéo, adresse"], [/^MD\d$/, "bus vidéo, donnée"]];
  R.decrisNet = (n) => {
    const d = NETS[n];
    if (d) return [`${d[0]}  ·  ${d[1]}`];
    const f = FAMILLES.find(([re]) => re.test(n));
    return [f ? `${n}  ·  ${f[1]}` : n.replace(/^n(?=[A-Z])/, "/")];
  };

  const TYPES = [
    [/^not(?!_if)/, "inverseur"], [/^nand_latch|^nor_latch|^srlatch/, "verrou RS"], [/^nand(\d)?/, "porte NON-ET"], [/^nor(\d)?/, "porte NON-OU"], [/^xor/, "porte OU exclusif"], [/^xnor/, "porte NON-OU exclusif"],
    [/^and/, "porte ET"], [/^(eco_)?nand/, "porte NON-ET"], [/^or/, "porte OU"], [/^mux/, "multiplexeur"], [/^(buf|not)_if/, "porte à trois états"], [/^buf/, "amplificateur"],
    [/^tff/, "bascule T chargeable"], [/^dffsr/, "bascule D, mise à 0 et à 1"], [/^dffr/, "bascule D, mise à 0"], [/^dff/, "bascule D"], [/^dr?latch/, "verrou D"],
    [/^pad_/, "plot de connexion"], [/^full_add/, "additionneur complet"], [/^half_add/, "demi-additionneur"], [/^(ao|oa|aoi|oai)\d/, "porte ET-OU"],
    [/^high_ram/, "HRAM, 127 octets"], [/^oam/, "OAM, 80 octets"], [/^wave_ram/, "RAM d'onde de l'APU, 16 octets"], [/^boot_rom/, "ROM de démarrage, 256 octets"],
    [/^decoder|dec\d?/, "décodeur d'instructions"], [/^alu|_alu/, "ALU"], [/^idu|_idu/, "incrémenteur 16 bits"], [/^reg_|_reg/, "banc de registres"], [/irq/, "arbitre d'interruptions"],
  ];
  R.typeCellule = (t) => { const f = TYPES.find(([re]) => re.test(t)); return f ? f[1] : t; };
})();
