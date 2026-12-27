"""Petit assembleur SM83, juste ce qu'il faut pour la cartouche de mesure.

    python3 asm.py mire.asm <dossier des données> <sortie.gb>

Syntaxe : celle des outils habituels (étiquettes, étiquettes locales `.x`,
EQU, SECTION, db/dw/ds, INCBIN). Deux passes : adresses, puis octets.
"""

import os
import re
import sys

R8 = {"b": 0, "c": 1, "d": 2, "e": 3, "h": 4, "l": 5, "[hl]": 6, "a": 7}
R16 = {"bc": 0, "de": 1, "hl": 2, "sp": 3}
PILE = {"bc": 0, "de": 1, "hl": 2, "af": 3}
CC = {"nz": 0, "z": 1, "nc": 2, "c": 3}
ALU = {"add": 0, "adc": 1, "sub": 2, "sbc": 3, "and": 4, "xor": 5, "or": 6, "cp": 7}
CB = {"rlc": 0, "rrc": 1, "rl": 2, "rr": 3, "sla": 4, "sra": 5, "swap": 6, "srl": 7}
SEUL = {"nop": 0x00, "halt": 0x76, "di": 0xF3, "ei": 0xFB, "reti": 0xD9, "rlca": 0x07, "rrca": 0x0F, "rla": 0x17, "rra": 0x1F,
        "daa": 0x27, "cpl": 0x2F, "scf": 0x37, "ccf": 0x3F}


