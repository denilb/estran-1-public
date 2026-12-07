"""Les trois salles côté serveur. Ce que font les appareils vient des tables de l'instance ; la réponse se compare
par empreinte (empreinte.py).

Une salle : id, etat_initial, params, peut_sortir, action, reponse, et fichier si elle sert des fichiers.
"""

from __future__ import annotations

import math

from . import format_frequence, format_lests, format_reponse


class ActionInvalide(Exception):
    """Requête mal formée ou hors d'à-propos (le client normal ne l'envoie jamais)."""


def _chiffres(morceaux: list) -> bool:
    return all(m.isascii() and m.isdigit() and len(m) < 12 for m in morceaux)


class Salle:
    id = ""
    FICHIERS: tuple = ()

    def __init__(self, instances: dict, config, base):
        self.instances = instances
        self.config = config
        self.base = base

    def instance(self, joueur):
        return self.instances[joueur["instance"]]

    def fichier(self, joueur, etat, nom: str):
        """Fichier de la salle (lève le drapeau de copie), ou None."""
        if nom not in self.FICHIERS:
            return None
        etat[f"{nom}_copie"] = True
        return self.instance(joueur).fichiers[nom]

    def _comparer(self, joueur, etat, inst, texte_normal: str, confirmer: bool, maintenant: float):
        """Délai, confirmation, comparaison. → (réponse, contenu du coffre) ; la réponse est None si juste."""
        reste = etat["prochaine_soumission"] - maintenant
        if reste > 0:
            return {"etat": "attente", "reste": math.ceil(reste)}, None
        if not confirmer:
            return {"etat": "confirmer", "texte": texte_normal}, None
        juste, etiquettes, coffre = inst.reponses.lire(self.forme(texte_normal))
        self.base.soumission(joueur["id"], texte_normal, "juste" if juste else "faux")
        detail = {"texte": texte_normal, "juste": juste}
        if etiquettes:
            detail["lectures"] = etiquettes
        self.base.evenement(joueur["id"], "soumission", detail)
        if juste:
            etat["resolue"] = True
            return None, coffre
        etat["prochaine_soumission"] = maintenant + self.config.delai
        self.base.ajouter_penalite(joueur["id"], self.config.penalite)
        return {"etat": "faux", "penalite": self.config.penalite, "attente": self.config.delai}, None

    def _format(self, joueur, inst, texte: str, erreur: str, cle: str | None):
        detail = {"texte": texte[:200], "message": erreur}
        if cle is not None:
            etiquettes = inst.reponses.etiqueter(cle)
            if etiquettes:
                detail["lectures"] = etiquettes
        self.base.evenement(joueur["id"], "format", detail)
        return {"etat": "format", "message": erreur}

    @staticmethod
    def forme(texte_normal: str) -> str:
        return texte_normal


# ---------------------------------------------------------------- salle 1 : le magasin

