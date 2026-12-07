"""Contrôle de format de la réponse du contrepoids (deux références) : gratuit, précis, sans rien révéler.

Tous les blancs Unicode sont ignorés en début et en fin et valent séparateur au milieu. Une référence absente
de l'inventaire est une erreur de format (gratuite) ; une référence présente, quelle que soit sa couleur, passe
à la comparaison.
"""

from __future__ import annotations

from .format_reponse import _decrire


def controler(texte: str, existe):
    """Renvoie (message d'erreur, None) ou (None, (référence, référence)). existe(ref) -> bool."""
    for pos, ch in enumerate(texte, 1):
        if ch.isspace() or ch in "0123456789":
            continue
        return f"caractère inattendu en position {pos} : {_decrire(ch)}", None
    refs = texte.split()
    n = len(refs)
    if n != 2:
        if n == 0:
            return "aucune référence au lieu de 2", None
        return f"{n} référence{'s' if n > 1 else ''} au lieu de 2", None
    if refs[0] == refs[1]:
        return f"deux fois la même référence : {refs[0]}", None
    for r in refs:
        if not existe(r):
            return f"référence {r} absente de l'inventaire", None
    return None, (refs[0], refs[1])
