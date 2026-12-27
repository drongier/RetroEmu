"""Cuivre de la carte mère DMG-CPU-06, net par net.

    python3 -I carte.py <DMG-CPU-06.svg> <data/carte.js>

Source : Gekkio/gb-schematics (CC BY 4.0). Le SVG décrit les deux faces du
cuivre, relevées sur un scan à 600 points par pouce. On aplatit les courbes en
lignes brisées et on sépare les faces.
"""

import math
import os
import re
import sys
from xml.dom import minidom

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import emballe  # noqa: E402

Q = 8  # 1/8 de pixel du scan, soit 5 µm
TOL = 0.35  # flèche admise, en pixels du scan
DY = 4.5  # décalage vertical entre les deux faces du dessin
CAT = {"Supply": "alim", "External system bus": "bus", "Video RAM bus": "vram", "To LCD": "lcd", "Link port": "serie",
       "Joypad": "manette", "Audio": "audio", "Analog": "audio", "Unused": "libre", "Digital": "divers"}


def arc(x1, y1, rx, ry, phi, fa, fs, x2, y2):
    """Arc elliptique SVG -> points (norme SVG, annexe B.2.4)."""
    if rx == 0 or ry == 0 or (x1 == x2 and y1 == y2):
        return [(x2, y2)]
    rx, ry, p = abs(rx), abs(ry), math.radians(phi)
    c, s = math.cos(p), math.sin(p)
    dx, dy = (x1 - x2) / 2, (y1 - y2) / 2
    a, b = c * dx + s * dy, -s * dx + c * dy
    lam = a * a / rx / rx + b * b / ry / ry
    if lam > 1:
        rx, ry = rx * math.sqrt(lam), ry * math.sqrt(lam)
    num = rx * rx * ry * ry - rx * rx * b * b - ry * ry * a * a
    k = math.sqrt(max(0, num / (rx * rx * b * b + ry * ry * a * a))) * (-1 if fa == fs else 1)
    cx_, cy_ = k * rx * b / ry, -k * ry * a / rx
    cx, cy = c * cx_ - s * cy_ + (x1 + x2) / 2, s * cx_ + c * cy_ + (y1 + y2) / 2
    t1 = math.atan2((b - cy_) / ry, (a - cx_) / rx)
    dt = math.atan2((-b - cy_) / ry, (-a - cx_) / rx) - t1
    if fs and dt < 0:
        dt += 2 * math.pi
    if not fs and dt > 0:
        dt -= 2 * math.pi
    n = max(2, int(math.ceil(abs(dt) / (2 * math.acos(max(0.2, 1 - TOL / max(rx, ry)))))))
    out = []
    for i in range(1, n + 1):
        t = t1 + dt * i / n
        x, y = rx * math.cos(t), ry * math.sin(t)
        out.append((c * x - s * y + cx, s * x + c * y + cy))
    return out


def cubique(p0, p1, p2, p3):
    d = math.dist(p0, p1) + math.dist(p1, p2) + math.dist(p2, p3)
    n = max(2, min(24, int(math.sqrt(d / TOL / 3)) + 1))
    out = []
    for i in range(1, n + 1):
        t = i / n
        u = 1 - t
        out.append(tuple(u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * e for a, b, c, e in zip(p0, p1, p2, p3)))
    return out


ARCS = []  # (centre x, centre y, rayon, angle) des arcs du tracé en cours


def note_arc(x1, y1, p, x2, y2):
    """Garde le centre des arcs de cercle : ils trahissent pastilles et vias."""
    r, d = p[0], math.dist((x1, y1), (x2, y2))
    if abs(p[0] - p[1]) > 0.01 or d < 1e-6:
        return
    r = max(r, d / 2)
    h = math.sqrt(max(0, r * r - d * d / 4)) * (1 if p[3] != p[4] else -1)
    cx, cy = (x1 + x2) / 2 - h * (y2 - y1) / d, (y1 + y2) / 2 + h * (x2 - x1) / d
    a = 2 * math.asin(min(1, d / 2 / r))
    ARCS.append((cx, cy, r, 2 * math.pi - a if p[3] else a))


def chemins(d):
    """Données `d` d'un tracé SVG -> liste de polygones en coordonnées absolues."""
    tok = re.findall(r"[MmLlHhVvCcSsAaZz]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?", d)
    i, cmd, x, y, sx, sy = 0, None, 0.0, 0.0, 0.0, 0.0
    out, cur = [], []

    def num():
        nonlocal i
        i += 1
        return float(tok[i - 1])

    while i < len(tok):
        if tok[i].isalpha():
            cmd = tok[i]
            i += 1
        r = cmd.islower()
        C = cmd.upper()
        if C == "Z":
            if len(cur) > 2:
                out.append(cur)
            cur, x, y = [], sx, sy
            continue
        if C == "M":
            nx, ny = num(), num()
            x, y = (x + nx, y + ny) if r else (nx, ny)
            if len(cur) > 2:
                out.append(cur)
            cur, sx, sy = [(x, y)], x, y
            cmd = "l" if r else "L"
            continue
        if not cur:
            cur = [(x, y)]
        if C == "L":
            nx, ny = num(), num()
            x, y = (x + nx, y + ny) if r else (nx, ny)
            cur.append((x, y))
        elif C == "H":
            nx = num()
            x = x + nx if r else nx
            cur.append((x, y))
        elif C == "V":
            ny = num()
            y = y + ny if r else ny
            cur.append((x, y))
        elif C == "C":
            p = [num() for _ in range(6)]
            if r:
                p = [v + (x if k % 2 == 0 else y) for k, v in enumerate(p)]
            cur += cubique((x, y), (p[0], p[1]), (p[2], p[3]), (p[4], p[5]))
            x, y = p[4], p[5]
        elif C == "A":
            p = [num() for _ in range(7)]
            nx, ny = (x + p[5], y + p[6]) if r else (p[5], p[6])
            cur += arc(x, y, p[0], p[1], p[2], p[3], p[4], nx, ny)
            note_arc(x, y, p, nx, ny)
            x, y = nx, ny
        else:
            raise ValueError(cmd)
    if len(cur) > 2:
        out.append(cur)
    return out


