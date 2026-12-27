"""Modèle 3D de la Game Boy DMG-01, aux cotes relevées sur une console réelle.

    blender -b --factory-startup -P modele.py -- <étape> <dossier de travail> …

Étapes : `ao i n` calcule une tranche d'occlusion ambiante ; `sortie <fichier.js>`
assemble les tranches et écrit les données du site. `modele.sh` enchaîne tout.

Repère : origine au centre de la console, x vers la droite vue de face, y vers
le haut, z vers le joueur. Boîtier 90 x 148 x 32 mm. Chaque groupe rigide est
modélisé à sa place dans la console fermée ; la page ajoute les déplacements.

Cotes : scan de la carte DMG-CPU-06 (Gekkio, CC BY 4.0) et photographies de la
console G24364283 (gbhwdb.gekkio.fi), utilisées comme références de mesure.
"""

import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import numpy as np  # noqa: E402

import emballe  # noqa: E402
from matieres import IDX as M, MATIERES, NOMS  # noqa: E402
from noyau import (  # noqa: E402
    Loop, Mesh, arc3, box, circle, fillet, lead, orient, prism, rot_x, rot_y, rot_z, rpoly,
    rrect, slope, stadium, text, tube,
)

PI = math.pi
ARG = sys.argv[sys.argv.index("--") + 1:]
WORK = ARG[1]
FONT = {k: os.path.join(WORK, "..", "fonts", v) for k, v in dict(
    marque="Barlow-SemiBold.ttf", italique="Barlow-MediumItalic.ttf", etroit="BarlowSemiCondensed-Medium.ttf",
    puce="B612Mono-Regular.ttf", normal="Barlow-Medium.ttf").items()}

GROUPES, SURFACES, PID = {}, {}, {}


def g(nom):
    return GROUPES.setdefault(nom, Mesh())


def pid(cle):
    return PID.setdefault(cle, len(PID))


def surface(nom, groupe, mesh):
    mesh.M = [np.full(len(x), M["pcb_vert"], int) for x in mesh.M]  # la couleur vient de la texture
    SURFACES[nom] = (groupe, mesh)


def shift(prof, dd):
    return [(p[0] + dd, *p[1:]) for p in prof]


def poser(m, x, y, z, ang=0.0):
    return m.xf(rot_z(ang), (x, y, z)) if ang else m.xf(None, (x, y, z))


# --- Cotes communes ----------------------------------------------------------

ZF, ZB = 16.0, -16.0  # faces avant et arrière
ZJ = 1.5  # plan de joint des deux coques
T25 = math.radians(25.2)

PAD = (-26.9, -24.8)
BTN_A, BTN_B = (33.65, -20.1), (18.8, -27.1)
SELECT, START = (-12.6, -48.0), (3.2, -47.9)
LCD_C = (0.3, 34.6)  # centre de l'image
LCD_W, LCD_H = 46.4, 41.76  # 160 x 144 points au pas de 0,29 mm
VIS = [(-37.9, 60.4), (38.1, 60.2), (-37.8, 9.1), (37.8, 9.0), (-26.3, -32.8), (26.5, -42.6)]


def contour(step=3.0):
    return rpoly([(-45, -74), (45, -74), (45, 74), (-45, 74)], [3.5, 19, 3.2, 3.2]).subdiv(step)


def croix(cx, cy, L, w, re, ri):
    p = [(-w, -L), (w, -L), (w, -w), (L, -w), (L, w), (w, w), (w, L), (-w, L), (-w, w), (-L, w), (-L, -w), (-w, -w)]
    r = [re, re, ri, re, re, ri, re, re, ri, re, re, ri]
    return rpoly([(cx + a, cy + b) for a, b in p], r)


VITRE = rrect(-38.4, 6.9, 38.6, 63.2, (2.2, 2.2, 11.0, 2.2))
FENETRE = rrect(-25.6, 11.0, 26.2, 58.0, 1.0)
AB_MID = ((BTN_A[0] + BTN_B[0]) / 2, (BTN_A[1] + BTN_B[1]) / 2)
AB_HALF = math.hypot(BTN_A[0] - BTN_B[0], BTN_A[1] - BTN_B[1]) / 2
FENTES = [stadium(11.65 + 3.9 + i * 4.53, -58.5 - 6.5 + i * 2.68, 6.5, 1.05, math.atan2(-13.0, 7.85)) for i in range(6)]


# --- Coque avant -------------------------------------------------------------


def coque_avant():
    m, k = g("avant"), pid("coque_avant")
    F = contour()
    a, ai = M["abs"], M["abs_int"]
    prof = fillet(0.55, ZJ, 1, -1, 3)[::-1] + [(-0.08, 5, 1, 0.02), (-0.2, 9.5, 1, 0.02)]
    prof += shift(fillet(2.1, ZF, 1, 1, 7), -0.3)
    m.sweep(F, prof, a, k)

    pad = croix(*PAD, 11.5, 4.15, 1.1, 0.5)
    ab = stadium(*AB_MID, AB_HALF, 8.6, T25)
    pil = [stadium(*c, 3.8, 3.2, T25) for c in (SELECT, START)]
    trous = [VITRE.off(0.45), pad.off(0.5), ab.p, pil[0].p, pil[1].p] + [s.off(0.35) for s in FENTES]
    guards = [VITRE.off(1.6), VITRE.off(3.2), pad.off(1.4), pad.off(3.0), ab.off(1.2), pil[0].off(1.2), pil[1].off(1.2)]
    m.cap(ZF, 1, F.off(-2.4), trous, a, k, grid=3.0, guards=guards)

    # Logement de la vitre et ouverture de l'écran.
    zl = 14.95
    m.sweep(VITRE.subdiv(4), [(0, zl, -1, 0)] + fillet(0.45, ZF, -1, 1), a, k)
    temoin = circle(-32.5, 41.7, 1.9)
    m.cap(zl, 1, VITRE.p, [FENETRE.p, temoin.p], a, k, grid=5)
    m.sweep(temoin, [(0, 13.6, -1, 0), (0, zl, -1, 0)], M["fond"], k)
    m.sweep(FENETRE.subdiv(4), [(0, 13.6, -1, 0), (0, zl, -1, 0)], a, k)

    # Croix, boutons, pilules : parois et bords adoucis.
    m.sweep(pad, [(0, 13.6, -1, 0)] + fillet(0.5, ZF, -1, 1), a, k)
    zr = 14.95
    m.sweep(ab, slope(0, -2.0, ZF, zr, k=9), a, k)
    ronds = [circle(*c, 6.05) for c in (BTN_A, BTN_B)]
    m.cap(zr, 1, ab.off(-2.0), [r.off(0.3) for r in ronds], a, k, grid=2.0)
    for r in ronds:
        m.sweep(r, [(0, 13.6, -1, 0)] + fillet(0.3, zr, -1, 1, 3), a, k)
    for s in pil:
        z1 = 15.15
        m.sweep(s, slope(0, -1.05, ZF, z1, k=7), a, k)
        m.sweep(s, shift([(0, 13.6, -1, 0)] + fillet(0.2, z1, -1, 1, 2), -1.25), a, k)

    # Fentes du haut-parleur : la première est aveugle, comme sur l'original.
    for i, s in enumerate(FENTES):
        zf = 14.6 if i == 0 else 13.0
        m.sweep(s, [(0, zf, -1, 0)] + fillet(0.35, ZF, -1, 1, 3), a, k)
        m.cap(zf, 1, s.p, mat=a if i == 0 else M["fond"], pid=k)

    # Intérieur.
    I = F.grown(-2.2)
    m.sweep(I, [(0, ZJ, -1, 0), (0, 6, -1, 0), (0, 13.6, -1, 0)], ai, k)
    m.cap(13.6, -1, I.p, [FENETRE.p, temoin.p, pad.p] + [r.p for r in ronds] + [s.off(-1.25) for s in pil] + [s.p for s in FENTES],
          ai, k, grid=6)
    m.cap(ZJ, -1, F.off(-0.55), [I.p], a, k)
    for x, y in VIS:
        m.add(prism(circle(x, y, 2.25), 2.2, 13.6, ai, pid=k, top=False))

    # Sérigraphie de la coque.
    ink, z = M["s_encre"], ZF + 0.02
    m.add(poser(text("RetroEmu", FONT["marque"], 3.3, ink, k, "LEFT"), -38.6, 2.3, z))
    m.add(poser(text("DMG-01", FONT["italique"], 3.3, ink, k, "LEFT"), -20.3, 2.3, z))
    for s, (x, y) in dict(SELECT=(-10.3, -53.3), START=(5.5, -53.2)).items():
        m.add(poser(text(s, FONT["marque"], 1.75, ink, k, track=1.08), x, y, z, T25))
    m.add(poser(text("B", FONT["marque"], 2.5, ink, k), 23.9, -37.3, z, T25))
    m.add(poser(text("A", FONT["marque"], 2.5, ink, k), 38.6, -30.2, z, T25))

    # Ouvertures latérales : molette de contraste, écouteurs.
    fente_cote(m, k, -1, 25.4, 41.6, 3.4, 7.0)
    fond_rond(m, k, -4.8, 5.0, 2.5, 4.4)


def fente_cote(m, k, s, y0, y1, z0, z1, x=45.0):
    """Ouverture sombre sur un flanc."""
    e = 0.02
    xs = [x - 0.25 * (z - ZJ) / 12 if z > ZJ else x for z in (z0, z1)]
    q = [(s * (xs[0] + e), y0, z0), (s * (xs[0] + e), y1, z0), (s * (xs[1] + e), y1, z1), (s * (xs[1] + e), y0, z1)]
    m.push(q, (s, 0, 0), [[0, 1, 2], [0, 2, 3]], M["fond"], k)


def fond_rond(m, k, x, z, r, rb):
    """Embase ronde sur la tranche basse (prise écouteurs)."""
    t = Mesh()
    t.revolve([(rb, 0), (rb, 0.35), (r + 0.25, 0.35), (r, 0.1), (r, 0.0)], M["connecteur"], k)
    t.cap(0.02, 1, circle(0, 0, r).p, mat=M["fond"], pid=k)
    m.add(t.xf(rot_x(PI / 2), (x, -73.95, z)))


# --- Vitre -------------------------------------------------------------------


def vitre():
    m, k = g("vitre"), pid("vitre")
    L = VITRE.grown(-0.18)
    z1 = 15.92
    m.sweep(L.subdiv(5), [(0, 15.0, 1, 0)] + fillet(0.25, z1, 1, 1, 3), M["vitre_bord"], k)
    jour = rrect(LCD_C[0] - 24.0, LCD_C[1] - 22.0, LCD_C[0] + 24.0, LCD_C[1] + 22.0, 0.5)
    del_ = circle(-32.5, 41.7, 1.45)
    m.cap(z1, 1, L.off(-0.25), [jour.p, del_.p], M["vitre_encre"], k, grid=8)
    m.cap(15.0, -1, L.p, [jour.p, del_.p], M["vitre_bord"], k, grid=8)
    z = z1 + 0.012
    t = text("DOT MATRIX WITH STEREO SOUND", FONT["normal"], 1.62, M["s_clair"], k, track=1.06)
    v = np.concatenate(t.V)
    x0, x1 = v[:, 0].min(), v[:, 0].max()
    cx = 7.0
    m.add(poser(t, cx, 59.9, z))
    for y, mat in ((60.62, "s_magenta"), (59.18, "s_marine")):
        for a, b in ((-35.6, cx + x0 - 1.6), (cx + x1 + 1.6, 35.8)):
            m.push([(a, y - 0.34, z), (b, y - 0.34, z), (b, y + 0.34, z), (a, y + 0.34, z)], (0, 0, 1),
                   [[0, 1, 2], [0, 2, 3]], M[mat], k)
    m.add(poser(text("BATTERY", FONT["normal"], 1.15, M["s_clair"], k, track=1.08), -32.5, 37.9, z))

    s = Mesh()
    s.cap(z1 + 0.004, 1, jour.p, grid=12)
    s.cap(z1 + 0.004, 1, del_.p)
    surface("glace", "vitre", s)


