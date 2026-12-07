import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { api } from '../api.js';
import { box, lettre } from '/commun/joueur.js';
import { mesh, merge, mat, boxUV, scaleUVByNormal } from '/commun/geo.js';
import { canvasTexture, MONO, COND } from '/commun/textures.js';
import { fond, fit, scan, message as ecranMessage, COULEURS } from '/commun/ecrans.js';
import { tremieDuPalier, PALIER, TREMIE, PIECE, LANTERNE_TREMIE } from '../puits.js';
import { PLAYER } from '/commun/joueur.js';
import { construireCabine, materiauxCabine, CABINE } from '../cabine.js';
import { materiauxPhare, maconnerie, plancher, plafondBois, lanterne, cable, tonneau, seau, cordage, teinter, PEINTURES } from './phare.js';
import { P } from '/commun/materiaux.js';

const Y = PALIER;
const V = ( x, y, z ) => new THREE.Vector3( x, y, z );
const DIGIT = /^(Digit|Numpad)([0-9])$/;
const { x0: X0, x1: X1, z0: Z0, z1: Z1, h: H } = PIECE;
const BANC = { x: - 12.7, z: - 0.7, pivot: 1.75, bras: 0.8, butee: 0.1 };
const POSTE_BANC = { x: - 12.3, z: 0.85 };
const RAT = { x: - 10.95, z: 0.85, pas: 0.28, y: [ 1.55, 1.05 ] };
const NAC = { x: - 16.62, z: [ 4.45, 4.95 ], y: 1.32 };
const TERM = { x: - 11.4, z: Z1 - 0.3 };
const LIV = { x: [ - 13.45, - 13.0 ], z: 5.72, y: 0.95 };
const LEVIER = { haut: 0.87, bas: - 0.87, course: 0.32, rebond: 0.3, retour: 0.45 };
const TRAPPE_LIV = { x0: - 13.75, x1: - 12.7, y0: 0.95, y1: 1.53, fond: 6.8 };
const LANTERNES = [ LANTERNE_TREMIE, [ - 13.4, 0.2, 9 ], [ - 15.0, 3.6, 8 ], [ - 12.3, 4.5, 8 ] ];
const LEST = { l: 0.22, h: 0.26, p: 0.09, anneau: 0.06 };
const HAUT = LEST.anneau + LEST.h;
const YB = - HAUT + 0.035;
const RAIES = { '#F0E442': [], '#56B4E9': [ 0 ], '#D55E00': [ - 0.011, 0.011 ] };
const BAC = { y: 0.1, x0: - 12.42, x1: - 11.38, x: [ [ - 12.02, - 12.25 ], [ - 11.78, - 11.55 ] ] };
const TENUES = {
	a: { p: V( 0.25, - 0.13, - 0.56 ), r: new THREE.Euler( 0.1, - 0.55, 0.04 ) },
	b: { p: V( 0.0, - 0.1, - 0.62 ), r: new THREE.Euler( 0.3, 0, 0 ) },
	c: { p: V( 0.2, - 0.3, - 0.5 ), r: new THREE.Euler( 0.6, - 0.35, 0.05 ) },
};
const fmt = ( n ) => String( n ).replace( /\B(?=(\d{3})+(?!\d))/g, ' ' );

function verifierParams( p ) {

	const lest = ( l ) => l && typeof l.ref === 'string' && /^\d{6}$/.test( l.ref ) && Number.isInteger( l.masse ) && /^#[0-9A-Fa-f]{6}$/.test( l.couleur );
	const ok = Number.isInteger( p.cabine ) && Number.isInteger( p.banc ) && Array.isArray( p.lests ) && p.lests.length === 10 && p.lests.every( lest )
		&& p.lieux && typeof p.lieux === 'object' && [ - 1, 0, 1 ].includes( p.fleau ) && p.drapeaux && typeof p.drapeaux === 'object'
		&& ( p.livraison === null || ( Array.isArray( p.livraison ) && p.livraison.length === 2 && p.livraison.every( lest ) ) );
	if ( ! ok ) throw new Error( 'Paramètres de salle inattendus.' );

}

function verifierReponse( r ) {

	if ( ! r || typeof r.lieux !== 'object' || ! [ - 1, 0, 1 ].includes( r.fleau ) ) throw new Error( 'Réponse inattendue du banc.' );

}

function ecran( W, H, draw ) {

	const c = document.createElement( 'canvas' ); c.width = W; c.height = H;
	const g = c.getContext( '2d' );
	const tex = canvasTexture( c );
	const redraw = () => { draw( g, W, H ); tex.needsUpdate = true; };
	redraw();
	return { tex, redraw };

}

function materiauEcran( tex, k = 1.1 ) {

	const m = new THREE.MeshStandardMaterial( { color: 0x030303, roughness: 0.6, metalness: 0 } );
	m.emissiveMap = tex; m.emissive = new THREE.Color( 1, 1, 1 ); m.emissiveIntensity = k;
	return m;

}

const lisse = ( u ) => u * u * ( 3 - 2 * u );

export class Contrepoids {

	constructor( ctx ) {

		Object.assign( this, ctx );
		this.vertical = true;
		this.fog = { color: 0x0a0e10, density: 0.03 };
		this.environmentIntensity = 0.8;
		this.dust = { bounds: { x0: X0, x1: X1, y0: Y, y1: Y + H, z0: Z0, z1: Z1 }, neons: LANTERNES.map( ( [ x, z ] ) => ( { x, y: Y + H - 0.76, z } ) ) };
		this.cols = []; this.compil = [];
		this.lests = new Map();
		this.places = [];
		this.tweens = [];
		this.occupe = false;
		this.tenue = TENUES.a;

	}

	async prefetch( params ) {

		const p = params && params.salle ? params : await api.salle();
		if ( p.salle !== 'contrepoids' ) throw new Error( 'Salle inattendue.' );
		verifierParams( p );
		this.params = p;

	}

	environment() {

		const env = new THREE.Scene(), cx = ( X0 + X1 ) / 2, cz = ( Z0 + Z1 ) / 2;
		const b = new THREE.Mesh( new THREE.BoxGeometry( X1 - X0, H, Z1 - Z0 ), new THREE.MeshBasicMaterial( { color: 0x07090a, side: THREE.BackSide } ) );
		b.position.set( 0, H / 2 - 1.64, 0 ); env.add( b );
		for ( const [ x, z ] of LANTERNES ) {

			const l = new THREE.Mesh( new THREE.SphereGeometry( 0.12, 12, 8 ), new THREE.MeshBasicMaterial( { color: new THREE.Color( 4, 2.4, 1.0 ) } ) );
			l.position.set( x - cx, H - 0.76 - 1.64, z - cz ); env.add( l );

		}
		return env;

	}

	build() {

		const p = this.params;
		const g = this.group = new THREE.Group(); g.name = 'contrepoids';
		const M = this.M, Mx = this.Mx = materiauxPhare( this.T, this.X, { maree: null, sol: Y } );
		const peint = ( preset ) => ( { m: M.paint, prep: ( geo ) => P( geo, preset ) } );
		const chene = ( c ) => ( { m: Mx.chene, prep: ( geo ) => teinter( geo, c ) } );
		this.G = {
			chene: chene( 0x8a7560 ), cheneSombre: chene( 0x5e4f40 ), equipement: peint( PEINTURES.equipement ), pont: peint( PEINTURES.pont ),
			ferNoir: peint( PEINTURES.grille ), fonte: peint( { color: 0x2c2e2f, rust: 0.3, chips: 0.08, scale: 1.4 } ),
			fer: { m: Mx.fer }, laiton: { m: Mx.laiton }, acier: { m: M.bolts }, suie: { m: Mx.suie }, joint: { m: Mx.joint },
			sable: { m: new THREE.MeshStandardMaterial( { color: 0x8c7b5c, roughness: 1, metalness: 0 } ) },
			email: { m: new THREE.MeshStandardMaterial( { color: 0xd9d2bf, roughness: 0.55, metalness: 0 } ) },
		};
		this.kit = ( geo, matiere, opts ) => mesh( matiere.prep ? matiere.prep( geo ) : geo, matiere.m, opts );
		this.etat = {
			cabine: p.cabine, banc: p.banc, drapeaux: { ...p.drapeaux }, fleau: p.fleau,
			champs: [ '', '' ], champ: 0, confirmation: null, terminal: null, envoi: false, curseur: true,
		};
		this.volume = ( x0, y0, z0, x1, y1, z1, m, { collision = true, parent = g, cast = true } = {} ) => {

			const geo = boxUV( x1 - x0, y1 - y0, z1 - z0 );
			const o = m.isMaterial ? mesh( geo, m, { cast } ) : this.kit( geo, m, { cast } );
			o.position.set( ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, ( z0 + z1 ) / 2 ); parent.add( o );
			if ( collision ) this.cols.push( box( x0, y0, z0, x1, y1, z1 ) );
			return o;

		};
		this.construirePiece( g );
		this.construireAccessoires( g );
		this.construireBanc( g );
		this.construireRatelier( g );
		this.construireNacelle( g );
		this.construireCabine( g );
		this.construireGuichet( g );
		this.construireLumieres( g );
		this.puits = tremieDuPalier( g, { M: this.M, Mx: this.Mx } );
		this.cols.push( ...this.puits.colliders );
		for ( const [ i, info ] of p.lests.entries() ) this.creerLest( info, `lest${ i + 1 }`, false );
		if ( p.livraison ) p.livraison.forEach( ( info, k ) => this.creerLest( info, `lest${ 'AB'[ k ] }`, true ) );
		this.appliquerLieux( p.lieux, true );
		this.angle = this.cibleAngle( p.fleau ); this.vitesse = 0; this.verrou = p.fleau === 0 ? 1 : 0;
		this.majBanc();
		return g;

	}

