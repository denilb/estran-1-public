"""Classement (compétition) et bilan par énigme (joueur seul), tirés des soumissions.

Une soumission « juste » résout l'énigme de la salle où se trouve le joueur (une seule par salle : la salle refuse
ensuite toute réponse) ; chaque « faux » coûte une pénalité. Les erreurs de format ne sont pas des soumissions.

Classement : énigmes résolues (plus d'abord), puis temps (moins d'abord). Temps d'un joueur : de son départ à sa
dernière bonne réponse, plus les pénalités encourues jusque-là ; compté à la seconde (partie entière). Égalité
parfaite (mêmes énigmes, même seconde) : même rang. Un joueur sans énigme résolue n'a pas de temps ; tous ceux-là
partagent le dernier rang. Seuls les pseudos sortent d'ici.
"""

from __future__ import annotations

import math


def resultats(joueurs, soumissions, penalite: float) -> list[dict]:
    """joueurs : lignes (id, pseudo, depart) ; soumissions : lignes (joueur, t, verdict), triées par temps.
    → [{ id, pseudo, enigmes, temps_s, penalites_s }] (temps_s : None sans énigme résolue ; penalites_s : celles
    comptées dans temps_s)."""
    par = {j["id"]: {"id": j["id"], "pseudo": j["pseudo"], "depart": j["depart"], "enigmes": 0, "faux": 0,
                     "faux_avant": 0, "t": None} for j in joueurs}
    for s in soumissions:
        r = par.get(s["joueur"])
        if r is None:
            continue
        if s["verdict"] == "juste":
            r["enigmes"] += 1
            r["t"] = s["t"]
            r["faux_avant"] = r["faux"]
        elif s["verdict"] == "faux":
            r["faux"] += 1
    out = []
    for r in par.values():
        temps = None
        if r["enigmes"]:
            temps = math.floor(max(0.0, r["t"] - r["depart"]) + r["faux_avant"] * penalite)
        out.append({"id": r["id"], "pseudo": r["pseudo"], "enigmes": r["enigmes"], "temps_s": temps,
                    "penalites_s": r["faux_avant"] * penalite if r["enigmes"] else 0})
    return out


def classer(res: list[dict]) -> list[dict]:
    """Trie et numérote : énigmes décroissantes, puis temps croissant ; égalité parfaite, même rang."""
    t = sorted(res, key=lambda r: (-r["enigmes"], r["temps_s"] if r["enigmes"] else 0, r["pseudo"].casefold()))
    for i, r in enumerate(t):
        p = t[i - 1] if i else None
        egal = p is not None and p["enigmes"] == r["enigmes"] and (not r["enigmes"] or p["temps_s"] == r["temps_s"])
        r["rang"] = p["rang"] if egal else i + 1
    return t


def extrait(classes: list[dict], joueur_id: int | None, tete: int = 10) -> tuple[list[dict], dict | None]:
    """Les `tete` premiers, puis, si le joueur n'y est pas, « saut » s'il y a un trou et sa place avec ses deux voisins.
    → (lignes, moi). Lignes : { rang, pseudo, enigmes, temps_s, moi } ou { saut: True }."""
    def ligne(r):
        return {"rang": r["rang"], "pseudo": r["pseudo"], "enigmes": r["enigmes"], "temps_s": r["temps_s"],
                "moi": r["id"] == joueur_id}
    lignes = [ligne(r) for r in classes[:tete]]
    i = next((k for k, r in enumerate(classes) if r["id"] == joueur_id), None)
    moi = classes[i] if i is not None else None
    if i is not None and i >= tete:
        a = max(tete, i - 1)
        if a > tete:
            lignes.append({"saut": True})
        lignes += [ligne(r) for r in classes[a:i + 2]]
    return lignes, moi


def bilan(depart: float, fin: float | None, soumissions, penalite: float, salles: list[str]) -> list[dict]:
    """Une ligne par énigme résolue : salle, temps passé (depuis la bonne réponse précédente, ou le départ, sans les
    pénalités), mauvaises réponses, pénalités. Les temps se comptent sur le chrono arrondi à la seconde, pour que leur
    somme et celle des pénalités fassent le temps total. La dernière bonne réponse s'arrête à `fin` si elle est connue."""
    out, faux, avant = [], 0, 0
    justes = [s for s in soumissions if s["verdict"] == "juste"]
    for s in soumissions:
        if s["verdict"] == "faux":
            faux += 1
            continue
        if s["verdict"] != "juste" or len(out) >= len(salles):
            continue
        t = fin if (fin is not None and s is justes[-1]) else s["t"]
        cumul = math.floor(max(0.0, t - depart))
        out.append({"salle": salles[len(out)], "duree_s": cumul - avant, "erreurs": faux, "penalites_s": faux * penalite})
        avant, faux = cumul, 0
    return out
