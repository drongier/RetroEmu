"""Plan de la puce DMG-CPU B : cellules, fils et bascules des registres.

    python3 -I puce.py <dmg-schematics> <data/puce.js> [plots.json]

Source : msinger/dmg-schematics (CC BY-SA 4.0), tiré du travail de Furrtek.
Le fichier produit est donc sous la même licence.
"""

import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import emballe  # noqa: E402
import netlist  # noqa: E402

UM = 26.5625  # micromètres par unité du plan (hdl-length-conv)
Q = 128  # pas de quantification : 1/128 unité, soit 0,2 µm

# Bascule de chaque bit, du bit 0 au bit 7. Relevé en suivant, dans la
# netlist, les bascules branchées sur le bus de données interne d0…d7 et leur
# horloge d'écriture ; compteurs : fils v0…v7, h0…h7 et chaîne de FF04.
REG = {
    "DIV16": "- - ukup ufor uner tero unyk tama ugot tulu tugo tofe teru sola subu teka",
    "TIMA": "rega povy peru rate ruby rage peda nuga",
    "TMA": "sabu nyke muru tyva tyru sufy peto seta",
    "TAC": "sopu samy sabo",
    "IF": "lope lalu nybo ubul ulak",
    "LCDC": "vyxe xylo xymo xafo wexu wymo woky xona",
    "STAT": "- - - roxe rufo refe rugu",
    "SCY": "gave fymo fezu fujo dede foty foha funy",
    "SCX": "daty duzu cyxu gubo bemy cuzy cabu bake",
    "LY": "muwy myro lexa lydo lovu lema mato lafo",
    "LYC": "syry vuce sedy salo sota vafa vevo raha",
    "LX": "xeho savy xodu xydo tuhu tuky tako sybe",
    "DMA": "nafa pyne para nydo nygy pula poku maru",
    "BGP": "pavo nusy pylu maxy muke moru mogy mena",
    "OBP0": "xufu xuky xova xalo xeru xyze xupo xana",
    "OBP1": "moxy lawo mosa lose lune lugu lepu luxo",
    "WY": "neso nyro naga mela nulo nene nuka nafu",
    "WX": "mypa nofe noke meby mypu myce muvo nuku",
    "SB": "cuba degu dyra dojo dovu ejab erod eder",
    "P1": "- - - - kely cofy",
}
CORE = {
    "A": "reg_a[%d]", "B": "reg_b[%d]", "C": "reg_c[%d]", "D": "reg_d[%d]", "E": "reg_e[%d]",
    "H": "reg_h[%d]", "L": "reg_l[%d]", "SPL": "reg_spl[%d]", "SPH": "reg_sph[%d]",
    "PCL": "reg_pcl[%d]", "PCH": "reg_pch[%d]", "IR": "reg_ir[%d]", "IE": "reg_ie[%d]",
    "W": "reg_w[%d]", "Z": "reg_z[%d]",
}
FLAGS = "- - - - flag_c flag_h flag_n flag_z"
CLASSES = ["", "data", "ctl", "clk", "adr", "dec", "rst", "analog", "pwr", "gnd"]


