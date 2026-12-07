"""Serveur d'Estran-1 : FastAPI et SQLite, sur cette machine seulement.

Il sert client/ et commun/ (le jeu) et /api, rien d'autre. Au démarrage, il vérifie les empreintes des fichiers
(integrite.py) et charge les instances (instances.py) : « PRÊT », ou ce qui manque.
"""

from __future__ import annotations

import gzip
import json
import math
import base64
import os
import time
import unicodedata

from fastapi import FastAPI, Request, Response
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import classement, integrite
from . import config as configuration
from .base import Base
from .instances import StockInvalide, charger
from .salles import ActionInvalide, Contrepoids, Magasin, Veille

COOKIE = "estran"

# Journal d'événements : liste blanche (types et champs). « premier_survol » et « e_sans_cible » (coquille commune)
# sont rangés sous « survol » et « e_vide ».
OBJETS = {
    # salle 1
    "selecteur", "molette1", "molette2", "molette3", "levier1", "levier2", "levier3",
    "terminal_exemple", "terminal_journal", "terminal_saisie", "fiche", "guichet", "axe",
    # salle 2
    *(f"lest{i}" for i in range(1, 11)), "lestA", "lestB", *(f"place{i}" for i in range(1, 11)),
    "crochet1", "crochet2", "nacelle1", "nacelle2", "guichet1", "guichet2",
    "guichet_exemple", "guichet_inventaire", "guichet_saisie", "levier",
    # salle 3
    "cadran", "essai", "emetteur_exemple", "emetteur_registre", "emetteur_saisie",
}
EVENEMENTS_CLIENT = {
    # type reçu : (type rangé, { champ : contrôle })
    "premier_survol": ("survol", {"objet": "objet", "distance_m": "nombre"}),
    "e_sans_cible": ("e_vide", {"hors_portee": "objet", "distance_m": "nombre"}),
    "collage_sans_cible": ("collage_sans_cible", {"hors_portee": "objet", "distance_m": "nombre"}),
    "collage_non_recu": ("collage_non_recu", {"verrou": "booleen"}),
    "souris_liberee": ("souris_liberee", {}),
    "reprise": ("reprise", {}),
    "sas": ("sas", {"etape": ("cycle", "ouvert"), "duree_ms": "nombre", "salle_ms": "nombre"}),
    "erreur_chargement": ("erreur_chargement", {"objet": "texte", "message": "texte"}),
}
PARCOURS = ["magasin", "contrepoids", "veille"]  # salles de la partie, de la première à la dernière


def _detail_valide(controles: dict, detail: dict) -> dict | None:
    if not isinstance(detail, dict) or set(detail) - set(controles):
        return None
    for cle, v in detail.items():
        c = controles[cle]
        ok = (v in OBJETS if c == "objet"
              else isinstance(v, (int, float)) and not isinstance(v, bool) and 0 <= v < 1e7 if c == "nombre"
              else isinstance(v, bool) if c == "booleen"
              else isinstance(v, str) and len(v) <= 80 if c == "texte"
              else v in c)
        if not ok:
            return None
    return detail


class Entree(BaseModel):
    pseudo: str | None = None   # compétition : obligatoire ; joueur seul : facultatif (personne ne le voit)


class Action(BaseModel):
    bouton: str
    reglages: list | None = None
    lest: str | None = None       # salle 2 : lest pris
    lieu: str | None = None       # salle 2 : endroit où l'on pose le lest porté
    frequence: int | None = None  # salle 3 : fréquence du cadran pour un essai d'émission


class Soumission(BaseModel):
    texte: str
    confirmer: bool = False


class Evenement(BaseModel):
    type: str
    detail: dict | None = None


def _erreur(code: int, message: str) -> JSONResponse:
    return JSONResponse({"erreur": message}, status_code=code)


def _pseudo_valide(brut: str):
    p = unicodedata.normalize("NFC", brut).strip()
    if not 1 <= len(p) <= 24:
        return None
    if not all(c.isalnum() or c in " -_.'" for c in p):
        return None
    return p


