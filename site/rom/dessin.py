"""Dessine les écrans de la mire et produit tuiles, plans et tables (2 bits par pixel).

    python3 dessin.py <dossier de sortie>
"""

import math
import os
import sys

OUT = sys.argv[1]
L, H = 160, 120  # zone de fond ; les 24 lignes du bas sont à la fenêtre

GLYPHES = {
    "A": "01110 10001 10001 11111 10001 10001 10001", "B": "11110 10001 10001 11110 10001 10001 11110",
    "C": "01110 10001 10000 10000 10000 10001 01110", "D": "11110 10001 10001 10001 10001 10001 11110",
    "E": "11111 10000 10000 11110 10000 10000 11111", "F": "11111 10000 10000 11110 10000 10000 10000",
    "G": "01110 10001 10000 10111 10001 10001 01110", "H": "10001 10001 10001 11111 10001 10001 10001",
    "I": "01110 00100 00100 00100 00100 00100 01110", "J": "00111 00010 00010 00010 00010 10010 01100",
    "L": "10000 10000 10000 10000 10000 10000 11111", "M": "10001 11011 10101 10101 10001 10001 10001",
    "N": "10001 11001 10101 10011 10001 10001 10001", "O": "01110 10001 10001 10001 10001 10001 01110",
    "P": "11110 10001 10001 11110 10000 10000 10000", "R": "11110 10001 10001 11110 10100 10010 10001",
    "S": "01111 10000 10000 01110 00001 00001 11110", "T": "11111 00100 00100 00100 00100 00100 00100",
    "U": "10001 10001 10001 10001 10001 10001 01110", "V": "10001 10001 10001 10001 10001 01010 00100",
    "0": "01110 10001 10011 10101 11001 10001 01110", "1": "00100 01100 00100 00100 00100 00100 01110",
    "2": "01110 10001 00001 00110 01000 10000 11111", "3": "01110 10001 00001 00110 00001 10001 01110",
    "4": "00010 00110 01010 10010 11111 00010 00010", "5": "11111 10000 11110 00001 00001 10001 01110",
    "6": "01110 10000 10000 11110 10001 10001 01110", "7": "11111 00001 00010 00100 01000 01000 01000",
    "8": "01110 10001 10001 01110 10001 10001 01110", "9": "01110 10001 10001 01111 00001 00001 01110",
    " ": "00000 00000 00000 00000 00000 00000 00000", ":": "00000 00100 00000 00000 00000 00100 00000",
    "-": "00000 00000 00000 11111 00000 00000 00000", "/": "00001 00010 00010 00100 01000 01000 10000",
    "<": "00000 00010 00110 01110 00110 00010 00000", ">": "00000 01000 01100 01110 01100 01000 00000",
    "^": "00000 00000 00100 01110 11111 00000 00000", "v": "00000 00000 11111 01110 00100 00000 00000",
}


def glyphe(im, ch, x, y, encre):
    for j, row in enumerate(GLYPHES[ch].split()):
        for i, b in enumerate(row):
            if b == "1":
                im[y + j][x + i] = encre


def texte(im, s, x, y, encre):
    for ch in s:
        glyphe(im, ch, x + 1, y, encre)
        x += 8


def rect(im, x0, y0, x1, y1, f):
    for y in range(y0, y1):
        for x in range(x0, x1):
            im[y][x] = f(x, y) if callable(f) else f


BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]


def trame(v):
    """Teinte fractionnaire (0 à 3) rendue par trame ordonnée."""
    return lambda x, y: min(3, int(v + (BAYER[y % 4][x % 4] + 0.5) / 16))


def grille():
    return [[1 if x % 8 == 0 or y % 8 == 0 else 0 for x in range(L)] for y in range(H)]


