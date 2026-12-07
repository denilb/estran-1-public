import * as THREE from 'three/webgpu';
import { box } from '/commun/joueur.js';
import { mesh, merge, mat } from '/commun/geo.js';
import { materiauxPhare, maconnerie, plancher, plafondBois, lanterne, cable, PEINTURES } from './salles/phare.js';
import { P } from '/commun/materiaux.js';

export const PALIER = 5.4;
export const PUITS = { x0: - 5.0, x1: - 3.9, z0: 1.85, z1: 3.15, haut: PALIER + 3.4 };
export const TREMIE = { x0: - 9.6, x1: - 8.5, z0: 1.85, z1: 3.15, pied: PALIER - 2.0, eau: PALIER - 2.4 };
export const PIECE = { x0: - 17.0, x1: - 8.2, z0: - 2.0, z1: 6.0, h: 3.4 };
export const LANTERNE_TREMIE = [ - 9.9, 1.0, 7 ];
const ECHELLE_Z = [ 2.28, 2.72 ];
const V = ( x, y, z ) => new THREE.Vector3( x, y, z );

function parois( T, y0, y1, germe ) {

	const lx = T.x1 - T.x0, lz = T.z1 - T.z0, h = y1 - y0;
	return merge( [
		{ g: maconnerie( { longueur: lx, hauteur: h, origine: V( T.x0, y0, T.z0 ), normale: V( 0, 0, 1 ), germe } ) },
		{ g: maconnerie( { longueur: lx, hauteur: h, origine: V( T.x1, y0, T.z1 ), normale: V( 0, 0, - 1 ), germe: germe + 1 } ) },
		{ g: maconnerie( { longueur: lz, hauteur: h, origine: V( T.x0, y0, T.z1 ), normale: V( 1, 0, 0 ), germe: germe + 2 } ) },
		{ g: maconnerie( { longueur: lz, hauteur: h, origine: V( T.x1, y0, T.z0 ), normale: V( - 1, 0, 0 ), germe: germe + 3 } ) },
	] );

}

function enveloppe( T, y0, y1 ) {

	const e = 0.3, items = [], colliders = [];
	for ( const [ x0, z0, x1, z1 ] of [ [ T.x0 - e, T.z0 - e, T.x1 + e, T.z0 ], [ T.x0 - e, T.z1, T.x1 + e, T.z1 + e ], [ T.x0 - e, T.z0, T.x0, T.z1 ], [ T.x1, T.z0, T.x1 + e, T.z1 ] ] ) {

		items.push( { g: new THREE.BoxGeometry( x1 - x0, y1 - y0, z1 - z0 ), m: mat( ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, ( z0 + z1 ) / 2 ) } );
		colliders.push( box( x0, y0, z0, x1, y1, z1 ) );

	}
	return { geo: merge( items ), colliders };

}

function echelle( M, x, y0, y1, yBarreaux = y1 ) {

	const it = [];
	for ( const z of ECHELLE_Z ) it.push( { g: P( new THREE.BoxGeometry( 0.08, y1 - y0, 0.05 ), PEINTURES.grille ), m: mat( x, ( y0 + y1 ) / 2, z ) } );
	for ( let y = Math.ceil( y0 / 0.3 ) * 0.3; y < yBarreaux; y += 0.3 ) it.push( { g: P( new THREE.CylinderGeometry( 0.014, 0.014, 0.44, 8 ).rotateX( Math.PI / 2 ), PEINTURES.grille ), m: mat( x + 0.01, y, 2.5 ) } );
	return mesh( merge( it ), M.paint );

}

export function puitsDuMagasin( groupe, { M, Mx, T: textures, X } ) {

	const T = PUITS, y0 = PALIER, y1 = T.haut - 0.04;
	const Mh = materiauxPhare( textures, X, { maree: null, sol: T.haut } );
	groupe.add( mesh( parois( T, y0, y1, 71 ), Mh.pierre, { cast: false } ) );
	const env = enveloppe( T, y0, y1 );
	groupe.add( mesh( env.geo, Mx.joint, { cast: false } ) );
	groupe.add( echelle( M, T.x0 + 0.07, PALIER, T.haut + 0.95, T.haut + 0.05 ) );
	const lampe = abordsDuPalier( groupe, { M, Mx, Mh } );
	return { colliders: env.colliders, lampe, centre: V( ( T.x0 + T.x1 ) / 2, PALIER + 1.5, ( T.z0 + T.z1 ) / 2 ) };

}

