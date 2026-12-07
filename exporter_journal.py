"""Écrit dans un fichier JSON le journal et le bilan des parties jouées sur cette machine, pour l'organisateur.

    python exporter_journal.py        → retour-estran-AAAAMMJJ-HHMMSS.json, dans le dossier courant

Le fichier contient, pour chaque partie : le temps par énigme, les mauvaises réponses et leur étiquette, les premiers
survols et le journal complet. Rien n'est envoyé : c'est à vous de transmettre le fichier.
"""

from __future__ import annotations

import json
import math
import platform
import sqlite3
import sys
import time
from datetime import datetime
from pathlib import Path

RACINE = Path(__file__).resolve().parent
sys.path.insert(0, str(RACINE))

from serveur import config  # noqa: E402
from serveur.classement import bilan  # noqa: E402

PARCOURS = ["magasin", "contrepoids", "veille"]


def date(t):
    return datetime.fromtimestamp(t).astimezone().isoformat(timespec="seconds") if t else None


def identifiants(numero: int) -> dict:
    res = {}
    for salle in PARCOURS:
        p = RACINE / "data" / salle / f"{numero:03d}" / "instance.json"
        try:
            res[salle] = json.loads(p.read_text(encoding="utf-8"))["id"]
        except (OSError, ValueError, KeyError):
            res[salle] = None
    return res


def partie(cx, k: int, j, penalite: float) -> dict:
    depart, fin = j["depart"], j["fin"]
    rel = (lambda t: round(t - depart, 1))
    soumissions = cx.execute("SELECT t, verdict FROM soumissions WHERE joueur = ? ORDER BY t, id", (j["id"],)).fetchall()
    evenements = [dict(e) for e in cx.execute(
        "SELECT t, type, detail, salle FROM evenements WHERE joueur = ? ORDER BY id", (j["id"],))]
    for e in evenements:
        e["detail"] = json.loads(e["detail"])
    temps = bilan(depart, fin, soumissions, penalite, PARCOURS)
    res = {
        "partie": k,
        "instance": j["instance"],
        "identifiants": identifiants(j["instance"]),
        "debut": date(depart),
        "fin": date(fin),
        "terminee": bool(fin),
        "salle_atteinte": j["phase"],
        "temps_total_s": (math.floor(fin - depart) + j["penalites"]) if fin else None,
        "penalites_s": j["penalites"],
        "temps_par_enigme": temps,
    }
    if not fin:
        dernier = max([s["t"] for s in soumissions if s["verdict"] == "juste"] or [depart])
        res["en_cours"] = {"salle": j["phase"], "depuis_s": round(time.time() - dernier)}
    res["mauvaises_reponses"] = [
        {"salle": e["salle"], "t_s": rel(e["t"]), "texte": e["detail"].get("texte"), "etiquettes": e["detail"].get("lectures", [])}
        for e in evenements if e["type"] == "soumission" and not e["detail"].get("juste")]
    res["erreurs_de_format"] = [
        {"salle": e["salle"], "t_s": rel(e["t"]), "texte": e["detail"].get("texte"), "message": e["detail"].get("message"),
         "etiquettes": e["detail"].get("lectures", [])}
        for e in evenements if e["type"] == "format"]
    res["premiers_survols"] = [
        {"salle": e["salle"], "t_s": rel(e["t"]), "objet": e["detail"].get("objet"), "distance_m": e["detail"].get("distance_m")}
        for e in evenements if e["type"] == "survol"]
    res["journal"] = [{"t_s": rel(e["t"]), "salle": e["salle"], "type": e["type"], "detail": e["detail"]} for e in evenements]
    return res


def main():
    cfg = config.lire()
    if not cfg.base.is_file():
        sys.exit("Aucune partie jouée sur cette machine (base absente).")
    cx = sqlite3.connect(str(cfg.base))
    cx.row_factory = sqlite3.Row
    joueurs = cx.execute("SELECT * FROM joueurs ORDER BY id").fetchall()
    if not joueurs:
        sys.exit("Aucune partie jouée sur cette machine.")
    sortie = {
        "jeu": "Estran-1",
        "format": 1,
        "exporte": date(time.time()),
        "systeme": {"os": platform.system(), "version": platform.release(), "python": platform.python_version()},
        "parties": [partie(cx, k, j, cfg.penalite) for k, j in enumerate(joueurs, 1)],
    }
    chemin = Path.cwd() / f"retour-estran-{datetime.now():%Y%m%d-%H%M%S}.json"
    chemin.write_text(json.dumps(sortie, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Écrit : {chemin}")
    print("Envoyez ce fichier à l'organisateur.")


if __name__ == "__main__":
    main()
