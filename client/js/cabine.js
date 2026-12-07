import * as THREE from 'three/webgpu';
import { box } from '/commun/joueur.js';
import { mesh, merge, mat, boxUV } from '/commun/geo.js';
import { P } from '/commun/materiaux.js';
import { PEINTURES, teinter } from './salles/phare.js';

export const CABINE = { x0: - 18.8, x1: - 17.0, z0: 1.4, z1: 3.6, h: 2.4, plafond: 2.55 };

export function materiauxCabine( M, Mx ) {

	return {
		mats: { paroi: Mx.planche, sol: Mx.fer, grille: M.paint, lampe: Mx.lanterne, cage: Mx.laiton },
		prep: { paroi: ( g ) => teinter( g, 0x9a8670 ), grille: ( g ) => P( g, PEINTURES.grille ) },
	};

}

export function construireCabine( groupe, { mats, prep = {} }, Y, sound, { ouverte } ) {

	const { x0, x1, z0, z1, h, plafond } = CABINE;
	const colliders = [];
	const pave = ( a, b, c, d, e, f, role, collision = true ) => {

		const g = boxUV( d - a, e - b, f - c );
		const o = mesh( prep[ role ] ? prep[ role ]( g ) : g, mats[ role ] );
		o.position.set( ( a + d ) / 2, ( b + e ) / 2, ( c + f ) / 2 );
		groupe.add( o );
		if ( collision ) colliders.push( box( a, b, c, d, e, f ) );
		return o;

	};
	pave( x0 - 0.1, Y - 0.15, z0 - 0.1, x1, Y, z1 + 0.1, 'sol' );
	pave( x0 - 0.12, Y, z0 - 0.1, x0, Y + plafond, z1 + 0.1, 'paroi' );
	pave( x0, Y, z0 - 0.1, x1, Y + plafond, z0, 'paroi' );
	pave( x0, Y, z1, x1, Y + plafond, z1 + 0.1, 'paroi' );
	pave( x0 - 0.12, Y + plafond, z0 - 0.1, x1, Y + plafond + 0.1, z1 + 0.1, 'paroi', false );
	pave( x1 - 0.06, Y + h, z0, x1 + 0.02, Y + plafond, z1, 'paroi', false );
	if ( mats.lampe ) {

		const lampe = mesh( new THREE.CylinderGeometry( 0.06, 0.06, 0.1, 12 ), mats.lampe, { cast: false } );
		lampe.position.set( ( x0 + x1 ) / 2, Y + plafond - 0.07, ( z0 + z1 ) / 2 ); groupe.add( lampe );
		const cage = [];
		for ( let k = 0; k < 4; k ++ ) { const a = k * Math.PI / 2 + Math.PI / 4; cage.push( { g: new THREE.BoxGeometry( 0.008, 0.12, 0.008 ), m: mat( ( x0 + x1 ) / 2 + Math.cos( a ) * 0.07, Y + plafond - 0.07, ( z0 + z1 ) / 2 + Math.sin( a ) * 0.07 ) } ); }
		cage.push( { g: new THREE.CylinderGeometry( 0.09, 0.09, 0.02, 12 ), m: mat( ( x0 + x1 ) / 2, Y + plafond - 0.01, ( z0 + z1 ) / 2 ) } );
		groupe.add( mesh( merge( cage ), mats.cage ) );

	}

	const grille = new THREE.Group(); grille.name = 'grille de la cabine';
	grille.position.set( x1 - 0.03, Y, z1 ); groupe.add( grille );
	const L = z1 - z0, items = [];
	for ( let k = 0; k <= 14; k ++ ) items.push( { g: new THREE.BoxGeometry( 0.02, h - 0.04, 0.015 ), m: mat( 0, ( h - 0.04 ) / 2 + 0.02, - k * L / 14 ) } );
	for ( const y of [ 0.03, h / 2, h - 0.03 ] ) items.push( { g: new THREE.BoxGeometry( 0.025, 0.03, L ), m: mat( 0, y, - L / 2 ) } );
	for ( let k = 0; k < 14; k ++ ) for ( const s of [ - 1, 1 ] ) {

		const g = new THREE.BoxGeometry( 0.012, Math.hypot( L / 14, 0.5 ), 0.01 );
		const a = Math.atan2( L / 14, 0.5 ) * s;
		for ( const yc of [ 0.35, 1.05, 1.75 ] ) items.push( { g: g.clone(), m: mat( 0, yc, - ( k + 0.5 ) * L / 14, a, 0, 0 ) } );

	}
	const geoGrille = merge( items );
	grille.add( mesh( prep.grille ? prep.grille( geoGrille ) : geoGrille, mats.grille ) );
	const colGrille = box( x1 - 0.06, Y, z0, x1, Y + h, z1 );
	colliders.push( colGrille );
	const PLIEE = 0.07;
	const poser = ( o ) => { grille.scale.z = o ? PLIEE : 1; colGrille.off = !! o; colGrille.minZ = z1 - L * grille.scale.z; };
	poser( ouverte );

	const centre = new THREE.Vector3( ( x0 + x1 ) / 2, Y + 1.2, ( z0 + z1 ) / 2 );
	function animer( de, vers, duree ) {

		return new Promise( ( resolve ) => {

			const t0 = performance.now();
			const pas = () => {

				const u = Math.min( 1, ( performance.now() - t0 ) / ( duree * 1000 ) );
				const e = u * u * ( 3 - 2 * u );
				grille.scale.z = de + ( vers - de ) * e;
				colGrille.minZ = z1 - L * grille.scale.z;
				if ( u < 1 ) requestAnimationFrame( pas ); else resolve();

			};
			pas();

		} );

	}
	async function ouvrir( duree = 1.1 ) { sound.doorOpen( centre ); await animer( grille.scale.z, PLIEE, duree ); poser( true ); }
	async function fermer( duree = 1.2 ) { colGrille.off = false; sound.doorOpen( centre ); await animer( grille.scale.z, 1, duree ); poser( false ); }
	return { colliders, grille, ouvrir, fermer, poser, centre, dedans: ( p ) => p.x < x1 - 0.2 && p.x > x0 && p.z > z0 && p.z < z1 && p.y > Y - 0.2 && p.y < Y + 1 };

}