class Asm:
    def __init__(self, donnees):
        self.donnees, self.sym, self.carte = donnees, {}, {}

    def val(self, e, ici, globale):
        e = re.sub(r"(?<![\w.])\.(\w+)", lambda m: globale + "." + m.group(1), e.strip())
        e = re.sub(r"\$([0-9A-Fa-f]+)", r"0x\1", e).replace("%", "0b") if "%" in e and not re.search(r"\w\s*%", e) else re.sub(r"\$([0-9A-Fa-f]+)", r"0x\1", e)
        env = {"HIGH": lambda v: v >> 8 & 255, "LOW": lambda v: v & 255, "BANK": lambda v: v >> 16}

        def rem(m):
            n = m.group(0)
            if n in ("HIGH", "LOW", "BANK") or re.match(r"0[xb]", n) or n[0].isdigit():
                return n
            if n in self.sym:
                return str(self.sym[n])
            if self.passe == 1:
                return "0"
            raise ValueError("symbole inconnu : " + n)

        e = re.sub(r"[A-Za-z_0-9][\w.]*", rem, e.replace("@", str(ici)))
        return int(eval(e, {"__builtins__": {}}, env))

    def code(self, op, a, ici, gl):
        v = lambda e: self.val(e, ici, gl)
        n8 = lambda e: [v(e) & 255]
        n16 = lambda e: [v(e) & 255, v(e) >> 8 & 255]
        mem = lambda s: s.startswith("[") and s.endswith("]")
        rel = lambda e: self.saut(v(e) - ici - 2)
        if op in SEUL:
            return [SEUL[op]]
        if op == "stop":
            return [0x10, 0]
        if op == "ret":
            return [0xC0 | CC[a[0]] << 3] if a else [0xC9]
        if op in ("jp", "call", "jr"):
            if op == "jp" and a[0] == "hl":
                return [0xE9]
            cc = CC[a[0]] if len(a) == 2 else None
            if op == "jr":
                return [0x18 if cc is None else 0x20 | cc << 3] + rel(a[-1])
            return [{"jp": (0xC3, 0xC2), "call": (0xCD, 0xC4)}[op][cc is not None] | (cc or 0) << 3] + n16(a[-1])
        if op == "rst":
            return [0xC7 | v(a[0])]
        if op in ("push", "pop"):
            return [(0xC5 if op == "push" else 0xC1) | PILE[a[0]] << 4]
        if op in ("inc", "dec"):
            if a[0] in R16:
                return [(0x03 if op == "inc" else 0x0B) | R16[a[0]] << 4]
            return [(0x04 if op == "inc" else 0x05) | R8[a[0]] << 3]
        if op == "add" and a[0] == "hl":
            return [0x09 | R16[a[1]] << 4]
        if op in ALU:
            s = a[-1]
            return [0x80 | ALU[op] << 3 | R8[s]] if s in R8 else [0xC6 | ALU[op] << 3] + n8(s)
        if op in CB:
            return [0xCB, CB[op] << 3 | R8[a[0]]]
        if op in ("bit", "res", "set"):
            return [0xCB, {"bit": 0x40, "res": 0x80, "set": 0xC0}[op] | v(a[0]) << 3 | R8[a[1]]]
        if op == "ldh":
            if a[0] == "[c]":
                return [0xE2]
            if a[1] == "[c]":
                return [0xF2]
            return [0xE0] + n8(a[0][1:-1]) if mem(a[0]) else [0xF0] + n8(a[1][1:-1])
        if op == "ld":
            d, s = a
            if d in R8 and s in R8:
                return [0x40 | R8[d] << 3 | R8[s]]
            ind = {"[bc]": 0x02, "[de]": 0x12, "[hl+]": 0x22, "[hl-]": 0x32}
            if d in ind and s == "a":
                return [ind[d]]
            if s in ind and d == "a":
                return [ind[s] | 8]
            if d == "sp" and s == "hl":
                return [0xF9]
            if d in R16:
                return [0x01 | R16[d] << 4] + n16(s)
            if d in R8:
                return [0xFA] + n16(s[1:-1]) if mem(s) and d == "a" else [0x06 | R8[d] << 3] + n8(s)
            if mem(d) and s == "a":
                return [0xEA] + n16(d[1:-1])
        raise ValueError("instruction inconnue : %s %s" % (op, ", ".join(a)))

    def saut(self, d):
        if self.passe == 2 and not -128 <= d <= 127:
            raise ValueError("saut relatif trop long : %d" % d)
        return [d & 255]

    def lignes(self, chemin):
        for i, brut in enumerate(open(chemin, encoding="utf-8"), 1):
            m = re.match(r'\s*INCLUDE\s+"([^"]+)"', brut)
            if m:
                p = os.path.join(self.donnees, m.group(1))
                yield from self.lignes(p)
            else:
                yield chemin, i, brut.rstrip("\n")

    def donnee(self, args, mot, ici, gl):
        out = []
        for a in re.findall(r'"[^"]*"|[^,]+', args):
            a = a.strip()
            if a.startswith('"'):
                out += [self.carte.get(c, 0) for c in a[1:-1]]
            elif a:
                v = self.val(a, ici, gl)
                out += [v & 255, v >> 8 & 255] if mot else [v & 255]
        return out

    def assemble(self, chemin, taille):
        for self.passe in (1, 2):
            rom, ici, banque, gl, ram = bytearray(taille), 0, 0, "", False
            for f, i, brut in self.lignes(chemin):
                s = re.sub(r";(?=(?:[^\"]*\"[^\"]*\")*[^\"]*$).*", "", brut).rstrip()
                if not s.strip():
                    continue
                try:
                    m = re.match(r"\s*SECTION\s+\"[^\"]*\"\s*,\s*(ROM0|ROMX|WRAM0|HRAM)\[([^\]]+)\](?:\s*,\s*BANK\[(\d+)\])?", s)
                    if m:
                        ram, ici, banque = not m.group(1).startswith("ROM"), self.val(m.group(2), 0, ""), int(m.group(3) or 0)
                        continue
                    m = re.match(r"\s*DEF\s+(\w+)\s+EQU\s+(.+)", s)
                    if m:
                        self.sym[m.group(1)] = self.val(m.group(2), ici, gl)
                        continue
                    m = re.match(r'\s*CHARMAP\s+"(.)"\s*,\s*(.+)', s)
                    if m:
                        self.carte[m.group(1)] = self.val(m.group(2), 0, "")
                        continue
                    if re.match(r"\s*NEWCHARMAP", s):
                        continue
                    m = re.match(r"(\.?\w+)\s*:{1,2}\s*(.*)$", s)
                    if m:
                        n = m.group(1)
                        gl = gl if n.startswith(".") else n
                        self.sym[gl + n if n.startswith(".") else n] = ici
                        s = m.group(2)
                        if not s.strip():
                            continue
                    p = s.strip().split(None, 1)
                    op, args = p[0].lower(), (p[1] if len(p) > 1 else "")
                    if op in ("db", "dw"):
                        b = self.donnee(args, op == "dw", ici, gl)
                    elif op == "ds":
                        a = args.split(",")
                        b = [self.val(a[1], ici, gl) & 255 if len(a) > 1 else 0] * self.val(a[0], ici, gl)
                    elif op == "incbin":
                        b = open(os.path.join(self.donnees, args.strip().strip('"')), "rb").read()
                    else:
                        b = self.code(op, [x.strip().replace(" ", "").replace("[hli]", "[hl+]").replace("[hld]", "[hl-]") if x.strip().startswith("[") else x.strip() for x in args.split(",")] if args else [], ici, gl)
                    if not ram:
                        o = ici if banque == 0 else banque * 0x4000 + ici - 0x4000
                        if self.passe == 2:
                            rom[o:o + len(b)] = bytes(b)
                    ici += len(b)
                    if not ram and ici > (0x4000 if banque == 0 else 0x8000):
                        raise ValueError("banque %d pleine" % banque)
                except (ValueError, KeyError, SyntaxError) as e:
                    sys.exit("%s:%d : %s\n    %s" % (os.path.basename(f), i, e, brut.strip()))
        return rom


def entete(rom, titre, genre, ram):
    """En-tête de cartouche : titre, type, tailles, sommes de contrôle.

    La zone du logo (0104h-0133h) reste vide : l'émulateur démarre après la
    ROM de démarrage et ne la vérifie pas. Une vraie console la refuserait.
    """
    rom[0x134:0x144] = titre.encode().ljust(16, b"\0")
    rom[0x147], rom[0x148], rom[0x149], rom[0x14A] = genre, (len(rom) >> 15).bit_length() - 1, ram, 1
    x = 0
    for b in rom[0x134:0x14D]:
        x = (x - b - 1) & 255
    rom[0x14D] = x
    t = (sum(rom) - rom[0x14E] - rom[0x14F]) & 0xFFFF
    rom[0x14E], rom[0x14F] = t >> 8, t & 255


if __name__ == "__main__":
    src, donnees, sortie = sys.argv[1:4]
    a = Asm(donnees)
    rom = a.assemble(src, 0x10000)
    entete(rom, "MIRE 01", 0x03, 0x02)
    open(sortie, "wb").write(rom)
    print("%s : %d octets, %d étiquettes" % (os.path.basename(sortie), len(rom), len(a.sym)))
