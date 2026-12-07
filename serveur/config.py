"""Paramètres du serveur, lus dans l'environnement au démarrage. Tous sont facultatifs.

ESTRAN_COMPETITION  1 : compétition (pseudo, départ commun, durée de l'épreuve, classement) ;
                    0 (défaut) : joueur seul (le chrono part quand le joueur entre, bilan par énigme)
ESTRAN_DEPART       compétition : départ commun, ISO 8601 (« 2027-03-14T18:00:00+01:00 »), obligatoire
ESTRAN_DUREE        compétition : durée de l'épreuve en secondes (défaut 7200)
ESTRAN_PENALITE     pénalité d'une mauvaise réponse, en secondes (défaut 300)
ESTRAN_DELAI        délai entre deux réponses, en secondes (défaut 30)
ESTRAN_BASE         fichier SQLite des parties (défaut : parties/estran.sqlite3)
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent


@dataclass(frozen=True)
class Config:
    data: Path
    base: Path
    depart: float | None
    penalite: float
    delai: float
    client: Path
    competition: bool = False
    duree: float = 7200.0

    @property
    def fin(self) -> float | None:
        """Fin de l'épreuve (compétition) ; None : pas de fin."""
        return self.depart + self.duree if self.competition and self.depart is not None else None


def lire() -> Config:
    depart_txt = os.environ.get("ESTRAN_DEPART", "").strip()
    depart = datetime.fromisoformat(depart_txt).timestamp() if depart_txt else None
    competition = os.environ.get("ESTRAN_COMPETITION", "0") == "1"
    if competition and depart is None:
        raise SystemExit("ESTRAN_DEPART est obligatoire pour une compétition")
    return Config(
        data=RACINE / "data",
        base=Path(os.environ.get("ESTRAN_BASE", RACINE / "parties" / "estran.sqlite3")),
        depart=depart,
        penalite=float(os.environ.get("ESTRAN_PENALITE", "300")),
        delai=float(os.environ.get("ESTRAN_DELAI", "30")),
        client=RACINE / "client",
        competition=competition,
        duree=float(os.environ.get("ESTRAN_DUREE", "7200")),
    )