# --- Commandes ---------------------------------------------------------------


def commandes():
    m = g("touches")
    k = pid("croix")
    c = M["croix"]
    p = croix(*PAD, 10.85, 3.62, 0.9, 0.5)
    m.sweep(p, [(0, 12.9, 1, 0)] + fillet(0.6, 17.5, 1, 1, 4), c, k)
    dim = circle(*PAD, 3.0)
    m.cap(17.5, 1, p.off(-0.6), [dim.p], c, k, grid=2.0)
    prof = [(3.0 * math.cos(t), 17.5 - 0.75 * math.sin(t)) for t in np.linspace(0, PI / 2, 9)]
    cr = Mesh()
    cs = np.stack([np.cos(np.arange(len(dim)) * 2 * PI / len(dim)), np.sin(np.arange(len(dim)) * 2 * PI / len(dim))], 1)
    R = (3.0 ** 2 + 0.75 ** 2) / (2 * 0.75)
    P, N = [], []
    for r, _ in prof:
        z = 17.5 - 0.75 + R - math.sqrt(R * R - r * r)
        P.append(np.concatenate([cs * r + PAD, np.full((len(cs), 1), z)], 1))
        N.append(np.concatenate([-cs * r / R, np.full((len(cs), 1), math.sqrt(1 - (r / R) ** 2))], 1))
    m.add(cr.rings(P, N, c, k))
    m.add(prism(circle(*PAD, 12.3), 12.0, 12.9, c, ft=0.2, pid=k))

    k = pid("ab")
    for x, y in (BTN_A, BTN_B):
        r, z1, f = 5.75, 17.4, 0.85
        pr = [(0, 11.9), (7.0, 11.9), (7.0, 12.9), (r, 12.9), (r, z1 - f)]
        pr += [(r - f * (1 - math.cos(t)), z1 - f + f * math.sin(t)) for t in np.linspace(0.2, PI / 2 - 0.1, 5)]
        dome = [(rr, z1 + 0.22 * (1 - (rr / (r - f)) ** 2)) for rr in np.linspace(r - f, 0, 7)]
        m.revolve(pr + dome, M["touche_ab"], k, (x, y))

    k = pid("select_start")
    gm = g("gomme")
    mid = ((SELECT[0] + START[0]) / 2, (SELECT[1] + START[1]) / 2)
    base = rpoly([(-14.5, -4.6), (14.5, -4.6), (14.5, 4.6), (-14.5, 4.6)], 3).moved(*mid)
    gm.add(prism(base, 11.2, 12.2, M["gomme"], ft=0.25, pid=k, grid=3))
    for c_ in (SELECT, START):
        gm.add(prism(stadium(*c_, 3.6, 1.72, T25), 12.2, 15.95, M["gomme"], ft=1.0, pid=k, bottom=False))

    # Membranes à pastilles de carbone, posées sur la carte.
    k = pid("membranes")
    mb = M["membrane"]
    gm.add(prism(rrect(PAD[0] - 12.6, PAD[1] - 12.6, PAD[0] + 12.6, PAD[1] + 12.6, 4), 8.7, 9.5, mb, ft=0.2, pid=k, grid=3))
    for dx, dy in ((0, 7.4), (0, -7.4), (7.4, 0), (-7.4, 0)):
        gm.revolve([(3.9, 9.5), (2.9, 11.0), (2.7, 11.6), (0, 11.6)], mb, k, (PAD[0] + dx, PAD[1] + dy))
    gm.add(prism(stadium(*AB_MID, AB_HALF, 8.2, T25), 8.7, 9.5, mb, ft=0.2, pid=k, grid=3))
    for x, y in (BTN_A, BTN_B):
        gm.revolve([(5.6, 9.5), (4.5, 11.0), (4.2, 11.6), (0, 11.6)], mb, k, (x, y))


# --- Composants ---------------------------------------------------------------


def boitier(L, W, H, z0, mat, k, draft=0.16, r=0.35):
    """Corps moulé à dépouille, plan de joint à mi-hauteur."""
    m = Mesh()
    lp = rrect(-L / 2, -W / 2, L / 2, W / 2, r)
    zm = z0 + H / 2
    m.sweep(lp, [(-draft, z0, 0.99, -0.12), (0, zm, 0.99, -0.12)], mat, k)
    m.sweep(lp, [(0, zm, 0.99, 0.12)] + shift(fillet(0.12, z0 + H, 1, 1, 2), -draft), mat, k)
    m.cap(z0 + H, 1, lp.off(-draft - 0.12), mat=mat, pid=k, grid=3)
    m.cap(z0, -1, lp.off(-draft), mat=mat, pid=k)
    return m


GULL = [(-0.3, 1.0), (0.42, 1.0), (0.78, 0.09), (1.75, 0.09)]


def pattes(points, ang, w, k, h=1.0, L=1.75, mat="etain", th=0.15):
    """Broches en aile de mouette le long d'un bord."""
    path = [(-0.3, h), (0.42, h), (0.8, 0.09), (L, 0.09)]
    out = Mesh()
    for x, y in points:
        out.add(lead(path, w, th, M[mat], k).xf(rot_z(ang), (x, y, 0)))
    return out


def sop(n, L, W, H, k, pitch=1.27, w=0.42, lignes=(), size=0.9, tourne=False):
    """Boîtier SOP : broches sur les deux grands côtés, repère de broche 1 à gauche."""
    m = boitier(L, W, H, 0.12, M["epoxy"], k)
    xs = [(i - (n - 1) / 2) * pitch for i in range(n)]
    m.add(pattes([(x, W / 2) for x in xs], PI / 2, w, k, h=0.12 + H / 2))
    m.add(pattes([(x, -W / 2) for x in xs], -PI / 2, w, k, h=0.12 + H / 2))
    z = 0.12 + H + 0.012
    m.cap(z, 1, circle(-L / 2 + 1.1, -W / 2 + 1.1, 0.5).p, mat=M["fond"], pid=k)
    y = (len(lignes) - 1) / 2 * size * 1.75
    for s in lignes:
        t = text(s, FONT["puce"], size, M["s_laser"], k)
        m.add(poser(t, 0, y, z, PI if tourne else 0))
        y -= size * 1.75
    return m


def fils_axiaux(m, L, corps, r, h, k):
    for s in (-1, 1):
        a = arc3((s * (L / 2 - 0.55), 0, h), (s * L / 2, 0, h), (s * L / 2, 0, h - 0.6), 4)
        m.add(tube(np.concatenate([[(s * corps / 2 * 0.96, 0, h)], a, [(s * L / 2, 0, 0)]]), 0.28, M["etain"], k, 6))
        m.revolve([(0.75, 0.0), (0.55, 0.22), (0.32, 0.6), (0.25, 0.75)], M["soudure"], k, (s * L / 2, 0), k=10)


def axial(L, corps, r, bandes, k, fond="resistance", h=None):
    """Résistance ou diode : corps de révolution, bandes de couleur."""
    h = h if h is not None else r + 0.25
    m = Mesh()
    b = Mesh()
    x = corps / 2
    pts, mats = [(0, -x), (r * 0.55, -x)], [fond]
    seq = [(-x + 0.25, r * 0.98, fond)]
    for pos, w, mat in bandes:
        c = pos * corps
        seq += [(c - w / 2, r, fond), (c + w / 2, r, mat)]
    seq += [(x - 0.25, r * 0.98, fond)]
    for z, rr, mat in seq:
        pts.append((rr, z)), mats.append(mat)
    pts += [(r * 0.55, x), (0, x)]
    mats += [fond, fond]
    b.revolve(pts, 0, k, k=16, crease=50, mats=[M[q] for q in mats])
    m.add(b.xf(rot_y(PI / 2), (0, 0, h)))
    fils_axiaux(m, L, corps, r, h, k)
    return m


def chimique(d, L, k, debout=False, marque=None):
    """Condensateur électrolytique : gaine, sertissage, dessus aluminium."""
    r = d / 2
    m = Mesh()
    pr = [(0, 0), (r - 0.35, 0), (r, 0.3), (r, 0.9), (r - 0.28, 1.25), (r, 1.6), (r, L - 0.3), (r - 0.25, L), (r - 0.65, L),
          (r - 0.65, L - 0.1), (0, L - 0.1)]
    g_, al = M["gaine"], M["alu"]
    m.revolve(pr, 0, k, k=28, mats=[M["connecteur"], g_, g_, g_, g_, g_, g_, g_, al, al])
    for a in range(3):
        rr = r - 0.8
        t = a * PI / 3
        q = np.array([(math.cos(t), math.sin(t))]) * rr
        n = np.array([-math.sin(t), math.cos(t)]) * 0.045
        z = L - 0.085
        m.push([(-q[0][0] - n[0], -q[0][1] - n[1], z), (q[0][0] - n[0], q[0][1] - n[1], z), (q[0][0] + n[0], q[0][1] + n[1], z),
                (-q[0][0] + n[0], -q[0][1] + n[1], z)], (0, 0, 1), [[0, 1, 2], [0, 2, 3]], M["s_noir"], k)
    # Bande du pôle négatif.
    P, N = [], []
    for z in (1.9, L - 0.6):
        t = np.linspace(-0.42, 0.42, 7)
        n = np.stack([np.cos(t), np.sin(t), 0 * t], 1)
        P.append(n * (r + 0.012) + (0, 0, z)), N.append(n)
    m.rings(P, N, M["gaine_bande"], k, closed=False)
    return m


def couche(m, r, ang=0.0, h=0.0):
    """Couche un composant debout : son axe z devient +x, posé sur la carte."""
    return m.xf(rot_y(PI / 2)).xf(rot_z(ang), (0, 0, r + h))


def pastille(d, k, e=1.9):
    """Condensateur céramique à disque, couché."""
    r = d / 2
    m = Mesh()
    pr = [(0, 0.35), (r * 0.7, 0.4), (r * 0.94, 0.62), (r, 0.35 + e / 2), (r * 0.94, 0.35 + e - 0.27), (r * 0.7, 0.35 + e - 0.05), (0, 0.35 + e)]
    m.revolve(pr, M["ceramique"], k, k=20, crease=60)
    return m


def disque(d, ang, k, ecart=4.4, marque="103"):
    m = pastille(d, k)
    if marque:
        m.add(poser(text(marque, FONT["puce"], 0.75, M["s_noir"], k), 0, 0, 2.27))
    r = d / 2
    for s in (-1, 1):
        p = np.concatenate([[(s * r * 0.45, -r * 0.8, 1.1)], arc3((s * r * 0.5, -r - 0.3, 1.0), (s * ecart / 2, -r - 0.9, 0.9), (s * ecart / 2, -r - 1.3, 0), 5)])
        m.add(tube(p, 0.26, M["etain"], k, 6))
        m.revolve([(0.75, 0.0), (0.5, 0.25), (0.28, 0.7)], M["soudure"], k, (s * ecart / 2, -r - 1.3), k=10)
    return m.xf(rot_z(ang))


