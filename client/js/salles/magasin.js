import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { api } from '../api.js';
import { box, lettre } from '/commun/joueur.js';
import { P } from '/commun/materiaux.js';
import { mesh, merge, mat, scaleUVByNormal, boxUV, fuseStatic } from '/commun/geo.js';
import { canvasTexture, MONO, SANS, COND } from '/commun/textures.js';
import { fond, fit, scan, message as ecranMessage, COULEURS } from '/commun/ecrans.js';
import { createDrip } from '/commun/effets.js';
import { paper } from '/commun/documents.js';
import { rng } from '/commun/bruit.js';
import { creerPont, C, TEMPS } from './pont.js';
import { puitsDuMagasin, PALIER, PUITS } from '../puits.js';
import { creerCaisseLivree, POS_GUICHET } from './caisse_livree.js';
import {
	materiauxPhare, maconnerie, paves, plafondBois, anneau, materiauCoulure, lanterne, tuyau, cable, tonneau, cordage,
	outils, seau, cookieMer, environnement, PEINTURES, teinter,
} from './phare.js';

const PLAFOND = 5.2;
const DALLE = 0.2;
const GRILLE_Z = - 3.6;
const TROU = { x0: - 5.0, x1: - 3.9, z0: 1.85, z1: 3.15 };
const MAREE = 0.85;
const HUBLOT = { x: - 5.0, y: 3.9, z: - 1.0, r: 0.32 };
const PORTE_MER = { x0: 1.5, x1: 2.7, h: 2.3 };
const LANTERNES = [ [ 3.6, - 1.2, 13 ], [ - 2.8, 3.4, 9 ], [ 0.5, 3.2, 10 ] ];
const V = ( x, y, z ) => new THREE.Vector3( x, y, z );
const DIGIT = /^(Digit|Numpad)([0-9])$/;

function verifierParams( p ) {

	const ok = Array.isArray( p.libelles ) && p.libelles.length === 2 && p.libelles.every( ( l ) => typeof l === 'string' )
		&& ( p.selecteur === 0 || p.selecteur === 1 )
		&& Array.isArray( p.reglages ) && p.reglages.length === 3 && p.reglages.every( ( r ) => Number.isInteger( r ) && r >= 0 && r <= 9 )
		&& Array.isArray( p.piles ) && p.piles.length === 4 && p.piles.every( ( x ) => Array.isArray( x ) && x.length <= 5 )
		&& typeof p.fiche === 'string' && p.drapeaux && typeof p.drapeaux === 'object';
	if ( ! ok ) throw new Error( 'Paramètres de salle inattendus.' );

}

