"""Contrôle de format de la réponse : gratuit, précis, sans rien révéler.

Tous les blancs Unicode sont ignorés en début et en fin et valent séparateur au milieu.
La plage acceptée : travée 0 à 40, caisses 0 à 999.
"""

from __future__ import annotations

import unicodedata

TRAVEE_MAX = 40
CAISSES_MAX = 999

# Caractères invisibles ou trompeurs, nommés en clair.
INVISIBLES = {
    "​": "espace sans chasse",
    "‌": "antiliant sans chasse",
    "‍": "liant sans chasse",
    "⁠": "gluon de mots",
    "­": "trait d'union conditionnel",
    "᠎": "séparateur de voyelles mongol",
}


def _decrire(ch: str) -> str:
    if ch == "\ufeff":
        return "caractère invisible en début de texte (BOM, U+FEFF)"
    code = f"U+{ord(ch):04X}"
    if ch in INVISIBLES:
        return f"{code} ({INVISIBLES[ch]}, invisible)"
    cat = unicodedata.category(ch)
    if cat.startswith("C") or cat.startswith("Z"):
        nom = unicodedata.name(ch, "").lower() or "caractère de contrôle"
        return f"{code} ({nom}, invisible)"
    return f"« {ch} » ({code})"


def controler(texte: str):
    """Renvoie (message d'erreur, None) ou (None, (travée, caisses))."""
    for pos, ch in enumerate(texte, 1):
        if ch.isspace() or ch in "0123456789":
            continue
        return f"caractère inattendu en position {pos} : {_decrire(ch)}", None
    nombres = texte.split()  # str.split() sépare sur tous les blancs Unicode
    if len(nombres) != 2:
        n = len(nombres)
        if n == 0:
            return "aucun nombre au lieu de 2", None
        return f"{n} nombre{'s' if n > 1 else ''} au lieu de 2", None
    t, c = (int(x) for x in nombres)
    if t > TRAVEE_MAX:
        return f"travée {nombres[0]} hors plage (0 à {TRAVEE_MAX})", None
    if c > CAISSES_MAX:
        return f"{nombres[1]} caisses : hors plage (0 à {CAISSES_MAX})", None
    return None, (t, c)