def pave(x0, y0, x1, y1, h, mat, k, f=0.2, r=0.2, z0=0.0):
    return box(x0, y0, z0, x1, y1, z0 + h, M[mat], r, f, k)


# --- Carte mère ----------------------------------------------------------------

S = 0.06409  # mm par pixel du scan (2576 px de large)
ZM = -2.2  # face composants ; la face soudures est à -1,0


def B(px, py):
    """Pixel du scan (face composants) -> repère local de la carte."""
    return (px - 644) * S, (638.5 - py) * S


PLOTS = json.load(open(os.path.join(WORK, "plots.json")))
U1C = B(577.5, 423)
U1_L, U1_W, U1_H = 20.0, 14.0, 2.7


def broche_u1(n):
    """Position de sortie de la broche n et angle, dans le repère du boîtier."""
    if n <= 24:
        return ((n - 12.5) * 0.8, -U1_W / 2), -PI / 2
    if n <= 40:
        return (U1_L / 2, (n - 32.5) * 0.8), 0.0
    if n <= 64:
        return ((52.5 - n) * 0.8, U1_W / 2), PI / 2
    return (-U1_L / 2, (72.5 - n) * 0.8), PI


def plot_u1(n):
    """Plot de la puce, dans le repère du boîtier (puce tournée de 180°)."""
    x, y = PLOTS["plots"][str(n)]
    e = PLOTS["ext"]
    um = PLOTS["um"] / 1000
    return -(x - (e[0] + e[2]) / 2) * um, -(y - (e[1] + e[3]) / 2) * um


def carte_mere():
    m = Mesh()
    kc = pid("pcb")
    pts = [(20, 27), (1268, 27), (1268, 968), (1197, 968), (1197, 1030), (1268, 1030), (1268, 1250), (20, 1250),
           (20, 1030), (110, 1030), (110, 968), (20, 968)]
    co = rpoly([B(*p) for p in pts], [0.6, 0.6, 0.4, 0.8, 0.8, 0.4, 0.6, 0.6, 0.4, 0.8, 0.8, 0.4]).subdiv(2.0)
    trous = [(575, 425, 1.2), (928, 347, 1.2), (933, 717, 1.2), (1167, 608, 1.1), (217, 998, 1.4), (1092, 998, 1.4),
             (170, 1100, 1.7), (1140, 1100, 1.7), (100, 1170, 2.3), (1200, 1172, 2.3), (68, 222, 1.2), (1223, 222, 1.2)]
    tr = [circle(*B(x, y), r) for x, y, r in trous]
    m.sweep(co, [(0, -1.2, 1, 0), (0, 0, 1, 0)], M["pcb_vert"], kc)
    for t in tr:
        m.sweep(t, [(0, -1.2, -1, 0), (0, 0, -1, 0)], M["pcb_vert"], kc)

    gardes = []
    for (x0, y0, x1, y1) in ((372, 265, 782, 583), (818, 205, 1038, 487), (795, 605, 1075, 832), (1115, 523, 1225, 697),
                             (60, 835, 1250, 1165), (22, 290, 170, 492), (1137, 290, 1260, 422), (997, 47, 1248, 155)):
        a, b = B(x0, y1), B(x1, y0)
        lp = rrect(a[0], a[1], b[0], b[1], 0.5).subdiv(0.8)
        gardes += [lp.off(-0.35), lp.off(0.25), lp.off(0.9)]
    face = Mesh().cap(0, 1, co.p, [t.p for t in tr], grid=1.15, guards=gardes)
    dos = Mesh().cap(-1.2, -1, co.p, [t.p for t in tr], grid=1.6)

    # U1 : moitié basse du boîtier, broches ; le couvercle et la puce sont à part.
    k = pid("U1")
    corps = rrect(-U1_L / 2, -U1_W / 2, U1_L / 2, U1_W / 2, 0.45)
    zj = 0.1 + U1_H / 2
    u = Mesh()
    u.sweep(corps, [(-0.17, 0.1, 0.99, -0.12), (0, zj, 0.99, -0.12)], M["epoxy"], k)
    u.cap(0.1, -1, corps.off(-0.17), mat=M["epoxy"], pid=k)
    u.cap(zj - 0.02, 1, corps.off(-0.01), mat=M["epoxy"], pid=k, grid=1.5)
    for n in range(1, 81):
        p, a = broche_u1(n)
        u.add(pattes([p], a, 0.35, k, h=zj, L=1.95))
    m.add(u.xf(None, (*U1C, 0)))

    puce_ouverte(zj)

    # Mémoires et amplificateur.
    x, y = B(929, 346)
    m.add(sop(14, 18.1, 8.4, 2.4, pid("U2"), lignes=("LH5264N4", "SHARP", "JAPAN"), size=1.0).xf(rot_z(-PI / 2), (x, y, 0)))
    x, y = B(935, 717)
    m.add(sop(14, 18.1, 8.4, 2.4, pid("U3"), lignes=("LH5264N4", "SHARP", "JAPAN"), size=1.0).xf(None, (x, y, 0)))
    x, y = B(1170, 610)
    m.add(sop(9, 7.6, 5.4, 1.9, pid("U4"), pitch=0.8, w=0.32, lignes=("DMG-AMP", "IR3R40"), size=0.75).xf(None, (x, y, 0)))

    # Quartz.
    k = pid("X1")
    x, y = B(310, 562)
    q = prism(stadium(0, 0, 3.2, 2.35, PI / 2), 0.35, 3.5, M["alu"], ft=0.7, fb=0.3, pid=k)
    q.add(prism(stadium(0, 0, 3.35, 2.6, PI / 2), 0.9, 1.25, M["alu"], pid=k))
    q.add(poser(text("4.194304", FONT["puce"], 1.0, M["s_noir"], k), 0, 0, 3.515, PI / 2))
    for s in (-1, 1):
        q.add(tube([(s * 1.2, 5.4, 1.0), (s * 1.2, 6.4, 1.0), (s * 1.2, 6.9, 0)], 0.25, M["etain"], k, 6))
    m.add(q.xf(None, (x, y, 0)))

    passifs(m)
    connecteurs(m)
    soudures(m)

    rot, dep = rot_y(PI), (0, 30.31, ZM)
    g("carte").add(m.xf(rot, dep))
    surface("cuivre_composants", "carte", face.xf(rot, dep))
    surface("cuivre_soudures", "carte", dos.xf(rot, dep))
    for n in ("couvercle", "puce"):
        GROUPES[n].xf(rot, dep)
    s = SURFACES["silicium"]
    s[1].xf(rot, dep)
    blindage()


def puce_ouverte(zj):
    """Couvercle, grille de connexion, fils d'or et puce."""
    k = pid("U1")
    c = g("couvercle")
    corps = rrect(-U1_L / 2, -U1_W / 2, U1_L / 2, U1_W / 2, 0.45)
    z1 = 0.1 + U1_H
    t = Mesh()
    t.sweep(corps, [(0, zj + 0.001, 0.99, 0.12)] + shift(fillet(0.15, z1, 1, 1, 2), -0.17), M["epoxy"], k)
    t.cap(z1, 1, corps.off(-0.32), [circle(-7.9, 5.2, 0.95).p, circle(7.9, -5.2, 0.95).p], M["epoxy"], k, grid=2.5)
    for x, y in ((-7.9, 5.2), (7.9, -5.2)):
        t.sweep(circle(x, y, 0.95), [(0, z1 - 0.12, -1, 0), (0, z1, -1, 0)], M["epoxy"], k)
        t.cap(z1 - 0.12, 1, circle(x, y, 0.95).p, mat=M["epoxy"], pid=k)
    t.cap(zj + 0.001, -1, corps.p, mat=M["epoxy"], pid=k)
    z = z1 + 0.012
    t.add(poser(text("DMG-CPU B", FONT["puce"], 1.55, M["s_laser"], k), 0, 1.9, z))
    t.add(poser(text("SHARP  JAPAN", FONT["puce"], 0.95, M["s_laser"], k), 0, -0.9, z))
    t.add(poser(text("9146 W", FONT["puce"], 1.1, M["s_laser"], k), 0, -3.0, z))
    c.add(t.xf(None, (*U1C, 0)))

    p = Mesh()
    e = PLOTS["ext"]
    um = PLOTS["um"] / 1000
    hw, hh = (e[2] - e[0]) / 2 * um, (e[3] - e[1]) / 2 * um
    zp = zj + 0.02
    gr = M["grille"]
    # Palette sous la puce, tenue par deux bras.
    p.add(prism(rrect(-hw - 0.45, -hh - 0.45, hw + 0.45, hh + 0.45, 0.3), zp, zp + 0.13, gr, pid=k, bottom=False))
    si = rrect(-hw - 0.12, -hh - 0.12, hw + 0.12, hh + 0.12, 0.02)
    zs = zp + 0.13 + 0.32
    p.sweep(si, [(0, zp + 0.13, 1, 0), (0, zs, 1, 0)], M["silicium"], k)
    for n in range(1, 81):
        (px, py), a = broche_u1(n)
        qx, qy = plot_u1(n)
        dx, dy = math.cos(a), math.sin(a)
        # Côté de la puce sur lequel se trouve le plot.
        if hw - abs(qx) < hh - abs(qy):
            nx, ny = math.copysign(1, qx), 0.0
        else:
            nx, ny = 0.0, math.copysign(1, qy)
        ex = 1.22 if ny else 1.0
        ey = 1.22 if nx else 1.0
        bx, by = qx * ex + nx * 1.35, qy * ey + ny * 1.35
        ax, ay = px - dx * 0.9, py - dy * 0.9
        # Doigt : pastille droite puis fuseau vers la puce.
        w0, w1 = 0.2, 0.115
        u = np.array([bx - ax, by - ay])
        u /= np.linalg.norm(u)
        v = np.array([-u[1], u[0]])
        tx, ty = -dy, dx
        q = [(px, py) + np.array([tx, ty]) * w0, (px, py) - np.array([tx, ty]) * w0,
             (ax, ay) - v * w0 * 0.95, (bx, by) - v * w1, (bx, by) + v * w1, (ax, ay) + v * w0 * 0.95]
        if np.dot(np.array([tx, ty]), v) < 0:
            q[0], q[1] = q[1], q[0]
        lp = rpoly(q, 0)
        p.sweep(lp, [(0, zp, 1, 0), (0, zp + 0.13, 1, 0)], gr, k)
        p.cap(zp + 0.13, 1, lp.p, mat=gr, pid=k)
        # Fil d'or.
        a0, a1 = np.array([qx, qy, zs]), np.array([bx - nx * 0.12, by - ny * 0.12, zp + 0.13])
        mid = a0 * 0.62 + a1 * 0.38 + (0, 0, 0.55)
        p.add(tube(arc3(a0, mid, a1, 9), 0.018, M["or"], k, 5, ends=False))
        p.revolve([(0.055, zs), (0.05, zs + 0.03), (0, zs + 0.035)], M["or"], k, (qx, qy), k=8)
    g("puce").add(p.xf(None, (*U1C, 0)))
    s = Mesh().push([(-hw - 0.12, -hh - 0.12, zs), (hw + 0.12, -hh - 0.12, zs), (hw + 0.12, hh + 0.12, zs), (-hw - 0.12, hh + 0.12, zs)],
                    (0, 0, 1), [[0, 1, 2], [0, 2, 3]], M["silicium"], k)
    surface("silicium", "puce", s.xf(None, (*U1C, 0)))


