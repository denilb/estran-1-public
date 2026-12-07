# Estran-1

Escape game en 3D dans le navigateur. Tout tourne sur votre machine.

## Prérequis

- Python 3.10 ou plus récent ([python.org](https://www.python.org/downloads/)).
- Chrome ou Edge récent (conseillés). Safari et Firefox ne sont pas garantis.
- Un clavier et une souris.

## Installation (une fois, connexion internet nécessaire)

Ouvrez un terminal dans ce dossier.

macOS et Linux :

    python3 -m venv .venv
    .venv/bin/python -m pip install -r requirements.txt

Windows :

    py -m venv .venv
    .venv\Scripts\python -m pip install -r requirements.txt

Sous Debian ou Ubuntu, si la première commande échoue : `sudo apt install python3-venv`.

## Lancement

macOS et Linux : `.venv/bin/python lancer.py` ; Windows : `.venv\Scripts\python lancer.py`.

Quand le terminal affiche `PRÊT`, ouvrez http://localhost:8000. Le jeu n'a plus besoin d'internet. Ctrl+C arrête le
serveur.

## Après la partie

Lancez `.venv/bin/python exporter_journal.py` (Windows : `.venv\Scripts\python exporter_journal.py`) : il écrit un
fichier `retour-estran-….json`. Envoyez ce fichier. Il contient vos actions dans le jeu, vos réponses, vos temps,
votre navigateur, votre système et votre version de Python.

## Recommencer une partie

La progression est enregistrée dans le dossier `parties`. Tant qu'il existe, le jeu reprend là où vous l'avez laissé,
même après un arrêt du serveur, et le chrono continue de tourner. Pour repartir de zéro :

1. Arrêtez le serveur (Ctrl+C).
2. Supprimez le dossier `parties`.
3. Relancez le jeu et rechargez la page : l'écran de début propose `commencer` au lieu de `reprendre`.

Le dossier `parties` contient aussi le journal de vos parties. Si vous comptez envoyer un retour, lancez
`exporter_journal.py` avant de le supprimer.
