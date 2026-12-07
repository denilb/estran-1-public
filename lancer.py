"""Lance Estran-1 sur cette machine : python lancer.py [--port 8000], puis ouvrir http://localhost:8000

Le serveur n'écoute que sur 127.0.0.1 : aucun autre ordinateur ne peut s'y connecter.
"""

import sys

if sys.version_info < (3, 10):
    sys.exit("Estran-1 demande Python 3.10 ou plus récent.")

import argparse
import socket

for flux in (sys.stdout, sys.stderr):
    try:
        flux.reconfigure(errors="replace")
    except (AttributeError, ValueError):
        pass


def main():
    p = argparse.ArgumentParser(description="Lance Estran-1 sur cette machine.")
    p.add_argument("--port", type=int, default=8000, help="port local (défaut : 8000)")
    a = p.parse_args()
    try:
        import uvicorn

        from serveur import config
        from serveur.app import creer_app, verifier
    except ImportError as e:
        sys.exit(f"Il manque un paquet ({e.name}). Installez-les : python -m pip install -r requirements.txt")

    cfg = config.lire()
    instances, problemes = verifier(cfg)
    if problemes:
        print("PAS PRÊT : des fichiers manquent ou ont changé.")
        for ligne in problemes[:20]:
            print("  " + ligne)
        if len(problemes) > 20:
            print(f"  … et {len(problemes) - 20} autres")
        print("Téléchargez à nouveau le dossier complet.")
        sys.exit(1)
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        if s.connect_ex(("127.0.0.1", a.port)) == 0:
            sys.exit(f"Le port {a.port} est déjà pris. Essayez : python lancer.py --port {a.port + 1}")
    app = creer_app(cfg, instances)
    print("PRÊT")
    print(f"Ouvrez http://localhost:{a.port} dans le navigateur. Ctrl+C pour arrêter.", flush=True)
    uvicorn.run(app, host="127.0.0.1", port=a.port, log_level="warning")


if __name__ == "__main__":
    main()
