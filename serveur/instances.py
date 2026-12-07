"""Instances jouables (data/) : ce que chaque salle montre, ce que font ses appareils, les empreintes des réponses.

data/instances.json donne les numéros ; chaque salle a, pour chaque numéro, un dossier data/<salle>/<NNN>/ avec
instance.json et ses fichiers compressés (gzip).
"""

from __future__ import annotations

import gzip
import json
from dataclasses import dataclass, field
from pathlib import Path

from .empreinte import Reponses

FORMAT = 1
SALLES = ("magasin", "contrepoids", "veille")


class StockInvalide(Exception):
    pass


@dataclass
class Fichier:
    chemin: Path    # fichier compressé (gzip)
    nom: str        # nom proposé au téléchargement


@dataclass
class Instance:
    numero: int
    salle: str
    ident: str
    vue: dict
    tables: dict
    reponses: Reponses
    fichiers: dict
    _references: set | None = field(default=None, repr=False)

    def existe(self, ref: str) -> bool:
        """Salle 2 : la référence figure-t-elle dans l'inventaire ? (6 chiffres sans zéro de tête)"""
        if len(ref) != 6 or not ref.isdigit() or ref[0] == "0":
            return False
        if self._references is None:
            refs = set()
            with gzip.open(self.fichiers["inventaire"].chemin, "rt", encoding="ascii") as f:
                for ligne in f:
                    refs.update(int(x) for x in ligne.split() if len(x) == 6 and x.isdigit())
            self._references = refs
        return int(ref) in self._references


def charger(data: Path) -> dict:
    """→ { salle : { numéro : Instance } } ; lève StockInvalide si une instance manque ou ne se lit pas."""
    liste = data / "instances.json"
    if not liste.is_file():
        raise StockInvalide("data/instances.json absent")
    numeros = json.loads(liste.read_text(encoding="utf-8"))["instances"]
    if not numeros:
        raise StockInvalide("aucune instance")
    res = {s: {} for s in SALLES}
    for salle in SALLES:
        for n in numeros:
            dossier = data / salle / f"{n:03d}"
            try:
                d = json.loads((dossier / "instance.json").read_text(encoding="utf-8"))
            except (OSError, ValueError) as e:
                raise StockInvalide(f"{salle}, instance {n} : {e}") from None
            if d.get("format") != FORMAT or d.get("salle") != salle or d.get("numero") != n:
                raise StockInvalide(f"{salle}, instance {n} : fichier d'une autre version")
            fichiers = {}
            for nom, f in d["fichiers"].items():
                chemin = dossier / f["chemin"]
                if not chemin.is_file():
                    raise StockInvalide(f"{salle}, instance {n} : {f['chemin']} absent")
                fichiers[nom] = Fichier(chemin, f["nom"])
            res[salle][n] = Instance(numero=n, salle=salle, ident=d["id"], vue=d["vue"], tables=d["tables"],
                                     reponses=Reponses(d["reponses"]), fichiers=fichiers)
    return res