	construirePiece( g ) {

		const Mx = this.Mx, G = this.G, T = TREMIE, L = TRAPPE_LIV, R = 0.055;
		g.add( mesh( plancher( { x0: X0, x1: X1, z0: Z0, z1: Z1, y: Y, trous: [ T ] } ), Mx.planche, { cast: false } ) );
		for ( const [ x0, z0, x1, z1 ] of [ [ X0, Z0, T.x0, Z1 ], [ T.x1, Z0, X1, Z1 ], [ T.x0, Z0, T.x1, T.z0 ], [ T.x0, T.z1, T.x1, Z1 ] ] ) this.cols.push( box( x0, Y - 0.2, z0, x1, Y, z1 ) );
		g.add( mesh( plafondBois( { x0: X0, x1: X1, z0: Z0, z1: Z1, y: Y + H, germe: 21 } ), Mx.planche, { cast: false } ) );
		this.volume( X0 - 0.35, Y + H + 0.035, Z0 - 0.35, X1 + 0.35, Y + H + 0.2, Z1 + 0.35, G.joint, { collision: false, cast: false } );
		const pan = ( x, y, z, n, longueur, hauteur, germe ) => g.add( mesh( maconnerie( { longueur, hauteur, origine: V( x, y, z ), normale: n, germe } ), Mx.pierre, { cast: false } ) );
		const zb0 = CABINE.z0 - 0.1, zb1 = CABINE.z1 + 0.1;
		pan( X0, Y, Z0, V( 0, 0, 1 ), X1 - X0, H, 31 );
		pan( X1, Y, Z0, V( - 1, 0, 0 ), Z1 - Z0, H, 34 );
		pan( X1, Y, Z1, V( 0, 0, - 1 ), X1 - L.x1, H, 32 );
		pan( L.x0, Y, Z1, V( 0, 0, - 1 ), L.x0 - X0, H, 35 );
		pan( L.x1, Y, Z1, V( 0, 0, - 1 ), L.x1 - L.x0, L.y0, 36 );
		pan( L.x1, Y + L.y1, Z1, V( 0, 0, - 1 ), L.x1 - L.x0, H - L.y1, 37 );
		pan( X0, Y, Z1, V( 1, 0, 0 ), Z1 - zb1, H, 33 );
		pan( X0, Y, zb0, V( 1, 0, 0 ), zb0 - Z0, H, 38 );
		pan( X0, Y + CABINE.h, zb1, V( 1, 0, 0 ), zb1 - zb0, H - CABINE.h, 39 );
		const j = { collision: false, cast: false };
		this.volume( X0 - 0.35, Y, Z0 - 0.35, X1 + 0.35, Y + H, Z0 - R, G.joint, j );
		this.volume( X1 + R, Y, Z0 - 0.35, X1 + 0.35, Y + H, Z1 + 0.35, G.joint, j );
		this.volume( X0 - 0.35, Y, Z1 + R, L.x0, Y + H, Z1 + 0.35, G.joint, j );
		this.volume( L.x1, Y, Z1 + R, X1 + 0.35, Y + H, Z1 + 0.35, G.joint, j );
		this.volume( L.x0, Y, Z1 + R, L.x1, Y + L.y0, Z1 + 0.35, G.joint, j );
		this.volume( L.x0, Y + L.y1, Z1 + R, L.x1, Y + H, Z1 + 0.35, G.joint, j );
		this.volume( X0 - 0.35, Y, Z0 - 0.35, X0 - R, Y + H, zb0, G.joint, j );
		this.volume( X0 - 0.35, Y, zb1, X0 - R, Y + H, Z1 + 0.35, G.joint, j );
		this.volume( X0 - 0.35, Y + CABINE.h, zb0, X0 - R, Y + H, zb1, G.joint, j );
		this.cols.push( box( X0, Y, Z0 - 0.3, X1, Y + H, Z0 ), box( X0, Y, Z1, X1, Y + H, Z1 + 0.3 ), box( X1, Y, Z0, X1 + 0.3, Y + H, Z1 ),
			box( X0 - 0.3, Y, Z0, X0, Y + H, zb0 ), box( X0 - 0.3, Y, zb1, X0, Y + H, Z1 ) );
		const taille = [];
		const pierre = ( w, h, d, x, y, z, k ) => taille.push( { g: scaleUVByNormal( new RoundedBoxGeometry( w, h, d, 2, 0.025 ), w, h, d ), m: mat( x, y, z ), c: new THREE.Color( 0.8 * k, 0.79 * k, 0.78 * k ) } );
		for ( const [ z, k ] of [ [ zb0 - 0.13, 1 ], [ zb1 + 0.13, 0.96 ] ] ) for ( let y = 0, i = 0; y < CABINE.h - 0.01; y += 0.6, i ++ ) pierre( 0.2, Math.min( 0.58, CABINE.h - y - 0.02 ), 0.26, X0 - 0.06, Y + y + Math.min( 0.58, CABINE.h - y - 0.02 ) / 2, z, k * ( 0.95 + 0.05 * ( i % 2 ) ) );
		pierre( 0.2, 0.36, zb1 - zb0 + 0.52, X0 - 0.06, Y + CABINE.h + 0.18, ( zb0 + zb1 ) / 2, 1.02 );
		g.add( mesh( merge( taille, { color: true } ), Mx.pierre ) );
		const cadre = [];
		for ( const [ w, h, x, y ] of [ [ L.x1 - L.x0 + 0.08, 0.04, ( L.x0 + L.x1 ) / 2, L.y1 + 0.02 ], [ 0.04, L.y1 - L.y0, L.x0 - 0.02, ( L.y0 + L.y1 ) / 2 ], [ 0.04, L.y1 - L.y0, L.x1 + 0.02, ( L.y0 + L.y1 ) / 2 ] ] )
			cadre.push( { g: new THREE.BoxGeometry( w, h, 0.03 ), m: mat( x, Y + y, Z1 - 0.012 ) } );
		g.add( this.kit( merge( cadre ), G.ferNoir ) );

	}

	construireAccessoires( g ) {

		const M = this.M, Mx = this.Mx;
		for ( const [ x, z ] of LANTERNES ) cable( g, M, Mx, [ [ x, Y + H - 0.28, z ], [ x, Y + H - 0.28, Z0 + 0.2 ], [ x, Y + 2.8, Z0 + 0.08 ] ], 0.012 );
		const sol = new THREE.Group(); sol.position.y = Y; g.add( sol );
		tonneau( sol, Mx, - 8.75, - 1.4, 0.3 );
		seau( sol, Mx, - 9.4, - 1.6 );
		cordage( sol, Mx, - 16.4, - 1.3 );
		this.cols.push( box( - 9.1, Y, - 1.75, - 8.4, Y + 0.86, - 1.05 ), box( - 16.7, Y, - 1.6, - 16.1, Y + 0.3, - 1.0 ) );

	}

	construireBanc( g ) {

		const G = this.G, b = BANC;
		this.volume( b.x - 0.3, Y, b.z - 0.3, b.x + 0.3, Y + 0.08, b.z + 0.3, G.chene );
		this.volume( b.x - 0.1, Y + 0.08, b.z - 0.1, b.x + 0.1, Y + 0.16, b.z + 0.1, G.pont, { collision: false } );
		this.volume( b.x - 0.06, Y + 0.16, b.z - 0.06, b.x + 0.06, Y + b.pivot - 0.04, b.z + 0.06, G.pont );
		this.cols.push( box( b.x - 0.3, Y, b.z - 0.3, b.x + 0.3, Y + b.pivot, b.z + 0.3 ) );
		const cadran = this.kit( new THREE.CircleGeometry( 0.11, 32, Math.PI * 0.15, Math.PI * 0.7 ), G.email );
		cadran.position.set( b.x, Y + b.pivot - 0.02, b.z + 0.07 ); g.add( cadran );
		const bord = this.kit( new THREE.TorusGeometry( 0.11, 0.006, 6, 32, Math.PI * 0.7 ).rotateZ( Math.PI * 0.15 ), G.laiton ); bord.position.copy( cadran.position ); g.add( bord );
		const repere = this.kit( new THREE.BoxGeometry( 0.006, 0.03, 0.004 ), G.suie ); repere.position.set( b.x, Y + b.pivot + 0.08, b.z + 0.074 ); g.add( repere );
		const fleau = this.fleau = new THREE.Group(); fleau.name = 'fléau'; fleau.position.set( b.x, Y + b.pivot, b.z ); g.add( fleau );
		fleau.add( this.kit( new THREE.BoxGeometry( 2 * b.bras + 0.1, 0.07, 0.06 ), G.laiton ) );
		const aiguille = this.kit( new THREE.BoxGeometry( 0.008, 0.11, 0.006 ), G.suie ); aiguille.position.set( 0, 0.055 + 0.035, 0.075 );
		fleau.add( aiguille );
		const pene = this.pene = this.kit( new THREE.BoxGeometry( 0.05, 0.035, 0.12 ), G.laiton );
		pene.position.set( b.x, Y + b.pivot, b.z + 0.14 ); g.add( pene );
		const ref = this.masseRef = new THREE.Group(); ref.name = 'masse de référence'; g.add( ref );
		ref.add( this.kit( new THREE.CylinderGeometry( 0.008, 0.008, 0.25 ), G.fer ).translateY( - 0.125 ) );
		const fonteRef = this.kit( scaleUVByNormal( new RoundedBoxGeometry( 0.38, 0.34, 0.22, 2, 0.02 ), 0.38, 0.34, 0.22 ), G.fonte ); fonteRef.position.y = - 0.25 - 0.17; ref.add( fonteRef );
		const plaque = this.plaqueBanc = this.plaqueMasse( this.etat.banc );
		plaque.position.set( 0, - 0.42, 0.11 + 0.004 ); ref.add( plaque );
		const pal = this.palonnier = new THREE.Group(); pal.name = 'palonnier'; g.add( pal );
		pal.add( this.kit( new THREE.CylinderGeometry( 0.008, 0.008, 0.25 ), G.fer ).translateY( - 0.125 ) );
		const barre = this.kit( new THREE.BoxGeometry( 0.42, 0.035, 0.04 ), G.fer ); barre.position.y = - 0.26; pal.add( barre );
		this.crochets = [ - 0.15, 0.15 ].map( ( dx, k ) => {

			const c = this.creerCrochet( `crochet du banc ${ k + 1 }` );
			c.g.position.set( dx, - 0.26 - 0.13, 0 ); pal.add( c.g );
			return c;

		} );
		const bx0 = BAC.x0, bx1 = BAC.x1, bz0 = b.z - 0.35, bz1 = b.z + 0.25;
		this.volume( bx0, Y, bz0, bx1, Y + 0.02, bz1, G.cheneSombre, { collision: false } );
		for ( const [ x0, x1, z0, z1 ] of [ [ bx0, bx1, bz0, bz0 + 0.02 ], [ bx0, bx1, bz1 - 0.02, bz1 ], [ bx0, bx0 + 0.02, bz0, bz1 ], [ bx1 - 0.02, bx1, bz0, bz1 ] ] )
			this.volume( x0, Y, z0, x1, Y + BAC.y, z1, G.cheneSombre, { collision: false } );
		this.volume( bx0 + 0.02, Y + 0.02, bz0 + 0.02, bx1 - 0.02, Y + BAC.y - 0.03, bz1 - 0.02, G.sable, { collision: false, cast: false } );
		this.cols.push( box( b.x - b.bras - 0.25, Y, b.z - 0.2, b.x - b.bras + 0.25, Y + 1.6, b.z + 0.2 ) );
		this.crochets.forEach( ( c, k ) => this.inter.add( {
			id: `crochet${ k + 1 }`, name: 'Crochet', root: c.g, parts: [ c.g ], anchor: V( 0, - 0.12, 0 ),
			led: { parent: c.g, position: V( 0, 0.17, 0.02 ), radius: 0.006 },
			state: () => this.etatCrochet( `B${ k + 1 }` ),
			onE: () => this.poser( `B${ k + 1 }` ),
		} ) );

	}