def simplifie(p, tol):
    """Douglas-Peucker sur un polygone fermé."""
    if len(p) < 5:
        return p

    def dp(a, b):
        if b <= a + 1:
            return []
        (x1, y1), (x2, y2) = p[a], p[b]
        L = math.hypot(x2 - x1, y2 - y1)
        m, im = 0, 0
        for i in range(a + 1, b):
            x, y = p[i]
            d = abs((x2 - x1) * (y1 - y) - (x1 - x) * (y2 - y1)) / L if L > 1e-9 else math.hypot(x - x1, y - y1)
            if d > m:
                m, im = d, i
        return dp(a, im) + [im] + dp(im, b) if m > tol else []

    h = max(range(len(p)), key=lambda i: math.dist(p[0], p[i]))
    p.append(p[0])
    idx = [0] + dp(0, h) + [h] + dp(h, len(p) - 1)
    return [p[i] for i in idx]


def main():
    doc = minidom.parse(sys.argv[1]).documentElement
    nets, cats = {}, []

    def walk(e, dx, dy, cat):
        for c in e.childNodes:
            if c.nodeType != 1:
                continue
            lab = c.getAttribute("inkscape:label")
            m = re.match(r"translate\(([-\d.]+)(?:[ ,]([-\d.]+))?\)", c.getAttribute("transform"))
            ox, oy = (dx + float(m.group(1)), dy + float(m.group(2) or 0)) if m else (dx, dy)
            if c.tagName == "g":
                walk(c, ox, oy, CAT.get(lab, cat))
            elif c.tagName == "path":
                n = nets.setdefault(lab, (cat, [], {}))
                ARCS.clear()
                n[1].extend([[(x + ox, y + oy) for x, y in p] for p in chemins(c.getAttribute("d"))])
                for x, y, r, a in ARCS:
                    x, y = x + ox, y + oy
                    f = x >= 1950
                    # Le verso est dessiné par transparence, 4,5 pixels plus haut.
                    x, y = (x - 1950, y + DY) if f else (x, y)
                    c_ = n[2].setdefault((f, round(x / 4), round(y / 4), round(r)), [0, x, y, r])
                    c_[0] += a

    walk(doc, 0, 0, "divers")
    noms, ncat, pnet, pface, plen, dx, dy = [], [], [], [], [], [], []
    bornes = {}
    pastilles = []
    for nom, (cat, polys, cercles) in nets.items():
        if not polys:
            continue
        i = len(noms)
        noms.append(nom)
        if cat not in cats:
            cats.append(cat)
        ncat.append(cats.index(cat))
        for a, x, y, r in cercles.values():
            if a > 1.05 * math.pi and 12 < r < 26 and not any(math.dist((x, y), q[:2]) < 6 for q in pastilles):
                pastilles.append((x, y, r, i))
        for p in polys:
            f = 0 if sum(q[0] for q in p) / len(p) < 1950 else 1
            p = simplifie(p, 0.3)
            if len(p) < 3:
                continue
            pnet.append(i), pface.append(f), plen.append(len(p))
            px = py = 0
            for x, y in p:
                x, y = x - 1950 * f, y + DY * f
                b = bornes.setdefault(f, [9e9, 9e9, -9e9, -9e9])
                b[0], b[1], b[2], b[3] = min(b[0], x), min(b[1], y), max(b[2], x), max(b[3], y)
                a, c = round(x * Q), round(y * Q)
                dx.append(a - px), dy.append(c - py)
                px, py = a, c
    print("bornes", bornes)
    brut = emballe.paquet(dict(q=Q, ppmm=600 / 25.4, noms=noms, cats=cats, source="Gekkio/gb-schematics, DMG-CPU-06, CC BY 4.0"), {
        "ncat": ("Uint8Array", ncat), "pnet": ("Uint8Array", pnet), "pface": ("Uint8Array", pface), "plen": ("Uint16Array", plen),
        "dx": ("Int16Array", dx), "dy": ("Int16Array", dy),
        "vx": ("Int16Array", [round(p[0] * Q) for p in pastilles]), "vy": ("Int16Array", [round(p[1] * Q) for p in pastilles]),
        "vr": ("Uint8Array", [round(p[2] * 4) for p in pastilles]), "vn": ("Uint8Array", [p[3] for p in pastilles])})
    emballe.ecrire(sys.argv[2], "carte", brut, "Cuivre de la carte DMG-CPU-06. Source : github.com/Gekkio/gb-schematics, licence CC BY 4.0. "
                                              "Conversion : site/tools/carte.py")
    print(len(noms), "nets,", len(pnet), "polygones,", len(dx), "points,", len(pastilles), "pastilles")
    print(noms)


main()
