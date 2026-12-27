#!/usr/bin/env python3
"""Recopie dans la page ce qui vient d'autres fichiers : les extraits de src/ et leurs nombres
de lignes (index.html), la taille des paquets de data/ (js/page.js).

    python3 tools/extraits.py            met la page à jour
    python3 tools/extraits.py --verifie  échoue si la page ne correspond plus aux sources

Dans la page, un extrait est décrit par ses attributs :

    <figcaption></figcaption><pre data-src="src/timer.rs" data-extrait="fn signal;;fn detect_fall"></pre>

Un morceau est une fonction (`fn nom`, ou `fn nom@impl X` s'il y en a plusieurs), une plage
(`début >> fin`, deux textes à trouver dans l'ordre) ou une seule ligne. `;;` sépare les morceaux.
"""
import glob
import html
import os
import re
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.dirname(os.path.dirname(ICI))
SITE = os.path.dirname(ICI)
PAGE = os.path.join(SITE, "index.html")
SCRIPT = os.path.join(SITE, "js", "page.js")


def lignes(chemin):
    """Les lignes d'un fichier Rust, sans son module de tests."""
    with open(os.path.join(RACINE, chemin), encoding="utf-8") as f:
        texte = f.read().split("\n#[cfg(test)]\nmod tests")[0]
    return texte.rstrip("\n").split("\n")


def retrait(ligne):
    return len(ligne) - len(ligne.lstrip(" "))


def morceau(src, quoi, chemin):
    """Rend (première ligne, dernière ligne) du morceau, incluses."""
    debut = 0
    if quoi.startswith("fn "):
        nom, _, portee = quoi[3:].partition("@")
        if portee:
            debut = next((i for i, l in enumerate(src) if l.startswith("impl") and portee.removeprefix("impl ") in l), None)
            if debut is None:
                sys.exit(f"{chemin} : portée introuvable, {portee}")
        a = next((i for i in range(debut, len(src)) if re.match(rf"\s*(pub(\(\w+\))? )?fn {nom}\b", src[i])), None)
        if a is None:
            sys.exit(f"{chemin} : fonction introuvable, {nom}")
        b = next(i for i in range(a, len(src)) if src[i].rstrip() == " " * retrait(src[a]) + "}")
    else:
        de, _, fin = (x.strip() for x in quoi.partition(" >> "))
        a = next((i for i, l in enumerate(src) if de in l), None)
        if a is None:
            sys.exit(f"{chemin} : texte introuvable, {de}")
        b = a if not fin else next((i for i in range(a, len(src)) if fin in src[i] and (i > a or fin != "}")), None)
        if b is None:
            sys.exit(f"{chemin} : fin introuvable, {fin}")
        return a, b
    while a and src[a - 1].lstrip().startswith("///"):
        a -= 1
    return a, b


def extrait(chemin, description):
    src = lignes(chemin)
    bouts = [(m, *morceau(src, m, chemin)) for m in description.split(";;")]
    # Une fonction est ramenée à la marge ; les autres morceaux gardent leur retrait relatif.
    libres = [retrait(src[i]) for q, a, b in bouts if not q.startswith("fn ") for i in range(a, b + 1) if src[i].strip()]
    rendu, plages, avant = [], [], None
    for quoi, a, b in bouts:
        marge = retrait(src[a]) if quoi.startswith("fn ") else min(libres)
        if avant is not None:
            if a <= avant:
                sys.exit(f"{chemin} : morceaux dans le désordre, {quoi}")
            if a > avant + 1:
                rendu.append("" if quoi.startswith("fn ") else " " * (retrait(src[a]) - marge) + "// …")
        if plages and a <= plages[-1][1] + 2:
            plages[-1][1] = b
        else:
            plages.append([a, b])
        rendu += [l[marge:] for l in src[a:b + 1]]
        avant = b
    texte = "\n".join(f'<span style="--i:{retrait(l)}">{colore(l) or "<br>"}</span>' for l in rendu)
    ou = ", ".join(f"{a + 1}–{b + 1}" if a != b else f"{a + 1}" for a, b in plages)
    return texte, f"{chemin}, {'lignes' if '–' in ou or ',' in ou else 'ligne'} {ou}"


def colore(ligne):
    code, sep, note = ligne.partition("//")
    return html.escape(code, quote=False) + (f"<i>{html.escape(sep + note, quote=False)}</i>" if sep else "")


def nombre(n):
    return f"{n:,}".replace(",", "\u00a0")


def tailles(script):
    """Remet à jour les tailles de `const TAILLES = { nom: octets, … }`, qui servent à l'avancement."""
    def taille(m):
        return f"{m[1]}: {os.path.getsize(os.path.join(SITE, 'data', m[1] + '.js'))}"
    return re.sub(r"const TAILLES = \{[^}]*\}", lambda m: re.sub(r"(\w+): \d+", taille, m[0]), script)


def main():
    with open(PAGE, encoding="utf-8") as f:
        page = f.read()
    with open(SCRIPT, encoding="utf-8") as f:
        script = f.read()

    def remplace(m):
        texte, titre = extrait(html.unescape(m["src"]), html.unescape(m["quoi"]))
        return f'<figcaption>{titre}</figcaption><pre data-src="{m["src"]}" data-extrait="{m["quoi"]}"><code>{texte}</code></pre>'

    neuve, n = re.subn(
        r'<figcaption>[^<]*</figcaption><pre data-src="(?P<src>[^"]*)" data-extrait="(?P<quoi>[^"]*)">.*?</pre>', remplace, page, flags=re.S)

    def compte(m):
        fichiers = [os.path.relpath(f, RACINE) for g in m["quoi"].split() for f in sorted(glob.glob(os.path.join(RACINE, g)))]
        return m["avant"] + nombre(sum(len(lignes(f)) for f in fichiers if not f.endswith("test_utils.rs"))) + "<"

    neuve, k = re.subn(r'(?P<avant><\w+[^>]* data-lignes="(?P<quoi>[^"]*)">)[^<]*<', compte, neuve)
    neuf = tailles(script)
    if "--verifie" in sys.argv:
        ecarts = [nom for nom, a, b in (("index.html", neuve, page), ("js/page.js", neuf, script)) if a != b]
        if ecarts:
            sys.exit(f"{' et '.join(ecarts)} à remettre à jour : relancer tools/extraits.py")
        print(f"{n} extraits, {k} nombres de lignes et tailles de data/ conformes")
        return
    for chemin, texte in ((PAGE, neuve), (SCRIPT, neuf)):
        with open(chemin, "w", encoding="utf-8") as f:
            f.write(texte)
    print(f"{n} extraits, {k} nombres de lignes")


main()
