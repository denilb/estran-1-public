"""Base SQLite des parties jouées sur cette machine : joueurs, état des salles, réponses, journal d'événements."""

from __future__ import annotations

import json
import sqlite3
import threading
import time
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS joueurs (
  id INTEGER PRIMARY KEY,
  jeton TEXT UNIQUE NOT NULL,
  pseudo TEXT UNIQUE NOT NULL COLLATE NOCASE,
  instance INTEGER NOT NULL,
  cree REAL NOT NULL,
  depart REAL NOT NULL,
  penalites REAL NOT NULL DEFAULT 0,
  phase TEXT NOT NULL,
  fin REAL
);
CREATE TABLE IF NOT EXISTS etats (
  joueur INTEGER NOT NULL,
  salle TEXT NOT NULL,
  donnees TEXT NOT NULL,
  PRIMARY KEY (joueur, salle)
);
CREATE TABLE IF NOT EXISTS soumissions (
  id INTEGER PRIMARY KEY,
  joueur INTEGER NOT NULL,
  t REAL NOT NULL,
  texte TEXT NOT NULL,
  verdict TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS evenements (
  id INTEGER PRIMARY KEY,
  joueur INTEGER NOT NULL,
  t REAL NOT NULL,
  type TEXT NOT NULL,
  detail TEXT NOT NULL,
  salle TEXT
);
"""


class Base:
    def __init__(self, chemin: Path):
        chemin.parent.mkdir(parents=True, exist_ok=True)
        self.cx = sqlite3.connect(str(chemin), check_same_thread=False, isolation_level=None)
        self.cx.row_factory = sqlite3.Row
        self.cx.execute("PRAGMA journal_mode=WAL")
        self.cx.executescript(SCHEMA)
        self.verrou = threading.RLock()

    # -------------------------------------------------------------- joueurs
    def joueur_par_jeton(self, jeton: str):
        with self.verrou:
            return self.cx.execute("SELECT * FROM joueurs WHERE jeton = ?", (jeton,)).fetchone()

    def joueur_par_pseudo(self, pseudo: str):
        with self.verrou:
            return self.cx.execute("SELECT * FROM joueurs WHERE pseudo = ?", (pseudo,)).fetchone()

    def creer_joueur(self, jeton, pseudo, instance, depart, phase):
        with self.verrou:
            cur = self.cx.execute(
                "INSERT INTO joueurs (jeton, pseudo, instance, cree, depart, phase) VALUES (?,?,?,?,?,?)",
                (jeton, pseudo, instance, time.time(), depart, phase))
            return cur.lastrowid

    def a_joue(self, joueur_id: int) -> bool:
        """Le joueur est déjà entré dans une salle (son état y est enregistré)."""
        with self.verrou:
            return self.cx.execute("SELECT 1 FROM etats WHERE joueur = ? LIMIT 1", (joueur_id,)).fetchone() is not None

    def usage_instances(self) -> dict:
        with self.verrou:
            rows = self.cx.execute("SELECT instance, COUNT(*) AS n FROM joueurs GROUP BY instance").fetchall()
        return {r["instance"]: r["n"] for r in rows}

    def maj_joueur(self, joueur_id: int, **champs):
        cles = ", ".join(f"{k} = ?" for k in champs)
        with self.verrou:
            self.cx.execute(f"UPDATE joueurs SET {cles} WHERE id = ?", (*champs.values(), joueur_id))

    def ajouter_penalite(self, joueur_id: int, secondes: float):
        with self.verrou:
            self.cx.execute("UPDATE joueurs SET penalites = penalites + ? WHERE id = ?", (secondes, joueur_id))

    # -------------------------------------------------------------- états
    def etat(self, joueur_id: int, salle: str):
        with self.verrou:
            r = self.cx.execute("SELECT donnees FROM etats WHERE joueur = ? AND salle = ?",
                                (joueur_id, salle)).fetchone()
        return json.loads(r["donnees"]) if r else None

    def ecrire_etat(self, joueur_id: int, salle: str, donnees: dict):
        with self.verrou:
            self.cx.execute("INSERT OR REPLACE INTO etats (joueur, salle, donnees) VALUES (?,?,?)",
                            (joueur_id, salle, json.dumps(donnees)))

    # -------------------------------------------------------------- journal (la salle du joueur est notée avec)
    def evenement(self, joueur_id: int, type_: str, detail: dict):
        with self.verrou:
            self.cx.execute("INSERT INTO evenements (joueur, t, type, detail, salle) "
                            "VALUES (?, ?, ?, ?, (SELECT phase FROM joueurs WHERE id = ?))",
                            (joueur_id, time.time(), type_, json.dumps(detail, ensure_ascii=False), joueur_id))

    def soumission(self, joueur_id: int, texte: str, verdict: str):
        with self.verrou:
            self.cx.execute("INSERT INTO soumissions (joueur, t, texte, verdict) VALUES (?,?,?,?)",
                            (joueur_id, time.time(), texte, verdict))

    def evenements(self, joueur_id: int):
        with self.verrou:
            return [dict(r) for r in self.cx.execute(
                "SELECT * FROM evenements WHERE joueur = ? ORDER BY id", (joueur_id,))]