function abordsDuPalier( groupe, { M, Mx, Mh } ) {

	const h = new THREE.Group(); h.name = 'abords du palier';
	h.position.set( PUITS.x0 - TREMIE.x0, PUITS.haut - PALIER, PUITS.z0 - TREMIE.z0 ); groupe.add( h );
	const R = PIECE, Y = PALIER, H = R.h;
	h.add( mesh( plancher( { x0: R.x0, x1: R.x1, z0: R.z0, z1: R.z1, y: Y, trous: [ TREMIE ] } ), Mx.planche, { cast: false } ) );
	h.add( mesh( plafondBois( { x0: R.x0, x1: R.x1, z0: R.z0, z1: R.z1, y: Y + H, germe: 21 } ), Mx.planche, { cast: false } ) );
	h.add( mesh( maconnerie( { longueur: R.z1 - R.z0, hauteur: H, origine: V( R.x1, Y, R.z0 ), normale: V( - 1, 0, 0 ), germe: 34 } ), Mh.pierre, { cast: false } ) );
	const joint = [];
	for ( const [ x0, y0, z0, x1, y1, z1 ] of [ [ R.x1 + 0.055, Y, R.z0 - 0.35, R.x1 + 0.35, Y + H, R.z1 + 0.35 ], [ R.x0 - 0.35, Y + H + 0.035, R.z0 - 0.35, R.x1 + 0.35, Y + H + 0.2, R.z1 + 0.35 ] ] )
		joint.push( { g: new THREE.BoxGeometry( x1 - x0, y1 - y0, z1 - z0 ), m: mat( ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, ( z0 + z1 ) / 2 ) } );
	h.add( mesh( merge( joint ), Mx.joint, { cast: false } ) );
	bordDeTremie( h, M, TREMIE );
	const [ x, z, i ] = LANTERNE_TREMIE;
	cable( h, M, Mx, [ [ x, Y + H - 0.28, z ], [ x, Y + H - 0.28, R.z0 + 0.2 ], [ x, Y + 2.8, R.z0 + 0.08 ] ], 0.012 );
	lanterne( h, Mx, x, z, Y + H - 0.95, Y + H - 0.26 );
	const l = new THREE.PointLight( 0xffc68a, i, 6.0, 1.0 ); l.position.set( x, Y + H - 0.76, z ); h.add( l );
	return { l, i };

}

function bordDeTremie( groupe, M, T ) {

	const fer = [], colliders = [];
	for ( const z of [ T.z0, T.z1 ] ) fer.push( { g: new THREE.BoxGeometry( T.x1 - T.x0, 0.03, 0.05 ), m: mat( ( T.x0 + T.x1 ) / 2, PALIER + 0.012, z ) } );
	for ( const x of [ T.x0, T.x1 ] ) fer.push( { g: new THREE.BoxGeometry( 0.05, 0.03, T.z1 - T.z0 ), m: mat( x, PALIER + 0.012, ( T.z0 + T.z1 ) / 2 ) } );
	groupe.add( mesh( merge( fer ), M.bolts ) );
	const garde = [];
	const lisses = [ [ T.x0, T.z0 - 0.03, T.x1, T.z0 - 0.03 ], [ T.x0, T.z1 + 0.03, T.x1, T.z1 + 0.03 ], [ T.x1 + 0.03, T.z0, T.x1 + 0.03, T.z1 ] ];
	for ( const [ xa, za, xb, zb ] of lisses ) {

		const L = Math.hypot( xb - xa, zb - za ), cx = ( xa + xb ) / 2, cz = ( za + zb ) / 2, ry = xa === xb ? Math.PI / 2 : 0;
		for ( const y of [ 0.5, 1.0 ] ) garde.push( { g: P( new THREE.BoxGeometry( L + 0.04, 0.04, 0.04 ), PEINTURES.grille ), m: mat( cx, PALIER + y, cz, 0, ry, 0 ) } );
		for ( const u of [ 0, 0.5, 1 ] ) garde.push( { g: P( new THREE.BoxGeometry( 0.04, 1.0, 0.04 ), PEINTURES.grille ), m: mat( xa + ( xb - xa ) * u, PALIER + 0.5, za + ( zb - za ) * u ) } );
		colliders.push( box( Math.min( xa, xb ) - 0.03, PALIER, Math.min( za, zb ) - 0.03, Math.max( xa, xb ) + 0.03, PALIER + 1.05, Math.max( za, zb ) + 0.03 ) );

	}
	groupe.add( mesh( merge( garde ), M.paint ) );
	return colliders;

}

export function tremieDuPalier( groupe, { M, Mx } ) {

	const T = TREMIE, y0 = T.eau - 0.6;
	groupe.add( mesh( parois( T, y0, PALIER - 0.2, 81 ), Mx.pierre, { cast: false } ) );
	const env = enveloppe( T, y0, PALIER - 0.2 );
	groupe.add( mesh( env.geo, Mx.joint, { cast: false } ) );
	const colliders = [ ...env.colliders, box( T.x0, T.pied - 0.4, T.z0, T.x1, T.pied, T.z1 ), ...bordDeTremie( groupe, M, T ) ];
	groupe.add( echelle( M, T.x0 + 0.07, y0, PALIER + 0.95, PALIER + 0.05 ) );
	const eau = mesh( new THREE.PlaneGeometry( T.x1 - T.x0, T.z1 - T.z0 ).rotateX( - Math.PI / 2 ), Mx.eau, { cast: false } );
	eau.position.set( ( T.x0 + T.x1 ) / 2, T.eau, ( T.z0 + T.z1 ) / 2 ); groupe.add( eau );
	const reflet = new THREE.PointLight( 0x9cb8cc, 1.6, 2.6, 2 ); reflet.position.set( T.x1 - 0.2, T.eau + 0.9, ( T.z0 + T.z1 ) / 2 ); groupe.add( reflet );
	return {
		colliders,
		echelle: box( T.x0 + 0.22, T.pied - 0.1, ECHELLE_Z[ 0 ] - 0.13, T.x0 + 0.8, PALIER + 0.25, ECHELLE_Z[ 1 ] + 0.13 ),
		pied: V( T.x0 + 0.55, T.pied, ( T.z0 + T.z1 ) / 2 ),
	};

}