def verifier(cfg: configuration.Config):
    """→ (instances par salle, liste de problèmes)."""
    problemes = integrite.verifier(configuration.RACINE)
    if problemes:
        return None, problemes
    try:
        return charger(cfg.data), []
    except StockInvalide as e:
        return None, [str(e)]


def creer_app(cfg: configuration.Config | None = None, instances: dict | None = None) -> FastAPI:
    cfg = cfg or configuration.lire()
    if instances is None:
        instances, problemes = verifier(cfg)
        if problemes:
            raise RuntimeError("; ".join(problemes))
    base = Base(cfg.base)
    salles = {"magasin": Magasin(instances["magasin"], cfg, base),
              "contrepoids": Contrepoids(instances["contrepoids"], cfg, base),
              "veille": Veille(instances["veille"], cfg, base)}
    numeros = sorted(instances["magasin"])

    # compétition : un départ commun déplacé vaut pour les inscrits qui ne sont encore entrés dans aucune salle
    if cfg.competition and cfg.depart is not None:
        with base.verrou:
            base.cx.execute("UPDATE joueurs SET depart = ? WHERE depart != ? AND id NOT IN (SELECT joueur FROM etats)",
                            (cfg.depart, cfg.depart))

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(GZipMiddleware, minimum_size=1000)

    @app.middleware("http")
    async def cache(request: Request, call_next):
        reponse = await call_next(request)
        reponse.headers["Cache-Control"] = "no-store" if request.url.path.startswith("/api/") else "no-cache"
        return reponse

    # ------------------------------------------------------------------ outils
    def joueur_de(request: Request):
        jeton = request.cookies.get(COOKIE)
        return base.joueur_par_jeton(jeton) if jeton else None

    def etat_de(joueur, salle_id: str):
        etat = base.etat(joueur["id"], salle_id)
        if etat is None:
            etat = salles[salle_id].etat_initial(joueur)
            base.ecrire_etat(joueur["id"], salle_id, etat)
        return etat

    def chrono(joueur) -> dict:
        return {
            "depart": round(joueur["depart"] * 1000),
            "maintenant": round(time.time() * 1000),
            "penalites": joueur["penalites"],
            "fin": round(joueur["fin"] * 1000) if joueur["fin"] else None,
        }

    ms = (lambda t: round(t * 1000) if t is not None else None)

    # avant le départ (compétition), rien de la salle ; après la fin de l'épreuve, plus aucune action
    def garde(joueur, lecture: bool = False):
        maintenant = time.time()
        if joueur["depart"] > maintenant:
            return _erreur(425, "Le départ n'est pas encore donné.")
        if not lecture and cfg.fin is not None and maintenant >= cfg.fin and not joueur["fin"]:
            return _erreur(409, "L'épreuve est terminée.")
        return None

    # classement de la compétition : recalculé au plus toutes les 2 s
    memo = {"t": -1.0, "classes": []}

    def classes():
        maintenant = time.time()
        if maintenant - memo["t"] >= 2.0:
            with base.verrou:
                js = base.cx.execute("SELECT id, pseudo, depart FROM joueurs").fetchall()
                ss = base.cx.execute("SELECT joueur, t, verdict FROM soumissions ORDER BY t, id").fetchall()
            memo["classes"] = classement.classer(classement.resultats(js, ss, cfg.penalite))
            memo["t"] = maintenant
        return memo["classes"]

    # ------------------------------------------------------------------ accueil (écran de début)
    @app.get("/api/accueil")
    def accueil(request: Request):
        j = joueur_de(request)
        return {
            "heure": ms(time.time()), "competition": cfg.competition, "pret": True,
            "depart": ms(cfg.depart) if cfg.competition else None, "fin": ms(cfg.fin),
            "epreuve": {"penalite_s": cfg.penalite, "delai_s": cfg.delai,
                        "duree_s": cfg.duree if cfg.fin is not None else None},
            "joueur": j["pseudo"] if j and cfg.competition else ("" if j else None),
            "depart_joueur": ms(j["depart"]) if j else None,
            "entre": bool(j) and base.a_joue(j["id"]),
            "fini": bool(j and j["fin"]),
        }

    # ------------------------------------------------------------------ entrée : chaque nouvelle partie reçoit
    # l'instance la moins jouée sur cette machine
    @app.post("/api/entree")
    def entree(corps: Entree, request: Request, response: Response):
        if cfg.competition and cfg.fin is not None and time.time() >= cfg.fin:
            return _erreur(409, "L'épreuve est terminée.")
        seul = not cfg.competition and not (corps.pseudo or "").strip()
        pseudo = None if seul else _pseudo_valide(corps.pseudo or "")
        if not seul and pseudo is None:
            return _erreur(400, "Pseudo : 1 à 24 lettres, chiffres, espaces ou - _ . '")
        with base.verrou:
            j = joueur_de(request)
            if j and (seul or j["pseudo"].casefold() == pseudo.casefold()):
                return {"ok": True, "reprise": True}
            if seul:
                pseudo = f"seul-{os.urandom(6).hex()}"
            if base.joueur_par_pseudo(pseudo):
                return _erreur(409, "Ce pseudo est déjà pris.")
            usage = base.usage_instances()
            numero = min(numeros, key=lambda n: (usage.get(n, 0), n))
            jeton = base64.urlsafe_b64encode(os.urandom(24)).decode("ascii")
            depart = cfg.depart if cfg.competition and cfg.depart is not None else time.time()
            ident = base.creer_joueur(jeton, pseudo, numero, depart, PARCOURS[0])
            # navigateur du testeur, pour le retour (exporter_journal.py) : rien d'autre sur la machine
            base.evenement(ident, "entree", {"navigateur": request.headers.get("user-agent", "")[:200]})
        response.set_cookie(COOKIE, jeton, httponly=True, samesite="strict", max_age=7 * 24 * 3600)
        return {"ok": True, "reprise": False}

    @app.get("/api/etat")
    def etat(request: Request):
        j = joueur_de(request)
        if not j:
            return {"joueur": None, "pret": True}
        return {"joueur": j["pseudo"], "phase": j["phase"], "chrono": chrono(j), "pret": True}

    @app.get("/api/salle")
    def salle(request: Request):
        j = joueur_de(request)
        if not j:
            return _erreur(401, "Session inconnue : rechargez la page.")
        if (g := garde(j, lecture=True)) is not None:
            return g
        s = salles[j["phase"]]
        return s.params(j, etat_de(j, s.id))

    # ------------------------------------------------------------------ actions
    @app.post("/api/action")
    def action(corps: Action, request: Request):
        j = joueur_de(request)
        if not j:
            return _erreur(401, "Session inconnue : rechargez la page.")
        if (g := garde(j)) is not None:
            return g
        s = salles[j["phase"]]
        champs = {"lest": corps.lest, "lieu": corps.lieu, "frequence": corps.frequence}
        gestes = {"contrepoids": {"lest", "lieu"}, "veille": {"frequence"}}.get(s.id, set())
        if any(v is not None for k, v in champs.items() if k not in gestes):
            return _erreur(409, "Action impossible.")
        gestes = {k: champs[k] for k in gestes}
        with base.verrou:
            etat_salle = etat_de(j, s.id)
            try:
                rep = s.action(j, etat_salle, corps.bouton, corps.reglages, **gestes)
            except ActionInvalide:
                return _erreur(409, "Action impossible.")
            base.ecrire_etat(j["id"], s.id, etat_salle)
        return rep

    @app.post("/api/reponse")
    def reponse(corps: Soumission, request: Request):
        j = joueur_de(request)
        if not j:
            return _erreur(401, "Session inconnue : rechargez la page.")
        if (g := garde(j)) is not None:
            return g
        s = salles[j["phase"]]
        with base.verrou:
            etat_salle = etat_de(j, s.id)
            rep = s.reponse(j, etat_salle, corps.texte, corps.confirmer, time.time())
            base.ecrire_etat(j["id"], s.id, etat_salle)
        j = base.joueur_par_jeton(j["jeton"])
        rep["chrono"] = chrono(j)
        return rep

    @app.get("/api/fichier/{nom}")
    def fichier(nom: str, request: Request):
        j = joueur_de(request)
        if not j:
            return _erreur(401, "Session inconnue : rechargez la page.")
        if (g := garde(j)) is not None:
            return g
        s = salles[j["phase"]]
        with base.verrou:
            etat_salle = etat_de(j, s.id)
            f = s.fichier(j, etat_salle, nom)
            if f is None:
                return _erreur(404, "Fichier inconnu.")
            base.ecrire_etat(j["id"], s.id, etat_salle)
        type_ = "text/plain; charset=us-ascii"
        if "gzip" in request.headers.get("accept-encoding", ""):
            return FileResponse(f.chemin, media_type=type_, filename=f.nom,
                                headers={"Content-Encoding": "gzip", "Vary": "Accept-Encoding"})
        return Response(gzip.decompress(f.chemin.read_bytes()), media_type=type_,
                        headers={"Content-Disposition": f'attachment; filename="{f.nom}"', "Vary": "Accept-Encoding"})

    @app.post("/api/sas")
    def sas(request: Request):
        j = joueur_de(request)
        if not j:
            return _erreur(401, "Session inconnue : rechargez la page.")
        if (g := garde(j)) is not None:
            return g
        with base.verrou:
            phase = j["phase"]
            if phase != PARCOURS[-1]:
                s = salles[phase]
                if not s.peut_sortir(etat_de(j, s.id)):
                    return _erreur(409, "Le sas reste fermé.")
                base.maj_joueur(j["id"], phase=PARCOURS[PARCOURS.index(phase) + 1])
            j = base.joueur_par_jeton(j["jeton"])
            s = salles[j["phase"]]
            return {**s.params(j, etat_de(j, s.id)), "chrono": chrono(j)}

    @app.post("/api/evenement")
    def evenement(corps: Evenement, request: Request):
        j = joueur_de(request)
        if not j:
            return _erreur(401, "Session inconnue.")
        if corps.type not in EVENEMENTS_CLIENT:
            return _erreur(400, "Événement inconnu.")
        type_, controles = EVENEMENTS_CLIENT[corps.type]
        detail = _detail_valide(controles, corps.detail or {})
        if detail is None:
            return _erreur(400, "Détail inconnu.")
        if type_ == "survol":
            if "objet" not in detail:
                return _erreur(400, "Objet inconnu.")
            deja = any(e["type"] == "survol" and json.loads(e["detail"]).get("objet") == detail["objet"]
                       for e in base.evenements(j["id"]))
            if deja:
                return {"ok": True}
        base.evenement(j["id"], type_, detail)
        return {"ok": True}

    # ------------------------------------------------------------------ fin de partie
    @app.get("/api/classement")
    def classement_(request: Request):
        if not cfg.competition:
            return _erreur(404, "Inconnu.")
        j = joueur_de(request)
        c = classes()
        lignes, moi = classement.extrait(c, j["id"] if j else None)
        finie = cfg.fin is not None and time.time() >= cfg.fin
        return {
            "finie": finie, "joueurs": len(c), "total": len(PARCOURS),
            "en_jeu": 0 if finie else sum(1 for r in c if r["enigmes"] < len(PARCOURS)),
            "lignes": lignes,
            "moi": {k: moi[k] for k in ("rang", "enigmes", "temps_s", "penalites_s")} if moi else None,
        }

    @app.get("/api/bilan")
    def bilan(request: Request):
        j = joueur_de(request)
        if not j:
            return _erreur(401, "Session inconnue : rechargez la page.")
        with base.verrou:
            ss = base.cx.execute("SELECT t, verdict FROM soumissions WHERE joueur = ? ORDER BY t, id", (j["id"],)).fetchall()
        lignes = classement.bilan(j["depart"], j["fin"], ss, cfg.penalite, PARCOURS)
        fin = j["fin"]
        return {"fini": bool(fin), "bilan": lignes, "penalites_s": j["penalites"],
                "temps_s": (math.floor(fin - j["depart"]) + j["penalites"]) if fin else None}

    @app.api_route("/api/{reste:path}", methods=["GET", "POST"])
    def api_inconnue(reste: str):
        return _erreur(404, "Inconnu.")

    app.mount("/commun", StaticFiles(directory=cfg.client.parent / "commun"), name="commun")
    app.mount("/", StaticFiles(directory=cfg.client, html=True), name="client")
    app.state.base = base
    app.state.config = cfg
    app.state.instances = instances
    return app