def main():
    root, out = sys.argv[1], sys.argv[2]
    cells, wires = netlist.parse(os.path.join(root, "netlist"))
    core_box = next(c["box"] for c in cells if c["name"] == "cpu" and c["type"] == "sm83")
    cb = [c["box"] for c in cells if c["file"].startswith("sm83") and len(c["box"]) == 4]
    # Étendue du plan SM83 : même rapport d'échelle que la source (6,3359375).
    k = 6.3359375 / UM
    y0, x0 = min(b[0] for b in cb), min(b[1] for b in cb)
    y1, x1 = max(b[2] for b in cb), max(b[3] for b in cb)
    oy = (core_box[0] + core_box[2]) / 2 - (y0 + y1) / 2 * k
    ox = (core_box[1] + core_box[3]) / 2 - (x0 + x1) / 2 * k

    def place(c, p):
        """(vertical, horizontal) -> (x, y) en unités du plan général."""
        if c["file"].startswith("sm83"):
            return [(p[i + 1] * k + ox, p[i] * k + oy) for i in range(0, len(p) - 1, 2)]
        return [(p[i + 1], p[i]) for i in range(0, len(p) - 1, 2)]

    kept = [c for c in cells if len(c["box"]) == 4 and c["name"] != "cpu"]
    cats = sorted({("cpu/" if c["file"].startswith("sm83") else "") + (c["cat"] or "divers") for c in kept})
    types = sorted({c["type"] for c in kept})
    index = {}
    box, cat, typ, names = [], [], [], []
    for i, c in enumerate(kept):
        sm = c["file"].startswith("sm83")
        (ax, ay), (bx, by) = place(c, c["box"])
        box += [round(ax * Q), round(ay * Q), round(bx * Q), round(by * Q)]
        cat.append(cats.index(("cpu/" if sm else "") + (c["cat"] or "divers")))
        typ.append(types.index(c["type"]))
        names.append(c["name"])
        index[(sm, c["name"])] = i

    def bits(names_, sm):
        return [index[(sm, n)] if n != "-" else -1 for n in names_.split()]

    regs = {r: bits(v, False) for r, v in REG.items()}
    regs["F"] = bits(FLAGS, True)
    for r, pat in CORE.items():
        regs[r] = [index[(True, pat % b)] for b in range(8)]

    wcls, wsrc, wname, plw, pln, dx, dy = [], [], [], [], [], [], []
    # Connexions, broche par broche : `lnb` par fil, puis cellule et broche (bit 15 : sortie).
    lnb, lcel, lbro, broches = [], [], [], []
    for w in wires:
        if w["cls"] in ("pwr", "gnd") or not (w["paths"] or w["src"] and w["dst"]):
            continue
        sm = w["file"].startswith("sm83")
        src = index.get((sm, w["src"][0].rsplit(".", 1)[0])) if w["src"] else None
        n = len(wname)
        wname.append(w["name"])
        wcls.append(CLASSES.index(w["cls"]))
        wsrc.append(65535 if src is None else src)
        nb = 0
        for bouts, sortie in ((w["src"], 0x8000), (w["dst"], 0)):
            for bout in bouts:
                nom, _, broche = bout.rpartition(".")
                c = index.get((sm, nom))
                if c is None:
                    continue
                if broche not in broches:
                    broches.append(broche)
                lcel.append(c), lbro.append(broches.index(broche) | sortie)
                nb += 1
        lnb.append(nb)
        for p in w["paths"]:
            q = []
            for x, y in place(w, p):
                pt = (round(x * Q), round(y * Q))
                if not q or q[-1] != pt:
                    q.append(pt)
            if len(q) < 2:
                continue
            plw.append(n)
            pln.append(len(q))
            px = py = 0
            for x, y in q:
                dx.append(x - px), dy.append(y - py)
                px, py = x, y

    pads = [c for c in kept if c["type"].startswith("pad")]
    head = dict(um=UM, q=Q, cats=cats, types=types, classes=CLASSES, regs=regs,
                names="\n".join(names), wires="\n".join(wname), broches=broches,
                source="msinger/dmg-schematics, CC BY-SA 4.0")
    brut = emballe.paquet(head, {
        "box": ("Int16Array", box), "cat": ("Uint8Array", cat), "typ": ("Uint16Array", typ),
        "wcls": ("Uint8Array", wcls), "wsrc": ("Uint16Array", wsrc),
        "plw": ("Uint16Array", plw), "pln": ("Uint16Array", pln),
        "dx": ("Int16Array", dx), "dy": ("Int16Array", dy),
        "lnb": ("Uint16Array", lnb), "lcel": ("Uint16Array", lcel), "lbro": ("Uint16Array", lbro),
    })
    emballe.ecrire(out, "puce", brut,
                   "Plan de la puce DMG-CPU B. Source : github.com/msinger/dmg-schematics, d'après Furrtek. "
                   "Licence CC BY-SA 4.0. Conversion : site/tools/puce.py")
    traces = len({w for w in plw})
    print("cellules %d, fils %d dont %d tracés, points %d, plots %d, connexions %d, broches %d" % (
        len(names), len(wname), traces, len(dx), len(pads), len(lcel), len(broches)))

    if len(sys.argv) > 3:
        plots = {}
        for s in netlist.statements(os.path.join(root, "netlist", "labels.nl")):
            m = re.match(r"label", s)
            if not m:
                continue
        txt = open(os.path.join(root, "netlist", "labels.nl"), encoding="utf-8").read()
        for num, y, x in re.findall(r'label\s+"(\d+)(?:\\n\w+)?"\s*:white[^@]*@(-?[\d.]+),(-?[\d.]+)', txt):
            plots[int(num)] = [float(x), float(y)]
        ext = [min(box[0::4]) / Q, min(box[1::4]) / Q, max(box[2::4]) / Q, max(box[3::4]) / Q]
        json.dump(dict(um=UM, ext=ext, plots=plots), open(sys.argv[3], "w"))
        print("plots numérotés :", len(plots), "étendue", ext)


main()