R_BANDES = {
    "270": ("b_rouge", "b_violet", "b_brun"), "220": ("b_rouge", "b_rouge", "b_brun"), "10K": ("b_brun", "b_noir", "b_orange"),
    "1M": ("b_brun", "b_noir", "b_vert"), "180K": ("b_brun", "b_gris", "b_jaune"),
}


def bandes(val):
    a = R_BANDES[val]
    return [(-0.3, 0.42, a[0]), (-0.12, 0.42, a[1]), (0.06, 0.42, a[2]), (0.29, 0.42, "b_or")]


def passifs(m):
    k = pid("passifs")

    def met(c, px, py, ang=0.0):
        m.add(c.xf(rot_z(ang), (*B(px, py), 0)))

    # Résistances, couchées ou debout sur le scan.
    for y in (337, 375, 413):
        met(axial(7.0, 3.6, 0.85, bandes("270"), k), 259, y)
    met(axial(6.6, 3.6, 0.85, bandes("220"), k), 650, 150)
    for x in (240, 279):
        met(axial(6.8, 3.6, 0.85, bandes("10K"), k), x, 761, PI / 2)
    met(axial(6.9, 3.6, 0.85, bandes("1M"), k), 255, 557, PI / 2)
    met(axial(6.9, 3.6, 0.85, bandes("180K"), k), 957, 104, PI / 2)
    # Diodes.
    met(axial(6.9, 3.0, 0.78, [(0.3, 0.5, "b_noir")], k, "diode"), 209, 557, PI / 2)
    met(axial(6.9, 3.6, 0.95, [(0.28, 0.6, "b_blanc")], k, "diode_bleue"), 1060, 238, PI / 2)
    # Réseaux de diodes DA1 à DA4.
    for x in (190, 235, 280, 325):
        a = B(x, 150)
        m.add(pave(a[0] - 0.95, a[1] - 3.5, a[0] + 0.95, a[1] + 3.5, 3.3, "epoxy", k, 0.3))
    # Condensateurs chimiques.
    met(chimique(6.3, 7.2, k), 75, 87)
    met(chimique(6.3, 7.2, k), 1200, 592)
    for x, y, a in ((460, 649, 0), (460, 781, 0)):
        met(couche(chimique(4.0, 6.9, k).xf(None, (0, 0, -3.4)), 2.0, 0, 0.15), x, y, a)
    met(couche(chimique(4.0, 6.9, k).xf(None, (0, 0, -3.4)), 2.0, 0, 0.15), 746, 188, -PI / 2)
    met(couche(chimique(4.0, 6.9, k).xf(None, (0, 0, -3.4)), 2.0, 0, 0.15), 1200, 757, PI)
    # Condensateurs céramiques.
    for x, y, a, t in ((607, 38, 0, "103"), (880, 36, 0, "103"), (918, 566, 0, "103"), (88, 528, 0, "103")):
        met(disque(4.6, a, k, marque=t), x, y)
    met(disque(6.2, 0, k, marque="103"), 72, 540)
    for x in (196, 232, 268, 304):
        met(disque(3.2, PI / 2 * 0, k, 1.9, ""), x, 238)
    for x, y in ((286, 452), (282, 655)):
        met(disque(3.2, PI / 2, k, 2.4, ""), x, y)
    for x, y, a in ((1105, 196, PI / 2), (1120, 306, PI / 2), (1112, 432, PI / 2), (1186, 462, 0)):
        met(disque(3.6, a, k, 3.6, ""), x, y)


def ressort(r, h, tours, fil, mat, k, cone=0.0, n=14):
    t = np.linspace(0, tours * 2 * PI, int(tours * n) + 1)
    z = t / t[-1] * h
    rr = r * (1 - cone * t / t[-1])
    return tube(np.stack([np.cos(t) * rr, np.sin(t) * rr, z], 1), fil, M[mat], k, 6)


def connecteurs(m):
    # Interrupteur : boîtier métallique, curseur qui dépasse du bord haut.
    k = pid("SW1")
    a, b = B(997, 155), B(1248, 47)
    m.add(pave(a[0], a[1], b[0], b[1], 3.7, "acier", k, 0.35, 0.3))
    xm = (a[0] + b[0]) / 2
    m.add(pave(xm - 3.2, b[1] - 0.2, xm + 3.2, b[1] + 1.2, 2.6, "connecteur", k, 0.2, z0=0.6))
    m.add(pave(xm - 1.0, b[1] + 0.8, xm + 2.2, b[1] + 4.6, 2.2, "gomme", k, 0.3, z0=0.8))

    # Prise d'alimentation.
    k = pid("J2")
    a, b = B(1132, 424), B(1262, 288)
    m.add(pave(a[0], a[1], b[0], b[1], 8.2, "connecteur", k, 0.4, 0.4))
    yc = (a[1] + b[1]) / 2
    t = Mesh().revolve([(0, 0), (3.6, 0), (3.6, 1.5), (3.1, 1.5), (3.1, 0.4), (0, 0.4)], M["connecteur"], k)
    t.revolve([(0, 0.4), (0.9, 0.4), (0.9, 1.4), (0, 1.5)], M["acier"], k)
    m.add(t.xf(rot_y(PI / 2), (b[0], yc, 4.4)))

    # Port série.
    k = pid("P2")
    a, b = B(4, 492), B(172, 290)
    m.add(pave(a[0], a[1], b[0], b[1], 7.2, "acier", k, 0.35, 0.3))
    yc = (a[1] + b[1]) / 2
    m.push([(a[0] - 0.02, yc - 4.6, 1.2), (a[0] - 0.02, yc + 4.6, 1.2), (a[0] - 0.02, yc + 4.6, 6.0), (a[0] - 0.02, yc - 4.6, 6.0)],
           (-1, 0, 0), [[0, 1, 2], [0, 2, 3]], M["fond"], k)
    m.add(pave(a[0] - 0.12, yc - 3.6, a[0] + 0.3, yc + 3.6, 1.6, "ivoire", k, 0, 0.1, z0=2.8))
    for i in range(3):
        for z in (2.62, 4.42):
            m.add(pave(a[0] - 0.16, yc - 2.6 + i * 2.2, a[0] + 0.2, yc - 1.8 + i * 2.2, 0.16, "or", k, 0, 0, z0=z))

    # Volume : molette crantée.
    k = pid("VR1")
    x, y = B(95, 717)
    m.add(molette(9.3, 2.6, 4.0, k).xf(None, (x, y, 0)))
    m.add(pave(x - 5.5, y - 5.5, x + 6.5, y + 5.5, 2.3, "connecteur", k, 0.2))

    # Connecteur de cartouche : semelle à oreilles et tunnel de 32 contacts.
    k = pid("P1")
    c = "connecteur"
    pts = [(105, 835), (200, 800), (1090, 800), (1185, 835), (1185, 930), (1250, 930), (1250, 975), (1212, 985), (1212, 1015),
           (1250, 1025), (1250, 1065), (1185, 1065), (1185, 1130), (1150, 1165), (140, 1165), (105, 1130), (105, 1065), (42, 1065),
           (42, 1025), (80, 1015), (80, 985), (42, 975), (42, 930), (105, 930)]
    m.add(prism(rpoly([B(*p) for p in pts], 0.8), 0.0, 2.2, M[c], ft=0.25, pid=k, grid=4))
    y0, y1 = B(0, 1150)[1], B(0, 805)[1]
    xc = B(654, 0)[0]
    W = 29.3
    zt = 12.1
    m.add(box(xc - W, y0, 2.2, xc + W, y0 + 3.2, zt, M[c], 0.4, 0.3, k))
    for s in (-1, 1):
        x0, x1 = sorted((xc + s * W, xc + s * (W - 1.3)))
        m.add(box(x0, y0, 2.2, x1, y1, zt, M[c], 0.3, 0.3, k))
    m.add(box(xc - W, y0, zt - 1.2, xc + W, y1 - 1.0, zt, M[c], 0.4, 0.3, k))
    m.add(box(xc - 25.5, y0 + 3.0, 2.2, xc + 25.5, y0 + 8.2, 7.4, M[c], 0.2, 0.2, k))
    for i in range(32):
        xx = xc + (i - 15.5) * 1.5
        t = lead([(0, 7.45), (0.9, 7.75), (2.6, 8.35), (4.2, 7.9), (5.4, 7.3)], 0.62, 0.14, M["or"], k)
        m.add(t.xf(rot_z(PI / 2), (xx, y0 + 3.6, 0)))

    # Contacts des piles, au bord bas.
    k = pid("bornes")
    for px, ressort_ in ((320, True), (992, False)):
        x, y = B(px, 1250)
        m.add(pave(x - 5.6, y - 1.6, x + 5.6, y - 1.2, 9.5, "acier", k, 0, 0.1, z0=0.0))
        for dx in (-3.8, 0, 3.8):
            m.add(pave(x + dx - 1.0, y - 1.3, x + dx + 1.0, y + 2.4, 0.35, "acier", k, 0, 0.1))
        if ressort_:
            m.add(ressort(3.3, 6.5, 4.5, 0.32, "acier", k, 0.35).xf(rot_x(PI / 2), (x, y - 1.6, 5.4)))
    # Connecteurs de câbles.
    x, y = B(1215, 855)
    m.add(pave(x - 1.3, y - 3.9, x + 1.3, y + 3.9, 3.0, "ivoire", pid("passifs"), 0.2))


def molette(r, z0, h, k, dents=52):
    """Molette crantée, axe métallique."""
    m = Mesh()
    n = dents * 4
    a = np.arange(n) * 2 * PI / n
    cr = np.array([0.0, -0.34, -0.34, 0.0])[np.arange(n) % 4]
    c = np.stack([np.cos(a), np.sin(a)], 1)
    p = c * (r + cr)[:, None]
    d = np.roll(p, -1, 0) - np.roll(p, 1, 0)
    nn = np.stack([d[:, 1], -d[:, 0]], 1)
    nn /= np.linalg.norm(nn, axis=1, keepdims=True)
    lp = Loop(p, c, nn)
    mat = M["connecteur"]
    m.sweep(lp, [(0, z0, 1, 0), (0, z0 + h - 0.25, 1, 0), (-0.25, z0 + h, 0.7, 0.7)], mat, k)
    trous = [circle(0, 0, 1.4)]
    m.cap(z0 + h, 1, lp.off(-0.25), [t.p for t in trous], mat, k, grid=3)
    m.cap(z0, -1, lp.p, [], mat, k)
    m.sweep(circle(0, 0, 1.4), [(0, z0 + h - 0.8, -1, 0), (0, z0 + h, -1, 0)], mat, k)
    m.revolve([(1.4, z0 + h - 0.8), (0.9, z0 + h - 0.8), (0.9, z0 + h - 0.2), (0.7, z0 + h), (0, z0 + h)][::1], M["acier"], k)
    return m