def creneaux(im):
    for y in range(H):
        for x in range(L):
            if x < 8 or x >= L - 8 or y < 8 or y >= H - 8:
                im[y][x] = 3 if (x // 8 + y // 8) % 2 == 0 else 0


def cercle(im, cx, cy, r, ep, encre):
    for y in range(H):
        for x in range(L):
            d = math.hypot(x + 0.5 - cx, y + 0.5 - cy)
            if abs(d - r) < ep / 2:
                im[y][x] = encre


def mire():
    im = grille()
    creneaux(im)
    cx, cy, R = 80, 60, 47.5
    fond = [ligne[:] for ligne in im]
    rect(im, 32, 12, 128, 108, 0)
    rect(im, 32, 18, 128, 36, 3)
    texte(im, "RETROEMU", 48, 26, 0)
    for i in range(4):
        rect(im, 32 + i * 24, 36, 56 + i * 24, 48, i)
    for i, p in enumerate((1, 2, 3, 4)):
        rect(im, 32 + i * 24, 48, 56 + i * 24, 72, lambda x, y, p=p, x0=32 + i * 24: 3 if ((x - x0) // p) % 2 == 0 else 0)
    rect(im, 72, 52, 88, 68, 0)
    rect(im, 72, 59, 88, 61, 3)
    rect(im, 79, 52, 81, 68, 3)
    for i in range(12):
        rect(im, 32 + i * 8, 72, 40 + i * 8, 88, trame(i * 3 / 11))
    rect(im, 32, 88, 128, 108, 3)
    texte(im, "MIRE 01", 52, 92, 0)
    for y in range(H):
        for x in range(L):
            if math.hypot(x + 0.5 - cx, y + 0.5 - cy) > R:
                im[y][x] = fond[y][x]
    cercle(im, cx, cy, R, 2.2, 3)
    for a, b in ((20, 24), (140, 24), (20, 96), (140, 96)):
        cercle(im, a, b, 8, 1.3, 3)
        for d in range(-10, 11):
            im[b][a + d] = im[b + d][a] = 3
    return im


def objets():
    im = grille()
    creneaux(im)
    for x in range(8, L - 8):
        im[64][x] = 2
        if x % 8 == 0:
            for d in (-2, -1, 1, 2):
                im[64 + d][x] = 2
    for y in range(8, H - 8):
        im[y][80] = 2
        if y % 8 == 0:
            for d in (-2, -1, 1, 2):
                im[y][80 + d] = 2
    rect(im, 8, 8, 152, 24, 3)
    texte(im, "40 OBJ 10/LIGNE", 20, 12, 0)
    return im


def tuile(im, tx, ty):
    out = bytearray()
    for y in range(8):
        a = b = 0
        for x in range(8):
            v = im[ty * 8 + y][tx * 8 + x]
            a |= (v & 1) << (7 - x)
            b |= (v >> 1) << (7 - x)
        out += bytes([a, b])
    return bytes(out)


def ecrit(nom, data):
    with open(os.path.join(OUT, nom), "wb") as f:
        f.write(bytes(data))


def main():
    tuiles, index = [], {}

    def ajoute(t):
        if t not in index:
            index[t] = len(tuiles)
            tuiles.append(t)
        return index[t]

    # Police du bandeau : claire sur fond noir, puis inversée pour les touches appuyées.
    police = " 0123456789ABCDEFGIMNOPRSTUV:<>^v-/L"
    asm = []
    for inv in (0, 1):
        asm.append("DEF T_%s EQU %d" % ("INVERSE" if inv else "NORMAL", len(tuiles)))
        for ch in police:
            im = [[0 if inv else 3] * 8 for _ in range(8)]
            glyphe(im, ch, 1, 1, 3 if inv else 0)
            tuiles.append(tuile(im, 0, 0))
    asm += ['CHARMAP "%s", %d' % (ch, i) for i, ch in enumerate(police)]
    for nom, im in (("mire", mire()), ("objets", objets())):
        ecrit(nom + ".plan", [ajoute(tuile(im, tx, ty)) for ty in range(H // 8) for tx in range(L // 8)])
    assert len(tuiles) <= 256, len(tuiles)
    ecrit("fond.2bpp", b"".join(tuiles).ljust(4096, b"\0"))

    def motif(f):
        return tuile([[f(x - 3.5, y - 3.5) for x in range(8)] for y in range(8)], 0, 0)

    d = math.hypot
    ecrit("objets.2bpp", b"".join([
        motif(lambda x, y: 3 if d(x, y) < 2.6 else 0), motif(lambda x, y: 3 if d(x, y) < 1.6 else 0),
        motif(lambda x, y: 3 if (abs(x) < 1 or abs(y) < 1) and d(x, y) > 1.2 else 0),
        motif(lambda x, y: 3 if 2.3 < d(x, y) < 3.6 else 1 if d(x, y) < 2.4 else 0)]))

    # Aiguille : 7 points par angle, 256 angles, en coordonnées OAM (y, x).
    t = bytearray()
    for a in range(256):
        w = a / 256 * 2 * math.pi - math.pi / 2
        for i in range(7):
            r = 7 + i * 6.6
            t += bytes([round(60 + r * math.sin(w)) + 12, round(80 + r * math.cos(w)) + 4])
        t += b"\0\0"
    ecrit("aiguille.bin", t)
    ecrit("sinx.bin", [round(80 + 64 * math.sin(a / 128 * math.pi)) + 4 for a in range(256)])
    ecrit("siny.bin", [round(67 + 38 * math.sin(a / 128 * math.pi)) + 12 for a in range(256)])
    # Onde : décalage horizontal signé, ligne par ligne.
    ecrit("onde.bin", [round(6 * math.sin(a / 32 * math.pi)) & 255 for a in range(256)])
    with open(os.path.join(OUT, "police.inc"), "w", encoding="utf-8") as f:
        f.write("\n".join(asm) + "\n")
    print("tuiles de fond : %d sur 256" % len(tuiles))


main()