function verifierPiles( piles ) {

	if ( ! Array.isArray( piles ) || piles.length !== 4 || ! piles.every( ( p ) => Array.isArray( p ) && p.every( ( c ) => typeof c === 'string' ) ) )
		throw new Error( 'Réponse inattendue du pupitre.' );

}
function verifierGestes( gestes ) {

	if ( ! Array.isArray( gestes ) || ! gestes.every( ( g ) => Number.isInteger( g.de ) && g.de >= 0 && g.de < 4
		&& Number.isInteger( g.vers ) && g.vers >= 0 && g.vers < 4 && Array.isArray( g.caisses ) && g.caisses.length >= 1
		&& ( g.engin === 1 || g.engin === 2 ) ) )
		throw new Error( 'Réponse inattendue du pupitre.' );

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

function poussiere( g, T, y ) {

	const n = 90, im = new THREE.InstancedMesh( new THREE.BoxGeometry( 0.007, 0.007, 0.007 ), new THREE.MeshStandardMaterial( { color: 0x9a8c74, roughness: 1, emissive: 0x2a251d } ), n );
	im.castShadow = false; im.frustumCulled = false; im.visible = false; im.name = 'poussière';
	g.add( im );
	const grains = Array.from( { length: n }, () => ( { p: new THREE.Vector3(), v: new THREE.Vector3(), t: - 1 } ) );
	const m = new THREE.Matrix4(), cache = new THREE.Matrix4().makeScale( 0, 0, 0 );
	let r = 11;
	const alea = () => ( ( r = ( r * 16807 ) % 2147483647 ) / 2147483647 );
	return {
		mesh: im,
		lancer( part = 1 ) {

			im.visible = true;
			for ( const gr of grains ) {

				if ( alea() > part ) continue;
				const bord = alea() < 0.5;
				gr.p.set( bord ? ( alea() < 0.5 ? T.x0 : T.x1 ) : T.x0 + alea() * ( T.x1 - T.x0 ), y - 0.02, bord ? T.z0 + alea() * ( T.z1 - T.z0 ) : ( alea() < 0.5 ? T.z0 : T.z1 ) );
				gr.v.set( ( alea() - 0.5 ) * 0.15, - alea() * 0.4, ( alea() - 0.5 ) * 0.15 );
				gr.t = - alea() * 1.2;

			}

		},
		maj( dt ) {

			if ( ! im.visible ) return;
			let vivants = 0;
			grains.forEach( ( gr, i ) => {

				if ( gr.t === - 1 || gr.p.y < 0.02 ) { im.setMatrixAt( i, cache ); return; }
				gr.t += dt;
				if ( gr.t > 0 ) { gr.v.y = Math.max( gr.v.y - 9.81 * dt * 0.25, - 1.6 ); gr.p.addScaledVector( gr.v, dt ); }
				vivants ++;
				im.setMatrixAt( i, gr.t > 0 ? m.makeTranslation( gr.p.x, gr.p.y, gr.p.z ) : cache );

			} );
			im.instanceMatrix.needsUpdate = true;
			if ( ! vivants ) im.visible = false;

		},
	};

}

export class Magasin {

	constructor( ctx ) {

		Object.assign( this, ctx );
		this.vertical = true;
		this.fog = { color: 0x0a0e10, density: 0.04 };
		this.environmentIntensity = 0.8;
		this.dust = { bounds: { x0: - 5, x1: 5, y0: 0, y1: PLAFOND, z0: - 3.6, z1: 4.6 }, neons: LANTERNES.map( ( [ x, z ] ) => ( { x, y: 3.55, z } ) ) };
		this.cols = []; this.echelles = []; this.compil = [];
		this.etat = null;

	}

	async prefetch( params ) {

		const p = params && params.salle ? params : await api.salle();
		if ( p.salle !== 'magasin' ) throw new Error( 'Salle inattendue.' );
		verifierParams( p );
		this.params = p;

	}

	environment() { return environnement( LANTERNES, HUBLOT ); }

	build() {

		const p = this.params, M = this.M;
		const g = this.group = new THREE.Group();
		g.name = 'magasin';
		const Mx = this.Mx = materiauxPhare( this.T, this.X, { maree: MAREE } );
		this.etat = {
			libelles: p.libelles, selecteur: p.selecteur, reglages: [ ...p.reglages ], drapeaux: { ...p.drapeaux },
			ecran: null,
			champs: [ '', '' ], champ: 0, confirmation: null, terminal: null, envoi: false,
			livraison: p.livraison, occupe: false, curseur: true,
		};
		this.volume = ( x0, y0, z0, x1, y1, z1, m, { collision = true, parent = g, cast = true } = {} ) => {

			const o = mesh( new THREE.BoxGeometry( x1 - x0, y1 - y0, z1 - z0 ), m, { cast } );
			o.position.set( ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, ( z0 + z1 ) / 2 ); parent.add( o );
			if ( collision ) this.cols.push( box( x0, y0, z0, x1, y1, z1 ) );
			return o;

		};
		this.construireTour( g, Mx );
		this.construireMer( g, Mx );
		this.construireGrille( g, Mx );
		this.pont = creerPont( g, { M, Mx, sound: this.sound, T: this.T } );
		this.pont.poser( p.piles );
		this.construirePupitre( g, Mx );
		this.construireTerminal( g, Mx );
		this.construireGuichet( g, Mx );
		this.construireFiche( g, Mx );
		this.construireTrappe( g, Mx );
		this.construireAccessoires( g, Mx );
		this.puits = puitsDuMagasin( g, { M, Mx, T: this.T, X: this.X } );
		this.cols.push( ...this.puits.colliders );
		this.construireLumieres( g, Mx );
		this.lampes.push( this.puits.lampe );
		this.restaurer();
		this.fusion = fuseStatic( g, [ this.pont.chariot, this.bouton, ...this.molettes.map( ( m ) => m.groupe ), ...this.leviers.map( ( l ) => l.groupe ),
			...this.boutonsCopie, this.cadreTerminal, this.fiche, this.axe, this.caisseLivree, this.caisse.rouleaux, this.manivelleMontee, this.trappe, this.poussiere.mesh, ...this.groupesGouttes ] );
		return g;

	}

	construireTour( g, Mx ) {

		g.add( mesh( paves( { x0: - 5.0, x1: 5.0, z0: - 3.6, z1: 4.6 } ), Mx.pave, { cast: false } ) );
		const eau = mesh( new THREE.PlaneGeometry( 10, 8.2 ).rotateX( - Math.PI / 2 ), Mx.eau, { cast: false } );
		eau.position.set( 0, - 0.03, 0.5 ); g.add( eau );
		this.cols.push( box( - 5.3, - 0.4, - 3.7, 5.3, 0, 4.9 ) );
		this.volume( - 5.3, 0, - 3.7, - 5.04, PLAFOND, 4.9, Mx.joint, { collision: false, cast: false } );
		this.volume( 5.04, 0, - 3.7, 5.3, PLAFOND, 4.9, Mx.joint, { collision: false, cast: false } );
		this.volume( - 5.3, 0, 4.64, 5.3, PLAFOND, 4.9, Mx.joint, { collision: false, cast: false } );
		this.cols.push( box( - 5.3, 0, - 3.7, - 4.98, PLAFOND, 4.9 ), box( 4.98, 0, - 3.7, 5.3, PLAFOND, 4.9 ), box( - 5.3, 0, 4.58, 5.3, PLAFOND, 4.9 ) );
		const murs = [
			maconnerie( { longueur: 8.2, hauteur: PLAFOND, origine: V( - 4.985, 0, 4.6 ), normale: V( 1, 0, 0 ), germe: 11,
				trous: [ { u0: 4.6 - HUBLOT.z - 0.46, u1: 4.6 - HUBLOT.z + 0.46, v0: HUBLOT.y - 0.46, v1: HUBLOT.y + 0.46 } ] } ),
			maconnerie( { longueur: 8.2, hauteur: PLAFOND, origine: V( 4.985, 0, - 3.6 ), normale: V( - 1, 0, 0 ), germe: 12 } ),
			maconnerie( { longueur: 10, hauteur: PLAFOND, origine: V( 5.0, 0, 4.585 ), normale: V( 0, 0, - 1 ), germe: 13,
				trous: [ { u0: 5 - PORTE_MER.x1 - 0.08, u1: 5 - PORTE_MER.x0 + 0.08, v0: 0, v1: PORTE_MER.h + 0.1 } ] } ),
		];
		for ( const m of murs ) g.add( mesh( m, Mx.pierre, { cast: false } ) );
		const tailles = [];
		tailles.push( { g: scaleUVByNormal( new RoundedBoxGeometry( 1.6, 0.42, 0.2, 2, 0.03 ), 1.6, 0.42, 0.2 ), m: mat( 2.1, PORTE_MER.h + 0.29, 4.5 ), c: new THREE.Color( 0.8, 0.79, 0.78 ) } );
		for ( const x of [ 1.36, 2.84 ] ) for ( let y = 0; y < PORTE_MER.h; y += 0.58 ) tailles.push( { g: scaleUVByNormal( new RoundedBoxGeometry( 0.26, 0.56, 0.22, 2, 0.025 ), 0.26, 0.56, 0.22 ), m: mat( x, y + 0.28, 4.5 ), c: new THREE.Color( 0.78, 0.77, 0.76 ) } );
		g.add( mesh( merge( tailles, { color: true } ), Mx.pierre ) );
		this.volume( - 5.0, PLAFOND + 0.035, - 3.7, 5.0, PLAFOND + DALLE, TROU.z0, Mx.joint, { collision: false, cast: false } );
		this.volume( - 5.0, PLAFOND + 0.035, TROU.z1, 5.0, PLAFOND + DALLE, 4.9, Mx.joint, { collision: false, cast: false } );
		this.volume( TROU.x1, PLAFOND + 0.035, TROU.z0, 5.0, PLAFOND + DALLE, TROU.z1, Mx.joint, { collision: false, cast: false } );
		g.add( mesh( plafondBois( { x0: - 5.0, x1: 5.0, z0: - 3.6, z1: 4.6, y: PLAFOND, trous: [ { x0: TROU.x0, x1: TROU.x1, z0: TROU.z0, z1: TROU.z1 } ] } ), Mx.planche, { cast: false } ) );

	}

	construireMer( g, Mx ) {

		const M = this.M;
		const h = new THREE.Group(); h.position.set( HUBLOT.x + 0.02, HUBLOT.y, HUBLOT.z ); h.rotation.y = Math.PI / 2; g.add( h );
		h.add( mesh( P( new THREE.TorusGeometry( HUBLOT.r + 0.06, 0.07, 10, 36 ), PEINTURES.porte ), M.paint ) );
		const cercle = mesh( new THREE.TorusGeometry( HUBLOT.r + 0.015, 0.025, 10, 40 ), Mx.laiton ); cercle.position.z = 0.04; h.add( cercle );
		const boul = [];
		for ( let k = 0; k < 12; k ++ ) { const a = k / 12 * Math.PI * 2; boul.push( { g: new THREE.CylinderGeometry( 0.011, 0.011, 0.02, 6 ).rotateX( Math.PI / 2 ), m: mat( Math.cos( a ) * ( HUBLOT.r + 0.06 ), Math.sin( a ) * ( HUBLOT.r + 0.06 ), 0.07 ) } ); }
		h.add( mesh( merge( boul ), M.bolts ) );
		const ciel = new THREE.Mesh( new THREE.CircleGeometry( HUBLOT.r, 32 ), Mx.hublot ); ciel.position.z = - 0.05; h.add( ciel );
		const verre = new THREE.Mesh( new THREE.CircleGeometry( HUBLOT.r, 32 ), M.glass ); verre.position.z = 0.02; h.add( verre );
		const spot = this.lumiereMer = new THREE.SpotLight( 0x9fc0dc, 40, 13, 0.5, 0.65, 1.2 );
		spot.position.set( HUBLOT.x + 0.15, HUBLOT.y, HUBLOT.z );
		spot.target.position.set( 1.2, 0, 0.2 );
		spot.map = this.cookie = cookieMer();
		spot.castShadow = true; spot.shadow.mapSize.set( this.GFX.neon, this.GFX.neon ); spot.shadow.bias = - 0.0005;
		g.add( spot, spot.target );

		const planches = [];
		for ( let x = PORTE_MER.x0 + 0.01; x < PORTE_MER.x1 - 0.05; x += 0.2 ) planches.push( { g: boxUV( 0.19, PORTE_MER.h - 0.02, 0.08 ), m: mat( x + 0.1, PORTE_MER.h / 2, 4.56 ), c: new THREE.Color( 0.42, 0.36, 0.3 ).multiplyScalar( 0.9 + 0.2 * ( ( x * 7.3 ) % 1 ) ) } );
		g.add( mesh( merge( planches, { color: true } ), Mx.chene ) );
		const pentures = [];
		for ( const y of [ 0.35, 1.15, 1.95 ] ) { pentures.push( { g: new THREE.BoxGeometry( 1.12, 0.07, 0.015 ), m: mat( 2.1, y, 4.513 ) } ); for ( let x = 1.6; x < 2.65; x += 0.17 ) pentures.push( { g: new THREE.CylinderGeometry( 0.012, 0.012, 0.02, 6 ).rotateX( Math.PI / 2 ), m: mat( x, y, 4.502 ) } ); }
		pentures.push( { g: new THREE.TorusGeometry( 0.07, 0.012, 8, 20 ), m: mat( 2.5, 1.05, 4.5 ) } );
		g.add( mesh( merge( pentures ), Mx.fer ) );
		const seuil = mesh( P( new THREE.BoxGeometry( 1.3, 0.05, 0.2 ), PEINTURES.grille ), M.paint ); seuil.position.set( 2.1, 0.0, 4.5 ); g.add( seuil );
		const nappe = mesh( new THREE.CircleGeometry( 1, 40, Math.PI, Math.PI ).rotateX( - Math.PI / 2 ), Mx.eau, { cast: false } );
		nappe.scale.set( 1.1, 1, 1.5 ); nappe.position.set( 2.1, 0.006, 4.48 ); g.add( nappe );
		const filet = mesh( new THREE.PlaneGeometry( 0.12, 2.6 ).rotateX( - Math.PI / 2 ), Mx.eau, { cast: false } );
		filet.position.set( 2.55, 0.007, 3.0 ); filet.rotation.y = 0.12; g.add( filet );
		this.sound.suintement = V( 2.1, 0.05, 4.4 );
		this.posGouttes = [ V( - 1.3, 0.05, 2.5 ), V( 3.9, 0.05, 2.9 ) ];
		const avant = g.children.length;
		this.gouttes = this.posGouttes.map( ( p ) => createDrip( g, p ) );
		this.groupesGouttes = g.children.slice( avant );
		this.sound.gouttes = this.posGouttes;

	}

	construireGrille( g, Mx ) {

		const M = this.M;
		const barreaux = [];
		for ( let x = - 4.94; x <= 4.95; x += 0.12 ) {

			if ( x > 2.95 && x < 3.75 ) { barreaux.push( [ x, 0, 0.95 ] ); barreaux.push( [ x, 1.68, PLAFOND ] ); continue; }
			barreaux.push( [ x, 0, PLAFOND ] );

		}
		const items = barreaux.map( ( [ x, y0, y1 ] ) => ( { g: P( new THREE.CylinderGeometry( 0.014, 0.014, y1 - y0, 8 ), PEINTURES.grille ), m: mat( x, ( y0 + y1 ) / 2, GRILLE_Z ) } ) );
		for ( const y of [ 0.95, 1.68, 3.0, 4.4 ] ) items.push( { g: P( new THREE.BoxGeometry( 10, 0.06, 0.05 ), PEINTURES.grille ), m: mat( 0, y, GRILLE_Z ) } );
		g.add( mesh( merge( items ), M.paint ) );
		this.cols.push( box( - 5.0, 0, GRILLE_Z - 0.08, 5.0, PLAFOND, GRILLE_Z + 0.05 ) );
		const sil = new THREE.MeshStandardMaterial( { color: 0x15181a, roughness: 0.9, metalness: 0 } );
		const solFond = mesh( new THREE.BoxGeometry( 24, 0.2, 12.4 ), sil, { cast: false } ); solFond.position.set( 0, - 0.1, - 9.8 ); g.add( solFond );
		const positions = [];
		const etageres = [];
		for ( const z of [ - 5.5, - 7.6, - 9.7, - 11.8 ] ) {

			for ( let x = - 9; x <= 9; x += 0.62 ) for ( let n = 0; n < 9; n ++ ) if ( Math.sin( x * 12.9 + z * 7.3 + n * 3.1 ) > - 0.5 ) positions.push( [ x, 0.35 + n * 0.75, z ] );
			for ( let n = 0; n < 10; n ++ ) etageres.push( { g: new THREE.BoxGeometry( 18.6, 0.03, 0.7 ), m: mat( 0, 0.135 + n * 0.75, z ) } );

		}
		g.add( mesh( merge( etageres ), sil, { cast: false } ) );
		const inst = new THREE.InstancedMesh( new THREE.BoxGeometry( 0.42, 0.42, 0.42 ), sil, positions.length );
		const m4 = new THREE.Matrix4();
		positions.forEach( ( [ x, y, z ], i ) => { m4.makeTranslation( x, y, z ); inst.setMatrixAt( i, m4 ); } );
		g.add( inst );
		const empl = [];
		for ( const x of [ - 1.95, - 0.65, 0.65, 1.95 ] ) empl.push( { g: boxUV( 0.6, 0.02, 0.6 ), m: mat( x, 0.01, - 1.7 ), c: new THREE.Color( 0.5, 0.42, 0.33 ) } );
		g.add( mesh( merge( empl, { color: true } ), Mx.chene ) );
		const gc = { x0: - 2.75, x1: 2.75, z0: - 2.6, z1: - 0.8 };
		const garde = [];
		const tube = ( a, b ) => { const d = b.clone().sub( a ), L = d.length(); const q = new THREE.Quaternion().setFromUnitVectors( V( 0, 1, 0 ), d.normalize() ); garde.push( { g: new THREE.CylinderGeometry( 0.022, 0.022, L, 10 ), m: new THREE.Matrix4().compose( a.clone().add( b ).multiplyScalar( 0.5 ), q, V( 1, 1, 1 ) ) } ); };
		tube( V( gc.x0, 1.025, gc.z1 ), V( gc.x1, 1.025, gc.z1 ) );
		tube( V( gc.x0, 1.025, gc.z0 ), V( gc.x0, 1.025, gc.z1 ) );
		tube( V( gc.x1, 1.025, gc.z0 ), V( gc.x1, 1.025, gc.z1 ) );
		for ( const x of [ gc.x0, - 1.3, 0, 1.3, gc.x1 ] ) tube( V( x, 0, gc.z1 ), V( x, 1.05, gc.z1 ) );
		for ( const z of [ gc.z0, - 1.7 ] ) for ( const x of [ gc.x0, gc.x1 ] ) tube( V( x, 0, z ), V( x, 1.05, z ) );
		g.add( mesh( merge( garde ), Mx.laiton ) );
		this.cols.push( box( gc.x0 - 0.05, 0, GRILLE_Z, gc.x1 + 0.05, 1.05, gc.z1 + 0.05 ) );

	}

	construirePupitre( g, Mx ) {

		const M = this.M, e = this.etat, inter = this.inter;
		const pupitre = new THREE.Group(); pupitre.name = 'pupitre'; pupitre.position.set( 0, 0, 1.0 ); g.add( pupitre );
		this.pupitre = pupitre;
		const peint = ( w, h, d, x, y, z, parent, preset = PEINTURES.equipement, r = 0.015 ) => { const o = mesh( P( scaleUVByNormal( new RoundedBoxGeometry( w, h, d, 2, r ), w, h, d ), preset ), M.paint ); o.position.set( x, y, z ); parent.add( o ); return o; };
		peint( 1.7, 0.82, 0.5, 0, 0.41, 0, pupitre );
		this.cols.push( box( - 0.88, 0, 0.72, 0.88, 1.4, 1.3 ) );
		const plateau = new THREE.Group(); plateau.position.set( 0, 0.9, 0.0 ); plateau.rotation.x = 0.35; pupitre.add( plateau );
		peint( 1.7, 0.03, 0.56, 0, - 0.015, 0, plateau, { color: 0x1d2123, rust: 0.05, chips: 0.05, scale: 1.2 }, 0.008 );
		peint( 1.7, 0.09, 0.56, 0, - 0.075, 0, plateau );
		const boitier = new THREE.Group(); boitier.position.set( 0, 0.98, - 0.2 ); boitier.rotation.x = - 0.45; pupitre.add( boitier );
		peint( 0.9, 0.2, 0.12, 0, 0, 0, boitier );
		this.ecranPupitre = ecran( 1024, 282, ( c, W, H ) => {

			fond( c, W, H );
			if ( e.ecran ) ecranMessage( c, W, H, e.ecran, 110 );
			else { c.fillStyle = COULEURS.ambre; fit( c, `${ e.libelles[ e.selecteur ] } ${ e.reglages.join( ' ' ) }`, W / 2, H / 2 + 8, W - 60, 150 ); }
			scan( c, W, H );

		} );
		const vitre = new THREE.Mesh( new THREE.PlaneGeometry( 0.6, 0.165 ), materiauEcran( this.ecranPupitre.tex ) );
		vitre.position.set( 0, 0, 0.0605 ); boitier.add( vitre );
		this.vitrePupitre = vitre;

		const selecteur = new THREE.Group(); selecteur.position.set( - 0.62, 0.0, 0.02 ); plateau.add( selecteur );
		const socle = mesh( new THREE.CylinderGeometry( 0.075, 0.08, 0.025, 32 ), Mx.laiton ); socle.position.y = 0.012; selecteur.add( socle );
		const bouton = new THREE.Group(); bouton.position.y = 0.025; selecteur.add( bouton );
		const corps = mesh( new THREE.CylinderGeometry( 0.045, 0.05, 0.05, 24 ), Mx.suie ); corps.position.y = 0.025; bouton.add( corps );
		const fleche = mesh( new THREE.BoxGeometry( 0.02, 0.04, 0.085 ), M.bolts ); fleche.position.set( 0, 0.05, - 0.02 ); bouton.add( fleche );
		this.plaquesSelecteur = [ 0, 1 ].map( ( i ) => {

			const c = document.createElement( 'canvas' ); c.width = 256; c.height = 128;
			const tex = canvasTexture( c );
			const plaque = new THREE.Mesh( new THREE.PlaneGeometry( 0.12, 0.06 ), new THREE.MeshStandardMaterial( { map: tex, roughness: 0.6, metalness: 0.3 } ) );
			plaque.rotation.x = - Math.PI / 2;
			plaque.position.set( i === 0 ? - 0.14 : 0.14, 0.005, - 0.125 );
			plaque.userData.noFuse = true;
			selecteur.add( plaque );
			return { c, tex, plaque };

		} );
		this.dessinerPlaques();
		this.ANGLE = 0.6;
		this.bouton = bouton;
		this.poserSelecteur();

		const geoMolette = new THREE.CylinderGeometry( 0.055, 0.055, 0.05, 40 );
		const c = document.createElement( 'canvas' ); c.width = 1024; c.height = 128;
		const k = c.getContext( '2d' );
		k.fillStyle = '#d9d4c6'; k.fillRect( 0, 0, 1024, 128 );
		for ( let i = 0; i < 10; i ++ ) {

			const x = ( ( i + 0.5 ) / 10 ) * 1024;
			k.save(); k.translate( x, 64 ); k.rotate( Math.PI / 2 );
			k.fillStyle = '#111'; k.font = `800 88px ${ MONO }`; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText( String( i ), 0, 4 );
			k.restore();
			k.fillStyle = '#8c877b'; k.fillRect( ( ( i + 1 ) / 10 ) * 1024 - 2, 0, 4, 128 );

		}
		const matMolette = new THREE.MeshStandardMaterial( { map: canvasTexture( c ), roughness: 0.6 } );
		const capot = P( new THREE.BoxGeometry( 1, 1, 1 ), { color: 0x141618, rust: 0, chips: 0, scale: 0.3 } );
		this.molettes = [ - 0.36, - 0.2, - 0.04 ].map( ( x ) => {

			const gm = new THREE.Group(); gm.position.set( x, 0.02, 0.0 ); plateau.add( gm );
			const roue = mesh( geoMolette, [ matMolette, Mx.suie, Mx.suie ] ); roue.rotation.z = Math.PI / 2; gm.add( roue );
			const piece = ( x0, y0, z0, x1, y1, z1 ) => { const o = mesh( capot, M.paint ); o.scale.set( x1 - x0, y1 - y0, z1 - z0 ); o.position.set( ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, ( z0 + z1 ) / 2 ); gm.add( o ); return o; };
			piece( - 0.038, 0.058, - 0.07, 0.038, 0.07, 0.012 );
			piece( - 0.038, - 0.02, 0.04, 0.038, 0.03, 0.075 );
			for ( const sx of [ - 1, 1 ] ) piece( sx * 0.031, - 0.02, - 0.07, sx * 0.038, 0.07, 0.075 );
			return { groupe: gm, roue, angle: 0 };

		} );
		const VUE = ( 60 * Math.PI ) / 180;
		this.angleChiffre = ( v ) => ( ( v + 0.5 ) / 10 ) * Math.PI * 2 - VUE;
		this.poserMolettes();

		this.leviers = [ 0.26, 0.48, 0.70 ].map( ( x, i ) => {

			const gl = new THREE.Group(); gl.position.set( x, 0.0, 0.02 ); plateau.add( gl );
			const base = mesh( P( new THREE.BoxGeometry( 0.08, 0.04, 0.16 ), PEINTURES.equipement ), M.paint ); base.position.y = 0.02; gl.add( base );
			const pivot = new THREE.Group(); pivot.position.y = 0.04; pivot.rotation.x = - 0.5; gl.add( pivot );
			const tige = mesh( new THREE.CylinderGeometry( 0.012, 0.012, 0.2, 12 ), M.bolts ); tige.position.y = 0.1; pivot.add( tige );
			const poignee = mesh( teinter( new THREE.SphereGeometry( 0.034, 16, 12 ), 0x8a7560 ), i === 0 ? Mx.suie : Mx.chene ); poignee.position.y = 0.22; pivot.add( poignee );
			return { groupe: gl, pivot, t: - 1 };

		} );

		const occupe = () => e.occupe || this.pont.occupe;
		this.posPupitre = () => pupitre.localToWorld( V( 0, 1.0, 0 ) );
		g.updateMatrixWorld( true );
		const local = ( o ) => g.worldToLocal( new THREE.Box3().setFromObject( o ).getCenter( V() ) );
		inter.add( {
			id: 'selecteur', name: 'Sélecteur', root: g, parts: [ bouton ], anchor: local( bouton ),
			led: { parent: plateau, position: V( - 0.62, 0.012, 0.11 ), radius: 0.0055 },
			state: () => occupe() ? { enabled: false, led: 'busy' } : { enabled: true, actions: [ [ 'E', 'basculer' ] ] },
			onE: () => this.basculer(),
		} );
		this.molettes.forEach( ( m, i ) => inter.add( {
			id: `molette${ i + 1 }`, name: 'Molette', root: g, parts: [ m.groupe ], anchor: local( m.roue ),
			led: { parent: plateau, position: V( m.groupe.position.x, 0.012, 0.1 ), radius: 0.005 },
			state: () => occupe() ? { enabled: false, led: 'busy' } : { enabled: true, actions: [ [ '0-9', 'régler' ], [ 'E', 'tourner' ] ] },
			onE: () => this.tourner( i, 1 ),
		} ) );
		const VERBES = [ 'exécuter', 'rejouer l\'exemple', 'remettre en place' ];
		this.leviers.forEach( ( l, i ) => inter.add( {
			id: `levier${ i + 1 }`, name: 'Levier', root: g, parts: [ l.groupe ], anchor: local( l.groupe ),
			led: { parent: plateau, position: V( l.groupe.position.x, 0.012, 0.11 ), radius: 0.0055 },
			state: () => ( i === 2 && this.rejeu?.anime ) || ! occupe() ? { enabled: true, actions: [ [ 'E', VERBES[ i ] ] ] } : { enabled: false, led: 'busy' },
			onE: () => [ () => this.executer(), () => this.rejouer(), () => this.remettre() ][ i ](),
		} ) );

	}

	redessinerPupitre() { this.ecranPupitre.redraw(); }

	dessinerPlaques() {

		this.plaquesSelecteur.forEach( ( { c, tex }, i ) => {

			const k = c.getContext( '2d' ); k.fillStyle = '#c9c2ae'; k.fillRect( 0, 0, 256, 128 );
			k.fillStyle = '#141414'; k.textAlign = 'center'; k.textBaseline = 'alphabetic'; fit( k, this.etat.libelles[ i ], 128, 94, 236, 86, 800, MONO );
			tex.needsUpdate = true;

		} );

	}

	poserSelecteur() {

		this.angleSelecteur = this.etat.selecteur === 0 ? this.ANGLE : - this.ANGLE;
		this.bouton.rotation.y = this.angleSelecteur;

	}

	poserMolettes() { this.molettes.forEach( ( m, i ) => { m.angle = this.angleChiffre( this.etat.reglages[ i ] ); m.roue.rotation.x = m.angle; } ); }

	tourner( i, d ) {

		const e = this.etat;
		e.reglages[ i ] = ( e.reglages[ i ] + d + 10 ) % 10;
		this.molettes[ i ].angle += d * ( ( Math.PI * 2 ) / 10 );
		e.ecran = null;
		this.sound.cran( this.posPupitre() );
		this.redessinerPupitre();

	}

	fixer( i, v ) {

		const e = this.etat, m = this.molettes[ i ];
		e.reglages[ i ] = v;
		const a = this.angleChiffre( v );
		m.angle = a + Math.PI * 2 * Math.round( ( m.angle - a ) / ( Math.PI * 2 ) );
		e.ecran = null;
		this.sound.cran( this.posPupitre() );
		this.redessinerPupitre();

	}

	animerLevier( i ) { this.leviers[ i ].t = 0; this.sound.levier( this.posPupitre() ); }

	async basculer() {

		const e = this.etat;
		e.occupe = true;
		try {

			const r = await api.action( 'selecteur', e.reglages );
			if ( r.selecteur !== e.selecteur ) {

				e.selecteur = r.selecteur === 1 ? 1 : 0;
				this.angleSelecteur = e.selecteur === 0 ? this.ANGLE : - this.ANGLE;
				e.ecran = null;
				this.sound.selecteur( this.posPupitre() );
				this.redessinerPupitre();

			}

		} catch ( err ) { this.feedback( 'Erreur : ' + err.message, 'bad' ); } finally { e.occupe = false; }

	}

	async executer() {

		const e = this.etat;
		e.occupe = true;
		this.animerLevier( 0 );
		try {

			const r = await api.action( 'levier1', e.reglages );
			verifierPiles( r.piles );
			if ( r.refus ) {

				e.ecran = { kind: 'refus', title: 'MANŒUVRE REFUSÉE' };
				this.redessinerPupitre();
				this.inter.flash( 'levier1', 'refus', 1.5 );
				this.sound.denied( this.posPupitre() );
				this.feedback( 'Manœuvre refusée.', 'bad' );

			} else {

				verifierGestes( r.gestes );
				await this.pont.manoeuvre( r.gestes );
				this.pont.poser( r.piles );

			}

		} catch ( err ) { this.feedback( 'Erreur : ' + err.message, 'bad' ); } finally { e.occupe = false; }

	}

	async rejouer() {

		const e = this.etat;
		e.occupe = true;
		const rejeu = { anime: false, interrompu: false, selecteur: null };
		this.rejeu = rejeu;
		this.animerLevier( 1 );
		try {

			const r = await api.action( 'levier2', e.reglages );
			verifierPiles( r.remise ); verifierPiles( r.piles );
			if ( ! Array.isArray( r.suite ) || ! r.suite.length ) throw new Error( 'Réponse inattendue du pupitre.' );
			rejeu.selecteur = r.suite[ r.suite.length - 1 ].selecteur;
			rejeu.anime = true;
			await this.pont.remise( r.remise );
			for ( const item of r.suite ) {

				if ( rejeu.interrompu ) return;
				verifierGestes( item.gestes );
				if ( ! Array.isArray( item.reglages ) || item.reglages.length !== 3 ) throw new Error( 'Réponse inattendue du pupitre.' );
				if ( item.selecteur !== e.selecteur ) {

					e.selecteur = item.selecteur === 1 ? 1 : 0;
					this.angleSelecteur = e.selecteur === 0 ? this.ANGLE : - this.ANGLE;
					this.sound.selecteur( this.posPupitre() );

				}
				item.reglages.forEach( ( v, i ) => { if ( e.reglages[ i ] !== v ) { e.reglages[ i ] = v; const m = this.molettes[ i ], a = this.angleChiffre( v ); m.angle = a + Math.PI * 2 * Math.round( ( m.angle - a ) / ( Math.PI * 2 ) ); } } );
				e.ecran = null;
				this.redessinerPupitre();
				await this.pont.attendre( TEMPS.reglage );
				if ( rejeu.interrompu ) return;
				await this.pont.manoeuvre( item.gestes );

			}
			if ( ! rejeu.interrompu ) this.pont.poser( r.piles );

		} catch ( err ) {

			if ( ! rejeu.interrompu ) this.feedback( 'Erreur : ' + err.message, 'bad' );

		} finally {

			if ( this.rejeu === rejeu ) { this.rejeu = null; e.occupe = false; }

		}

	}

	async remettre() {

		const e = this.etat, rejeu = this.rejeu;
		if ( rejeu ) { rejeu.interrompu = true; this.rejeu = null; this.pont.interrompre(); }
		e.occupe = true;
		this.animerLevier( 2 );
		try {

			if ( rejeu && rejeu.selecteur !== e.selecteur ) {

				const s = await api.action( 'selecteur', e.reglages );
				if ( s.selecteur !== e.selecteur ) { e.selecteur = s.selecteur === 1 ? 1 : 0; this.angleSelecteur = e.selecteur === 0 ? this.ANGLE : - this.ANGLE; this.redessinerPupitre(); }

			}
			const r = await api.action( 'levier3', e.reglages );
			verifierPiles( r.remise );
			await this.pont.remise( r.remise );

		} catch ( err ) { this.feedback( 'Erreur : ' + err.message, 'bad' ); } finally { e.occupe = false; }

	}

	construireTerminal( g, Mx ) {

		const M = this.M, e = this.etat, inter = this.inter;
		const t = new THREE.Group(); t.name = 'terminal'; t.position.set( 4.45, 0, - 3.3 ); g.add( t );
		this.terminal = t;
		const peint = ( w, h, d, x, y, z, parent = t ) => { const o = mesh( P( scaleUVByNormal( new RoundedBoxGeometry( w, h, d, 2, 0.018 ), w, h, d ), PEINTURES.equipement ), M.paint ); o.position.set( x, y, z ); parent.add( o ); return o; };
		peint( 1.0, 0.95, 0.45, 0, 0.475, - 0.025 );
		peint( 0.9, 0.81, 0.17, 0, 1.355, - 0.165 );
		this.cols.push( box( 3.93, 0, - 3.6, 4.97, 1.75, - 3.05 ) );
		const console_ = new THREE.Group(); console_.position.set( 0, 0.97, 0.02 ); console_.rotation.x = 0.3; t.add( console_ );
		peint( 1.0, 0.03, 0.38, 0, - 0.015, 0.01, console_ );

		this.ecranTerminal = ecran( 768, 506, ( c, W, H ) => {

			fond( c, W, H );
			const A = COULEURS.ambre, D = COULEURS.sombre, G = COULEURS.vert;
			const big = ( text, y, col, size, font = MONO, weight = 800 ) => { c.fillStyle = col; fit( c, text, W / 2, y, W - 50, size, weight, font, 26 ); };
			if ( e.terminal ) ecranMessage( c, W, H, e.terminal, 76 );
			else if ( e.drapeaux.resolue ) { big( 'EXTRACTION', 150, G, 70, COND ); big( 'LIVRÉE AU GUICHET', 290, G, 58, COND ); }
			else if ( e.confirmation ) {

				big( `TRAVÉE ${ e.confirmation.travee }`, 120, A, 70 );
				big( `${ e.confirmation.caisses } CAISSES À DÉGAGER`, 210, A, 54, COND );
				c.strokeStyle = A; c.lineWidth = 5; c.strokeRect( 36, 280, W - 72, 150 );
				big( 'CONFIRMER ?', 355, A, 76 );

			} else {

				big( 'INDEX NON RECALÉ', 52, A, 50, COND );
				big( '100 000 MANŒUVRES EN ATTENTE', 108, D, 42, COND, 700 );
				big( 'EXTRACTION', 172, A, 48, COND );
				const champ = ( x, w, lib, val, actif ) => {

					c.fillStyle = val || actif ? A : D; fit( c, lib, x + w / 2, 236, w - 10, 36, 800, COND, 22 );
					c.strokeStyle = actif ? A : D; c.lineWidth = actif ? 6 : 4; c.strokeRect( x, 266, w, 150 );
					c.fillStyle = val ? A : D; fit( c, ( val || '' ) + ( actif && e.curseur ? '_' : ' ' ), x + w / 2, 345, w - 30, 92, 800, MONO );

				};
				champ( 36, 250, 'TRAVÉE', e.champs[ 0 ], e.champ === 0 );
				champ( 316, 416, 'CAISSES À DÉGAGER', e.champs[ 1 ], e.champ === 1 );

			}
			scan( c, W, H );

		} );
		const vitre = this.vitreTerminal = new THREE.Mesh( new THREE.PlaneGeometry( 0.76, 0.5 ), materiauEcran( this.ecranTerminal.tex ) );
		vitre.position.set( 0, 1.42, - 0.079 ); vitre.userData.noHighlight = true; t.add( vitre );
		const cadre = this.cadreTerminal = new THREE.Group(); t.add( cadre );
		for ( const [ x0, y0, x1, y1 ] of [ [ - 0.42, 1.14, 0.42, 1.17 ], [ - 0.42, 1.67, 0.42, 1.70 ], [ - 0.42, 1.14, - 0.39, 1.70 ], [ 0.39, 1.14, 0.42, 1.70 ] ] ) {

			const o = mesh( new THREE.BoxGeometry( x1 - x0, y1 - y0, 0.03 ), Mx.laiton ); o.position.set( ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, - 0.075 ); cadre.add( o );

		}
		this.boutonsCopie = [ 'EXEMPLE', 'JOURNAL' ].map( ( mot, i ) => {

			const x = i === 0 ? - 0.22 : 0.22;
			const gb = new THREE.Group(); gb.position.set( x, 0.0, 0.0 ); console_.add( gb );
			const champignon = mesh( new THREE.CylinderGeometry( 0.045, 0.05, 0.04, 24 ), Mx.suie ); champignon.position.y = 0.02; gb.add( champignon );
			const bague = mesh( new THREE.CylinderGeometry( 0.058, 0.058, 0.012, 24 ), Mx.laiton ); bague.position.y = 0.006; gb.add( bague );
			const cv = document.createElement( 'canvas' ); cv.width = 256; cv.height = 64;
			const k = cv.getContext( '2d' ); k.fillStyle = '#c9c2ae'; k.fillRect( 0, 0, 256, 64 ); k.fillStyle = '#141414'; k.textAlign = 'center'; k.textBaseline = 'alphabetic'; fit( k, mot, 128, 49, 240, 46, 800, COND );
			const plaque = new THREE.Mesh( new THREE.PlaneGeometry( 0.2, 0.05 ), new THREE.MeshStandardMaterial( { map: canvasTexture( cv ), roughness: 0.55, metalness: 0.3 } ) );
			plaque.position.set( x, 1.05, - 0.0795 ); plaque.userData.noFuse = true; t.add( plaque );
			( this.plaquesTerminal = this.plaquesTerminal || [] ).push( plaque );
			return gb;

		} );

		g.updateMatrixWorld( true );
		const local = ( o ) => g.worldToLocal( new THREE.Box3().setFromObject( o ).getCenter( V() ) );
		inter.add( {
			id: 'terminal_exemple', name: 'Bouton EXEMPLE', root: g, parts: [ this.boutonsCopie[ 0 ] ], anchor: local( this.boutonsCopie[ 0 ] ),
			led: { parent: t, position: V( - 0.22, 1.1, - 0.075 ), radius: 0.006 },
			state: () => ( { enabled: true, actions: [ [ 'E', 'copier l\'exemple' ] ] } ),
			onE: () => this.copier( 'exemple' ),
		} );
		inter.add( {
			id: 'terminal_journal', name: 'Bouton JOURNAL', root: g, parts: [ this.boutonsCopie[ 1 ] ], anchor: local( this.boutonsCopie[ 1 ] ),
			led: { parent: t, position: V( 0.22, 1.1, - 0.075 ), radius: 0.006 },
			state: () => ( { enabled: true, actions: [ [ 'E', 'copier le journal' ] ] } ),
			onE: () => this.copier( 'journal' ),
		} );
		inter.add( {
			id: 'terminal_saisie', name: 'Terminal du magasin', root: g, parts: [ cadre ], anchor: local( vitre ), screen: true,
			led: { parent: t, position: V( 0.36, 1.73, - 0.07 ), radius: 0.007 },
			state: () => this.etatTerminal(),
			onE: () => this.cliquer(), onPaste: ( txt ) => this.coller( txt ),
		} );

	}

	posTerminal() { return this.terminal.localToWorld( V( 0, 1.42, 0 ) ); }

	etatTerminal() {

		const e = this.etat;
		if ( e.envoi ) return { enabled: false, led: 'busy' };
		if ( e.drapeaux.resolue ) return { enabled: false, led: 'ok' };
		if ( e.confirmation ) return { enabled: true, actions: [ [ 'Entrée', 'confirmer' ] ], led: 'confirm' };
		const plein = [ e.champs[ 0 ] !== '', e.champs[ 1 ] !== '' ];
		if ( plein[ 0 ] && plein[ 1 ] ) return { enabled: true, actions: [ [ 'Entrée', 'valider' ], [ 'Retour', 'effacer' ], [ 'E', 'choisir le champ' ] ] };
		if ( plein[ 0 ] || plein[ 1 ] ) return { enabled: true, actions: [ [ 'Entrée', 'champ suivant' ], [ 'Retour', 'effacer' ], [ 'E', 'choisir le champ' ] ] };
		return { enabled: true, actions: [ [ '0-9', 'taper' ], [ this.PASTE_KEY, 'coller' ], [ 'E', 'choisir le champ' ] ] };

	}

	say( kind, title, sub = '', seconds = 4 ) { this.etat.terminal = { kind, title, sub }; this.terminalT = seconds; this.ecranTerminal.redraw(); }

	async copier( nom ) {

		const pos = this.terminal.localToWorld( V( 0, 1.0, 0 ) );
		try {

			await api.fichier( nom );
			this.inter.flash( `terminal_${ nom }`, 'ok', 1.5 );
			this.sound.chirp( pos );
			this.feedback( nom === 'exemple' ? 'Exemple copié.' : 'Journal copié.', 'ok' );

		} catch ( err ) {

			this.inter.flash( `terminal_${ nom }`, 'refus', 1.5 );
			this.sound.denied( pos );
			this.feedback( err.message, 'bad' );

		}

	}

	annulerConfirmation() { if ( this.etat.confirmation ) { this.etat.confirmation = null; this.ecranTerminal.redraw(); } }

	key( ev ) {

		const cur = this.inter.current;
		const m = DIGIT.exec( ev.code );
		const entree = ev.code === 'Enter' || ev.code === 'NumpadEnter';
		if ( this.etat.confirmation && ! ( cur && cur.id === 'terminal_saisie' && ( entree || lettre( ev ) === 'E' ) ) ) {

			this.annulerConfirmation();
			return false;

		}
		if ( ! cur || ! cur.inRange || ! cur.enabled ) return false;
		const mi = [ 'molette1', 'molette2', 'molette3' ].indexOf( cur.id );
		if ( mi >= 0 && m ) { this.fixer( mi, + m[ 2 ] ); return true; }
		if ( cur.id !== 'terminal_saisie' ) return false;
		const e = this.etat, pos = this.posTerminal();
		if ( m ) {

			if ( e.champs[ e.champ ].length < 6 ) { e.champs[ e.champ ] += m[ 2 ]; e.terminal = null; this.sound.keyBeep( pos, 1250 ); this.ecranTerminal.redraw(); }
			return true;

		}
		if ( ev.code === 'Space' || ev.code === 'Tab' ) {

			if ( e.champ === 0 && e.champs[ 0 ] ) { e.champ = 1; this.sound.keyBeep( pos, 1100 ); this.ecranTerminal.redraw(); }
			return true;

		}
		if ( ev.code === 'Backspace' ) {

			if ( e.champs[ e.champ ] ) e.champs[ e.champ ] = e.champs[ e.champ ].slice( 0, - 1 );
			else if ( e.champ === 1 ) e.champ = 0;
			e.terminal = null;
			this.sound.keyBeep( pos, 900 ); this.ecranTerminal.redraw();
			return true;

		}
		if ( entree ) { this.entree(); return true; }
		return false;

	}

	static CHAMPS = [ [ 36, 215, 286, 420 ], [ 316, 215, 732, 420 ] ];

	champVise() {

		this.rayon = this.rayon || new THREE.Raycaster();
		this.rayon.setFromCamera( new THREE.Vector2( 0, 0 ), this.camera );
		const h = this.rayon.intersectObject( this.vitreTerminal, false )[ 0 ];
		if ( ! h || ! h.uv ) return - 1;
		const x = h.uv.x * 768, y = ( 1 - h.uv.y ) * 506;
		return Magasin.CHAMPS.findIndex( ( [ x0, y0, x1, y1 ] ) => x >= x0 && x <= x1 && y >= y0 && y <= y1 );

	}

	cliquer() {

		const e = this.etat;
		if ( e.confirmation ) { this.valider(); return; }
		if ( e.drapeaux.resolue || e.envoi ) return;
		const i = this.champVise();
		if ( i < 0 || i === e.champ ) return;
		e.champ = i; e.terminal = null;
		this.sound.keyBeep( this.posTerminal(), 1100 );
		this.ecranTerminal.redraw();

	}

	entree() {

		const e = this.etat;
		if ( e.confirmation || ( e.champs[ 0 ] && e.champs[ 1 ] ) ) { this.valider(); return; }
		const vide = e.champs[ 0 ] ? 1 : 0;
		if ( vide !== e.champ ) { e.champ = vide; this.sound.keyBeep( this.posTerminal(), 1100 ); this.ecranTerminal.redraw(); }

	}

	coller( texte ) {

		const e = this.etat;
		if ( e.drapeaux.resolue || e.envoi ) return;
		const morceaux = String( texte ).trim().split( /\s+/ );
		if ( morceaux.length === 1 && /^[0-9]{1,6}$/.test( morceaux[ 0 ] ) ) {

			e.champs[ e.champ ] = morceaux[ 0 ];
			e.terminal = null; e.confirmation = null;
			const autre = 1 - e.champ;
			if ( ! e.champs[ autre ] ) e.champ = autre;
			this.sound.keyBeep( this.posTerminal(), 1100 );
			this.ecranTerminal.redraw();
			if ( e.champs[ 0 ] && e.champs[ 1 ] ) this.valider();
			return;

		}
		e.champs = [ ( morceaux[ 0 ] || '' ).slice( 0, 40 ), morceaux.slice( 1 ).join( ' ' ).slice( 0, 40 ) ];
		e.champ = morceaux.length > 1 ? 1 : 0;
		e.terminal = null; e.confirmation = null;
		this.ecranTerminal.redraw();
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

		const e = this.etat, pos = this.posTerminal();
		e.envoi = true;
		if ( confirmer ) this.say( 'busy', 'EXTRACTION…', '', 6 );
		let r;
		try { r = await api.reponse( texte, confirmer ); } catch ( err ) { r = { etat: 'erreur', message: err.message }; }
		e.envoi = false;
		if ( r.chrono ) this.applyState( { ...this.getState(), chrono: r.chrono } );
		switch ( r.etat ) {

			case 'confirmer': {

				const [ t, n ] = r.texte.split( ' ' );
				e.confirmation = { texte: r.texte, travee: t, caisses: n, depuis: performance.now() };
				e.terminal = null; this.terminalT = 0;
				this.ecranTerminal.redraw();
				this.sound.confirmTone( pos );
				this.feedback( 'Entrée : confirmer. Toute autre touche annule.', 'warn', 4000 );
				break;

			}
			case 'format':
				this.say( 'format', '! FORMAT', 'INVALIDE', 6 );
				this.inter.flash( 'terminal_saisie', 'format', 5 );
				this.sound.formatBeep( pos );
				this.feedback( r.message, 'warn', 5000 );
				break;
			case 'fichier':
				this.say( 'info', 'JOURNAL', 'NON COPIÉ', 4 );
				this.inter.flash( 'terminal_saisie', 'format', 3 );
				this.sound.formatBeep( pos );
				this.feedback( 'Copiez d’abord le journal (bouton JOURNAL).', 'warn' );
				break;
			case 'attente':
				this.say( 'attente', 'ATTENDRE', `${ r.reste } S`, 4 );
				this.inter.flash( 'terminal_saisie', 'attente', 4 );
				this.sound.waitBeep( pos );
				this.feedback( `Nouvel essai dans ${ r.reste } s.`, 'warn' );
				break;
			case 'faux': {

				const pm = Math.round( r.penalite / 60 );
				e.champs = [ '', '' ]; e.champ = 0;
				this.say( 'refus', '✗ REFUSÉE', `+${ pm } MIN`, 5 );
				this.inter.flash( 'terminal_saisie', 'refus', 5 );
				this.sound.denied( pos );
				this.feedback( `Extraction refusée : +${ pm } min.`, 'bad' );
				break;

			}
			case 'juste':
			case 'deja':
				e.drapeaux.resolue = true;
				e.champs = [ '', '' ];
				this.say( 'ok', '✓ EXTRACTION', 'VALIDÉE', 4 );
				this.sound.granted( pos );
				this.feedback( 'Extraction validée : la caisse arrive au guichet.', 'ok', 4000 );
				if ( r.etat === 'juste' ) this.banner( 'ZONE SUIVANTE DÉBLOQUÉE', `magasin · temps ${ this.mmss( this.tempsJoueur() ) }` );
				this.livrer( r.livraison );
				break;
			default:
				this.say( 'refus', 'ERREUR', 'RÉSEAU', 4 );
				this.feedback( 'Erreur : ' + ( r.message || r.etat ), 'bad' );

		}

	}

	tempsJoueur() { const c = this.getState().chrono; return c ? ( ( c.fin ?? this.serverNow() ) - c.depart ) / 1000 + c.penalites : 0; }

	construireGuichet( g, Mx ) {

		const M = this.M, e = this.etat;
		const comptoir = mesh( P( scaleUVByNormal( new RoundedBoxGeometry( 0.8, 0.95, 0.5, 2, 0.02 ), 0.8, 0.95, 0.5 ), PEINTURES.equipement ), M.paint );
		comptoir.position.set( 3.35, 0.475, - 3.35 ); g.add( comptoir );
		this.cols.push( box( 2.95, 0, - 3.6, 3.75, 0.95, - 3.1 ) );
		const plateauC = mesh( new THREE.BoxGeometry( 0.86, 0.025, 0.54 ), Mx.laiton ); plateauC.position.set( 3.35, 0.962, - 3.35 ); g.add( plateauC );
		const caisse = this.caisse = creerCaisseLivree( { M, Mx, bois: this.T.caisseDiff && this.T.caisseDiff.image, sound: this.sound } );
		const livree = this.caisseLivree = caisse.livree; livree.visible = false; g.add( livree );
		g.add( caisse.bati, caisse.rouleaux );
		this.dessinerLivree = caisse.dessiner;
		const manivelle = this.manivelle = new THREE.Group(); manivelle.name = 'manivelle';
		const bras = mesh( new THREE.BoxGeometry( 0.26, 0.025, 0.035 ), M.bolts ); bras.position.x = 0.11; manivelle.add( bras );
		const moyeu = mesh( new THREE.CylinderGeometry( 0.025, 0.025, 0.06, 12 ), M.bolts ); moyeu.rotation.x = Math.PI / 2; manivelle.add( moyeu );
		const poignee = mesh( teinter( new THREE.CylinderGeometry( 0.016, 0.016, 0.1, 10 ), 0x8a7560 ), Mx.chene ); poignee.position.set( 0.23, 0, 0.05 ); poignee.rotation.x = Math.PI / 2; manivelle.add( poignee );
		this.copieManivelle = manivelle.clone();
		manivelle.position.copy( caisse.manivelle.position ); manivelle.rotation.copy( caisse.manivelle.rotation );
		livree.add( manivelle );
		this.compil.push( livree );
		this.POS_GUICHET = POS_GUICHET;
		const tenue = this.tenue = manivelle.clone();
		tenue.visible = false; tenue.position.set( 0.22, - 0.2, - 0.45 ); tenue.rotation.set( 0.3, - 0.5, 0.2 );
		this.camera.add( tenue );
		this.compil.push( tenue );
		this.inter.add( {
			id: 'guichet', name: 'Guichet', root: livree, parts: [ manivelle ], anchor: caisse.manivelle.ancre.clone(),
			led: { parent: g, position: V( 2.97, 1.62, - 3.5 ), radius: 0.008 },
			state: () => e.drapeaux.resolue && ! e.drapeaux.manivelle && livree.visible && ! this.anim ? { enabled: true, actions: [ [ 'E', 'prendre la manivelle' ] ] } : { enabled: false },
			onE: () => this.prendre(),
		} );

	}

	animer( duree, maj ) { return new Promise( ( resolve ) => { this.anim = { t: 0, duree, maj, fin: resolve }; } ); }

	async livrer( livraison ) {

		const code = livraison && typeof livraison.caisse === 'string' ? livraison.caisse : '';
		this.dessinerLivree( code );
		const c = this.caisse;
		c.poser( 0 ); this.caisseLivree.visible = true;
		let avant = - 1;
		await this.animer( c.duree, ( u ) => {

			const t = u * c.duree;
			for ( const ev of c.evenements ) if ( ev.t > avant && ev.t <= t ) ev.jouer();
			avant = t;
			c.poser( t );

		} );
		this.etat.terminal = null; this.ecranTerminal.redraw();
		this.feedback( 'Livrée au guichet.', 'ok' );

	}

	async prendre() {

		try { await api.action( 'prendre' ); } catch ( err ) { this.feedback( 'Erreur : ' + err.message, 'bad' ); return; }
		const e = this.etat;
		e.drapeaux.manivelle = true;
		this.manivelle.visible = false; this.tenue.visible = true;
		this.inter.flash( 'guichet', 'ok', 1.5 );
		this.sound.chirp( this.POS_GUICHET );
		this.feedback( 'Manivelle prise.', 'ok' );

	}

	construireFiche( g, Mx ) {

		const table = [];
		table.push( { g: boxUV( 0.65, 0.05, 1.0 ), m: mat( 4.675, 0.835, 0.7 ), c: new THREE.Color( 0.55, 0.47, 0.38 ) } );
		for ( const [ x, z ] of [ [ 4.4, 0.25 ], [ 4.4, 1.15 ], [ 4.95, 0.25 ], [ 4.95, 1.15 ] ] ) table.push( { g: boxUV( 0.06, 0.81, 0.06 ), m: mat( x, 0.405, z ), c: new THREE.Color( 0.5, 0.42, 0.34 ) } );
		g.add( mesh( merge( table, { color: true } ), Mx.chene ) );
		this.cols.push( box( 4.35, 0, 0.2, 5.0, 0.86, 1.2 ) );
		const c = this.canvasFiche = document.createElement( 'canvas' ); c.width = 1024; c.height = 1448;
		this.texFiche = canvasTexture( c );
		this.dessinerFiche();
		const fiche = this.fiche = mesh( new THREE.BoxGeometry( 0.21, 0.004, 0.297 ), [ Mx.joint, Mx.joint, new THREE.MeshStandardMaterial( { map: this.texFiche, roughness: 0.95 } ), Mx.joint, Mx.joint, Mx.joint ] );
		fiche.position.set( 4.62, 0.865, 0.7 ); fiche.rotation.y = - Math.PI / 2 + 0.15; g.add( fiche );
		this.inter.add( {
			id: 'fiche', name: 'Fiche de rangement', root: g, parts: [ fiche ], anchor: fiche.position.clone(),
			led: { parent: g, position: V( 4.9, 0.9, 0.35 ), radius: 0.007 },
			state: () => ( { enabled: true, actions: [ [ 'E', this.docs.reading === 'fiche' ? 'ranger' : 'lire' ] ] } ),
			onE: () => this.lireFiche(),
		} );

	}

	dessinerFiche() {

		const c = this.canvasFiche, k = c.getContext( '2d' ), code = this.params.fiche;
		k.clearRect( 0, 0, c.width, c.height );
		paper( k, rng( 3 ), '#ece5d4' );
		k.textBaseline = 'alphabetic'; k.textAlign = 'left';
		const t = ( txt, y, size, col, font = SANS, w = 700 ) => { k.fillStyle = col; fit( k, txt, 80, y, 864, size, w, font ); };
		t( 'ESTRAN-1 · MAGASIN AUTOMATIQUE', 140, 44, '#5a554c', COND );
		t( 'FICHE DE RANGEMENT', 250, 86, '#1f1c19', COND, 800 );
		k.fillStyle = '#2a2723'; k.fillRect( 80, 290, 864, 4 );
		t( 'ARTICLE', 420, 40, '#5a554c', COND );
		t( 'MANIVELLE DE TRAPPE', 500, 70, '#1f1c19', SANS, 800 );
		t( 'CAISSE', 640, 40, '#5a554c', COND );
		t( code, 790, 150, '#1f1c19', MONO, 800 );
		t( 'QUANTITÉ', 920, 40, '#5a554c', COND );
		t( '1', 1000, 70, '#1f1c19', SANS, 800 );
		k.fillStyle = '#2a2723'; k.fillRect( 80, 1220, 864, 2 );
		t( 'Ranger dans la caisse indiquée. Ne pas ouvrir hors service.', 1290, 36, '#5a554c', SANS, 600 );
		this.texFiche.needsUpdate = true;

	}

	lireFiche() {

		if ( this.docs.reading === 'fiche' ) { this.rangerFiche(); return; }
		this.docs.showTexture( 'fiche', this.texFiche, 1024 / 1448 );
		this.docs.title = 'Fiche de rangement';
		this.fiche.visible = false;
		this.sound.flashClick( this.fiche.position );

	}

	rangerFiche() { this.docs.hide(); this.fiche.visible = true; }

	pressE() { if ( this.docs.reading === 'fiche' ) { this.rangerFiche(); return true; } return false; }

	construireTrappe( g, Mx ) {

		const M = this.M, e = this.etat;
		const AXE = V( - 4.95, 1.3, 1.3 );
		const platine = mesh( P( new THREE.BoxGeometry( 0.04, 0.3, 0.3 ), PEINTURES.porte ), M.paint ); platine.position.set( - 4.97, 1.3, 1.3 ); g.add( platine );
		const axe = this.axe = mesh( new THREE.CylinderGeometry( 0.016, 0.016, 0.07, 10 ).rotateZ( Math.PI / 2 ), M.bolts ); axe.position.copy( AXE ).add( V( 0.035, 0, 0 ) ); g.add( axe );
		const montee = this.manivelleMontee = this.copieManivelle.clone(); montee.visible = false; montee.position.copy( AXE ).add( V( 0.08, 0, 0 ) ); montee.rotation.y = Math.PI / 2; g.add( montee );
		this.compil.push( montee );
		const tringle = mesh( new THREE.CylinderGeometry( 0.012, 0.012, PLAFOND - 1.45, 8 ), M.bolts ); tringle.position.set( - 4.97, ( PLAFOND + 1.45 ) / 2, 1.3 ); g.add( tringle );
		const trappe = this.trappe = new THREE.Group(); trappe.name = 'trappe'; trappe.position.set( TROU.x1, PLAFOND, ( TROU.z0 + TROU.z1 ) / 2 ); g.add( trappe );
		const panneau = mesh( P( boxUV( TROU.x1 - TROU.x0 - 0.008, 0.06, TROU.z1 - TROU.z0 - 0.008 ), PEINTURES.porte ), M.paint ); panneau.position.set( - ( TROU.x1 - TROU.x0 ) / 2, 0.03, 0 ); trappe.add( panneau );
		this.colTrappeFermee = box( TROU.x0, PLAFOND, TROU.z0, TROU.x1, PLAFOND + DALLE, TROU.z1 );
		this.colTrappeOuverte = box( TROU.x1 - 0.06, PLAFOND - ( TROU.x1 - TROU.x0 ), TROU.z0, TROU.x1 + 0.04, PLAFOND, TROU.z1 );
		this.cols.push( this.colTrappeFermee, this.colTrappeOuverte );
		this.ANGLE_OUVERT = Math.PI / 2;
		const ech = [];
		for ( const z of [ 2.28, 2.72 ] ) ech.push( { g: P( new THREE.BoxGeometry( 0.08, PLAFOND + DALLE, 0.05 ), PEINTURES.grille ), m: mat( - 4.93, ( PLAFOND + DALLE ) / 2, z ) } );
		for ( let y = 0.3; y < PLAFOND; y += 0.3 ) ech.push( { g: P( new THREE.CylinderGeometry( 0.014, 0.014, 0.44, 8 ).rotateX( Math.PI / 2 ), PEINTURES.grille ), m: mat( - 4.92, y, 2.5 ) } );
		g.add( mesh( merge( ech ), M.paint ) );
		this.cols.push( box( - 5.0, 0, 2.2, - 4.85, PLAFOND, 2.8 ) );
		this.echelles.push( box( - 4.78, - 0.1, 2.15, - 4.2, PUITS.haut - 0.4, 2.85 ) );
		this.inter.add( {
			id: 'axe', name: 'Axe', root: g, parts: [ axe ], anchor: axe.position.clone(),
			led: { parent: g, position: V( - 4.97, 1.52, 1.3 ), radius: 0.007 },
			state: () => e.drapeaux.manivelle && ! e.drapeaux.trappe && ! this.anim ? { enabled: true, actions: [ [ 'E', 'ouvrir la trappe' ] ] } : { enabled: false },
			onE: () => this.ouvrirTrappe(),
		} );
		this.poussiere = poussiere( g, TROU, PLAFOND );
		this.sortieArmee = true;
		const self = this;
		const dansLePuits = ( p ) => p.x > PUITS.x0 && p.x < PUITS.x1 && p.z > PUITS.z0 && p.z < PUITS.z1;
		const glisser = ( dy, duree ) => {

			const y0 = this.player.pos.y, c0 = this.camera.position.y;
			return this.animer( duree, ( u ) => { this.player.pos.y = y0 + dy * u; this.camera.position.y = c0 + dy * u; } );

		};
		this.exit = {
			center: V( ( PUITS.x0 + PUITS.x1 ) / 2, PALIER + 1.5, ( PUITS.z0 + PUITS.z1 ) / 2 ),
			cycle: false, attente: 0, duree: 0,
			wants( player ) {

				const dedans = e.drapeaux.trappe && ! self.anim && player.pos.y > PALIER + 0.7 && dansLePuits( player.pos );
				if ( ! dedans ) { self.sortieArmee = true; return false; }
				return self.sortieArmee;

			},
			async next() { const r = await api.sas(); return { id: r.salle, params: r }; },
			async close() {

				self.sound.barreau( this.center ); setTimeout( () => self.sound.barreau( this.center ), 300 );
				await glisser( 0.45, 0.6 );

			},
			async reopen() {

				self.sortieArmee = false;
				await glisser( - 1.0, 0.5 );
				self.feedback( 'Impossible de monter plus haut pour l’instant. Réessayez.', 'warn', 5000 );

			},
			console: null,
		};

	}

	poserTrappe( ouverte ) {

		this.trappe.rotation.z = ouverte ? this.ANGLE_OUVERT : 0;
		this.colTrappeFermee.off = ouverte;
		this.colTrappeOuverte.off = ! ouverte;

	}

	async ouvrirTrappe() {

		try { await api.action( 'ouvrir' ); } catch ( err ) { this.feedback( 'Erreur : ' + err.message, 'bad' ); return; }
		const e = this.etat;
		e.drapeaux.trappe = true;
		this.tenue.visible = false; this.manivelleMontee.visible = true;
		this.inter.flash( 'axe', 'ok', 1.8 );
		this.sound.manivelle( this.axe.position );
		const ici = V( ( TROU.x0 + TROU.x1 ) / 2, PLAFOND, ( TROU.z0 + TROU.z1 ) / 2 );
		this.sound.trappeOuverture( ici, 1.8 );
		this.poussiere.lancer();
		this.feedback( 'La trappe s’ouvre.', 'ok' );
		await this.animer( 1.8, ( u ) => { this.manivelleMontee.rotation.x = u * Math.PI * 6; this.trappe.rotation.z = this.ANGLE_OUVERT * u * u; } );
		this.sound.trappeButee( ici );
		this.poussiere.lancer( 0.6 );
		this.poserTrappe( true );

	}

	construireAccessoires( g, Mx ) {

		const M = this.M;
		const coulure = materiauCoulure();
		anneau( g, Mx, coulure, - 4.98, 2.2, - 2.6, Math.PI / 2 );
		anneau( g, Mx, coulure, - 4.98, 2.2, 0.4, Math.PI / 2 );
		anneau( g, Mx, coulure, 4.98, 2.4, 2.0, - Math.PI / 2 );
		anneau( g, Mx, coulure, - 0.9, 2.6, 4.58, Math.PI );
		anneau( g, Mx, coulure, 4.0, 2.5, 4.58, Math.PI );
		tuyau( g, M, [ [ 4.82, PLAFOND - 0.1, 4.42 ], [ 4.82, 0.45, 4.42 ], [ 4.82, 0.25, 4.0 ], [ 3.2, 0.25, 4.0 ] ], 0.065 );
		tuyau( g, M, [ [ - 4.9, 4.7, - 3.4 ], [ - 4.9, 4.7, 4.4 ], [ - 1.5, 4.7, 4.45 ] ], 0.02, { color: 0x3b3022, rust: 0.2, chips: 0.5, scale: 3 } );
		tuyau( g, M, [ [ 4.86, 3.1, 4.3 ], [ 4.86, 3.1, - 2.9 ], [ 4.86, 0.4, - 2.9 ] ], 0.05 );
		cable( g, M, Mx, [ [ - 4.8, 3.6, 4.52 ], [ 4.8, 3.6, 4.52 ] ], 0.016 );
		cable( g, M, Mx, [ [ - 4.6, 4.95, - 1.2 ], [ 3.6, 4.95, - 1.2 ], [ 3.6, 4.15, - 1.2 ] ] );
		cable( g, M, Mx, [ [ - 4.6, 4.98, 3.4 ], [ 0.5, 4.98, 3.4 ], [ 0.5, 4.15, 3.2 ] ] );
		cable( g, M, Mx, [ [ 4.9, 4.9, - 3.3 ], [ 4.9, 1.8, - 3.3 ], [ 4.7, 1.7, - 3.3 ] ], 0.014 );
		outils( g, M, Mx, 4.97, 2.15, 2.7, - Math.PI / 2 );
		seau( g, Mx, 4.55, 3.1 );
		tonneau( g, Mx, 4.35, 4.1, 0 );
		tonneau( g, Mx, 3.75, 4.2, 0.6 );
		this.cols.push( box( 3.45, 0, 3.8, 4.65, 0.86, 4.5 ) );
		cordage( g, Mx, - 2.1, 4.25 );
		const chaine = [];
		for ( let i = 0; i < 16; i ++ ) chaine.push( { g: new THREE.TorusGeometry( 0.035, 0.009, 6, 12 ).rotateY( i % 2 ? Math.PI / 2 : 0 ), m: mat( - 3.4, PLAFOND - 0.32 - i * 0.06, 4.3 ) } );
		g.add( mesh( merge( chaine ), Mx.fer ) );
		const etagere = [ { g: boxUV( 1.6, 0.04, 0.32 ), m: mat( - 1.6, 1.7, 4.42 ), c: new THREE.Color( 0.5, 0.42, 0.34 ) } ];
		for ( const x of [ - 2.3, - 0.9 ] ) etagere.push( { g: boxUV( 0.04, 0.25, 0.3 ), m: mat( x, 1.56, 4.43 ), c: new THREE.Color( 0.45, 0.38, 0.3 ) } );
		g.add( mesh( merge( etagere, { color: true } ), Mx.chene ) );
		const bidons = [];
		for ( const x of [ - 2.1, - 1.75, - 1.15 ] ) bidons.push( { g: P( new THREE.CylinderGeometry( 0.09, 0.09, 0.3, 14 ), { color: 0x2c2620, rust: 0.6, chips: 0.3, scale: 3 } ), m: mat( x, 1.87, 4.42 ) } );
		g.add( mesh( merge( bidons ), M.paint ) );

	}

	construireLumieres( g, Mx ) {

		g.add( new THREE.HemisphereLight( 0x7d8c98, 0x14120f, 0.16 ) );
		const spot = new THREE.SpotLight( 0xfff0dc, 58, 9, 0.75, 0.5, 1.6 );
		spot.position.set( 0, PLAFOND - 0.15, - 0.6 );
		spot.target.position.set( 0, 0, - 1.7 );
		spot.castShadow = true; spot.shadow.mapSize.set( this.GFX.neon, this.GFX.neon ); spot.shadow.bias = - 0.0005;
		g.add( spot, spot.target );
		const refl = mesh( new THREE.CylinderGeometry( 0.1, 0.16, 0.18, 16, 1, true ), Mx.laiton ); refl.position.set( 0, PLAFOND - 0.1, - 0.6 ); g.add( refl );
		this.lampes = LANTERNES.map( ( [ x, z, i ] ) => {

			lanterne( g, Mx, x, z, 3.36, PLAFOND );
			const l = new THREE.PointLight( 0xffc68a, i, 10, 1.5 );
			l.position.set( x, 3.55, z ); g.add( l );
			return { l, i };

		} );
		const lueur = new THREE.PointLight( 0x4e6278, 3, 14, 1.4 );
		lueur.position.set( 0, 7, - 10 ); g.add( lueur );

	}

	poserPartie() {

		const p = this.params, e = this.etat;
		Object.assign( e, {
			libelles: p.libelles, selecteur: p.selecteur, reglages: [ ...p.reglages ], drapeaux: { ...p.drapeaux },
			livraison: p.livraison, ecran: null, champs: [ '', '' ], champ: 0, confirmation: null, terminal: null, envoi: false, occupe: false,
		} );
		this.dessinerPlaques();
		this.poserSelecteur();
		this.poserMolettes();
		this.redessinerPupitre();
		this.pont.poser( p.piles );
		this.dessinerFiche();
		this.restaurer();

	}

	restaurer() {

		const e = this.etat;
		if ( e.drapeaux.resolue ) {

			this.dessinerLivree( e.livraison ? e.livraison.caisse : '' );
			this.caisseLivree.visible = true; this.caisse.poser( this.caisse.duree );
			this.manivelle.visible = ! e.drapeaux.manivelle;

		}
		this.tenue.visible = e.drapeaux.manivelle && ! e.drapeaux.trappe;
		this.manivelleMontee.visible = e.drapeaux.trappe;
		this.poserTrappe( e.drapeaux.trappe );
		this.ecranTerminal.redraw();

	}

	update( dt, t ) {

		this.pont.maj( dt );
		for ( let i = 0; i < 3; i ++ ) { const m = this.molettes[ i ]; m.roue.rotation.x += ( m.angle - m.roue.rotation.x ) * Math.min( 1, dt * 14 ); }
		this.bouton.rotation.y += ( this.angleSelecteur - this.bouton.rotation.y ) * Math.min( 1, dt * 12 );
		for ( const l of this.leviers ) {

			if ( l.t < 0 ) continue;
			l.t += dt;
			const u = l.t < 0.3 ? l.t / 0.3 : Math.max( 0, 1 - ( l.t - 0.3 ) / 0.3 );
			l.pivot.rotation.x = - 0.5 + 1.0 * u;
			if ( l.t > 0.6 ) { l.t = - 1; l.pivot.rotation.x = - 0.5; }

		}
		this.poussiere.maj( dt );
		if ( this.anim ) {

			const a = this.anim;
			a.t += dt;
			const u = Math.min( 1, a.t / a.duree );
			a.maj( u );
			if ( u >= 1 ) { this.anim = null; a.fin(); }

		}
		const houle = 0.5 + 0.5 * Math.sin( t * 0.7 ) * Math.sin( t * 0.23 + 1.3 );
		this.cookie.offset.set( Math.sin( t * 0.17 ) * 0.35, t * 0.045 );
		this.cookie.rotation = Math.sin( t * 0.11 ) * 0.4;
		this.lumiereMer.intensity = 30 + 18 * houle;
		this.Mx.ciel.value = 0.8 + 0.35 * houle;
		const fl = 0.93 + 0.05 * Math.sin( t * 13.1 ) + 0.03 * Math.sin( t * 7.3 + 1.1 );
		this.Mx.flamme.value = fl;
		for ( const { l, i } of this.lampes ) l.intensity = i * fl;
		this.gouttes.forEach( ( d, k ) => d.update( t, () => this.sound.drip( this.posGouttes[ k ] ) ) );
		this.clignote = ( this.clignote || 0 ) + dt;
		if ( this.clignote > 0.5 ) { this.clignote = 0; this.etat.curseur = ! this.etat.curseur; if ( ! this.etat.terminal && ! this.etat.confirmation ) this.ecranTerminal.redraw(); }
		if ( this.terminalT > 0 ) { this.terminalT -= dt; if ( this.terminalT <= 0 ) { this.etat.terminal = null; this.ecranTerminal.redraw(); } }
		if ( this.etat.confirmation && performance.now() - this.etat.confirmation.depuis > 12000 ) this.annulerConfirmation();
		if ( this.docs.reading === 'fiche' && this.camera.position.distanceTo( this.fiche.position ) > 2.2 ) this.rangerFiche();

	}

	wheel( cur, d ) {

		const mi = [ 'molette1', 'molette2', 'molette3' ].indexOf( cur.id );
		if ( mi >= 0 ) this.tourner( mi, d );

	}

	spawn( player ) { player.pos.set( 0, 0, 3.6 ); player.yaw = 0; player.pitch = - 0.05; }

	colliders() { return this.cols; }
	ladders() { return this.echelles; }
	compilables() { return this.compil; }
	onState() {}

	dispose( disposeTree, keep ) {

		this.sound.arreterSalle();
		this.camera.remove( this.tenue );
		disposeTree( this.tenue, keep );
		disposeTree( this.group, keep );

	}

}
