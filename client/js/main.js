import { demarrer } from '/commun/coquille.js';
import { api, ErreurServeur } from './api.js';
import { SonPhare } from './son_phare.js';
import { FICHIERS_PHARE } from './salles/phare.js';
import { Magasin } from './salles/magasin.js';
import { Contrepoids } from './salles/contrepoids.js';
import { Veille } from './salles/veille.js';

const SALLES = { magasin: Magasin, contrepoids: Contrepoids, veille: Veille };
const LIBELLES = { magasin: 'Magasin', contrepoids: 'Monte-charge', veille: 'Chambre de veille' };

let dernier = null;
async function etat() {

	const e = await api.etat();
	if ( e ) dernier = e;
	return dernier;

}

const MAGASIN_NEUTRE = { salle: 'magasin', libelles: [ '', '' ], selecteur: 0, reglages: [ 0, 0, 0 ], piles: [ [], [], [], [] ], fiche: '', drapeaux: {}, livraison: null };
const REFS = Array.from( { length: 10 }, ( _, i ) => String( i ).padStart( 6, '0' ) );
const CONTREPOIDS_NEUTRE = {
	salle: 'contrepoids', cabine: 0, banc: 0, fleau: 0, drapeaux: { resolue: false, levier: false }, livraison: null,
	lests: REFS.map( ( ref, i ) => ( { ref, masse: 1, couleur: [ '#F0E442', '#56B4E9', '#D55E00' ][ i % 3 ] } ) ), lieux: Object.fromEntries( REFS.map( ( ref, i ) => [ ref, `R${ i }` ] ) ),
};
const VEILLE_NEUTRE = {
	salle: 'veille', gris: [ 0, 180 ], fenetre: { debut: 0, n: 1 }, voyants: [ 0 ], drapeaux: { resolue: false }, fin: null,
	fiches: Array.from( { length: 12 }, ( _, i ) => ( { indicatif: `AA00${ String( i ).padStart( 2, '0' ) }`, place: i * 30, fleche: 0 } ) ),
};

await demarrer( {
	nom: 'ESTRAN-1',
	onglet: 'Estran-1',
	ambiance: 'La mer monte au pied du phare, et la porte du bas ne s\'ouvre plus.',
	objectif: 'Estran-1. Signalez votre présence.',
	fonds: {
		debut: { salle: 'magasin', params: MAGASIN_NEUTRE, vues: [ { oeil: [ 0.8, 1.62, 1.4 ], vise: [ 4.4, 1.0, 4.6 ] }, { oeil: [ 0.3, 1.66, 1.1 ], vise: [ 4.2, 1.1, 4.6 ] } ], periode: 70 },
		fin: {
			vues: [ { oeil: [ - 11.9, 7.0, 2.4 ], vise: [ - 9.9, 9.0, 0.9 ] }, { oeil: [ - 12.0, 7.04, 2.2 ], vise: [ - 9.7, 9.5, 1.2 ] } ], periode: 60,
			poser: ( s ) => { if ( s && s.poserTrappe ) { s.poserTrappe( 1 ); s.poserLanterne( 1 ); s.eclatT0 = s.horloge || 0; } },
		},
	},
	neutres: { magasin: MAGASIN_NEUTRE, contrepoids: CONTREPOIDS_NEUTRE, veille: VEILLE_NEUTRE },
	chargement: {
		textures: 300,
		'contrepoids:construction': 320, 'contrepoids:compilation': 1100, 'contrepoids:rendus': 110,
		'veille:construction': 210, 'veille:compilation': 620, 'veille:rendus': 50,
		'magasin:construction': 900, 'magasin:compilation': 870, 'magasin:rendus': 90,
	},
	textures: FICHIERS_PHARE,
	Sound: SonPhare,
	api: {
		accueil: () => api.accueil(),
		async entrer( pseudo ) {

			await api.entree( pseudo, null );
			const e = await etat();
			if ( ! e || ! e.joueur ) throw new ErreurServeur( 'Session non ouverte : vérifiez que les cookies sont autorisés.' );
			return e;

		},
		etat,
		classement: () => api.classement(),
		bilan: () => api.bilan(),
		evenement: ( type, detail ) => api.evenement( type, detail ),
	},
	temps( e, serverNow ) {

		const c = e && e.chrono;
		if ( ! c ) return { ecoule_s: 0, penalites_s: 0, en_cours: true };
		return { ecoule_s: ( ( c.fin ?? serverNow() ) - c.depart ) / 1000 + c.penalites, penalites_s: c.penalites, en_cours: ! c.fin, server_ms: c.maintenant };

	},
	salle: ( e ) => e.phase,
	salles: SALLES,
	libelle: ( id ) => LIBELLES[ id ] || id,
	collageSansCible: ( e ) => e && e.phase === 'veille' ? 'Pour coller, visez l’écran de l’émetteur.' : e && e.phase === 'contrepoids' ? 'Pour coller, visez l’écran du guichet.' : 'Pour coller, visez l’écran du terminal du magasin.',
} );