class Magasin(Salle):
    id = "magasin"
    BOUTONS = {"selecteur", "levier1", "levier2", "levier3", "prendre", "ouvrir"}
    FICHIERS = ("exemple", "journal")
    CAPACITE = 5

    def etat_initial(self, joueur) -> dict:
        inst = self.instance(joueur)
        return {
            "piles": [list(p) for p in inst.vue["piles"]],
            "selecteur": 0,
            "reglages": [0, 0, 0],
            "exemple_copie": False,
            "journal_copie": False,
            "resolue": False,
            "manivelle": False,
            "trappe": False,
            "prochaine_soumission": 0.0,
        }

    def params(self, joueur, etat) -> dict:
        inst = self.instance(joueur)
        return {
            "salle": self.id,
            "libelles": list(inst.vue["libelles"]),
            "selecteur": etat["selecteur"],
            "reglages": list(etat["reglages"]),
            "piles": [list(p) for p in etat["piles"]],
            "fiche": inst.vue["fiche"],
            "drapeaux": {k: bool(etat[k]) for k in ("resolue", "manivelle", "trappe")},
            "livraison": {"caisse": inst.vue["fiche"]} if etat["resolue"] else None,
        }

    def peut_sortir(self, etat) -> bool:
        return bool(etat["trappe"])

    def _pupitre(self, inst, piles: list, selecteur: int, reglages) -> list | None:
        """Applique un réglage du pupitre (table de l'instance) ; → gestes du pont, ou None si refusé."""
        r1, r2, r3 = reglages
        t = inst.tables["pupitre"][selecteur * 1000 + r1 * 100 + r2 * 10 + r3]
        if not t:
            return None
        engin, k, de, vers = t
        if k > len(piles[de]) or len(piles[vers]) + k > self.CAPACITE:
            return None
        coupe = len(piles[de]) - k
        prises = piles[de][coupe:]
        del piles[de][coupe:]
        if engin == 1:
            piles[vers].extend(prises)
            return [{"de": de, "vers": vers, "caisses": list(prises), "engin": engin}]
        piles[vers].extend(reversed(prises))
        return [{"de": de, "vers": vers, "caisses": [c], "engin": engin} for c in reversed(prises)]

    def action(self, joueur, etat, bouton: str, reglages) -> dict:
        inst = self.instance(joueur)
        if bouton not in self.BOUTONS:
            raise ActionInvalide()
        if reglages is not None:
            if (not isinstance(reglages, list) or len(reglages) != 3
                    or not all(isinstance(r, int) and not isinstance(r, bool) and 0 <= r <= 9 for r in reglages)):
                raise ActionInvalide()
            etat["reglages"] = list(reglages)

        if bouton == "selecteur":
            etat["selecteur"] = 1 - etat["selecteur"]
            return {"selecteur": etat["selecteur"]}

        if bouton == "levier1":
            if reglages is None:
                raise ActionInvalide()
            ligne = f"{inst.vue['libelles'][etat['selecteur']]} {reglages[0]} {reglages[1]} {reglages[2]}"
            gestes = self._pupitre(inst, etat["piles"], etat["selecteur"], reglages)
            self.base.evenement(joueur["id"], "manoeuvre", {"ligne": ligne, "refus": gestes is None})
            if gestes is None:
                return {"refus": True, "piles": [list(p) for p in etat["piles"]]}
            return {"gestes": gestes, "piles": [list(p) for p in etat["piles"]]}

        if bouton == "levier2":
            piles = [list(p) for p in inst.vue["piles"]]
            suite = []
            for selecteur, *nombres in inst.tables["exemple"]:
                suite.append({"selecteur": selecteur, "reglages": list(nombres),
                              "gestes": self._pupitre(inst, piles, selecteur, nombres)})
            etat["piles"] = piles
            etat["selecteur"] = suite[-1]["selecteur"]
            etat["reglages"] = suite[-1]["reglages"]
            self.base.evenement(joueur["id"], "manoeuvre", {"levier": 2})
            return {"remise": [list(p) for p in inst.vue["piles"]], "suite": suite, "piles": [list(p) for p in piles]}

        if bouton == "levier3":
            etat["piles"] = [list(p) for p in inst.vue["piles"]]
            self.base.evenement(joueur["id"], "manoeuvre", {"levier": 3})
            return {"remise": [list(p) for p in inst.vue["piles"]], "piles": [list(p) for p in etat["piles"]]}

        if bouton == "prendre":
            if not etat["resolue"]:
                raise ActionInvalide()
            etat["manivelle"] = True  # drapeau : une seconde demande ne change rien
            return {"ok": True}

        if bouton == "ouvrir":
            if not etat["manivelle"]:
                raise ActionInvalide()
            etat["trappe"] = True
            return {"ok": True}
        raise ActionInvalide()

    def reponse(self, joueur, etat, texte: str, confirmer: bool, maintenant: float) -> dict:
        """Contrôles : déjà résolue → journal pas encore copié → format → délai → comparaison."""
        inst = self.instance(joueur)
        if etat["resolue"]:
            return {"etat": "deja", "livraison": {"caisse": inst.vue["fiche"]}}
        if not etat["journal_copie"]:
            return {"etat": "fichier"}
        if len(texte) > 200:
            erreur, valeurs = f"{len(texte)} caractères : réponse trop longue", None
        else:
            erreur, valeurs = format_reponse.controler(texte)
        if erreur:
            return self._format(joueur, inst, texte, erreur, None)
        rep, _ = self._comparer(joueur, etat, inst, f"{valeurs[0]} {valeurs[1]}", confirmer, maintenant)
        return rep or {"etat": "juste", "livraison": {"caisse": inst.vue["fiche"]}}


# ---------------------------------------------------------------- salle 2 : le palier du monte-charge

