"""Contrôle de format de la réponse de la chambre de veille (une fréquence) : gratuit, précis, sans rien révéler.

Tous les blancs Unicode sont ignorés en début et en fin et valent séparateur au milieu. La plage acceptée est celle
du format du fichier : elle ne dit rien de la réponse.
"""

from __future__ import annotations

from .format_reponse import _decrire

FREQ_MIN, FREQ_MAX = 100_000, 30_400_000


def _groupe(n: int) -> str:
    return f"{n:,}".replace(",", " ")


def controler(texte: str):
    """Renvoie (message d'erreur, None) ou (None, fréquence)."""
    for pos, ch in enumerate(texte, 1):
        if ch.isspace() or ch in "0123456789":
            continue
        return f"caractère inattendu en position {pos} : {_decrire(ch)}", None
    valeurs = texte.split()
    n = len(valeurs)
    if n != 1:
        return ("aucune valeur au lieu d'une" if n == 0 else f"{n} valeurs au lieu d'une"), None
    v = valeurs[0]
    f = int(v)
    if not FREQ_MIN <= f <= FREQ_MAX:
        montre = v if len(v) <= 12 else v[:12] + "…"
        return f"fréquence {montre} hors de la plage du fichier ({_groupe(FREQ_MIN)} à {_groupe(FREQ_MAX)})", None
    return None, f
