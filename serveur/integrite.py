"""Contrôle des fichiers au démarrage : chacun des fichiers listés dans serveur/empreintes.json est présent, avec
son empreinte (SHA-256). Les fins de ligne des fichiers texte ne comptent pas (Git peut les changer sous Windows)."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

BINAIRES = {".gz", ".jpg", ".png"}
LISTE = ("serveur", "empreintes.json")


def empreinte(p: Path) -> str:
    octets = p.read_bytes()
    if p.suffix.lower() not in BINAIRES:
        octets = octets.replace(b"\r\n", b"\n")
    return hashlib.sha256(octets).hexdigest()


def verifier(racine: Path) -> list:
    """→ liste des problèmes (vide : tout est là)."""
    liste = racine.joinpath(*LISTE)
    if not liste.is_file():
        return ["absent : serveur/empreintes.json"]
    attendus = json.loads(liste.read_text(encoding="utf-8"))["fichiers"]
    absents, modifies = [], []
    for chemin, h in sorted(attendus.items()):
        p = racine.joinpath(*chemin.split("/"))
        if not p.is_file():
            absents.append(chemin)
        elif empreinte(p) != h:
            modifies.append(chemin)
    return [f"absent : {c}" for c in absents] + [f"modifié : {c}" for c in modifies]
