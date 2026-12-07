"""Réponses attendues : le serveur ne garde que des empreintes salées (scrypt), jamais une réponse en clair.

Une réponse est d'abord mise sous une forme normale (voir les salles), puis dérivée avec le sel de l'instance. La
dérivation sert à trois choses :
- reconnaître la bonne réponse (empreinte « bonne ») ;
- étiqueter une mauvaise réponse pour le journal (empreintes « etiquettes » : numéros, sans nom) ;
- ouvrir le coffre de l'instance, qui ne se déchiffre qu'avec la bonne réponse (ce que la salle montre ensuite).
"""

from __future__ import annotations

import base64
import hashlib
import json

MEMOIRE_MAX = 256 * 1024 * 1024


def deriver(texte: str, sel: bytes, n: int) -> bytes:
    return hashlib.scrypt(texte.encode("utf-8"), salt=sel, n=n, r=8, p=1, maxmem=MEMOIRE_MAX, dklen=32)


def empreinte(cle: bytes) -> str:
    return hashlib.sha256(b"empreinte:" + cle).hexdigest()


def _flot(cle: bytes, taille: int) -> bytes:
    return hashlib.shake_256(b"coffre:" + cle).digest(taille)


def fermer(contenu: dict, cle: bytes) -> str:
    """Chiffre le contenu (JSON) avec la clé dérivée de la bonne réponse ; texte en base 64."""
    clair = json.dumps(contenu, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return base64.b64encode(bytes(a ^ b for a, b in zip(clair, _flot(cle, len(clair))))).decode("ascii")


def ouvrir(coffre: str, cle: bytes) -> dict:
    brut = base64.b64decode(coffre)
    return json.loads(bytes(a ^ b for a, b in zip(brut, _flot(cle, len(brut)))).decode("utf-8"))


class Reponses:
    """Les empreintes d'une instance : sel, coût, bonne réponse, étiquettes des mauvaises, coffre."""

    def __init__(self, d: dict):
        self.sel = bytes.fromhex(d["sel"])
        self.n = int(d["n"])
        self.bonne = d["bonne"]
        self.etiquettes = d.get("etiquettes", {})
        self.coffre = d.get("coffre")

    def lire(self, texte: str):
        """→ (juste, étiquettes, contenu du coffre ou None)."""
        cle = deriver(texte, self.sel, self.n)
        e = empreinte(cle)
        if e == self.bonne:
            return True, [], (ouvrir(self.coffre, cle) if self.coffre else None)
        return False, list(self.etiquettes.get(e, [])), None

    def etiqueter(self, texte: str) -> list:
        """Étiquettes d'une réponse refusée au format (pour le journal)."""
        return list(self.etiquettes.get(empreinte(deriver(texte, self.sel, self.n)), []))