def soudures(m):
    """Côté cuivre : perles de soudure, connecteur de nappe."""
    k = pid("passifs")
    t = Mesh()
    perle = [(0.85, 0.0), (0.72, 0.3), (0.42, 0.62), (0.3, 0.95), (0, 1.0)]
    pos = [(290 + i * (1018 - 290) / 31, 1123 if i % 2 else 1148) for i in range(32)]
    for x in (200, 318):
        pos += [(x, y) for y in (337, 375, 413)]
    pos += [(592, 150), (708, 150), (240, 702), (279, 702), (240, 820), (279, 820), (255, 498), (255, 617), (209, 498), (209, 617),
            (957, 45), (957, 163), (1060, 180), (1060, 297), (715, 133), (778, 243), (405, 625), (405, 757), (515, 625), (515, 757),
            (1010, 100), (1050, 100), (1090, 100), (1130, 100), (1170, 100), (1210, 100), (40, 330), (40, 390), (40, 450), (150, 330),
            (150, 390), (150, 450), (1150, 320), (1150, 400), (1240, 360), (190, 100), (235, 100), (280, 100), (325, 100), (190, 190),
            (235, 190), (280, 190), (325, 190), (300, 450), (300, 670), (1215, 797), (1215, 835), (1215, 873), (1215, 912)]
    for x, y in pos:
        t.revolve(perle, M["soudure"], k, (B(x, y)[0] * -1, B(x, y)[1]), k=10)
    # Connecteur de la nappe d'écran, 21 contacts au pas de 1,25 mm.
    kk = pid("P3")
    x, y = 5.9, 49.7 - 30.31
    t.add(pave(x - 14.6, y - 3.0, x + 14.6, y + 3.0, 4.0, "ivoire", kk, 0.25, 0.2))
    for i in range(21):
        xx = x + (i - 10) * 1.25
        t.add(lead([(-0.2, 1.4), (1.2, 1.4), (1.9, 0.1), (3.2, 0.1)], 0.5, 0.2, M["etain"], kk).xf(rot_z(PI / 2), (xx, y + 3.0, 0)))
    # Retourné : z local vers le joueur.
    m.add(t.xf(rot_y(PI), (0, 0, -1.2)))


def blindage():
    """Feuille de cuivre soudée sur la face soudures."""
    k = pid("blindage")

    def P(px, py):
        return (px - 535) / 11.64, 69.5 - (py - 48) / 11.64

    pts = [(305, 255), (400, 255), (412, 320), (585, 418), (690, 418), (700, 350), (755, 350), (755, 415), (720, 455), (720, 668), (905, 668),
           (908, 522), (1000, 520), (1000, 600), (972, 650), (972, 760), (925, 818), (150, 838), (133, 815), (133, 682), (182, 680),
           (182, 487), (385, 480), (400, 440), (375, 432), (315, 432), (305, 420)]
    lp = rpoly([P(*p) for p in pts], 1.0)
    fen = rrect(*P(398, 652), *P(480, 590), 0.2)
    m = g("carte")
    z0, z1 = -0.95, -0.72
    m.sweep(lp, [(0, z0, 1, 0), (0, z1, 1, 0)], M["cuivre"], k)
    m.sweep(fen, [(0, z0, -1, 0), (0, z1, -1, 0)], M["cuivre"], k)
    m.cap(z1, 1, lp.p, [fen.p], M["cuivre"], k, grid=2.5)
    for x, y, r in ((375, 290, 3.1), (435, 450, 3.1), (727, 380, 2.8), (968, 555, 3.0), (868, 715, 3.0), (290, 775, 3.4)):
        cx, cy = P(x, y)
        m.revolve([(r, z1 - 0.02), (r * 0.8, z1 + 0.28), (r * 0.45, z1 + 0.5), (0, z1 + 0.56)], M["soudure"], k, (cx, cy), k=28, crease=60)
    cx, cy = P(515, 730)
    m.add(poser(text("203-19", FONT["puce"], 2.0, M["s_noir"], k), cx, cy, z1 + 0.02))


# --- Carte de l'écran -----------------------------------------------------------


def Lp(px, py):
    return (px - 477) / 10.0, (922 - py) / 10.0


def carte_ecran():
    m = g("ecran")
    k = pid("pcb_ecran")
    pts = [(62, 225), (892, 225), (892, 440), (836, 440), (836, 585), (890, 585), (890, 1138), (872, 1150), (872, 1165), (890, 1178),
           (890, 1312), (715, 1312), (650, 1340), (610, 1395), (600, 1448), (273, 1448), (273, 1365), (243, 1330), (145, 1330), (55, 1245),
           (62, 1150), (62, 432), (150, 432), (150, 367), (62, 367)]
    co = rpoly([Lp(*p) for p in pts], [0.8, 0.8, 0.4, 0.6, 0.6, 0.4, 0.3, 0.3, 0.3, 0.3, 0.8, 4, 6, 6, 1, 0.8, 1, 1, 1, 1, 1, 0.4, 0.6, 0.6, 0.4]).subdiv(2.5)
    trous = [circle(*Lp(x, y), r) for x, y, r in (
        (98, 310, 2.5), (859, 325, 2.5), (99, 830, 2.4), (855, 832, 2.4), (86, 1001, 1.1), (865, 1005, 1.1), (100, 1058, 1.1),
        (378, 1065, 1.2), (642, 1065, 1.1), (591, 1147, 1.1), (868, 1238, 1.2), (318, 1276, 1.2), (370, 1303, 1.2), (453, 1349, 1.2),
        (755, 1273, 2.4))]
    a, b = Lp(480, 1185), Lp(550, 1080)
    trous.append(rrect(a[0], a[1], b[0], b[1], 0.4))
    z0, z1 = 7.3, 8.5
    m.sweep(co, [(0, z0, 1, 0), (0, z1, 1, 0)], M["pcb_vert"], k)
    for t in trous:
        m.sweep(t, [(0, z0, -1, 0), (0, z1, -1, 0)], M["pcb_vert"], k)
    cadre = rrect(-30, 2.4, 34.5, 63.2, 1.0)
    surface("ecran_face", "ecran", Mesh().cap(z1, 1, co.p, [t.p for t in trous], grid=2.2, guards=[cadre.subdiv(1.5).off(0.4), cadre.subdiv(1.5).off(1.4)]))
    surface("ecran_dos", "ecran", Mesh().cap(z0, -1, co.p, [t.p for t in trous], grid=2.4))

    # Module d'affichage : cadre ivoire, deux verres, nappe et pilote.
    k = pid("afficheur")
    iv = M["ivoire"]
    baie = rrect(-27.7, 7.5, 32.7, 61.4, 0.6)
    m.sweep(cadre, [(0, z1, 1, 0)] + fillet(0.35, 12.5, 1, 1, 2), iv, k)
    m.cap(12.5, 1, cadre.off(-0.35), [baie.p], iv, k, grid=5)
    m.sweep(baie, [(0, 10.8, -1, 0), (0, 12.5, -1, 0)], iv, k)
    for (x, y), (ax, ay) in (((-13.9, 65.4), (-13.9, 62)), ((23.1, 65.0), (23.1, 62)), ((-38.2, 12.6), (-29, 12.6)), ((37.6, 12.4), (34, 12.4))):
        m.add(prism(circle(x, y, 3.3), z1, 10.6, iv, ft=0.3, pid=k))
        x0, x1 = sorted((x, ax))
        y0, y1 = sorted((y, ay))
        m.add(box(x0 - (2.6 if x0 == x1 else 0), y0 - (2.6 if y0 == y1 else 0), z1, x1 + (2.6 if x0 == x1 else 0), y1 + (2.6 if y0 == y1 else 0), 10.4, iv, 0.2, 0, k))
        m.add(vis_tete(1.7, k).xf(None, (x, y, 10.6)))
    m.add(box(-27.5, 7.7, 10.6, 32.5, 61.2, 12.0, M["verre"], 0.2, 0.1, k))
    m.add(box(-26.6, 8.6, 12.0, 27.4, 60.6, 12.85, M["vitre_bord"], 0.2, 0.1, k))
    s = Mesh().cap(12.87, 1, rrect(-26.2, 9.0, 27.0, 60.2, 0.3).p, grid=7)
    surface("dalle", "ecran", s)
    nz = M["nappe"]
    p = np.concatenate([[(0, 11.6)], [(0.8, 11.5)], arc3((1.6, 11.2, 0), (4, 9.2, 0), (6.8, 8.9, 0), 6)[:, :2], [(20.5, 8.75)]])
    m.add(lead(p, 46.0, 0.12, nz, k).xf(rot_z(-PI / 2), (0.0, 7.4, 0)))
    m.add(prism(rrect(-6.2, -8.8, 5.3, 0.6, 1.4), 8.9, 9.9, M["epoxy"], ft=0.5, pid=k))
    m.add(poser(text("LH5077", FONT["puce"], 1.1, M["s_laser"], k), -0.45, -4.1, 9.912))
    for x in (-17.4, 17.6):
        m.add(vis_tete(1.5, k).xf(None, (x, -8.8, 8.9)))

    # Témoin de pile.
    k = pid("DEL")
    m.add(box(-34.0, 40.2, z1, -31.0, 43.2, 9.4, M["ivoire"], 0.2, 0.1, k))
    m.revolve([(1.5, 9.4), (1.5, 13.0)] + [(1.5 * math.cos(t), 13.0 + 1.5 * math.sin(t)) for t in np.linspace(0.2, PI / 2, 5)], M["del"], k, (-32.5, 41.7))

    # Haut-parleur : cône vers l'avant, aimant vers l'arrière.
    k = pid("haut_parleur")
    c, co_, ac = M["connecteur"], M["cone"], M["acier"]
    hp = [(0, 3.2), (7.9, 3.2), (7.9, 6.6), (8.6, 6.8), (9.4, 7.0), (13.6, 9.7), (14.7, 10.4), (14.7, 11.7), (13.5, 11.7), (13.2, 11.3),
          (12.3, 11.7), (11.4, 11.1), (3.6, 9.5), (3.3, 9.9), (2.0, 10.4), (0, 10.6)]
    mats = [ac, ac, ac, c, c, c, c, c, c, co_, co_, co_, co_, co_, co_]
    m.revolve(hp, 0, k, (28.5, -56.3), mats=mats, crease=30)
    e = Mesh().cap(0, 1, circle(0, 0, 6.4).p, mat=M["s_blanc"], pid=k)
    e.add(poser(text("8Ω  0,1 W", FONT["etroit"], 1.5, M["s_noir"], k), 0, 0, 0.012))
    m.add(e.xf(rot_y(PI), (28.5, -56.3, 3.18)))

    dos_ecran(m)


def vis_tete(r, k, mat="acier"):
    """Tête de vis cruciforme."""
    m = Mesh()
    m.revolve([(r, 0), (r, 0.45), (r * 0.8, 0.8), (0, 0.95)], M[mat], k, k=20)
    for a in (0, PI / 2):
        m.add(Mesh().push([(-r * 0.6, -r * 0.13, 0.965), (r * 0.6, -r * 0.13, 0.965), (r * 0.6, r * 0.13, 0.965), (-r * 0.6, r * 0.13, 0.965)],
                          (0, 0, 1), [[0, 1, 2], [0, 2, 3]], M["fond"], k).xf(rot_z(a + 0.4)))
    return m


