const esc = ( t ) => String( t ?? '' ).replace( /[&<>"]/g, ( c ) => ( { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } )[ c ] );

export function duree( s ) {

	s = Math.round( s );
	const h = Math.floor( s / 3600 ), m = Math.floor( s / 60 ) % 60, x = s % 60;
	if ( h ) return m ? `${ h } h ${ String( m ).padStart( 2, '0' ) }` : `${ h } h`;
	if ( m ) return x ? `${ m } min ${ x } s` : `${ m } min`;
	return `${ x } s`;

}

export const chrono = ( s ) => {

	s = Math.max( 0, Math.floor( s ) );
	const h = Math.floor( s / 3600 ), m = String( Math.floor( s / 60 ) % 60 ).padStart( 2, '0' ), x = String( s % 60 ).padStart( 2, '0' );
	return h ? `${ h }:${ m }:${ x }` : `${ m }:${ x }`;

};
export const hms = ( s ) => { s = Math.max( 0, Math.floor( s ) ); return `${ Math.floor( s / 3600 ) }:${ String( Math.floor( s / 60 ) % 60 ).padStart( 2, '0' ) }:${ String( s % 60 ).padStart( 2, '0' ) }`; };
export const nombre = ( n ) => String( n ).replace( /\B(?=(\d{3})+(?!\d))/g, ' ' );

export function lignesEpreuve( P ) {

	return [ P.penalite_s > 0 && `Mauvaise réponse : +${ duree( P.penalite_s ) }`, P.delai_s > 0 && `Une réponse toutes les ${ duree( P.delai_s ) }` ].filter( Boolean );

}

const touche = ( k ) => `<kbd class="touche">${ esc( k ) }</kbd>`;
const souris = ( g ) => `<span class="souris ${ g || '' }"><i></i></span>`;
const pave = ( l ) => `<span class="pave">${ [ ...l ].map( touche ).join( '' ) }</span>`;
function touches( t ) {

	return t.map( ( x ) => typeof x === 'object' ? ( x.pave ? pave( x.pave ) : souris( x.souris ) )
		: x === '+' || x === '-' ? `<span class="plus">${ x }</span>` : x === 'ou' ? '<span class="ou">ou</span>' : touche( x ) ).join( '' );

}

export async function disposition() {

	try {

		const carte = navigator.keyboard && navigator.keyboard.getLayoutMap ? await navigator.keyboard.getLayoutMap() : null;
		const w = carte && carte.get( 'KeyW' );
		return w === 'z' ? 'zqsd' : w === 'w' ? 'wasd' : 'deux';

	} catch ( e ) { return 'deux'; }

}

export function groupes( { clavier = 'deux', gestes = [] } = {} ) {

	const pv = clavier === 'zqsd' ? [ { pave: 'ZQSD' } ] : clavier === 'wasd' ? [ { pave: 'WASD' } ] : [ { pave: 'ZQSD' }, 'ou', { pave: 'WASD' } ];
	const G = [
		{ titre: 'Se déplacer', gestes: [ { t: pv, v: 'marcher' }, { t: [ 'Maj' ], v: 'courir' } ] },
		{ titre: 'Regarder', gestes: [ { t: [ { souris: '' } ], v: 'viser' } ] },
		{ titre: 'Agir', gestes: [ { t: [ 'E', 'ou', { souris: 'clic' } ], v: 'utiliser l\'objet visé' } ] },
		{ titre: 'Pause', gestes: [ { t: [ 'Échap' ], v: 'libérer la souris' }, { t: [ { souris: 'clic' } ], v: 'reprendre' } ] },
		{ titre: 'Lampe', gestes: [ { t: [ 'F' ], v: 'allumer, éteindre' } ] },
		{ titre: 'Son', gestes: [ { t: [ 'M' ], v: 'couper, rétablir' } ] },
	];
	for ( const g of gestes ) {

		let grp = G.find( ( x ) => x.titre === g.groupe );
		if ( ! grp ) { grp = { titre: g.groupe, gestes: [] }; G.push( grp ); }
		grp.gestes.push( { t: g.t, v: g.v } );

	}
	return G;

}

const act = ( k, v ) => `<span class="act"><kbd>${ esc( k ) }</kbd> : ${ esc( v ) }</span>`;
const champ = ( E ) => `<input class="pseudo" id="ui-pseudo" maxlength="24" autocomplete="off" spellcheck="false" placeholder="pseudo" value="${ esc( E.pseudoSaisi || '' ) }">`;
const geste = ( g ) => `<div class="geste"><span>${ touches( g.t ) }</span><span class="v">${ esc( g.v ) }</span></div>`;
const groupe = ( g ) => `<div class="groupe"><span class="k">${ esc( g.titre ) }</span>${ g.gestes.map( geste ).join( '' ) }</div>`;
const s = ( n ) => n > 1 ? 's' : '';
const entrer = ( verbe ) => `<p class="action"><span class="voyant"></span>${ act( 'Entrée', verbe ) }<span class="ou-clic">ou clic</span></p>`;
const enJeu = ( n ) => n ? `${ nombre( n ) } encore en jeu` : 'personne en jeu';

function table( lignes, total ) {

	const tete = '<div class="tete"><span>rang</span><span>pseudo</span><span>énigmes</span><span>temps</span></div>';
	return `<div class="classement">${ tete }${ lignes.map( ( l ) => l.saut
		? '<div class="saut"><span>...</span><span></span><span></span><span></span></div>'
		: `<div class="${ l.moi ? 'moi' : '' }"><span>${ l.rang }</span><span>${ esc( l.pseudo ) }</span><span>${ l.enigmes }/${ total }</span><span>${ l.enigmes ? hms( l.temps_s ) : '-' }</span></div>` ).join( '' ) }</div>`;

}

export function blocsClassement( lignes ) {

	const tete = lignes.slice( 0, 10 ), place = lignes.slice( 10 );
	const blocs = tete.length <= 5 ? [ tete ] : [ tete.slice( 0, 5 ), tete.slice( 5 ) ];
	if ( place.length ) blocs.push( place );
	return blocs;

}

function debut( E, J, competition ) {

	const titres = `<div class="titres"><div class="titre">${ esc( J.nom ) }</div><p class="ambiance">${ esc( J.ambiance ) }</p><p class="objectif">${ esc( J.objectif ) }</p></div>`;
	const epreuve = `<div><span class="k">Épreuve</span><div class="lignes-epreuve">${ lignesEpreuve( E.epreuve ).map( ( l ) => `<div>${ esc( l ) }</div>` ).join( '' ) }</div></div>`;
	const pseudo = E.pseudo
		? `<span class="k">Pseudo</span>${ esc( E.pseudo ) }`
		: `<span class="k">Pseudo</span><span class="voyant"></span>${ champ( E ) }<p style="margin-top:.6em">${ act( 'Entrée', 's\'enregistrer' ) }</p>${ E.message ? `<p class="err">${ esc( E.message ) }</p>` : '' }`;
	let un, trois = `<div>${ pseudo }</div>`, progres = '';
	if ( ! competition ) trois = `<div><span class="k">&nbsp;</span>${ E.etat === 'chargement' ? '<p class="action eteinte">' + act( 'Entrée', 'commencer' ) + '</p>' : '' }</div>`;
	if ( E.etat === 'erreur' ) {

		un = `<div><span class="k">${ esc( E.erreur.titre ) }</span><p class="err" style="margin-top:.3em">${ esc( E.erreur.texte ) }</p></div>`;
		trois = '<div></div>';

	} else if ( E.etat === 'chargement' ) {

		progres = `<div class="progres" style="transform:scaleX(${ E.progression.toFixed( 4 ) })"></div>`;
		un = `<div><span class="k">Chargement</span><div class="chiffres tab" data-v="progression">${ Math.floor( E.progression * 100 ) } %</div></div>`;

	} else if ( E.etat === 'inscription' || E.etat === 'attente' ) {

		un = E.departDans_s == null ? '<div><span class="k">Départ</span><div class="chiffres">donné</div></div>'
			: `<div><span class="k">Départ dans</span><div class="chiffres tab" data-v="decompte">${ chrono( Math.ceil( E.departDans_s ) ) }</div></div>`;

	} else if ( ! competition ) {

		const reprise = E.etat === 'reprise';
		un = reprise ? `<div><span class="k">Votre temps</span><div class="chiffres amb tab" data-v="temps">${ chrono( E.temps_s ) }</div><p class="sous">le chrono a continué</p></div>`
			: '<div><span class="k">Chrono</span><div class="chiffres tab">00:00</div><p class="sous">démarre à l\'entrée</p></div>';
		trois = `<div><span class="k">&nbsp;</span>${ entrer( reprise ? 'reprendre' : 'commencer' ) }</div>`;

	} else {

		const reprise = E.etat === 'reprise';
		un = `<div><span class="k">${ reprise ? 'Votre temps' : 'Départ donné · temps' }</span><div class="chiffres amb tab" data-v="temps">${ chrono( E.temps_s ) }</div></div>`;
		trois = `<div>${ pseudo }${ entrer( reprise ? 'reprendre' : 'entrer' ) }</div>`;

	}
	return `${ E.etat === 'chargement' ? '<div class="noir"></div>' : '' }<div class="voile"></div>${ titres }
		<div class="bandeau debut">${ progres }${ un }${ epreuve }${ trois }</div>`;

}

function finSeul( F, J ) {

	const enigme = ( b, i ) => `<div class="enigme"><span class="k">Énigme ${ i + 1 }</span><div class="salle">${ esc( b.salle ) }</div>
		<div class="chiffres moyen tab">${ chrono( b.duree_s ) }</div>
		<p class="v">${ b.erreurs ? `${ b.erreurs } mauvaise${ s( b.erreurs ) } réponse${ s( b.erreurs ) } · +${ duree( b.penalites_s ) }` : 'aucune mauvaise réponse' }</p></div>`;
	return `<div class="voile"></div>
		<div class="titres fin"><span class="k">${ esc( J.nom ) }</span><div class="titre" style="margin-top:.2em">ÉPREUVE RÉUSSIE</div>
			<div class="gros">${ hms( F.temps_s ) }</div>
			<p style="margin-top:.4em;font-size:1.13em">Temps total${ F.penalites_s ? ` · dont pénalités +${ duree( F.penalites_s ) }` : '' }</p></div>
		<div class="bandeau fin" style="grid-template-columns:repeat(${ F.bilan.length }, auto) 1fr">
			<div class="entete"><span class="k">Bilan</span></div>
			${ F.bilan.map( enigme ).join( '' ) }
		</div>`;

}

function fin( F, J, competition ) {

	if ( ! competition ) return finSeul( F, J );
	const finie = F.etat === 'finie', final = finie || !! F.final;
	const blocs = blocsClassement( F.lignes );
	return `<div class="voile"></div>
		<div class="titres fin"><span class="k">${ esc( J.nom ) }</span><div class="titre" style="margin-top:.2em${ finie ? ';color:var(--clair)' : '' }">${ finie ? 'ÉPREUVE FINIE' : 'ÉPREUVE RÉUSSIE' }</div>
			<div class="gros">${ finie && ! F.enigmes ? '-:--:--' : hms( F.temps_s ) }</div>
			<p style="margin-top:.4em;font-size:1.13em">${ finie ? ( F.enigmes ? `Dernière bonne réponse · ${ F.enigmes } énigme${ s( F.enigmes ) } sur ${ F.total }` : 'Aucune énigme résolue' ) : 'Temps total' }${ F.penalites_s && ( ! finie || F.enigmes ) ? ` · dont pénalités +${ duree( F.penalites_s ) }` : '' }</p>
			<p style="margin-top:.2em;font-size:1.13em">Rang <span class="amb">${ nombre( F.rang ) }</span> sur ${ nombre( F.joueurs ) }</p></div>
		<div class="bandeau fin" style="grid-template-columns:repeat(${ blocs.length }, auto) 1fr">
			<div class="entete"><span class="k">${ final ? 'Classement final' : 'Classement en direct' }</span><span style="color:var(--second)">${ nombre( F.joueurs ) } joueur${ s( F.joueurs ) }${ final ? '' : ` · ${ enJeu( F.en_jeu ) }` }</span></div>
			${ blocs.map( ( b ) => table( b, F.total ) ).join( '' ) }
		</div>`;

}

function commandes( G ) {

	return `<div class="voile bas"></div><div class="bandeau commandes"><div class="entete"><span class="k" style="color:var(--clair)">Commandes</span><span style="color:var(--gris)">${ touche( 'H' ) } fermer</span></div>
		${ G.map( groupe ).join( '' ) }</div>`;

}

const rappel = () => `<div class="rappel">${ act( 'H', 'commandes' ) }</div>`;

export class Ecrans {

	constructor( J ) {

		this.J = J; this.clavier = 'deux'; this.competition = false;
		const mk = ( id ) => { const d = document.createElement( 'div' ); d.id = id; d.className = 'ui'; d.hidden = true; document.body.appendChild( d ); return d; };
		this.el = { debut: mk( 'ui-debut' ), fin: mk( 'ui-fin' ), commandes: mk( 'ui-commandes' ), rappel: mk( 'ui-rappel' ) };
		this.el.commandes.style.pointerEvents = 'none'; this.el.rappel.style.pointerEvents = 'none';
		this.echelle();
		addEventListener( 'resize', () => this.echelle() );
		disposition().then( ( d ) => { this.clavier = d; } );

	}

	echelle() {

		const k = Math.max( 1, Math.min( innerWidth / 1280, innerHeight / 720 ) );
		for ( const e of Object.values( this.el ) ) e.style.setProperty( '--k', k.toFixed( 4 ) );

	}

	debut( E ) {

		const el = this.el.debut, garde = el.querySelector( '#ui-pseudo' );
		const saisi = garde ? garde.value : E.pseudoSaisi, focus = !! garde && document.activeElement === garde;
		el.innerHTML = debut( { ...E, pseudoSaisi: saisi }, this.J, this.competition );
		el.dataset.etat = E.etat;
		el.hidden = false;
		document.body.classList.add( 'ecran-debut' );
		const c = el.querySelector( '#ui-pseudo' );
		if ( c && focus ) { c.focus(); c.setSelectionRange( c.value.length, c.value.length ); }
		return c;

	}

	progres( p, glisse = null ) {

		const f = this.el.debut.querySelector( '.progres' );
		if ( ! f ) { this.maj( 'progression', `${ Math.floor( p * 100 ) } %` ); return; }
		if ( glisse ) {

			f.style.transition = 'none'; f.style.transform = `scaleX(${ p.toFixed( 4 ) })`; void f.offsetWidth;
			f.style.transition = `transform ${ Math.round( glisse.duree ) }ms linear`; f.style.transform = `scaleX(${ glisse.vers.toFixed( 4 ) })`;

		} else { f.style.transition = 'transform 200ms linear'; f.style.transform = `scaleX(${ p.toFixed( 4 ) })`; }
		if ( ! this.suiviProgres ) this.suiviProgres = requestAnimationFrame( () => this.suivreProgres() );

	}

	suivreProgres() {

		const f = this.el.debut.querySelector( '.progres' );
		if ( ! f ) { this.suiviProgres = 0; return; }
		const t = getComputedStyle( f ).transform;
		const x = t && t !== 'none' ? new DOMMatrixReadOnly( t ).a : 1;
		this.maj( 'progression', `${ Math.floor( x * 100 + 1e-6 ) } %` );
		this.suiviProgres = requestAnimationFrame( () => this.suivreProgres() );

	}

	maj( cle, texte ) { for ( const n of document.querySelectorAll( `.ui [data-v="${ cle }"]` ) ) if ( n.textContent !== texte ) n.textContent = texte; }

	fermerDebut() { this.el.debut.hidden = true; this.el.debut.innerHTML = ''; document.body.classList.remove( 'ecran-debut' ); }

	fin( F ) { this.fermerDebut(); this.el.fin.innerHTML = fin( F, this.J, this.competition ); this.el.fin.hidden = false; document.body.classList.add( 'ecran-fin' ); this.commandes( false ); this.rappel( false ); }

	commandes( on, clavier ) {

		if ( on ) this.el.commandes.innerHTML = commandes( groupes( { clavier: clavier || this.clavier, gestes: this.J.gestes || [] } ) );
		this.el.commandes.hidden = ! on;

	}

	get commandesOuvertes() { return ! this.el.commandes.hidden; }

	rappel( on ) { if ( on ) this.el.rappel.innerHTML = rappel(); this.el.rappel.hidden = ! on; }

}
