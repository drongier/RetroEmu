"""Emballage des données du site.

Un paquet = en-tête JSON + tableaux typés, compressé (gzip) puis codé en
base64 dans un fichier .js. Le site reste ainsi lisible par double-clic, sans
serveur : un script classique se charge depuis file://, pas un fetch().

Un fichier brut s'emballe tel quel, sans en-tête :

    python3 emballe.py <nom> <fichier> <sortie.js> [note]
"""

import base64
import gzip
import json
import struct
import sys

import array

CODES = {"Int8Array": "b", "Uint8Array": "B", "Int16Array": "h", "Uint16Array": "H",
         "Int32Array": "i", "Uint32Array": "I", "Float32Array": "f"}


def paquet(entete, tableaux):
    """tableaux : {nom: (type JS, séquence ou bytes)}."""
    corps, tables = b"", {}
    for nom, (typ, val) in tableaux.items():
        data = val if isinstance(val, (bytes, bytearray)) else array.array(CODES[typ], val).tobytes()
        size = struct.calcsize(CODES[typ])
        corps += b"\0" * (-len(corps) % 4)
        tables[nom] = [typ, len(corps), len(data) // size]
        corps += data
    head = json.dumps({**entete, "$": tables}, ensure_ascii=False, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    return struct.pack("<I", len(head)) + head + corps


def ecrire(chemin, nom, brut, note=""):
    z = gzip.compress(brut, 9, mtime=0)
    with open(chemin, "w", encoding="utf-8") as f:
        if note:
            f.write("/* %s */\n" % note)
        f.write("(window.RETRO=window.RETRO||{}).%s=\"%s\";\n" % (nom, base64.b64encode(z).decode()))
    print("%-28s brut %7d  gzip %7d  fichier %7d" % (chemin.split("/")[-1], len(brut), len(z), len(z) * 4 // 3))


if __name__ == "__main__":
    nom, source, sortie = sys.argv[1:4]
    with open(source, "rb") as f:
        ecrire(sortie, nom, f.read(), " ".join(sys.argv[4:]))