def dos_ecran(m):
    """Composants au dos de la carte écran (repère : photo du dos)."""
    k = pid("passifs_ecran")
    t = Mesh()

    def D(px, py):
        return (px - 502) / 10.42, 69.7 - (py - 248) / 10.42

    def met(c, px, py, ang=0.0):
        t.add(c.xf(rot_z(ang), (*D(px, py), 0)))

    met(pave(-5.1, -6.1, 5.1, 6.1, 1.1, "epoxy", k, 0.4, 0.8), 418, 566)
    met(text("LH5076", FONT["puce"], 1.1, M["s_laser"], k).xf(None, (0, 0, 1.115)), 418, 566, PI / 2)
    for y in (470, 523, 621, 671):
        met(pave(-3.7, -1.5, 3.7, 1.5, 2.6, "epoxy", k, 0.25), 655, y)
    met(molette(7.7, 1.0, 3.0, pid("contraste"), 60), 893, 625)
    for x, y in ((623, 365), (575, 718), (125, 985)):
        met(pave(-2.4, -2.6, 2.4, 2.6, 0.4, "soudure", k, 0.1, 0.3), x, y)
        met(pave(-1.5, -2.2, 1.5, 2.4, 2.4, "acier", k, 0.2, 0.2), x, y)
    for x, y, d, L, a in ((110, 537, 5.0, 6.4, -PI / 2), (893, 425, 4.0, 7.0, 0), (509, 873, 3.2, 5.6, -PI / 2), (598, 875, 3.2, 5.6, -PI / 2),
                          (682, 867, 3.2, 5.6, -PI / 2), (450, 1015, 3.2, 5.6, PI), (600, 1010, 3.2, 5.6, 0), (470, 1175, 5.0, 6.4, -PI / 2)):
        met(couche(chimique(d, L, k).xf(None, (0, 0, -L / 2)), d / 2), x, y, a)
    met(disque(3.6, 0, k, 2.6, "47"), 715, 803)
    met(disque(3.6, 0, k, 2.6, ""), 384, 1064)
    for x0, y0, x1, y1 in ((581, 440, 581, 598), (742, 963, 905, 963), (557, 1157, 557, 1327), (612, 1157, 612, 1327), (400, 1373, 572, 1373),
                           (250, 910, 243, 1002), (259, 997, 248, 1083)):
        a, b = np.array(D(x0, y0)), np.array(D(x1, y1))
        u = (b - a) / np.linalg.norm(b - a)
        p = [(*a, 0), (*(a + u * 0.15), 0.55), (*(a + u * 0.6), 0.75), (*(b - u * 0.6), 0.75), (*(b - u * 0.15), 0.55), (*b, 0)]
        t.add(tube(p, 0.3, M["etain"], k, 6))
    met(axial(7.6, 3.4, 0.8, bandes("10K"), k), 750, 291)
    met(axial(7.8, 3.4, 0.8, bandes("220"), k), 335, 850)
    met(axial(7.0, 2.8, 0.75, [(0.3, 0.5, "b_noir")], k, "diode"), 840, 330, PI / 2)
    met(pave(-2.2, -1.5, 2.2, 1.5, 2.4, "epoxy", k, 0.2), 628, 793)
    # Fils du haut-parleur.
    for i, (px, py) in enumerate(((104, 1355), (148, 1355))):
        a = np.array([*D(px, py), 0.3])
        b = np.array([-24.5 + i * 3, -64.5 + i, 1.2])
        mid = (a + b) / 2 + (-6 + i * 3, -2, 1.5)
        t.add(tube(arc3(a, mid, b, 12), 0.45, M["fil_jaune"], k, 7))
    m.add(t.xf(rot_y(PI), (0, 0, 7.3)))


# --- Petites cartes -------------------------------------------------------------


def carte_jack():
    k = pid("carte_jack")
    t = Mesh()

    def J(px, py):
        return (px - 200) * 0.075, -74 + (315 - py) * 0.075

    a, b = J(45, 265), J(580, 40)
    t.add(box(a[0], a[1], -1.2, b[0], b[1], 0, M["pcb_brun"], 0.6, 0, k, grid=3))
    a, b = J(110, 270), J(280, 62)
    t.add(pave(a[0], a[1], b[0], b[1], 9.0, "connecteur", k, 0.4, 0.4))
    a, b = J(40, 222), J(352, 145)
    t.add(pave(a[0], a[1], b[0], b[1], 3.0, "connecteur", k, 0.3, 0.8))
    for x in (78, 325):
        c = J(x, 184)
        t.cap(3.012, 1, circle(*c, 1.4).p, mat=M["fond"], pid=k)
    for x0, y0, x1, y1 in ((155, 98, 172, 78), (216, 98, 232, 78), (185, 252, 265, 220), (122, 240, 150, 158)):
        a, b = J(x0, y0), J(x1, y1)
        t.add(pave(a[0], a[1], b[0], b[1], 0.1, "or", k, 0, 0.1, z0=8.95))
    f = Mesh().revolve([(0, 0), (3.7, 0), (3.7, 3.0), (3.4, 3.3), (1.85, 3.3), (1.85, 1.0), (0, 1.0)], M["connecteur"], k)
    t.add(f.xf(rot_x(PI / 2), (0, J(0, 270)[1], 4.5)))
    for x, y in ((377, 165), (447, 132), (488, 132)):
        c = J(x, y)
        t.add(axial(8.0, 4.0, 1.0, [(-0.25, 0.5, "b_orange"), (-0.05, 0.5, "b_orange"), (0.15, 0.5, "b_or")], k, "b_vert").xf(rot_z(PI / 2), (*c, 0)))
    for y in (102, 203):
        c = J(600, y)
        t.add(couche(chimique(5.0, 8.0, k), 2.5).xf(None, (*c, 0)))
    c = J(352, 42)
    t.add(pave(c[0] - 5.1, c[1] - 1.5, c[0] + 5.1, c[1] + 1.5, 3.4, "b_gris", k, 0.2))
    for s, x, y, sz in (("DMG JACK", 450, 243, 1.5), ("03", 455, 212, 1.5), ("L3", 345, 128, 1.1), ("L1", 418, 165, 1.1), ("L2", 512, 92, 1.1)):
        t.add(poser(text(s, FONT["normal"], sz, M["s_blanc"], k), *J(x, y), 0.015))
    g("jack").add(t.xf(rot_y(PI), (-4.8, 0, 9.5)))


def carte_alim():
    k = pid("carte_alim")
    t = Mesh()
    q = 0.0625

    def A(px, py):
        return (px - 165) * q, (540 - py) * q

    pts = [(50, 22), (296, 22), (298, 142), (290, 145), (272, 600), (270, 660), (262, 668), (250, 1040), (138, 1040), (138, 922), (36, 922), (36, 595), (42, 590), (44, 145), (42, 142)]
    lp = rpoly([A(*p) for p in pts], 0.3).subdiv(3)
    t.add(prism(lp, -1.2, 0, M["pcb_brun"], pid=k, grid=3))
    b = Mesh().revolve([(0, 0), (5.1, 0), (5.1, 1.2), (3.6, 1.6), (3.6, 4.6), (4.6, 5.0), (4.6, 5.9), (0, 6.0)], M["epoxy"], k)
    t.add(b.xf(None, (*A(143, 237), 0)))
    t.add(axial(8.0, 3.6, 0.95, [(-0.22, 0.5, "b_brun"), (0, 0.5, "b_noir"), (0.25, 0.5, "b_or")], k, "b_vert").xf(None, (*A(163, 68), 0)))
    for y, x in ((455, 138), (617, 133), (686, 132)):
        t.add(axial(7.2, 2.8, 0.8, [(0.3, 0.5, "b_noir")], k, "diode").xf(None, (*A(x, y), 0)))
    t.add(disque(3.4, 0, k, 4.6, "").xf(None, (*A(132, 565), 0)))
    t.add(chimique(6.3, 6.0, k).xf(None, (*A(136, 775), 0)))
    c = A(178, 975)
    t.add(pave(c[0] - 1.1, c[1] - 4.0, c[0] + 1.1, c[1] + 4.0, 2.6, "ivoire", k, 0.2))
    g("alim").add(t.xf(rot_y(PI / 2), (-41.0, -39.0, -5.2)))


# --- Coque arrière ----------------------------------------------------------------

ENC = (-32.4, 46.5, 29.9)  # logement de la cartouche : x gauche, y bas, x droite
ZE = -6.7  # fond du logement
ZC = -15.2  # face des flancs
BAIE = rrect(-33.4, -70.0, 32.2, -8.6, 0.8)


def coque_arriere():
    m, k = g("arriere"), pid("coque_arriere")
    a, ai = M["abs"], M["abs_int"]
    F = contour()
    m.sweep(F, fillet(0.45, ZJ, 1, 1, 3)[::-1] + [(0, -3, 1, 0), (0, ZE, 1, 0)], a, k)
    x0, yb, x1 = ENC
    N = rpoly([(-45, -74), (45, -74), (45, 74), (x1, 74), (x1, yb), (x0, yb), (x0, 74), (-45, 74)],
              [3.5, 19, 3.2, 0.6, 0.5, 0.5, 0.6, 3.2]).subdiv(1.5)
    # Congé variable : large sur les flancs, réduit près des petits angles et du logement.
    def ss(t):
        t = np.clip(t, 0, 1)
        return t * t * (3 - 2 * t)

    p, n = N.p, N.n
    X, Y = np.abs(p[:, 0]), p[:, 1]
    flanc = 3.0 + 1.2 * np.minimum(ss((74 - Y) / 10), np.where(p[:, 0] < 0, ss((Y + 74) / 10), 1))
    tranche = np.where(Y > 70, 0.6 + 2.0 * ss((X - 33) / 6), 2.6)
    c2 = n[:, 0] ** 2
    r = flanc * c2 + tranche * (1 - c2)
    r = np.where((Y > yb - 1) & (X < 33.2), 0.6, r)
    m.sweep(N, [(0, ZE, 1, 0), (0, -9.0, 1, 0)] + fillet(r, ZC, 1, -1, 8), a, k)
    plaque = rrect(-36.2, 2.6, 34.9, yb, 0.5)
    m.cap(ZC, -1, N.off(-r), [BAIE.p, plaque.p], a, k, grid=3.0)
    # Plaque signalétique en saillie.
    m.sweep(plaque.subdiv(3), [(0, ZC, 1, 0)] + fillet(0.45, ZB, 1, -1, 3), a, k)
    m.cap(ZB, -1, plaque.off(-0.45), mat=a, pid=k, grid=4)
    # Fond du logement de la cartouche.
    fond = rpoly([(x0, yb), (x1, yb), (x1, 73.4), (x0, 73.4)], 0)
    m.cap(ZE, -1, fond.p, mat=a, pid=k, grid=3)
    m.push([(x0, 73.4, ZE), (x1, 73.4, ZE), (x1, 74, ZE + 0.6), (x0, 74, ZE + 0.6)], (0, 0.7, -0.7), [[0, 1, 2], [0, 2, 3]], a, k)
    # Passage vers le connecteur.
    m.push([(-29.4, yb + 0.02, ZE - 0.2), (28.0, yb + 0.02, ZE - 0.2), (28.0, yb + 0.02, -14.5), (-29.4, yb + 0.02, -14.5)], (0, 1, 0),
           [[0, 1, 2], [0, 2, 3]], M["fond"], k)

    # Logement des piles.
    zb = -0.5
    m.sweep(BAIE.subdiv(4), [(0, ZC, -1, 0), (0, -8, -1, 0), (0, zb, -1, 0)], a, k)
    m.cap(zb, -1, BAIE.p, mat=a, pid=k, grid=4)
    for x in (-17.0, -0.6, 15.8):
        m.add(box(x - 0.6, -68, -7.5, x + 0.6, -10, zb, a, 0.2, 0, k))
    for x in (-25.2, -8.8, 7.6, 24.0):
        s = 1 if x in (-25.2, 7.6) else -1
        if s > 0:
            m.add(ressort(3.4, 5.2, 4, 0.32, "acier", k, 0.4).xf(rot_x(-PI / 2), (x, -69.6, -7.8)))
        else:
            m.add(pave(x - 3.4, -70.0, x + 3.4, -69.2, 6.4, "acier", k, 0, 0.2, z0=-11))

    # Intérieur : parois, fond, dos du logement des piles, bossages.
    I = F.grown(-2.0)
    m.sweep(I, [(0, ZJ, -1, 0), (0, -5.9, -1, 0)], ai, k)
    m.cap(ZJ, 1, F.off(-0.45), [I.p], a, k)
    Ni = N.grown(-2.0)
    m.sweep(Ni, [(0, -5.9, -1, 0), (0, -13.6, -1, 0)], ai, k)
    dosb = rrect(-34.6, -71.2, 33.4, -7.4, 1.0)
    m.cap(-13.6, 1, Ni.p, [dosb.p], ai, k, grid=6)
    m.sweep(dosb.subdiv(5), [(0, -13.6, 1, 0), (0, 0.4, 1, 0)] + [(0, 0.4, 1, 0)], ai, k)
    m.cap(0.7, 1, dosb.off(-0.3), mat=ai, pid=k, grid=5)
    m.sweep(dosb.subdiv(5), [(0, 0.4, 0.7, 0.7), (-0.3, 0.7, 0.7, 0.7)], ai, k)
    dl = rpoly([(x0 - 2, yb - 2), (x1 + 2, yb - 2), (x1 + 2, 72), (x0 - 2, 72)], 0.3)
    m.cap(-5.9, 1, dl.p, mat=ai, pid=k, grid=5)
    for x, y in VIS[:4]:
        m.add(prism(circle(x, y, 3.2), -13.6, 0.6, ai, ft=0.3, pid=k, bottom=False))
        # Puits de vis, vu de l'extérieur.
        m.cap(ZC - 0.012, -1, circle(x, y, 2.4).p, mat=M["fond"], pid=k)
        m.add(vis_tete(1.7, k).xf(rot_y(PI), (x, y, ZC + 0.6)))

    # Textes moulés : simple plaque d'identité.
    t = Mesh()
    for i, (s, sz) in enumerate((("MODEL NO. DMG-01", 1.5), ("RATING : DC 6V  0,7W", 1.35), ("BATTERY : LR6 (AA) x4", 1.35), ("RetroEmu, 42 Advanced", 1.35))):
        t.add(poser(text(s, FONT["normal"], sz, M["gravure"], k, "LEFT", track=1.04), -21, 17.5 - i * 2.75, 0.03))
    m.add(t.xf(rot_y(PI), (-0.65, 0, ZB)))

    # Ouvertures : volume, port série, alimentation, interrupteur.
    fente_cote(m, k, 1, 17.2, 33.6, -9.0, -4.3)
    fente_cote(m, k, 1, 40.6, 52.0, -9.4, -2.9)
    r = Mesh().cap(0, 1, circle(0, 0, 4.0).p, mat=M["fond"], pid=k)
    m.add(r.xf(rot_y(-PI / 2), (-45.02, 48.4, -5.6)))
    e = 0.02
    m.push([(-37.4, 74 + e, -6.2), (-24.0, 74 + e, -6.2), (-24.0, 74 + e, -2.7), (-37.4, 74 + e, -2.7)], (0, 1, 0), [[0, 1, 2], [0, 2, 3]], M["fond"], k)


