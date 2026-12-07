export class ErreurServeur extends Error {}

let generation = 0;

function verifier(objet, forme, chemin = 'réponse') {
  if (forme === 'tout') return;
  if (typeof forme === 'string') {
    const ok = forme === 'tableau' ? Array.isArray(objet)
      : forme === 'entier' ? Number.isInteger(objet)
      : forme === 'nul|entier' ? objet === null || Number.isInteger(objet)
      : forme === 'nul|objet' ? objet === null || (typeof objet === 'object' && !Array.isArray(objet))
      : typeof objet === forme;
    if (!ok) throw new ErreurServeur(`${chemin} : ${forme} attendu`);
    return;
  }
  if (typeof objet !== 'object' || objet === null) throw new ErreurServeur(`${chemin} : objet attendu`);
  for (const [cle, sous] of Object.entries(forme)) verifier(objet[cle], sous, `${chemin}.${cle}`);
}

async function requete(methode, chemin, corps, forme) {
  let r;
  try {
    r = await fetch(chemin, {
      method: methode,
      headers: corps ? { 'Content-Type': 'application/json' } : {},
      body: corps ? JSON.stringify(corps) : undefined,
      cache: 'no-store',
      credentials: 'same-origin',
    });
  } catch (e) {
    throw new ErreurServeur('Le serveur ne répond pas.');
  }
  let donnees;
  try {
    donnees = await r.json();
  } catch (e) {
    throw new ErreurServeur(`Réponse illisible du serveur (${r.status}).`);
  }
  if (!r.ok) throw new ErreurServeur(donnees && typeof donnees.erreur === 'string' ? donnees.erreur : `Erreur ${r.status}.`);
  if (forme) verifier(donnees, forme);
  return donnees;
}

const CHRONO = { depart: 'number', maintenant: 'number', penalites: 'number', fin: 'tout' };

export const api = {
  async etat() {
    const g = generation;
    const d = await requete('GET', '/api/etat', null, {});
    if (d.joueur) verifier(d, { joueur: 'string', phase: 'string', chrono: CHRONO });
    return g === generation ? d : null;
  },
  accueil() {
    return requete('GET', '/api/accueil', null, {
      heure: 'number', competition: 'boolean', pret: 'boolean', entre: 'boolean', fini: 'boolean',
      epreuve: { penalite_s: 'number', delai_s: 'number' },
    });
  },
  classement() {
    return requete('GET', '/api/classement', null, { finie: 'boolean', joueurs: 'entier', en_jeu: 'entier', total: 'entier', lignes: 'tableau', moi: 'nul|objet' });
  },
  bilan() {
    return requete('GET', '/api/bilan', null, { fini: 'boolean', bilan: 'tableau', penalites_s: 'number' });
  },
  entree(pseudo, salle) {
    generation++;
    return requete('POST', '/api/entree', { pseudo, salle: salle ?? null }, { ok: 'boolean' });
  },
  salle() {
    return requete('GET', '/api/salle', null, { salle: 'string' });
  },
  action(bouton, reglages) {
    generation++;
    return requete('POST', '/api/action', { bouton, reglages: reglages ?? null }, 'tout');
  },
  geste(bouton, champs) {
    generation++;
    return requete('POST', '/api/action', { bouton, ...(champs || {}) }, 'tout');
  },
  reponse(texte, confirmer) {
    generation++;
    return requete('POST', '/api/reponse', { texte, confirmer }, { etat: 'string' });
  },
  sas() {
    generation++;
    return requete('POST', '/api/sas', null, { salle: 'string', chrono: CHRONO });
  },
  evenement(type, detail) {
    requete('POST', '/api/evenement', { type, detail: detail ?? {} }).catch(() => {});
  },
  async fichier(nom) {
    generation++;
    let r;
    try {
      r = await fetch(`/api/fichier/${nom}`, { cache: 'no-store', credentials: 'same-origin' });
    } catch (e) {
      throw new ErreurServeur('Le serveur ne répond pas.');
    }
    if (!r.ok) throw new ErreurServeur(`Copie impossible (${r.status}).`);
    const blob = await r.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const dispo = /filename="?([\w.-]+)"?/.exec(r.headers.get('content-disposition') || '');
    a.download = dispo ? dispo[1] : `magasin-${nom}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  },
};

export { verifier };
