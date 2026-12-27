"""Lecture des netlists de msinger/dmg-schematics (CC BY-SA 4.0)."""

import glob
import os
import re


def statements(path):
    """Découpe un fichier .nl en instructions, sans commentaires ni textes."""
    out, cur, quoted = [], [], False
    for line in open(path, encoding="utf-8"):
        for ch in line:
            if quoted:
                quoted = ch != '"'
            elif ch == '"':
                quoted = True
            elif ch == "#":
                break
            elif ch == ";":
                out.append("".join(cur).strip())
                cur = []
            else:
                cur.append(" " if ch == "\n" else ch)
        cur.append(" ")
    return [re.sub(r"\s+", " ", s) for s in out if s.strip()]


NUM = r"-?\d+(?:\.\d+)?"


def coords(s):
    return [float(v) for v in re.findall(NUM, s)]


def parse(root):
    """Rend (cellules, fils). Coordonnées : (vertical, horizontal) comme la source."""
    cells, wires = [], []
    for path in sorted(glob.glob(os.path.join(root, "**", "*.nl"), recursive=True)):
        for s in statements(path):
            if s.startswith("cell "):
                m = re.match(r"cell (\S+?):(\S+)(.*)$", s)
                if not m:
                    continue
                name, typ, rest = m.groups()
                cat = re.search(r"->\s*([\w-]+)", rest)
                body = re.search(r"(?:^|\s)@\s*(%s(?:\s*,\s*%s)*)" % (NUM, NUM), rest)
                pins = {p: coords(c) for p, c in re.findall(r"([\w~{}\[\]]+)@(%s\s*,\s*%s)" % (NUM, NUM), rest)}
                rot = re.search(r"rot(\d+)", rest)
                cells.append(dict(
                    name=name, type=typ, cat=cat.group(1) if cat else "",
                    box=coords(body.group(1)) if body else [], pins=pins,
                    rot=int(rot.group(1)) if rot else 0, flip="flip" in rest, file=os.path.relpath(path, root)))
            elif s.startswith("wire "):
                m = re.match(r"wire (\S+?)(?::(\w+))?(?:\s(.*))?$", s)
                if not m:
                    continue
                name, cls, rest = m.groups()
                rest = rest or ""
                paths = [coords(c) for c in re.findall(r"(?<!\S)@((?:%s|[\s,])+)" % NUM, rest)]
                links = re.sub(r"(?<!\S)@(?:%s|[\s,])+" % NUM, " ", rest)
                src, _, dst = links.partition("->")
                wires.append(dict(name=name, cls=cls or "", src=src.split(), dst=dst.split(),
                                  paths=[p for p in paths if len(p) >= 4], file=os.path.relpath(path, root)))
    return cells, wires