def trappe():
    m, k = g("trappe"), pid("trappe")
    a = M["abs"]
    lp = rrect(-34.0, -70.9, 32.8, -8.7, (0.8, 0.8, 1.2, 1.2))
    z0 = -15.1
    m.sweep(lp.subdiv(3), [(0, z0, 1, 0)] + fillet(0.5, ZB, 1, -1, 3), a, k)
    m.cap(ZB, -1, lp.off(-0.5), mat=a, pid=k, grid=4)
    m.cap(z0, 1, lp.p, mat=M["abs_int"], pid=k, grid=6)
    lg = rrect(-9.0, -9.4, 7.8, 2.0, (1.6, 1.6, 0.2, 0.2))
    m.add(prism(lg, ZB - 0.02, z0, a, pid=k, top=False).xf(None, (0, 0, 0)))
    for i in range(3):
        y = -5.6 + i * 1.5
        m.add(prism(stadium(-0.6, y, 4.6, 0.32), ZB - 0.32, ZB + 0.1, a, fb=0.2, pid=k, top=False))
    trappe_interieur(m, k)


def trappe_interieur(m, k):
    ai = M["abs_int"]
    for x in (-17.0, -0.6, 15.8):
        m.add(box(x - 0.5, -66, -15.12, x + 0.5, -14, -13.4, ai, 0.2, 0.15, k))
    for y in (-68.5, -11.5):
        m.add(box(-31.5, y - 0.5, -15.12, 30.3, y + 0.5, -13.2, ai, 0.2, 0.15, k))
    for x in (-24.0, 22.8):
        m.add(box(x - 3.0, -72.6, -14.6, x + 3.0, -69.0, -13.6, ai, 0.4, 0.2, k))


def piles():
    m = g("piles")
    k = pid("piles")
    for i, x in enumerate((-25.2, -8.8, 7.6, 24.0)):
        t = Mesh()
        r, L = 7.1, 49.2
        ac, no, ba = M["acier"], M["pile"], M["pile_bande"]
        pr = [(0, 0), (5.6, 0), (6.6, 0.25), (6.9, 0.5), (r, 0.8), (r, 0.45 * 0 + 12.0), (r, L - 1.4), (r - 0.25, L - 1.0), (6.2, L - 0.8), (6.0, L - 0.95),
              (3.0, L - 0.95), (2.75, L - 0.8), (2.75, L + 0.3), (2.5, L + 0.5), (0, L + 0.5)]
        t.revolve(pr, 0, k, k=44, mats=[ac, ac, ac, no, ba, no, no, no, ba, ba, ac, ac, ac, ac], crease=30)
        # Marquage enroulé sur le corps.
        s = Mesh()
        s.add(poser(text("LR6  AA", FONT["marque"], 3.4, M["s_blanc"], k), 0, 3.2, 0))
        s.add(poser(text("1,5 V  ALCALINE", FONT["normal"], 1.7, M["s_blanc"], k), 0, -1.6, 0))
        s.xf(rot_z(PI / 2))
        o = s.arrays()
        v = o["v"]
        an = v[:, 0] / r
        rr = r + 0.02
        s.V = [np.stack([np.sin(an) * rr, v[:, 1] + 30, np.cos(an) * rr], 1)]
        s.N = [np.stack([np.sin(an), 0 * an, np.cos(an)], 1)]
        s.M, s.K, s.T = [o["m"]], [o["k"]], [o["t"]]
        pl = poser(text("+", FONT["marque"], 3.4, M["s_noir"], k), 0, 0, 0)
        t.xf(rot_x(-PI / 2))
        # Marquage tourné vers l'arrière, comme on le lit trappe ouverte.
        s.xf(rot_y(PI))
        t.add(s)
        del pl
        if i % 2 == 0:
            t.xf(rot_z(PI)).xf(None, (0, L, 0))
        m.add(t.xf(rot_y(0.35 - 0.23 * i), (x, -64.2, -7.8)))


# --- Cartouche --------------------------------------------------------------------

CX, CY = -0.7, 40.7
Z_ETIQ, Z_DOS = -14.3, -6.9  # face étiquette, face interne


def cartouche():
    """Repère local : vu côté étiquette, u à droite, v en haut, w vers l'étiquette."""

    def C(px, py):
        return (px - 661.5) / 23.2, (755 - py) / 23.2

    pts = [C(12, 1492), C(1312, 1492), C(1312, 612), C(1312, 75), C(1195, 75), C(1195, 10), C(12, 10), C(12, 612)]
    rot, dep = rot_y(PI), (CX, CY, -10.6)
    H = (Z_DOS - Z_ETIQ) / 2
    out = rpoly([pts[0], pts[1], pts[2], pts[3], pts[4], pts[5], pts[6], pts[7]], [1.0, 1.0, 0, 0.9, 0.3, 0.7, 0.9, 0]).subdiv(3)
    c, ci = M["cartouche"], M["cartouche_int"]

    # Demi-coque côté étiquette.
    m, k = Mesh(), pid("cartouche")
    fe = 0.75
    rec = rrect(*C(150, 1315), *C(1168, 412), 1.1)
    pill = stadium(*C(672, 230), 19.3, 5.8)
    fl = rpoly([C(560, 1342), C(760, 1342), C(660, 1452)], 0.5)
    m.sweep(out, [(0, 0.05, 1, 0)] + fillet(fe, H, 1, 1, 4), c, k)
    m.cap(H, 1, out.off(-fe), [rec.p, pill.p, fl.p], c, k, grid=3)
    for lp, z in ((rec, H - 0.45), (pill, H - 0.5), (fl, H - 0.4)):
        m.sweep(lp.subdiv(3), [(0, z, -1, 0), (0, H, -1, 0)], c, k)
        m.cap(z, 1, lp.p, mat=c, pid=k, grid=4)
    yp = C(672, 232)[1]
    m.add(poser(text("RetroEmu", FONT["marque"], 3.0, M["gravure"], k, "RIGHT"), 1.6, yp, H - 0.48))
    m.add(poser(text("DMG-01", FONT["italique"], 3.0, M["gravure"], k, "LEFT"), 3.8, yp, H - 0.48))
    inn = out.grown(-1.4)
    m.sweep(inn, [(0, 0.05, -1, 0), (0, H - 1.3, -1, 0)], ci, k)
    m.cap(H - 1.3, -1, inn.p, mat=ci, pid=k, grid=5)
    m.cap(0.05, -1, out.p, [inn.p], c, k)
    g("cartouche_avant").add(m.xf(rot, dep))
    et = Mesh().cap(H - 0.42, 1, rrect(*C(175, 1295), *C(1145, 437), 1.0).p, grid=6)
    surface("etiquette", "cartouche_avant", et.xf(rot, dep))

    # Demi-coque arrière.
    m = Mesh()
    m.sweep(out, [(0, 0.0, 1, 0)] + fillet(fe, -H, 1, -1, 4), c, k)
    m.cap(-H, -1, out.off(-fe), mat=c, pid=k, grid=3)
    m.sweep(inn, [(0, 0, -1, 0), (0, -H + 1.3, -1, 0)], ci, k)
    m.cap(-H + 1.3, 1, inn.p, mat=ci, pid=k, grid=4)
    m.cap(0.0, 1, out.p, [inn.p], c, k)
    m.add(prism(circle(0, -14.2, 3.2), -H + 1.3, 1.0, ci, ft=0.3, pid=k, bottom=False))
    g("cartouche_arriere").add(m.xf(rot, dep))

    circuit(rot, dep)