	creerCrochet( nom ) {

		const G = this.G;
		const c = new THREE.Group(); c.name = nom;
		const tige = this.kit( new THREE.CylinderGeometry( 0.008, 0.008, 0.1 ), G.fer ); tige.position.y = 0.11; c.add( tige );
		const oeil = this.kit( new THREE.TorusGeometry( 0.016, 0.005, 6, 12 ), G.fer ); oeil.position.y = 0.175; c.add( oeil );
		const j = this.kit( new THREE.TorusGeometry( 0.032, 0.008, 8, 20, Math.PI * 1.45 ), G.fer );
		j.rotation.set( 0, Math.PI / 2, Math.PI * 1.05 ); j.position.y = 0.032; c.add( j );
		const linguet = new THREE.Group(); linguet.position.set( 0, 0.064, - 0.006 ); c.add( linguet );
		const lame = this.kit( new THREE.BoxGeometry( 0.006, 0.006, 0.052 ), G.acier ); lame.position.z = 0.026; lame.rotation.x = 0.0; linguet.add( lame );
		const fantome = new THREE.Mesh( new THREE.BoxGeometry( LEST.l, HAUT, LEST.p ), new THREE.MeshBasicMaterial( { transparent: true, opacity: 0, depthWrite: false } ) );
		fantome.position.y = - HAUT / 2; fantome.userData.noHighlight = true; fantome.userData.noFuse = true; c.add( fantome );
		const r = { g: c, linguet, ouvert: 1 };
		this.poserLinguet( r, 1 );
		return r;

	}

	poserLinguet( c, ouvert ) { c.ouvert = ouvert; c.linguet.rotation.x = - 0.15 - 0.85 * ouvert; }

	plaqueMasse( valeur ) {

		const c = document.createElement( 'canvas' ); c.width = 512; c.height = 300;
		const k = c.getContext( '2d' ), tex = canvasTexture( c );
		const m = new THREE.Mesh( new THREE.PlaneGeometry( 0.34, 0.2 ), new THREE.MeshStandardMaterial( { map: tex, roughness: 0.9 } ) );
		m.userData.noFuse = true;
		m.userData.ecrire = ( v ) => {

			k.fillStyle = '#c8c3b6'; k.fillRect( 0, 0, 512, 300 );
			k.strokeStyle = '#3a3630'; k.lineWidth = 8; k.strokeRect( 10, 10, 492, 280 );
			k.fillStyle = '#2a2723'; k.textAlign = 'center'; k.textBaseline = 'alphabetic';
			fit( k, 'MASSE', 256, 100, 440, 62, 800, COND );
			fit( k, fmt( v ), 256, 225, 470, 120, 800, COND );
			tex.needsUpdate = true;

		};
		m.userData.ecrire( valeur );
		return m;

	}

	cibleAngle( f ) { return f === - 1 ? BANC.butee : f === 1 ? - BANC.butee : 0; }

	bout( s ) { const a = this.fleau.rotation.z; return V( BANC.x + s * BANC.bras * Math.cos( a ), Y + BANC.pivot + s * BANC.bras * Math.sin( a ), BANC.z ); }
	pointCrochet( k ) { return this.bout( 1 ).add( V( k ? 0.15 : - 0.15, - 0.26 - 0.13, 0 ) ); }

	majBanc() {

		this.fleau.rotation.z = this.angle;
		this.masseRef.position.copy( this.bout( - 1 ) );
		this.palonnier.position.copy( this.bout( 1 ) );
		this.pene.position.z = BANC.z + 0.14 - 0.09 * this.verrou;
		for ( const o of this.lests.values() ) if ( ! o.anim && ( o.lieu === 'B1' || o.lieu === 'B2' ) ) o.g.position.copy( this.pointCrochet( o.lieu === 'B1' ? 0 : 1 ) );

	}

	fleauVers( f ) {

		this.etat.fleau = f;
		if ( f !== 0 && this.verrou > 0 ) { this.verrou = 0; this.sound.blip( this.posBanc() ); }
		this.verrouAttendu = f === 0;

	}

	posBanc() { return V( BANC.x, Y + BANC.pivot, BANC.z ); }

	messageFleau() {

		const f = this.etat.fleau;
		if ( f === 0 ) this.feedback( 'Le fléau se verrouille à l\'horizontale.', 'ok' );
		else this.feedback( f < 0 ? 'Le fléau penche côté masse.' : 'Le fléau penche côté crochets.' );

	}

	construireRatelier( g ) {

		const G = this.G;
		this.volume( RAT.x + 0.12, Y, RAT.z - 0.8, RAT.x + 0.2, Y + 1.9, RAT.z + 0.8, G.chene );
		this.volume( RAT.x + 0.04, Y, RAT.z - 0.8, RAT.x + 0.2, Y + 0.05, RAT.z + 0.8, G.cheneSombre, { collision: false } );
		this.volume( RAT.x + 0.08, Y + 1.9, RAT.z - 0.86, RAT.x + 0.22, Y + 1.96, RAT.z + 0.86, G.cheneSombre, { collision: false } );
		for ( const z of [ RAT.z - 0.84, RAT.z + 0.84 ] ) this.volume( RAT.x + 0.1, Y, z - 0.04, RAT.x + 0.22, Y + 1.9, z + 0.04, G.cheneSombre, { collision: false } );
		this.cols.push( box( RAT.x - 0.12, Y, RAT.z - 0.8, RAT.x + 0.2, Y + 1.9, RAT.z + 0.8 ) );
		for ( let k = 0; k < 10; k ++ ) {

			const pos = this.poseLieu( `R${ k }` ).p;
			const place = new THREE.Group(); place.name = `place ${ k + 1 }`; place.position.copy( pos ); g.add( place );
			const cheville = this.kit( new THREE.CylinderGeometry( 0.011, 0.011, 0.13 ).rotateZ( Math.PI / 2 ), G.fer );
			cheville.position.set( 0.065, - 0.012, 0 ); place.add( cheville );
			const fantome = new THREE.Mesh( new THREE.BoxGeometry( LEST.p, HAUT, LEST.l ), new THREE.MeshBasicMaterial( { transparent: true, opacity: 0, depthWrite: false } ) );
			fantome.position.y = - HAUT / 2; fantome.userData.noHighlight = true; place.add( fantome );
			this.places.push( place );
			this.inter.add( {
				id: `place${ k + 1 }`, name: 'Râtelier', root: place, parts: [ place ], anchor: V( 0, - HAUT / 2, 0 ),
				led: { parent: place, position: V( 0.13, 0.02, 0 ), radius: 0.005 },
				state: () => this.etatPlace( `R${ k }` ),
				onE: () => this.poser( `R${ k }` ),
			} );

		}

	}

	construireNacelle( g ) {

		const G = this.G;
		for ( const z of [ 4.12, 5.28 ] ) this.volume( X0 + 0.02, Y, z - 0.03, X0 + 0.08, Y + H, z + 0.03, G.fer, { collision: false } );
		const n = new THREE.Group(); n.name = 'nacelle'; g.add( n );
		const cadre = [];
		cadre.push( { g: new THREE.BoxGeometry( 0.06, 0.06, 1.1 ), m: mat( NAC.x, Y + 1.95, 4.7 ) } );
		cadre.push( { g: new THREE.BoxGeometry( 0.06, 0.05, 1.1 ), m: mat( NAC.x, Y + NAC.y + 0.2, 4.7 ) } );
		for ( const z of [ 4.18, 5.22 ] ) cadre.push( { g: new THREE.BoxGeometry( 0.05, 0.75, 0.05 ), m: mat( NAC.x, Y + 1.95 - 0.375, z ) } );
		for ( const z of [ 4.12, 5.28 ] ) cadre.push( { g: new THREE.BoxGeometry( 0.1, 0.06, 0.04 ), m: mat( NAC.x - 0.3, Y + 1.95, z ), r: 0 } );
		n.add( this.kit( merge( cadre ), G.ferNoir ) );
		const RP = 0.26, yp = Y + H - 0.45, xp = NAC.x - RP;
		const poulie = [];
		poulie.push( { g: new THREE.TorusGeometry( RP, 0.028, 8, 36 ), m: mat( xp, yp, 4.7 ) } );
		for ( let k = 0; k < 6; k ++ ) poulie.push( { g: new THREE.BoxGeometry( 0.02, RP * 2, 0.02 ), m: mat( xp, yp, 4.7, 0, 0, k * Math.PI / 6 ) } );
		poulie.push( { g: new THREE.CylinderGeometry( 0.05, 0.05, 0.08, 12 ).rotateX( Math.PI / 2 ), m: mat( xp, yp, 4.7 ) } );
		n.add( this.kit( merge( poulie ), G.fer ) );
		const chape = [];
		for ( const z of [ 4.62, 4.78 ] ) chape.push( { g: new THREE.BoxGeometry( 0.36, 0.08, 0.02 ), m: mat( X0 + 0.16, yp, z ) } );
		chape.push( { g: new THREE.BoxGeometry( 0.04, 0.3, 0.3 ), m: mat( X0 + 0.02, yp, 4.7 ) } );
		n.add( this.kit( merge( chape ), G.ferNoir ) );
		const cable = this.kit( new THREE.CylinderGeometry( 0.01, 0.01, yp - Y - 1.95 ), G.acier ); cable.position.set( NAC.x, ( yp + Y + 1.95 ) / 2, 4.7 ); n.add( cable );
		const renvoi = this.kit( new THREE.CylinderGeometry( 0.01, 0.01, xp - X0 + 0.3 ).rotateZ( Math.PI / 2 ), G.acier ); renvoi.position.set( ( xp + X0 - 0.3 ) / 2, yp + RP, 4.7 ); n.add( renvoi );
		this.cols.push( box( NAC.x - 0.12, Y + 0.6, 4.1, X0, Y + 2.1, 5.3 ) );
		this.crochetsNacelle = NAC.z.map( ( z, k ) => {

			const c = this.creerCrochet( `crochet de la nacelle ${ k + 1 }` );
			c.g.position.set( NAC.x, Y + NAC.y, z ); c.g.rotation.y = Math.PI / 2; g.add( c.g );
			this.inter.add( {
				id: `nacelle${ k + 1 }`, name: 'Crochet', root: c.g, parts: [ c.g ], anchor: V( 0, - 0.12, 0 ),
				led: { parent: c.g, position: V( 0, 0.17, 0.02 ), radius: 0.006 },
				state: () => this.etatCrochet( `N${ k + 1 }` ),
				onE: () => this.poser( `N${ k + 1 }` ),
			} );
			return c;

		} );

	}