class Contrepoids(Salle):
    """Lieux : R0..R9 râtelier, B1 B2 crochets du banc, T1 T2 bac sous chaque crochet, N1 N2 crochets de la nacelle,
    G1 G2 guichet de livraison, « main » le lest porté."""
    id = "contrepoids"
    RATELIER = tuple(f"R{i}" for i in range(10))
    BANC = ("B1", "B2")
    BAC = {"B1": "T1", "B2": "T2"}
    NACELLE = ("N1", "N2")
    GUICHET = ("G1", "G2")
    BOUTONS = {"prendre", "poser", "levier"}
    FICHIERS = ("exemple", "inventaire")

    def etat_initial(self, joueur) -> dict:
        inst = self.instance(joueur)
        return {
            "lieux": {l["ref"]: f"R{i}" for i, l in enumerate(inst.vue["lests"])},
            "exemple_copie": False,
            "inventaire_copie": False,
            "resolue": False,
            "levier": False,
            "prochaine_soumission": 0.0,
        }

    @staticmethod
    def forme(texte_normal: str) -> str:
        return " ".join(sorted(set(texte_normal.split())))

    def fleau(self, inst, etat) -> int:
        au_banc = sorted(r for r, lieu in etat["lieux"].items() if lieu in self.BANC)
        return inst.tables["fleau"][" ".join(au_banc)]

    def params(self, joueur, etat) -> dict:
        inst = self.instance(joueur)
        return {
            "salle": self.id,
            "cabine": inst.vue["cabine"],
            "banc": inst.vue["banc"],
            "lests": [dict(l) for l in inst.vue["lests"]],
            "lieux": dict(etat["lieux"]),
            "fleau": self.fleau(inst, etat),
            "drapeaux": {"resolue": bool(etat["resolue"]), "levier": bool(etat["levier"])},
            "livraison": etat.get("livraison") if etat["resolue"] else None,
        }

    def peut_sortir(self, etat) -> bool:
        return bool(etat["levier"])

    def _essai(self, joueur, etat, inst, tombe):
        crochets = {lieu: r for r, lieu in etat["lieux"].items() if lieu in self.BANC}
        self.base.evenement(joueur["id"], "essai", {"crochets": [crochets.get("B1"), crochets.get("B2")],
                                                    "fleau": self.fleau(inst, etat), "tombe": tombe})

    def action(self, joueur, etat, bouton: str, reglages, lest=None, lieu=None) -> dict:
        inst = self.instance(joueur)
        lieux = etat["lieux"]
        if bouton not in self.BOUTONS:
            raise ActionInvalide()
        tenu = next((r for r, x in lieux.items() if x == "main"), None)
        livres = {l["ref"] for l in etat.get("livraison") or []}

        if bouton == "prendre":
            if not isinstance(lest, str) or lest not in lieux or tenu is not None:
                raise ActionInvalide()
            depuis = lieux[lest]
            if depuis in self.NACELLE and etat["levier"]:
                raise ActionInvalide()
            lieux[lest] = "main"
            if depuis in self.BANC:
                self._essai(joueur, etat, inst, None)
            return {"lieux": dict(lieux), "fleau": self.fleau(inst, etat)}

        if bouton == "poser":
            if tenu is None or not isinstance(lieu, str) or lieu in lieux.values():
                raise ActionInvalide()
            permis = (self.NACELLE + self.GUICHET) if tenu in livres else (self.RATELIER + self.BANC)
            if lieu not in permis:
                raise ActionInvalide()
            tombe = lieu in self.BANC and tenu not in inst.tables["tient"]
            lieux[tenu] = self.BAC[lieu] if tombe else lieu
            if lieu in self.BANC:
                self._essai(joueur, etat, inst, tenu if tombe else None)
            return {"lieux": dict(lieux), "fleau": self.fleau(inst, etat), "tombe": tombe}

        if bouton == "levier":
            charges = {r for r, x in lieux.items() if x in self.NACELLE}
            if not etat["resolue"] or charges != livres:
                raise ActionInvalide()
            etat["levier"] = True  # drapeau : une seconde demande ne change rien
            return {"ok": True}
        raise ActionInvalide()

    def reponse(self, joueur, etat, texte: str, confirmer: bool, maintenant: float) -> dict:
        """Contrôles (comme au magasin) : déjà résolue → inventaire pas encore copié → format → délai → comparaison."""
        inst = self.instance(joueur)
        if etat["resolue"]:
            return {"etat": "deja", "livraison": etat.get("livraison")}
        if not etat["inventaire_copie"]:
            return {"etat": "fichier"}
        if len(texte) > 200:
            erreur, valeurs = f"{len(texte)} caractères : réponse trop longue", None
        else:
            erreur, valeurs = format_lests.controler(texte, inst.existe)
        if erreur:
            morceaux = texte.split()
            cle = self.forme(texte) if len(morceaux) == 2 and _chiffres(morceaux) else None
            return self._format(joueur, inst, texte, erreur, cle)
        rep, coffre = self._comparer(joueur, etat, inst, f"{valeurs[0]} {valeurs[1]}", confirmer, maintenant)
        if rep:
            return rep
        etat["livraison"] = coffre["livraison"]
        for k, l in enumerate(etat["livraison"]):
            etat["lieux"][l["ref"]] = self.GUICHET[k]
        return {"etat": "juste", "livraison": etat["livraison"]}