def circuit(rot, dep):
    """Circuit DMG-DECN : mémoire morte, MBC1, mémoire vive et pile."""
    q = 25.44

    def P(px, py):
        return (px - 656) / q, (771 - py) / q - 1.35

    m = Mesh()
    k = pid("circuit")
    pts = [(35, 18), (1172, 18), (1172, 70), (1280, 82), (1280, 1300), (1262, 1310), (1262, 1512), (1245, 1525), (50, 1525), (35, 1512), (35, 1310), (18, 1300), (18, 230), (35, 220)]
    co = rpoly([P(*p) for p in pts], 0.35).subdiv(2.0)
    tr = [circle(*P(652, 1132), 3.65), circle(*P(652, 510), 1.1), circle(*P(1228, 1283), 1.15)]
    z = 0.55
    m.sweep(co, [(0, z - 0.8, 1, 0), (0, z, 1, 0)], M["pcb_vert"], k)
    for t in tr:
        m.sweep(t, [(0, z - 0.8, -1, 0), (0, z, -1, 0)], M["pcb_vert"], k)
    gardes = []
    for x0, y0, x1, y1 in ((755, 740, 1150, 1252), (128, 400, 515, 750), (200, 797, 550, 1265), (695, 142, 1095, 542)):
        a, b = P(x0, y1), P(x1, y0)
        lp = rrect(a[0], a[1], b[0], b[1], 0.5).subdiv(1.0)
        gardes += [lp.off(-0.3), lp.off(0.3), lp.off(1.0)]
    surface("cartouche_face", "circuit", Mesh().cap(z, 1, co.p, [t.p for t in tr], grid=1.6, guards=gardes).xf(rot, dep))
    surface("cartouche_dos", "circuit", Mesh().cap(z - 0.8, -1, co.p, [t.p for t in tr], grid=3).xf(rot, dep))

    def met(c, px, py, ang=0.0):
        m.add(c.xf(rot_z(ang), (*P(px, py), z)))

    met(sop(16, 20.1, 11.2, 2.3, pid("rom"), lignes=("RETROEMU", "MIRE-01", "512K ROM"), size=1.15), 947, 996, -PI / 2)
    met(sop(12, 15.2, 6.8, 2.0, pid("mbc"), lignes=("MBC1B", "SHARP"), size=1.1), 321, 573)
    met(sop(14, 18.4, 8.7, 2.2, pid("sram"), lignes=("LH5264", "64K SRAM"), size=1.05), 376, 1031, -PI / 2)
    met(sop(4, 4.9, 4.3, 1.5, pid("reset"), w=0.4, lignes=("6129",), size=0.8), 277, 288, PI / 2)
    # Pile CR1616 et ses languettes soudées.
    k = pid("pile_sauvegarde")
    b = Mesh().revolve([(0, 0.25), (7.6, 0.25), (7.9, 0.5), (7.9, 1.7), (7.6, 1.95), (6.2, 1.95), (6.2, 1.9), (0, 1.9)], 0, k,
                       mats=[M["acier"], M["pile_jaune"], M["pile_jaune"], M["pile_jaune"], M["pile_jaune"], M["pile_jaune"], M["acier"]])
    met(b, 895, 342)
    met(pave(-4.2, -2.0, 7.8, 2.0, 0.18, "alu", k, 0, 0.4, z0=1.92), 895, 342)
    met(pave(6.6, -1.6, 12.8, 1.6, 0.16, "alu", k, 0, 0.1, z0=0.5), 895, 342)
    met(pave(-13.4, -1.4, -6.0, 1.4, 0.16, "alu", k, 0, 0.1, z0=0.2), 895, 342)
    for x, y in ((603, 352), (1180, 345)):
        met(prism(rrect(-1.8, -2.2, 1.8, 2.2, 0.8), 0, 0.75, M["soudure"], ft=0.6, pid=k), x, y)
    k = pid("circuit")
    met(axial(9.4, 3.2, 0.85, [(-0.28, 0.4, "b_brun"), (-0.08, 0.4, "b_noir"), (0.12, 0.4, "b_orange")], k, "diode"), 192, 168)
    met(axial(9.4, 3.2, 0.85, bandes("10K"), k), 552, 168)
    met(axial(9.4, 3.2, 0.85, [(-0.28, 0.4, "b_brun"), (-0.08, 0.4, "b_noir"), (0.12, 0.4, "b_orange")], k, "diode"), 1188, 560, PI / 2)
    met(axial(9.4, 3.2, 0.85, [(-0.28, 0.4, "b_brun"), (-0.08, 0.4, "b_noir"), (0.12, 0.4, "b_orange")], k, "diode"), 148, 942, PI / 2)
    g("circuit").add(m.xf(rot, dep))


def vis():
    m, k = g("vis"), pid("vis")
    for x, y in VIS[:4]:
        t = vis_tete(2.3, k)
        t.revolve([(0, -9.5), (0.5, -9.3), (1.25, -8.3), (1.25, 0), (2.3, 0)], M["acier"], k, k=16)
        m.add(t.xf(rot_y(PI), (x, y, ZC + 0.9)))


def construire():
    coque_avant()
    vitre()
    commandes()
    carte_mere()
    carte_ecran()
    carte_jack()
    carte_alim()
    coque_arriere()
    trappe()
    piles()
    cartouche()
    vis()


# --- Occlusion ambiante ---------------------------------------------------------------


def morceaux():
    """Liste ordonnée de (type, nom, groupe, tableaux)."""
    out = []
    for nom in sorted(GROUPES):
        out.append(("groupe", nom, nom, orient(GROUPES[nom].arrays())))
    for nom in sorted(SURFACES):
        grp, m = SURFACES[nom]
        out.append(("surface", nom, grp, orient(m.arrays())))
    return out


def directions(n):
    i = np.arange(n) + 0.5
    z = 1 - 2 * i / n
    t = PI * (1 + 5 ** 0.5) * i
    s = np.sqrt(1 - z * z)
    return np.stack([np.cos(t) * s, np.sin(t) * s, z], 1)


def occlusion(tranche, total):
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree

    parts = morceaux()
    dirs = directions(150)
    R = 34.0

    # Les encres et gravures sont des surfaces sans épaisseur : elles n'ombrent rien.
    encres = [i for n, i in M.items() if n.startswith("s_") or n == "gravure"]

    def arbre(liste):
        v, t, b = [], [], 0
        for a in liste:
            v.append(a["v"]), t.append(a["t"][~np.isin(a["m"][a["t"][:, 0]], encres)] + b)
            b += len(a["v"])
        return BVHTree.FromPolygons(np.concatenate(v).tolist(), np.concatenate(t).tolist(), all_triangles=True)

    # Le couvercle du boîtier reste solidaire de la carte pour l'occlusion isolée.
    fam = {"couvercle": "carte", "puce": "puce"}
    grp = {}
    for typ, nom, gr, a in parts:
        if nom == "glace":
            continue
        grp.setdefault(fam.get(gr, gr), []).append(a)
    seuls = {n: arbre(l) for n, l in grp.items()}
    tout = arbre([a for typ, nom, gr, a in parts if nom not in ("glace",) and gr != "vis"])
    dv = [Vector(d) for d in dirs]
    for i, (typ, nom, gr, a) in enumerate(parts):
        v, n = a["v"], a["n"]
        ids = np.arange(tranche, len(v), total)
        res = np.zeros((len(ids), 2), np.uint8)
        # Un même point porte souvent plusieurs sommets : mémoïsation.
        vus = {}
        s_ = seuls[fam.get(gr, gr)] if nom != "glace" else tout
        for j, q in enumerate(ids):
            cle = (tuple(np.round(v[q], 2)), tuple(np.round(n[q], 1)))
            if cle in vus:
                res[j] = vus[cle]
                continue
            w = dirs @ n[q]
            o = Vector(v[q] + n[q] * 0.03)
            sel = np.nonzero(w > 0.08)[0]
            tot = float(w[sel].sum())
            oc = [0.0, 0.0]
            for e, tree in enumerate((s_, tout)):
                acc = 0.0
                rc = tree.ray_cast
                for d in sel:
                    h = rc(o, dv[d], R)[3]
                    if h is not None:
                        acc += w[d] * (1 - h / R)
                oc[e] = 1 - acc / tot
            res[j] = [int(round(255 * max(0, min(1, x)))) for x in oc]
            vus[cle] = res[j]
        np.save(os.path.join(WORK, "ao_%02d_%d_%d.npy" % (i, tranche, total)), res)
    print("occlusion", tranche, "terminée")


def sortie(chemin, total):
    parts = morceaux()
    tables, meta = {}, []
    boites = {}
    nt = nv = 0
    for i, (typ, nom, gr, a) in enumerate(parts):
        v, n, t = a["v"], a["n"], a["t"]
        ao = np.full((len(v), 2), 255, np.uint8)
        if total:
            for tr in range(total):
                ao[tr::total] = np.load(os.path.join(WORK, "ao_%02d_%d_%d.npy" % (i, tr, total)))
        lo, hi = v.min(0), v.max(0)
        ext = np.maximum(hi - lo, 1e-6)
        q = np.round((v - lo) / ext * 65535).astype(np.uint16)
        nn = np.round(n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9) * 127).astype(np.int8)
        # Fusion des sommets identiques.
        cle = np.concatenate([q.view(np.uint8).reshape(len(v), 6), nn.view(np.uint8), a["m"].astype(np.uint8)[:, None],
                              a["k"].astype(np.uint8)[:, None], ao], 1)
        _, first, inv = np.unique(cle, axis=0, return_index=True, return_inverse=True)
        t = inv.reshape(-1)[t]
        t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
        # Ordre de première utilisation : meilleure compression.
        ordre = np.full(len(first), -1, int)
        flat = t.reshape(-1)
        u, pos = np.unique(flat, return_index=True)
        rang = u[np.argsort(pos)]
        ordre[rang] = np.arange(len(rang))
        t = ordre[t]
        sel = first[rang]
        q, nn, ao, mm, kk = q[sel], nn[sel], ao[sel], a["m"][sel].astype(np.uint8), a["k"][sel].astype(np.uint8)
        for p in np.unique(kk):
            pv = v[sel][kk == p]
            b = boites.setdefault(int(p), [gr, pv.min(0), pv.max(0)])
            b[1], b[2] = np.minimum(b[1], pv.min(0)), np.maximum(b[2], pv.max(0))
        c = "%d" % i
        for ax in range(3):
            tables[c + "p%d" % ax] = ("Uint16Array", np.concatenate([[q[0, ax]], np.diff(q[:, ax].astype(np.int32))]).astype(np.uint16).tobytes())
        tables[c + "n"] = ("Int8Array", nn.T.copy().tobytes())
        tables[c + "m"] = ("Uint8Array", np.concatenate([mm, kk, ao[:, 0], ao[:, 1]]).tobytes())
        d = np.diff(np.concatenate([[0], t.reshape(-1)])).astype(np.int32)
        tables[c + "i"] = ("Int32Array", d.tobytes()) if np.abs(d).max() > 32000 else ("Int16Array", d.astype(np.int16).tobytes())
        meta.append(dict(type=typ, nom=nom, groupe=gr, min=[round(float(x), 4) for x in lo], ext=[round(float(x), 4) for x in ext], n=len(q)))
        nt += len(t)
        nv += len(q)
        print("  %-20s %6d sommets %6d triangles" % (nom, len(q), len(t)))
    head = dict(
        morceaux=meta, matieres=[[n, *MATIERES[n]] for n in NOMS],
        parts={c: i for c, i in PID.items()},
        boites={str(p): [b[0], [round(float(x), 2) for x in b[1]], [round(float(x), 2) for x in b[2]]] for p, b in boites.items()},
        u1=dict(centre=[-U1C[0], U1C[1] + 30.31], ext=PLOTS["ext"], um=PLOTS["um"], zpuce=float(SURFACES["silicium"][1].arrays()["v"][0][2])),
        lcd=dict(centre=LCD_C, taille=[LCD_W, LCD_H]),
    )
    emballe.ecrire(chemin, "modele", emballe.paquet(head, tables), "Modèle 3D produit par site/tools/modele.py")
    print("total : %d sommets, %d triangles" % (nv, nt))


construire()
if ARG[0] == "ao":
    occlusion(int(ARG[2]), int(ARG[3]))
elif ARG[0] == "sortie":
    sortie(ARG[2], int(ARG[3]))