	construireCabine( g ) {

		const G = this.G;
		this.cabine = construireCabine( g, materiauxCabine( this.M, this.Mx ), Y, this.sound, { ouverte: true } );
		this.cols.push( ...this.cabine.colliders );
		const plaque = this.plaqueCabine = this.plaqueMasse( this.etat.cabine );
		plaque.position.set( CABINE.x0 + 0.004, Y + 1.55, ( CABINE.z0 + CABINE.z1 ) / 2 ); plaque.rotation.y = Math.PI / 2; g.add( plaque );
		const lv = this.levier = new THREE.Group(); lv.name = 'levier de la cabine'; lv.position.set( - 18.1, Y + 1.1, CABINE.z0 ); g.add( lv );
		const vis = ( x, y, z, r = 0.007 ) => ( { g: new THREE.CylinderGeometry( r, r, 0.005, 10 ).rotateX( Math.PI / 2 ), m: mat( x, y, z ) } );
		lv.add( this.kit( scaleUVByNormal( new RoundedBoxGeometry( 0.3, 0.4, 0.022, 2, 0.008 ), 0.3, 0.4, 0.022 ), G.cheneSombre ) );
		lv.children[ 0 ].position.set( 0.075, 0, 0.011 );
		const arc = new THREE.Shape(), a0 = - 1.08, a1 = 1.08, r0 = 0.15, r1 = 0.19;
		arc.absarc( 0, 0, r1, a0, a1, false ); arc.absarc( 0, 0, r0, a1, a0, true );
		const plat = this.kit( new THREE.ExtrudeGeometry( arc, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0015, bevelSegments: 1, curveSegments: 24 } ), G.fonte );
		plat.position.z = 0.022; lv.add( plat );
		const laiton = [
			...[ r0, r1 ].map( ( r ) => ( { g: new THREE.TorusGeometry( r, 0.0035, 6, 32, a1 - a0 ).rotateZ( a0 ), m: mat( 0, 0, 0.031 ) } ) ),
			{ g: new THREE.CylinderGeometry( 0.016, 0.016, 0.012, 16 ).rotateX( Math.PI / 2 ), m: mat( 0, 0, 0.066 ) },
			...[ [ - 0.045, 0.17 ], [ 0.2, 0.17 ], [ - 0.045, - 0.17 ], [ 0.2, - 0.17 ] ].map( ( [ x, y ] ) => vis( x, y, 0.024 ) ),
		];
		for ( const a of [ a0 + 0.06, a1 - 0.06 ] ) laiton.push( { g: new THREE.BoxGeometry( 0.024, 0.016, 0.034 ), m: mat( Math.cos( a ) * 0.17, Math.sin( a ) * 0.17, 0.041, 0, 0, a ) } );
		lv.add( this.kit( merge( laiton ), G.laiton ) );
		const moyeu = this.kit( new THREE.CylinderGeometry( 0.034, 0.038, 0.03, 20 ).rotateX( Math.PI / 2 ), G.fonte ); moyeu.position.z = 0.037; lv.add( moyeu );
		const pivot = this.pivotLevier = new THREE.Group(); pivot.position.z = 0.05; lv.add( pivot );
		const bras = this.kit( scaleUVByNormal( new RoundedBoxGeometry( 0.2, 0.024, 0.012, 1, 0.004 ), 0.2, 0.024, 0.012 ), G.ferNoir ); bras.position.x = 0.1; pivot.add( bras );
		const profil = [ [ 0.0, 0 ], [ 0.013, 0 ], [ 0.013, 0.012 ], [ 0.011, 0.016 ], [ 0.014, 0.03 ], [ 0.019, 0.06 ], [ 0.021, 0.08 ], [ 0.02, 0.095 ], [ 0.013, 0.106 ], [ 0.0, 0.109 ] ].map( ( [ r, h ] ) => new THREE.Vector2( r, h ) );
		const poignee = this.kit( new THREE.LatheGeometry( profil, 18 ).rotateX( Math.PI / 2 ), G.chene ); poignee.position.set( 0.19, 0, 0.004 ); pivot.add( poignee );
		const virole = this.kit( new THREE.CylinderGeometry( 0.015, 0.015, 0.01, 16 ).rotateX( Math.PI / 2 ), G.laiton ); virole.position.set( 0.19, 0, 0.012 ); pivot.add( virole );
		this.poserLevier( 0 );
		this.leverT = - 1; this.leverRetour = - 1;
		this.sortieArmee = false;
		this.inter.add( {
			id: 'levier', name: 'Levier', root: g, parts: [ lv ], anchor: lv.position.clone().add( V( 0.11, 0.08, 0.07 ) ),
			led: { parent: lv, position: V( - 0.045, 0.12, 0.025 ), radius: 0.006 },
			state: () => this.etatLevier(),
			onE: () => this.abaisser(),
		} );
		const self = this;
		this.exit = {
			center: this.cabine.centre,
			wants( player ) { return self.sortieArmee && ! self.occupe && self.cabine.dedans( player.pos ); },
			async next() { const r = await api.sas(); return { id: r.salle, params: r }; },
			async close() {

				self.sound.clunk( self.cabine.centre );
				await self.cabine.fermer( 1.2 );
				self.sound.moteur && self.sound.moteur( true, self.cabine.centre );
				self.vibre = 1;

			},
			async reopen() {

				self.vibre = 0; self.sound.moteur && self.sound.moteur( false );
				self.sortieArmee = false;
				await self.cabine.ouvrir( 1.0 );
				self.feedback( 'La cabine ne répond pas : la grille se rouvre. Réessayez.', 'warn', 5000 );

			},
			cycle: false, console: null,
		};

	}

	etatLevier() {

		const e = this.etat;
		const charges = [ ...this.lests.values() ].filter( ( o ) => o.livre && ( o.lieu === 'N1' || o.lieu === 'N2' ) && ! o.anim ).length;
		if ( ! e.drapeaux.resolue || charges < 2 || this.sortieArmee || this.occupe || ! this.cabine.dedans( this.player.pos ) ) return { enabled: false };
		return { enabled: true, actions: [ [ 'E', 'abaisser' ] ] };

	}

	async abaisser() {

		this.occupe = true;
		this.leverT = 0; this.leverRetour = - 1;
		try {

			await api.geste( 'levier' );
			this.etat.drapeaux.levier = true;
			this.inter.flash( 'levier', 'ok', 1.5 );
			this.feedback( 'Le levier s’abaisse.', 'ok' );
			this.sortieArmee = true;

		} catch ( err ) { this.feedback( 'Erreur : ' + err.message, 'bad' ); } finally { this.occupe = false; }

	}

	poserLevier( u ) { this.pivotLevier.rotation.z = LEVIER.haut + ( LEVIER.bas - LEVIER.haut ) * u; }

	majLevier( dt ) {

		const L = LEVIER;
		if ( this.leverT >= 0 ) {

			const avant = this.leverT;
			this.leverT += dt;
			const t = this.leverT;
			if ( t < L.course ) this.poserLevier( ( t / L.course ) ** 2 );
			else {

				if ( avant < L.course ) this.sound.levier( this.levier.localToWorld( V( 0.17, - 0.13, 0.05 ) ) );
				const r = t - L.course;
				this.pivotLevier.rotation.z = L.bas + 0.09 * Math.exp( - r * 13 ) * Math.abs( Math.sin( r * 30 ) );
				if ( r > L.rebond && ! this.sortieArmee && ! this.occupe ) { this.leverT = - 1; this.leverRetour = 0; }

			}

		} else if ( this.leverRetour >= 0 ) {

			this.leverRetour += dt;
			const u = Math.min( 1, this.leverRetour / L.retour );
			this.poserLevier( 1 - u * u * ( 3 - 2 * u ) );
			if ( u >= 1 ) this.leverRetour = - 1;

		}

	}

	construireLampe( g ) {

		const G = this.G, T = TRAPPE_LIV, x = ( T.x0 + T.x1 ) / 2, y = Y + LIV.y + 0.98;
		const l = new THREE.Group(); l.name = 'lampe du guichet'; l.position.set( x, y, Z1 - 0.02 ); l.rotation.y = Math.PI; g.add( l );
		const tour = ( r1, r2, h, z, n = 28 ) => ( { g: new THREE.CylinderGeometry( r1, r2, h, n ).rotateX( Math.PI / 2 ), m: mat( 0, 0, z ) } );
		const platine = [ tour( 0.078, 0.084, 0.022, 0.011 ) ];
		const laiton = [ tour( 0.06, 0.066, 0.046, 0.045 ), { g: new THREE.TorusGeometry( 0.058, 0.009, 10, 32 ), m: mat( 0, 0, 0.068 ) } ];
		for ( let k = 0; k < 4; k ++ ) { const a = Math.PI / 4 + k * Math.PI / 2; laiton.push( { g: new THREE.CylinderGeometry( 0.007, 0.007, 0.006, 10 ).rotateX( Math.PI / 2 ), m: mat( Math.cos( a ) * 0.07, Math.sin( a ) * 0.07, 0.024 ) } ); }
		const fer = [];
		for ( let k = 0; k < 3; k ++ ) fer.push( { g: new THREE.TorusGeometry( 0.062, 0.0045, 6, 20, Math.PI ).rotateX( Math.PI / 2 ).rotateZ( k * Math.PI / 3 ), m: mat( 0, 0, 0.068 ) } );
		fer.push( { g: new THREE.CylinderGeometry( 0.008, 0.008, 0.01, 10 ).rotateX( Math.PI / 2 ), m: mat( 0, 0, 0.131 ) } );
		l.add( this.kit( merge( platine ), G.fonte ), this.kit( merge( laiton ), G.laiton ), this.kit( merge( fer ), G.ferNoir ) );
		const verre = new THREE.MeshStandardMaterial( { color: 0xf2f4f2, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.2, depthWrite: false,
			emissive: new THREE.Color( 1.0, 0.82, 0.6 ), emissiveIntensity: 0 } );
		const dome = mesh( new THREE.SphereGeometry( 0.054, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2 ).rotateX( Math.PI / 2 ), verre, { cast: false } );
		dome.position.z = 0.066; dome.renderOrder = 1; l.add( dome );
		const supports = [ { g: new THREE.CylinderGeometry( 0.011, 0.013, 0.016, 16 ).rotateX( Math.PI / 2 ), m: mat( 0, 0, 0.074 ) } ];
		for ( const sx of [ - 1, 1 ] ) supports.push( { g: new THREE.TubeGeometry( new THREE.LineCurve3( V( sx * 0.004, - 0.004, 0.082 ), V( sx * 0.0105, - 0.022, 0.1 ) ), 1, 0.0008, 5 ), m: mat() } );
		l.add( this.kit( merge( supports ), G.laiton ) );
		const spires = [];
		for ( let k = 0; k <= 112; k ++ ) { const a = k / 112 * Math.PI * 2 * 7; spires.push( V( - 0.01 + 0.02 * k / 112, - 0.022 + Math.cos( a ) * 0.0024, 0.1 + Math.sin( a ) * 0.0024 ) ); }
		const fil = new THREE.MeshStandardMaterial( { color: 0x2a2622, roughness: 0.5, metalness: 0.6, emissive: new THREE.Color( 1.0, 0.78, 0.5 ), emissiveIntensity: 0 } );
		l.add( mesh( new THREE.TubeGeometry( new THREE.CatmullRomCurve3( spires ), 112, 0.0007, 5 ), fil, { cast: false } ) );
		const conduite = [ { g: new THREE.CylinderGeometry( 0.008, 0.008, Y + H - y - 0.06 ), m: mat( 0, ( Y + H - y + 0.06 ) / 2, 0.03 ) } ];
		for ( const h of [ 0.45, 1.05 ] ) conduite.push( { g: new THREE.BoxGeometry( 0.03, 0.012, 0.03 ), m: mat( 0, h, 0.022 ) } );
		l.add( this.kit( merge( conduite ), G.laiton ) );
		const lumiere = new THREE.PointLight( 0xffc68a, 0, 2.6, 2 ); lumiere.position.set( 0, - 0.02, 0.16 ); l.add( lumiere );
		this.lampe = { verre, fil, lumiere, niveau: 0, fige: null };

	}

	allumerLampe( u, fige = true ) {

		const L = this.lampe;
		L.niveau = u; if ( fige ) L.fige = u;
		L.fil.emissiveIntensity = 9 * u;
		L.verre.emissiveIntensity = 1.5 * u;
		L.lumiere.intensity = 1.6 * u;

	}

	majLampe( dt, t ) {

		const L = this.lampe;
		if ( L.fige !== null ) return;
		const cible = this.voyantLivraison && Math.sin( t * Math.PI * 3 ) > 0 ? 1 : 0;
		if ( cible === 0 && L.niveau < 0.002 ) { if ( L.niveau ) this.allumerLampe( 0, false ); return; }
		L.niveau += ( cible - L.niveau ) * ( 1 - Math.exp( - dt / ( cible > L.niveau ? 0.04 : 0.09 ) ) );
		this.allumerLampe( L.niveau, false );

	}

	construireGuichet( g ) {

		const G = this.G, e = this.etat, inter = this.inter;
		const t = this.terminal = new THREE.Group(); t.name = 'guichet'; t.position.set( TERM.x, Y, TERM.z ); t.rotation.y = Math.PI; g.add( t );
		const peint = ( w, h, d, x, y, z, parent = t ) => { const o = this.kit( scaleUVByNormal( new RoundedBoxGeometry( w, h, d, 2, 0.018 ), w, h, d ), G.equipement ); o.position.set( x, y, z ); parent.add( o ); return o; };
		peint( 1.0, 0.95, 0.45, 0, 0.475, - 0.025 );
		peint( 0.9, 0.81, 0.17, 0, 1.355, - 0.165 );
		this.cols.push( box( TERM.x - 0.52, Y, TERM.z - 0.25, TERM.x + 0.52, Y + 1.75, Z1 ) );
		const console_ = new THREE.Group(); console_.position.set( 0, 0.97, 0.02 ); console_.rotation.x = 0.3; t.add( console_ );
		peint( 1.0, 0.03, 0.38, 0, - 0.015, 0.01, console_ );
		this.ecranGuichet = ecran( 768, 506, ( c, W, H ) => {

			fond( c, W, H );
			const A = COULEURS.ambre, D = COULEURS.sombre, Gv = COULEURS.vert;
			const big = ( text, y, col, size, font = MONO, weight = 800 ) => { c.fillStyle = col; fit( c, text, W / 2, y, W - 50, size, weight, font, 26 ); };
			if ( e.terminal ) ecranMessage( c, W, H, e.terminal, 76 );
			else if ( e.drapeaux.resolue ) { big( 'SORTIE VALIDÉE', 150, Gv, 70, COND ); big( 'LIVRÉE AU GUICHET', 290, Gv, 58, COND ); }
			else if ( e.confirmation ) {

				big( `${ e.confirmation.a } · ${ e.confirmation.b }`, 120, A, 70 );
				big( 'SORTIE DE DEUX LESTS', 210, A, 54, COND );
				c.strokeStyle = A; c.lineWidth = 5; c.strokeRect( 36, 280, W - 72, 150 );
				big( 'CONFIRMER ?', 355, A, 76 );

			} else {

				big( 'MAGASIN DES LESTS', 52, A, 50, COND );
				big( '400 000 LESTS EN STOCK', 108, D, 42, COND, 700 );
				big( 'SORTIE', 172, A, 48, COND );
				const champ = ( x, w, lib, val, actif ) => {

					c.fillStyle = val || actif ? A : D; fit( c, lib, x + w / 2, 236, w - 10, 36, 800, COND, 22 );
					c.strokeStyle = actif ? A : D; c.lineWidth = actif ? 6 : 4; c.strokeRect( x, 266, w, 150 );
					c.fillStyle = val ? A : D; fit( c, ( val || '' ) + ( actif && e.curseur ? '_' : ' ' ), x + w / 2, 345, w - 30, 92, 800, MONO );

				};
				Contrepoids.CHAMPS.forEach( ( [ x0, , x1 ], i ) => champ( x0, x1 - x0, 'RÉFÉRENCE', e.champs[ i ], e.champ === i ) );

			}
			scan( c, W, H );

		} );
		const vitre = this.vitreGuichet = new THREE.Mesh( new THREE.PlaneGeometry( 0.76, 0.5 ), materiauEcran( this.ecranGuichet.tex ) );
		vitre.position.set( 0, 1.42, - 0.079 ); vitre.userData.noHighlight = true; t.add( vitre );
		const cadre = this.cadreGuichet = new THREE.Group(); t.add( cadre );
		for ( const [ x0, y0, x1, y1 ] of [ [ - 0.42, 1.14, 0.42, 1.17 ], [ - 0.42, 1.67, 0.42, 1.70 ], [ - 0.42, 1.14, - 0.39, 1.70 ], [ 0.39, 1.14, 0.42, 1.70 ] ] ) {

			const o = this.kit( new THREE.BoxGeometry( x1 - x0, y1 - y0, 0.03 ), G.laiton ); o.position.set( ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, - 0.075 ); cadre.add( o );

		}
		this.boutonsCopie = [ 'EXEMPLE', 'INVENTAIRE' ].map( ( mot, i ) => {

			const x = i === 0 ? - 0.22 : 0.22;
			const gb = new THREE.Group(); gb.position.set( x, 0.0, 0.0 ); console_.add( gb );
			const champignon = this.kit( new THREE.CylinderGeometry( 0.045, 0.05, 0.04, 24 ), G.suie ); champignon.position.y = 0.02; gb.add( champignon );
			const bague = this.kit( new THREE.CylinderGeometry( 0.058, 0.058, 0.012, 24 ), G.laiton ); bague.position.y = 0.006; gb.add( bague );
			const cv = document.createElement( 'canvas' ); cv.width = 256; cv.height = 64;
			const k = cv.getContext( '2d' ); k.fillStyle = '#c9c2ae'; k.fillRect( 0, 0, 256, 64 ); k.fillStyle = '#141414'; k.textAlign = 'center'; k.textBaseline = 'alphabetic'; fit( k, mot, 128, 49, 240, 46, 800, COND );
			const plaque = new THREE.Mesh( new THREE.PlaneGeometry( 0.2, 0.05 ), new THREE.MeshStandardMaterial( { map: canvasTexture( cv ), roughness: 0.55, metalness: 0.3 } ) );
			plaque.position.set( x, 1.05, - 0.0795 ); t.add( plaque );
			( this.plaquesGuichet = this.plaquesGuichet || [] ).push( plaque );
			return gb;

		} );
		g.updateMatrixWorld( true );
		const local = ( o ) => g.worldToLocal( new THREE.Box3().setFromObject( o ).getCenter( V() ) );
		[ 'exemple', 'inventaire' ].forEach( ( nom, i ) => inter.add( {
			id: `guichet_${ nom }`, name: `Bouton ${ nom.toUpperCase() }`, root: g, parts: [ this.boutonsCopie[ i ] ], anchor: local( this.boutonsCopie[ i ] ),
			led: { parent: t, position: V( i ? 0.22 : - 0.22, 1.1, - 0.075 ), radius: 0.006 },
			state: () => ( { enabled: true, actions: [ [ 'E', `copier l'${ nom }` ] ] } ),
			onE: () => this.copier( nom ),
		} ) );
		inter.add( {
			id: 'guichet_saisie', name: 'Guichet', root: g, parts: [ cadre ], anchor: local( vitre ), screen: true,
			led: { parent: t, position: V( 0.36, 1.73, - 0.07 ), radius: 0.007 },
			state: () => this.etatGuichet(),
			onE: () => this.cliquer(), onPaste: ( txt ) => this.coller( txt ),
		} );

		this.volume( - 13.8, Y, LIV.z - 0.15, - 12.65, Y + LIV.y - 0.012, Z1, G.equipement );
		this.volume( - 13.83, Y + LIV.y - 0.012, LIV.z - 0.18, - 12.62, Y + LIV.y, Z1, G.laiton, { collision: false } );
		this.volume( - 13.8, Y + LIV.y + 0.62, LIV.z, - 12.65, Y + LIV.y + 0.7, Z1, G.equipement, { collision: false } );
		const T = TRAPPE_LIV;
		this.volume( T.x0, Y + T.y0 - 0.02, Z1, T.x1, Y + T.y0, T.fond, G.acier, { collision: false } );
		this.volume( T.x0 - 0.05, Y + T.y0, Z1 + 0.3, T.x0, Y + T.y1, T.fond, G.suie, { collision: false, cast: false } );
		this.volume( T.x1, Y + T.y0, Z1 + 0.3, T.x1 + 0.05, Y + T.y1, T.fond, G.suie, { collision: false, cast: false } );
		this.volume( T.x0, Y + T.y1, Z1 + 0.3, T.x1, Y + T.y1 + 0.05, T.fond, G.suie, { collision: false, cast: false } );
		this.volume( T.x0, Y + T.y0, T.fond, T.x1, Y + T.y1, T.fond + 0.05, G.suie, { collision: false, cast: false } );
		this.volet = this.volume( T.x0 + 0.01, Y + T.y0, Z1 + 0.05, T.x1 - 0.01, Y + T.y1, Z1 + 0.07, G.ferNoir, { collision: false } );
		this.voletY = this.volet.position.y;
		this.construireLampe( g );
		this.voyantLivraison = false;
		this.posTrappeLiv = V( ( T.x0 + T.x1 ) / 2, Y + T.y0 + 0.25, Z1 );
		this.livraisonPlaces = LIV.x.map( ( x, k ) => {

			const place = new THREE.Group(); place.name = `guichet ${ k + 1 }`; place.position.copy( this.poseLieu( `G${ k + 1 }` ).p ); g.add( place );
			const fantome = new THREE.Mesh( new THREE.BoxGeometry( LEST.l, HAUT, LEST.p ), new THREE.MeshBasicMaterial( { transparent: true, opacity: 0, depthWrite: false } ) );
			fantome.position.y = - HAUT / 2; place.add( fantome );
			const marque = this.kit( new THREE.BoxGeometry( LEST.l + 0.02, 0.004, LEST.p + 0.02 ), G.suie ); marque.position.y = - HAUT + 0.002; place.add( marque );
			inter.add( {
				id: `guichet${ k + 1 }`, name: 'Guichet', root: place, parts: [ place ], anchor: V( 0, - HAUT / 2, 0 ),
				led: { parent: place, position: V( LEST.l / 2 + 0.02, - HAUT + 0.01, 0 ), radius: 0.005 },
				state: () => this.etatPlace( `G${ k + 1 }` ),
				onE: () => this.poser( `G${ k + 1 }` ),
			} );
			return place;

		} );

	}

	construireLumieres( g ) {

		g.add( new THREE.HemisphereLight( 0x7d8c98, 0x14120f, 0.22 ) );
		this.lampes = LANTERNES.map( ( [ x, z, i ] ) => {

			lanterne( g, this.Mx, x, z, Y + H - 0.95, Y + H - 0.26 );
			const l = new THREE.PointLight( 0xffc68a, i, 10, 1.5 ); l.position.set( x, Y + H - 0.76, z ); g.add( l );
			return { l, i };

		} );
		const spot = new THREE.SpotLight( new THREE.Color( 0.5, 0.72, 1.0 ), 16, 6.5, 0.62, 0.6, 1.2 );
		spot.position.set( RAT.x - 1.3, Y + H - 0.3, RAT.z ); spot.target.position.set( RAT.x, Y + 1.15, RAT.z );
		spot.castShadow = true; spot.shadow.mapSize.set( this.GFX.neon, this.GFX.neon ); spot.shadow.bias = - 0.0005;
		g.add( spot, spot.target );
		const refl = this.kit( new THREE.CylinderGeometry( 0.08, 0.13, 0.15, 16, 1, true ), this.G.laiton ); refl.position.set( RAT.x - 1.3, Y + H - 0.2, RAT.z ); g.add( refl );
		const cabine = new THREE.PointLight( 0xffc68a, 3, 4, 1.6 ); cabine.position.set( ( CABINE.x0 + CABINE.x1 ) / 2, Y + CABINE.plafond - 0.2, ( CABINE.z0 + CABINE.z1 ) / 2 ); g.add( cabine );

	}

	creerLest( info, id, livre ) {

		const G = this.G;
		const g = new THREE.Group();
		const corps = new THREE.Group(); g.add( corps );
		const fonte = this.kit( scaleUVByNormal( new RoundedBoxGeometry( LEST.l, LEST.h, LEST.p, 2, 0.012 ), LEST.l, LEST.h, LEST.p ), G.fonte ); fonte.position.y = - LEST.anneau - LEST.h / 2; corps.add( fonte );
		const anneau = this.kit( new THREE.TorusGeometry( 0.024, 0.008, 8, 18 ), G.fer ); anneau.position.y = - 0.032; corps.add( anneau );
		const col = this.kit( new THREE.BoxGeometry( 0.03, 0.03, 0.03 ), G.fer ); col.position.y = - LEST.anneau + 0.008; corps.add( col );
		const bande = mesh( new THREE.BoxGeometry( LEST.l + 0.006, 0.05, LEST.p + 0.006 ), this.materiauBande( info.couleur ) ); bande.position.y = YB; corps.add( bande );
		const raies = [ 0, 1 ].map( () => { const l = this.kit( new THREE.BoxGeometry( LEST.l + 0.008, 0.007, LEST.p + 0.008 ), G.suie ); corps.add( l ); return l; } );
		const toile = document.createElement( 'canvas' ); toile.width = 256; toile.height = 224;
		const plaque = new THREE.Mesh( new THREE.PlaneGeometry( 0.2, 0.175 ), new THREE.MeshStandardMaterial( { map: canvasTexture( toile ), roughness: 0.92 } ) );
		plaque.position.set( 0, - LEST.anneau - 0.01 - 0.0875, LEST.p / 2 + 0.004 ); plaque.userData.noHighlight = true; corps.add( plaque );
		const o = { ...info, id, livre, g, corps, plaque, bande, raies, toile, lieu: null, rang: 0, anim: false };
		this.habillerLest( o );
		this.group.add( g );
		this.lests.set( info.ref, o );
		this.inter.add( {
			id, name: 'Lest', root: g, parts: [ corps ], anchor: V( 0, - HAUT / 2, 0 ),
			led: { parent: corps, position: V( LEST.l / 2 - 0.018, - LEST.anneau - 0.012, LEST.p / 2 + 0.005 ), radius: 0.005 },
			state: () => this.etatLest( o ),
			onE: () => this.prendre( o ),
		} );
		return o;

	}

	habillerLest( o ) {

		o.g.name = `lest ${ o.ref }`;
		o.bande.material = this.materiauBande( o.couleur );
		const dys = RAIES[ o.couleur.toUpperCase() ] || [];
		o.raies.forEach( ( l, i ) => { l.visible = i < dys.length; l.position.y = YB + ( dys[ i ] ?? 0 ); } );
		const k = o.toile.getContext( '2d' );
		k.fillStyle = '#d2cdc2'; k.fillRect( 0, 0, 256, 224 );
		k.fillStyle = '#161616'; k.textAlign = 'center'; k.textBaseline = 'alphabetic';
		fit( k, o.ref, 128, 92, 232, 64, 800, COND );
		fit( k, String( o.masse ), 128, 190, 240, 72, 800, COND );
		o.plaque.material.map.needsUpdate = true;

	}

	poserPartie() {

		const p = this.params, e = this.etat;
		const neutres = [ ...this.lests.values() ];
		if ( p.drapeaux.resolue || p.drapeaux.levier || p.livraison || neutres.length !== p.lests.length || neutres.some( ( o ) => o.livre ) ) return false;
		Object.assign( e, { cabine: p.cabine, banc: p.banc, drapeaux: { ...p.drapeaux }, fleau: p.fleau } );
		this.plaqueBanc.userData.ecrire( p.banc );
		this.plaqueCabine.userData.ecrire( p.cabine );
		this.lests.clear();
		p.lests.forEach( ( info, i ) => {

			const o = Object.assign( neutres[ i ], info, { lieu: null, rang: 0 } );
			this.habillerLest( o );
			this.lests.set( o.ref, o );

		} );
		this.appliquerLieux( p.lieux, true );
		this.angle = this.cibleAngle( p.fleau ); this.vitesse = 0; this.verrou = p.fleau === 0 ? 1 : 0;
		this.majBanc();
		this.ecranGuichet.redraw();

	}

	materiauBande( hex ) {

		this.bandes = this.bandes || {};
		const k = hex.toUpperCase();
		if ( ! this.bandes[ k ] ) this.bandes[ k ] = new THREE.MeshStandardMaterial( { color: new THREE.Color( k ), roughness: 0.75 } );
		return this.bandes[ k ];

	}

	poseLieu( lieu, o = null ) {

		const q = ( x, y, z ) => new THREE.Quaternion().setFromEuler( new THREE.Euler( x, y, z ) );
		const k = + lieu.slice( 1 );
		switch ( lieu[ 0 ] ) {

			case 'R': return { p: V( RAT.x, Y + RAT.y[ k < 5 ? 0 : 1 ], RAT.z + ( ( k % 5 ) - 2 ) * RAT.pas ), q: q( 0, - Math.PI / 2, 0 ) };
			case 'B': return { p: this.pointCrochet( k - 1 ), q: q( 0, 0, 0 ) };
			case 'T': {

				const rang = o ? o.rang : 0;
				const x = BAC.x[ k - 1 ][ Math.min( rang, 1 ) ];
				return { p: V( x, Y + BAC.y - 0.03 + LEST.p / 2 + 0.09 * Math.max( 0, rang - 1 ), BANC.z - 0.04 - HAUT / 2 ), q: q( - Math.PI / 2, 0, ( k === 1 ? 0.25 : - 0.2 ) + 0.1 * rang ) };

			}
			case 'N': return { p: V( NAC.x, Y + NAC.y, NAC.z[ k - 1 ] ), q: q( 0, Math.PI / 2, 0 ) };
			case 'G': return { p: V( LIV.x[ k - 1 ], Y + LIV.y + HAUT, LIV.z ), q: q( 0, Math.PI, 0 ) };

		}
		return null;

	}

	get tenu() { for ( const o of this.lests.values() ) if ( o.lieu === 'main' ) return o; return null; }
	occupant( lieu ) { for ( const o of this.lests.values() ) if ( o.lieu === lieu ) return o; return null; }

	appliquerLieux( lieux, instant = false ) {

		const rangs = { T1: 0, T2: 0 };
		for ( const [ ref, lieu ] of Object.entries( lieux ) ) {

			const o = this.lests.get( ref );
			if ( ! o || typeof lieu !== 'string' ) continue;
			if ( lieu[ 0 ] === 'T' && ( instant || o.lieu !== lieu ) ) o.rang = rangs[ lieu ] ++;
			else if ( lieu[ 0 ] === 'T' ) rangs[ lieu ] ++;
			const avant = o.lieu;
			o.lieu = lieu;
			if ( instant ) this.poserLest( o );
			else if ( avant !== lieu && ! o.anim ) this.poserLest( o );

		}
		this.crochets.forEach( ( c, k ) => this.poserLinguet( c, this.occupant( `B${ k + 1 }` ) ? 0 : 1 ) );
		this.crochetsNacelle.forEach( ( c, k ) => this.poserLinguet( c, this.occupant( `N${ k + 1 }` ) ? 0 : 1 ) );

	}

	poserLest( o ) {

		o.plaque.material.color.setScalar( o.lieu === 'main' ? 0.4 : 1 );
		if ( o.lieu === 'main' ) {

			this.camera.add( o.g );
			o.g.position.copy( this.tenue.p ); o.g.quaternion.setFromEuler( this.tenue.r );
			return;

		}
		const pose = this.poseLieu( o.lieu, o );
		if ( o.g.parent !== this.group ) this.group.add( o.g );
		o.g.position.copy( pose.p ); o.g.quaternion.copy( pose.q );

	}

	etatLest( o ) {

		if ( o.lieu === 'main' ) return { hidden: true, enabled: false };
		if ( this.occupe || o.anim || this.tenu ) return { enabled: false };
		if ( o.lieu[ 0 ] === 'N' && this.sortieArmee ) return { enabled: false };
		return { enabled: true, actions: [ [ 'E', /^[BN]/.test( o.lieu ) ? 'décrocher' : 'prendre' ] ] };

	}

	etatCrochet( lieu ) {

		if ( this.occupant( lieu ) ) return { hidden: true, enabled: false };
		const t = this.tenu;
		const ok = t && ! this.occupe && ( lieu[ 0 ] === 'N' ? t.livre : ! t.livre );
		return ok ? { enabled: true, actions: [ [ 'E', 'accrocher' ] ] } : { enabled: false };

	}

	etatPlace( lieu ) {

		if ( this.occupant( lieu ) ) return { hidden: true, enabled: false };
		const t = this.tenu;
		if ( lieu[ 0 ] === 'G' && ! this.etat.drapeaux.resolue ) return { hidden: true, enabled: false };
		const ok = t && ! this.occupe && ( lieu[ 0 ] === 'G' ? t.livre : ! t.livre );
		return ok ? { enabled: true, actions: [ [ 'E', 'reposer' ] ] } : { enabled: false };

	}

	tween( duree, maj ) { return new Promise( ( resolve ) => { this.tweens.push( { t: 0, duree, maj, fin: resolve } ); } ); }

	poseMain() {

		const p = this.tenue.p.clone().applyMatrix4( this.camera.matrixWorld );
		const q = this.camera.getWorldQuaternion( new THREE.Quaternion() ).multiply( new THREE.Quaternion().setFromEuler( this.tenue.r ) );
		return { p: this.group.worldToLocal( p ), q };

	}

	async deplacer( o, cible, duree, { arc = 0.08 } = {} ) {

		this.group.attach( o.g );
		const p0 = o.g.position.clone(), q0 = o.g.quaternion.clone();
		o.anim = true;
		await this.tween( duree, ( u ) => {

			const c = cible(), e = lisse( u );
			o.g.position.lerpVectors( p0, c.p, e ); o.g.position.y += Math.sin( Math.PI * u ) * arc;
			o.g.quaternion.slerpQuaternions( q0, c.q, e );

		} );
		o.anim = false;

	}

	async prendre( o ) {

		if ( this.occupe || this.tenu ) return;
		this.occupe = true;
		try {

			const r = await api.geste( 'prendre', { lest: o.ref } );
			verifierReponse( r );
			const depuis = o.lieu;
			this.sound.blip( o.g.getWorldPosition( V() ) );
			if ( depuis[ 0 ] === 'B' || depuis[ 0 ] === 'N' ) {

				const c = depuis[ 0 ] === 'B' ? this.crochets[ + depuis[ 1 ] - 1 ] : this.crochetsNacelle[ + depuis[ 1 ] - 1 ];
				this.poserLinguet( c, 1 );

			}
			o.lieu = 'main';
			await this.deplacer( o, () => this.poseMain(), 0.3 );
			this.poserLest( o );
			this.appliquerLieux( r.lieux );
			if ( depuis[ 0 ] === 'B' ) { this.fleauVers( r.fleau ); this.annonceFleau = 0.9; }

		} catch ( err ) { this.feedback( 'Erreur : ' + err.message, 'bad' ); this.resynchroniser(); } finally { this.occupe = false; }

	}

	async poser( lieu ) {

		const o = this.tenu;
		if ( ! o || this.occupe ) return;
		this.occupe = true;
		try {

			const r = await api.geste( 'poser', { lieu } );
			verifierReponse( r );
			const arrivee = r.lieux[ o.ref ];
			o.lieu = lieu;
			await this.deplacer( o, () => this.poseLieu( lieu, o ), 0.32 );
			const pos = o.g.getWorldPosition( V() );
			if ( lieu[ 0 ] === 'B' || lieu[ 0 ] === 'N' ) {

				const k = + lieu[ 1 ] - 1, c = lieu[ 0 ] === 'B' ? this.crochets[ k ] : this.crochetsNacelle[ k ];
				if ( r.tombe ) {

					this.sound.burst( this.sound.at( pos, 0.8 ), { f: 2400, q: 6, dur: 0.12, a: 0.25 } );
					this.inter.flash( `crochet${ k + 1 }`, 'refus', 1.5 );
					o.lieu = arrivee;
					o.rang = [ ...this.lests.values() ].filter( ( x ) => x !== o && x.lieu === arrivee ).length;
					await this.tomber( o );
					this.feedback( 'Le linguet reste ouvert : le lest glisse et tombe dans le bac.', 'bad', 4000 );

				} else {

					this.poserLinguet( c, 0 );
					this.sound.burst( this.sound.at( pos, 0.7 ), { f: 3200, q: 8, dur: 0.04, a: 0.35 } );
					this.sound.clunk( pos );
					this.feedback( 'Lest accroché.', 'ok', 1500 );

				}

			} else this.sound.clunk( pos );
			this.appliquerLieux( r.lieux );
			if ( lieu[ 0 ] === 'B' ) { this.fleauVers( r.fleau ); this.annonceFleau = r.tombe ? 0 : 1.0; }

		} catch ( err ) { this.feedback( 'Erreur : ' + err.message, 'bad' ); this.resynchroniser(); } finally { this.occupe = false; }

	}

	async tomber( o ) {

		const p0 = o.g.position.clone(), q0 = o.g.quaternion.clone();
		const fin = this.poseLieu( o.lieu, o );
		o.anim = true;
		await this.tween( 0.14, ( u ) => { o.g.position.set( p0.x, p0.y - 0.04 * u, p0.z + 0.05 * u ); } );
		const p1 = o.g.position.clone();
		await this.tween( 0.42, ( u ) => {

			o.g.position.set( p1.x + ( fin.p.x - p1.x ) * u, p1.y + ( fin.p.y - p1.y ) * u * u, p1.z + ( fin.p.z - p1.z ) * u );
			o.g.quaternion.slerpQuaternions( q0, fin.q, Math.min( 1, u * 1.3 ) );

		} );
		this.sound.note && this.sound.note( 'chute' );
		this.sound.clunk( o.g.getWorldPosition( V() ) );
		this.sound.burst( this.sound.at( o.g.getWorldPosition( V() ), 0.9 ), { f: 180, q: 0.8, type: 'lowpass', dur: 0.25, a: 0.7 } );
		await this.tween( 0.16, ( u ) => { o.g.position.y = fin.p.y + Math.sin( Math.PI * u ) * 0.025; } );
		o.g.position.copy( fin.p ); o.g.quaternion.copy( fin.q );
		o.anim = false;

	}

	async resynchroniser() {

		try { const p = await api.salle(); if ( p.salle === 'contrepoids' && p.lieux ) { this.appliquerLieux( p.lieux, true ); this.fleauVers( p.fleau ); } } catch ( e ) {   }

	}

	static CHAMPS = [ [ 36, 215, 366, 420 ], [ 402, 215, 732, 420 ] ];

	posGuichet() { return this.terminal.localToWorld( V( 0, 1.42, 0 ) ); }

	etatGuichet() {

		const e = this.etat;
		if ( e.envoi ) return { enabled: false, led: 'busy' };
		if ( e.drapeaux.resolue ) return { enabled: false, led: 'ok' };
		if ( e.confirmation ) return { enabled: true, actions: [ [ 'Entrée', 'confirmer' ] ], led: 'confirm' };
		const plein = [ e.champs[ 0 ] !== '', e.champs[ 1 ] !== '' ];
		if ( plein[ 0 ] && plein[ 1 ] ) return { enabled: true, actions: [ [ 'Entrée', 'valider' ], [ 'Retour', 'effacer' ], [ 'E', 'choisir le champ' ] ] };
		if ( plein[ 0 ] || plein[ 1 ] ) return { enabled: true, actions: [ [ 'Entrée', 'champ suivant' ], [ 'Retour', 'effacer' ], [ 'E', 'choisir le champ' ] ] };
		return { enabled: true, actions: [ [ '0-9', 'taper' ], [ this.PASTE_KEY, 'coller' ], [ 'E', 'choisir le champ' ] ] };

	}

	say( kind, title, sub = '', seconds = 4 ) { this.etat.terminal = { kind, title, sub }; this.terminalT = seconds; this.ecranGuichet.redraw(); }

	async copier( nom ) {

		const pos = this.terminal.localToWorld( V( 0, 1.0, 0 ) );
		try {

			await api.fichier( nom );
			this.inter.flash( `guichet_${ nom }`, 'ok', 1.5 );
			this.sound.chirp( pos );
			this.feedback( nom === 'exemple' ? 'Exemple copié.' : 'Inventaire copié.', 'ok' );

		} catch ( err ) {

			this.inter.flash( `guichet_${ nom }`, 'refus', 1.5 );
			this.sound.denied( pos );
			this.feedback( err.message, 'bad' );

		}

	}

	annulerConfirmation() { if ( this.etat.confirmation ) { this.etat.confirmation = null; this.ecranGuichet.redraw(); } }

	key( ev ) {

		const cur = this.inter.current;
		const m = DIGIT.exec( ev.code );
		const entree = ev.code === 'Enter' || ev.code === 'NumpadEnter';
		if ( this.etat.confirmation && ! ( cur && cur.id === 'guichet_saisie' && ( entree || lettre( ev ) === 'E' ) ) ) { this.annulerConfirmation(); return false; }
		if ( ! cur || ! cur.inRange || ! cur.enabled || cur.id !== 'guichet_saisie' ) return false;
		const e = this.etat, pos = this.posGuichet();
		if ( m ) {

			if ( e.champs[ e.champ ].length < 8 ) { e.champs[ e.champ ] += m[ 2 ]; e.terminal = null; this.sound.keyBeep( pos, 1250 ); this.ecranGuichet.redraw(); }
			return true;

		}
		if ( ev.code === 'Space' || ev.code === 'Tab' ) {

			if ( e.champ === 0 && e.champs[ 0 ] ) { e.champ = 1; this.sound.keyBeep( pos, 1100 ); this.ecranGuichet.redraw(); }
			return true;

		}
		if ( ev.code === 'Backspace' ) {

			if ( e.champs[ e.champ ] ) e.champs[ e.champ ] = e.champs[ e.champ ].slice( 0, - 1 );
			else if ( e.champ === 1 ) e.champ = 0;
			e.terminal = null; this.sound.keyBeep( pos, 900 ); this.ecranGuichet.redraw();
			return true;

		}
		if ( entree ) { this.entree(); return true; }
		return false;

	}

	champVise() {

		this.rayon = this.rayon || new THREE.Raycaster();
		this.rayon.setFromCamera( new THREE.Vector2( 0, 0 ), this.camera );
		const h = this.rayon.intersectObject( this.vitreGuichet, false )[ 0 ];
		if ( ! h || ! h.uv ) return - 1;
		const x = h.uv.x * 768, y = ( 1 - h.uv.y ) * 506;
		return Contrepoids.CHAMPS.findIndex( ( [ x0, y0, x1, y1 ] ) => x >= x0 && x <= x1 && y >= y0 && y <= y1 );

	}

	cliquer() {

		const e = this.etat;
		if ( e.confirmation ) { this.valider(); return; }
		if ( e.drapeaux.resolue || e.envoi ) return;
		const i = this.champVise();
		if ( i < 0 || i === e.champ ) return;
		e.champ = i; e.terminal = null;
		this.sound.keyBeep( this.posGuichet(), 1100 );
		this.ecranGuichet.redraw();

	}

	entree() {

		const e = this.etat;
		if ( e.confirmation || ( e.champs[ 0 ] && e.champs[ 1 ] ) ) { this.valider(); return; }
		const vide = e.champs[ 0 ] ? 1 : 0;
		if ( vide !== e.champ ) { e.champ = vide; this.sound.keyBeep( this.posGuichet(), 1100 ); this.ecranGuichet.redraw(); }

	}

	coller( texte ) {

		const e = this.etat;
		if ( e.drapeaux.resolue || e.envoi ) return;
		const morceaux = String( texte ).trim().split( /\s+/ );
		if ( morceaux.length === 1 && /^[0-9]{1,8}$/.test( morceaux[ 0 ] ) ) {

			e.champs[ e.champ ] = morceaux[ 0 ];
			e.terminal = null; e.confirmation = null;
			const autre = 1 - e.champ;
			if ( ! e.champs[ autre ] ) e.champ = autre;
			this.sound.keyBeep( this.posGuichet(), 1100 );
			this.ecranGuichet.redraw();
			if ( e.champs[ 0 ] && e.champs[ 1 ] ) this.valider();
			return;

		}
		e.champs = [ ( morceaux[ 0 ] || '' ).slice( 0, 40 ), morceaux.slice( 1 ).join( ' ' ).slice( 0, 40 ) ];
		e.champ = morceaux.length > 1 ? 1 : 0;
		e.terminal = null; e.confirmation = null;
		this.ecranGuichet.redraw();
		this.envoyer( String( texte ).slice( 0, 200 ), false );

	}

	valider() {

		const e = this.etat;
		if ( e.drapeaux.resolue || e.envoi ) return;
		if ( e.confirmation ) {

			if ( performance.now() - e.confirmation.depuis < 350 ) return;
			const texte = e.confirmation.texte;
			e.confirmation = null;
			this.envoyer( texte, true );
			return;

		}
		if ( ! e.champs[ 0 ] || ! e.champs[ 1 ] ) return;
		this.envoyer( `${ e.champs[ 0 ] } ${ e.champs[ 1 ] }`, false );

	}

	async envoyer( texte, confirmer ) {

		const e = this.etat, pos = this.posGuichet();
		e.envoi = true;
		if ( confirmer ) this.say( 'busy', 'SORTIE…', '', 6 );
		let r;
		try { r = await api.reponse( texte, confirmer ); } catch ( err ) { r = { etat: 'erreur', message: err.message }; }
		e.envoi = false;
		if ( r.chrono ) this.applyState( { ...this.getState(), chrono: r.chrono } );
		switch ( r.etat ) {

			case 'confirmer': {

				const [ a, b ] = r.texte.split( ' ' );
				e.confirmation = { texte: r.texte, a, b, depuis: performance.now() };
				e.terminal = null; this.terminalT = 0;
				this.ecranGuichet.redraw();
				this.sound.confirmTone( pos );
				this.feedback( 'Entrée : confirmer. Toute autre touche annule.', 'warn', 4000 );
				break;

			}
			case 'format':
				this.say( 'format', '! FORMAT', 'INVALIDE', 6 );
				this.inter.flash( 'guichet_saisie', 'format', 5 );
				this.sound.formatBeep( pos );
				this.feedback( r.message, 'warn', 5000 );
				break;
			case 'fichier':
				this.say( 'info', 'INVENTAIRE', 'NON COPIÉ', 4 );
				this.inter.flash( 'guichet_saisie', 'format', 3 );
				this.sound.formatBeep( pos );
				this.feedback( 'Copiez d’abord l’inventaire (bouton INVENTAIRE).', 'warn' );
				break;
			case 'attente':
				this.say( 'attente', 'ATTENDRE', `${ r.reste } S`, 4 );
				this.inter.flash( 'guichet_saisie', 'attente', 4 );
				this.sound.waitBeep( pos );
				this.feedback( `Nouvel essai dans ${ r.reste } s.`, 'warn' );
				break;
			case 'faux': {

				const pm = Math.round( r.penalite / 60 );
				e.champs = [ '', '' ]; e.champ = 0;
				this.say( 'refus', '✗ REFUSÉE', `+${ pm } MIN`, 5 );
				this.inter.flash( 'guichet_saisie', 'refus', 5 );
				this.sound.denied( pos );
				this.feedback( `Sortie refusée : +${ pm } min.`, 'bad' );
				break;

			}
			case 'juste':
			case 'deja':
				e.drapeaux.resolue = true;
				e.champs = [ '', '' ];
				this.say( 'ok', '✓ SORTIE', 'VALIDÉE', 4 );
				this.sound.granted( pos );
				this.feedback( 'Sortie validée : les lests arrivent au guichet.', 'ok', 4000 );
				if ( r.etat === 'juste' ) this.banner( 'ZONE SUIVANTE DÉBLOQUÉE', `monte-charge · temps ${ this.mmss( this.tempsJoueur() ) }` );
				this.livrer( r.livraison );
				break;
			default:
				this.say( 'refus', 'ERREUR', 'RÉSEAU', 4 );
				this.feedback( 'Erreur : ' + ( r.message || r.etat ), 'bad' );

		}

	}

	tempsJoueur() { const c = this.getState().chrono; return c ? ( ( c.fin ?? this.serverNow() ) - c.depart ) / 1000 + c.penalites : 0; }

	async livrer( livraison ) {

		if ( ! Array.isArray( livraison ) || livraison.length !== 2 ) return;
		const nouveaux = [];
		livraison.forEach( ( info, k ) => {

			if ( this.lests.has( info.ref ) ) return;
			const o = this.creerLest( info, `lest${ 'AB'[ k ] }`, true );
			o.lieu = `G${ k + 1 }`;
			nouveaux.push( o );

		} );
		if ( ! nouveaux.length ) return;
		const ici = this.posTrappeLiv, depart = TRAPPE_LIV.fond - 0.3;
		for ( const o of nouveaux ) { this.poserLest( o ); o.g.position.z = depart; o.anim = true; }
		this.voyantLivraison = true;
		this.sound.sonnette( ici );
		this.sound.volet( ici, 0.6 );
		await this.tween( 0.6, ( u ) => { this.volet.position.y = this.voletY + ( TRAPPE_LIV.y1 - TRAPPE_LIV.y0 ) * lisse( u ); } );
		const dir = V(), vers = V();
		const regarde = () => { this.camera.getWorldDirection( dir ); vers.copy( ici ).sub( this.camera.getWorldPosition( V() ) ).normalize(); return dir.angleTo( vers ) < 0.6; };
		await new Promise( ( fin ) => { const tw = { t: 0, duree: 8, maj: () => { if ( regarde() ) tw.t = tw.duree; }, fin }; this.tweens.push( tw ); } );
		this.sound.moteur && this.sound.moteur( true, ici );
		const D = 1.1, ECART = 0.45, arrets = new Set(), bascule = new THREE.Quaternion(), AXE_X = V( 1, 0, 0 );
		await this.tween( D + ECART * ( nouveaux.length - 1 ) + 0.5, ( u, t ) => {

			nouveaux.forEach( ( o, k ) => {

				const pose = this.poseLieu( o.lieu ), p = pose.p, s = Math.min( 1, Math.max( 0, ( t - k * ECART ) / D ) );
				const v = 1 - ( 1 - s ) ** 2;
				o.g.position.set( p.x, p.y, depart + ( p.z - depart ) * v );
				const apres = t - k * ECART - D;
				o.g.quaternion.copy( pose.q );
				if ( apres > 0 ) o.g.quaternion.multiply( bascule.setFromAxisAngle( AXE_X, 0.06 * Math.exp( - apres * 9 ) * Math.sin( apres * 26 ) ) );
				if ( apres > 0 && ! arrets.has( o ) ) { arrets.add( o ); this.sound.clunk( p ); }

			} );

		} );
		this.sound.moteur && this.sound.moteur( false );
		for ( const o of nouveaux ) { o.anim = false; this.poserLest( o ); }
		this.sound.voletFerme( ici );
		await this.tween( 0.5, ( u ) => { this.volet.position.y = this.voletY + ( TRAPPE_LIV.y1 - TRAPPE_LIV.y0 ) * ( 1 - u * u ); } );
		this.voyantLivraison = false;
		this.etat.terminal = null; this.ecranGuichet.redraw();
		this.feedback( 'Livrés au guichet.', 'ok' );

	}

	update( dt, t ) {

		for ( const tw of this.tweens.slice() ) {

			tw.t += dt;
			const u = Math.min( 1, tw.t / tw.duree );
			tw.maj( u, tw.t );
			if ( u >= 1 ) { this.tweens.splice( this.tweens.indexOf( tw ), 1 ); tw.fin(); }

		}
		const f = this.etat.fleau, A = BANC.butee;
		if ( this.verrou < 1 ) {

			const cible = f === - 1 ? 2.5 * A : f === 1 ? - 2.5 * A : 0;
			this.vitesse += ( 60 * ( cible - this.angle ) - 7 * this.vitesse ) * dt;
			this.angle += this.vitesse * dt;
			if ( Math.abs( this.angle ) > A ) {

				const choc = Math.abs( this.vitesse );
				this.angle = Math.sign( this.angle ) * A;
				if ( this.angle * this.vitesse > 0 ) { this.vitesse *= - 0.2; if ( choc > 0.25 ) this.sound.clunk( this.bout( Math.sign( this.angle ) ) ); }

			}
			if ( this.verrouAttendu && Math.abs( this.angle ) < 0.004 && Math.abs( this.vitesse ) < 0.03 ) {

				this.angle = 0; this.vitesse = 0; this.verrouAttendu = false;
				this.verrouT = 0;

			}

		}
		if ( this.verrouT !== undefined && this.verrouT >= 0 ) {

			this.verrouT += dt;
			this.verrou = Math.min( 1, this.verrouT / 0.18 );
			if ( this.verrou >= 1 ) { this.verrouT = - 1; this.sound.note && this.sound.note( 'verrou' ); this.sound.burst( this.sound.at( this.posBanc(), 0.8 ), { f: 2600, q: 5, dur: 0.05, a: 0.4 } ); this.sound.clunk( this.posBanc() ); }

		}
		this.majBanc();
		if ( this.annonceFleau > 0 ) { this.annonceFleau -= dt; if ( this.annonceFleau <= 0 ) this.messageFleau(); }
		this.majLevier( dt );
		if ( this.vibre ) this.camera.position.y += Math.sin( t * 47 ) * 0.0015;
		this.majLampe( dt, t );
		this.clignote = ( this.clignote || 0 ) + dt;
		if ( this.clignote > 0.5 ) { this.clignote = 0; this.etat.curseur = ! this.etat.curseur; if ( ! this.etat.terminal && ! this.etat.confirmation ) this.ecranGuichet.redraw(); }
		if ( this.terminalT > 0 ) { this.terminalT -= dt; if ( this.terminalT <= 0 ) { this.etat.terminal = null; this.ecranGuichet.redraw(); } }
		if ( this.etat.confirmation && performance.now() - this.etat.confirmation.depuis > 12000 ) this.annulerConfirmation();

	}

	spawn( player, depuisPuits ) {

		if ( depuisPuits ) { player.pos.copy( this.puits.pied ); player.yaw = Math.PI / 2; player.pitch = 0.8; } else { player.pos.set( - 10.4, Y, 2.0 ); player.yaw = Math.PI / 2; player.pitch = - 0.05; }
		this.camera.position.set( player.pos.x, player.pos.y + PLAYER.EYE, player.pos.z );
		this.camera.quaternion.setFromEuler( new THREE.Euler( player.pitch, player.yaw, 0, 'YXZ' ) );

	}
	colliders() { return this.cols; }
	ladders() { return [ this.puits.echelle ]; }
	compilables() { return this.compil; }
	onState() {}

	dispose( disposeTree, keep ) {

		const monte = this.vibre === 1;
		this.vibre = 0;
		if ( ! monte ) this.sound.moteur && this.sound.moteur( false );
		this.sound.arreterSalle( { garderMoteur: monte } );
		for ( const o of this.lests.values() ) if ( o.g.parent !== this.group ) { o.g.parent && o.g.parent.remove( o.g ); this.group.add( o.g ); }
		disposeTree( this.group, keep );

	}

}