# ---------------------------------------------------------------- salle 3 : la chambre de veille

class Veille(Salle):
    """Le client reçoit ce qu'on voit sur la table et l'état des voyants pour chaque fréquence du cadran ; il envoie
    un essai d'émission à une fréquence et reçoit s'il est accepté. La bonne réponse arrête le temps du joueur."""
    id = "veille"
    BOUTONS = {"essai"}
    FICHIERS = ("exemple", "registre")

    def etat_initial(self, joueur) -> dict:
        return {"exemple_copie": False, "registre_copie": False, "resolue": False, "prochaine_soumission": 0.0}

    def fin(self, joueur, etat) -> dict:
        """Données de la fin du jeu (après la bonne réponse)."""
        return {"accuse": etat["accuse"], "temps": round(joueur["fin"] - joueur["depart"]),
                "penalites": round(joueur["penalites"])}

    def params(self, joueur, etat) -> dict:
        inst = self.instance(joueur)
        return {
            "salle": self.id,
            "fiches": [dict(f) for f in inst.vue["fiches"]],
            "gris": list(inst.vue["gris"]),
            "fenetre": dict(inst.vue["fenetre"]),
            "voyants": list(inst.tables["voyants"]),
            "drapeaux": {"resolue": bool(etat["resolue"])},
            "fin": self.fin(joueur, etat) if etat["resolue"] and joueur["fin"] else None,
        }

    def peut_sortir(self, etat) -> bool:
        return False

    def action(self, joueur, etat, bouton: str, reglages, frequence=None, **_) -> dict:
        inst = self.instance(joueur)
        debut, n = inst.vue["fenetre"]["debut"], inst.vue["fenetre"]["n"]
        if bouton not in self.BOUTONS or reglages is not None:
            raise ActionInvalide()
        if not isinstance(frequence, int) or isinstance(frequence, bool) or not debut <= frequence < debut + n:
            raise ActionInvalide()
        accepte = bool(inst.tables["essai"][frequence - debut])
        self.base.evenement(joueur["id"], "essai", {"frequence": frequence, "accepte": accepte})
        return {"accepte": accepte}

    def reponse(self, joueur, etat, texte: str, confirmer: bool, maintenant: float) -> dict:
        """Contrôles (comme aux salles 1 et 2) : déjà résolue → registre pas encore copié → format → délai →
        comparaison."""
        inst = self.instance(joueur)
        if etat["resolue"]:
            return {"etat": "deja", "fin": self.fin(joueur, etat)}
        if not etat["registre_copie"]:
            return {"etat": "fichier"}
        if len(texte) > 200:
            erreur, valeur = f"{len(texte)} caractères : réponse trop longue", None
        else:
            erreur, valeur = format_frequence.controler(texte)
        if erreur:
            morceaux = texte.split()
            cle = str(int(morceaux[0])) if len(morceaux) == 1 and _chiffres(morceaux) else None
            return self._format(joueur, inst, texte, erreur, cle)
        rep, coffre = self._comparer(joueur, etat, inst, str(valeur), confirmer, maintenant)
        if rep:
            return rep
        etat["accuse"] = coffre["accuse"]
        self.base.maj_joueur(joueur["id"], fin=maintenant)      # le temps du joueur s'arrête ici
        j = self.base.joueur_par_jeton(joueur["jeton"])
        return {"etat": "juste", "fin": self.fin(j, etat)}
