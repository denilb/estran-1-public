"""Contrôle automatique (GitHub Actions, .github/workflows/verifier.yml) : le jeu démarre et répond sur cette machine.

    python .github/verifier.py      (avec le Python de l'environnement où requirements.txt est installé)

Lancement par lancer.py, « PRÊT », page d'accueil, entrée dans une partie, copie de l'exemple et du fichier complet de
la salle 1 (compressés ou non) et contrôle de leur empreinte. Aucune réponse, aucune solution.
"""

from __future__ import annotations

import gzip
import hashlib
import http.cookiejar
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent


def port_libre() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def ok(condition: bool, message: str):
    if not condition:
        raise SystemExit(f"ÉCHEC : {message}")
    print(f"  ok  {message}", flush=True)


def main():
    port = port_libre()
    base = Path(tempfile.mkdtemp(prefix="estran-verif-")) / "parties.sqlite3"
    env = {**os.environ, "ESTRAN_BASE": str(base), "PYTHONDONTWRITEBYTECODE": "1", "PYTHONIOENCODING": "utf-8"}
    proc = subprocess.Popen([sys.executable, "lancer.py", "--port", str(port)], cwd=RACINE, env=env,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    try:
        sortie = []
        while True:
            ligne = proc.stdout.readline()
            if not ligne:
                raise SystemExit("ÉCHEC : le serveur s'est arrêté avant « PRÊT » :\n" + "".join(sortie))
            sortie.append(ligne)
            if ligne.strip() == "PRÊT":
                break
        ok(True, f"lancer.py : PRÊT (Python {sys.version.split()[0]}, {sys.platform})")
        url = f"http://127.0.0.1:{port}"
        for _ in range(300):
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
                if s.connect_ex(("127.0.0.1", port)) == 0:
                    break
            time.sleep(0.1)
        ouvreur = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

        def requete(chemin, corps=None, compresse=False):
            entetes = {"Accept-Encoding": "gzip" if compresse else "identity"}
            donnees = None
            if corps is not None:
                donnees, entetes["Content-Type"] = json.dumps(corps).encode(), "application/json"
            r = ouvreur.open(urllib.request.Request(url + chemin, data=donnees, headers=entetes), timeout=60)
            contenu = r.read()
            if r.headers.get("Content-Encoding") == "gzip":
                contenu = gzip.decompress(contenu)
            return r.status, r.headers, contenu

        statut, _, page = requete("/")
        ok(statut == 200 and b"<title>Estran-1</title>" in page, "page d'accueil")
        for chemin in ("/js/main.js", "/commun/coquille.js", "/vendor/three/build/three.webgpu.js"):
            ok(requete(chemin)[0] == 200, f"script {chemin}")
        accueil = json.loads(requete("/api/accueil")[2])
        ok(accueil["pret"] is True and accueil["competition"] is False, "accueil : joueur seul, prêt")
        ok(json.loads(requete("/api/entree", {"pseudo": None})[2])["ok"] is True, "entrée dans une partie")
        etat = json.loads(requete("/api/etat")[2])
        ok(etat["phase"] == "magasin", "première salle")
        ok(json.loads(requete("/api/salle")[2])["salle"] == "magasin", "salle chargée")
        numero = json.loads((RACINE / "data" / "instances.json").read_text(encoding="utf-8"))["instances"][0]
        for nom in ("exemple", "journal"):
            local = RACINE / "data" / "magasin" / f"{numero:03d}" / f"{nom}.txt.gz"
            attendu = hashlib.sha256(gzip.decompress(local.read_bytes())).hexdigest()
            for compresse in (True, False):
                statut, entetes, contenu = requete(f"/api/fichier/{nom}", compresse=compresse)
                ok(statut == 200 and f"magasin-{nom}.txt" in entetes.get("Content-Disposition", "")
                   and hashlib.sha256(contenu).hexdigest() == attendu,
                   f"copie du fichier {nom} ({'compressée' if compresse else 'non compressée'}, {len(contenu)} octets)")
        print("VÉRIFICATION RÉUSSIE")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()


if __name__ == "__main__":
    main()
