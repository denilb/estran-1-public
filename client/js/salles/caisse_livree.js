import * as THREE from 'three/webgpu';
import { P } from '/commun/materiaux.js';
import { boxUV, merge, mat, mesh } from '/commun/geo.js';
import { canvasTexture, MONO } from '/commun/textures.js';
import { fit } from '/commun/ecrans.js';
import { C } from './pont.js';
import { PEINTURES } from './phare.js';

const G = 9.81;
const E = 0.018;
const BT = 0.012;
const BH = 0.045;
const BW = 0.04;
const TL = 0.024;
const H = C - TL;
const X = 3.35;
export const ARRIVEE = { z0: - 4.88, zr: - 3.40, zf: - 3.32, a1: 1.6, v: 0.75, y: 0.975 };
export const POS_GUICHET = new THREE.Vector3( X, ARRIVEE.y, ARRIVEE.zf );
const LIM = 95 * Math.PI / 180;
const V = ( x, y, z ) => new THREE.Vector3( x, y, z );
const doux = ( u ) => 1 - ( 1 - u ) ** 3;
const borne = ( u ) => Math.min( 1, Math.max( 0, u ) );

function charniere( { acc, w0 = 0, lim, e, duree = 3, pas = 1 / 600 } ) {

	const n = Math.ceil( duree / pas ) + 1, th = new Float32Array( n ), chocs = [];
	let t = 0, w = w0, fin = 0;
	for ( let i = 0; i < n; i ++ ) {

		th[ i ] = t;
		if ( Math.abs( w ) > 0.03 ) fin = i * pas;
		w += acc( t, w ) * pas; t += w * pas;
		if ( t > lim ) { const v = w; t = lim; if ( v > 0 ) { if ( v > 0.3 ) chocs.push( { t: i * pas, v } ); w = v > 0.15 ? - e * w : 0; } }

	}
	const at = ( s ) => { if ( s <= 0 ) return 0; const x = s / pas, i = Math.floor( x ); return i >= n - 1 ? th[ n - 1 ] : th[ i ] + ( th[ i + 1 ] - th[ i ] ) * ( x - i ); };
	return { at, chocs, fin };

}

function arrivee() {

	const { z0, zr, zf, a1, v } = ARRIVEE;
	const t1 = v / a1, d1 = v * v / ( 2 * a1 ), t2 = ( zr - z0 - d1 ) / v, a3 = v * v / ( 2 * ( zf - zr ) ), t3 = v / a3;
	const tq = t1 + t2, T = tq + t3;
	const z = ( t ) => t <= 0 ? z0 : t < t1 ? z0 + 0.5 * a1 * t * t : t < tq ? z0 + d1 + v * ( t - t1 ) : t < T ? zr + v * ( t - tq ) - 0.5 * a3 * ( t - tq ) ** 2 : zf;
	const s = ( t ) => t < tq ? z( t ) - z0 : ( zr - z0 ) + ( t < tq + 0.3 ? v * ( t - tq ) - v / 0.6 * ( t - tq ) ** 2 : v * 0.15 );
	return { T, tq, z, s };

}

function bascule( impulsions ) {

	const w = 2 * Math.PI * 7, z = 0.3, wd = w * Math.sqrt( 1 - z * z );
	return ( t ) => impulsions.reduce( ( s, i ) => t <= i.t ? s : s + i.k * Math.exp( - z * w * ( t - i.t ) ) * Math.sin( wd * ( t - i.t ) ), 0 );

}

function planche( l, w, h, d, x, y, z ) { l.push( { g: boxUV( w, h, d ), m: mat( x, y, z ) } ); }

function etiquette( bois, w, h ) {

	const W = 512, Hp = Math.round( 512 * h / w ), cv = document.createElement( 'canvas' ); cv.width = W; cv.height = Hp;
	const tex = canvasTexture( cv ), pxm = W / w;
	const dessiner = ( code ) => {

		const k = cv.getContext( '2d' );
		k.fillStyle = '#9a8a6e'; k.fillRect( 0, 0, W, Hp );
		if ( bois ) { k.drawImage( bois, 0, 0, bois.width * w, bois.height * h, 0, 0, W, Hp ); k.fillStyle = 'rgba(214,196,160,0.30)'; k.fillRect( 0, 0, W, Hp ); }
		k.strokeStyle = '#5a4630'; k.lineWidth = 0.006 * pxm; k.strokeRect( 0.014 * pxm, 0.014 * pxm, W - 0.028 * pxm, Hp - 0.028 * pxm );
		k.fillStyle = '#17120c'; k.textAlign = 'center'; k.textBaseline = 'alphabetic';
		const taille = 0.145 * pxm;
		fit( k, code, W / 2, Hp / 2 + 0.36 * taille, W - 0.05 * pxm, taille, 800, MONO );
		tex.needsUpdate = true;

	};
	dessiner( '' );
	const m = new THREE.Mesh( new THREE.PlaneGeometry( w, h ), new THREE.MeshStandardMaterial( { map: tex, roughness: 0.92 } ) );
	m.receiveShadow = true;
	return { mesh: m, dessiner };

}

function laine() {

	const cv = document.createElement( 'canvas' ); cv.width = cv.height = 512;
	const k = cv.getContext( '2d' );
	k.fillStyle = '#6b5232'; k.fillRect( 0, 0, 512, 512 );
	let s = 7;
	const r = () => ( ( s = ( s * 16807 ) % 2147483647 ) / 2147483647 );
	const teintes = [ '#c9a56c', '#a88550', '#e0c38c', '#7d6038', '#b89660', '#d6b47a' ];
	for ( let i = 0; i < 3200; i ++ ) {

		const x = r() * 512, y = r() * 512, a = r() * Math.PI * 2, L = 18 + r() * 40;
		k.strokeStyle = teintes[ Math.floor( r() * teintes.length ) ]; k.lineWidth = 1 + r() * 2.2; k.globalAlpha = 0.55 + r() * 0.45;
		k.beginPath(); k.moveTo( x, y );
		k.quadraticCurveTo( x + Math.cos( a + 0.8 ) * L * 0.6, y + Math.sin( a + 0.8 ) * L * 0.6, x + Math.cos( a ) * L, y + Math.sin( a ) * L );
		k.stroke();

	}
	const materiau = new THREE.MeshStandardMaterial( { map: canvasTexture( cv, { repeat: true } ), roughness: 0.97, metalness: 0 } );
	const w = C - 2 * E - 0.002, surface = new THREE.PlaneGeometry( w, w, 22, 22 ).rotateX( - Math.PI / 2 );
	const p = surface.attributes.position, uv = surface.attributes.uv;
	for ( let i = 0; i < p.count; i ++ ) {

		const x = p.getX( i ), z = p.getZ( i ), bord = Math.min( w / 2 - Math.abs( x ), w / 2 - Math.abs( z ) );
		p.setY( i, 0.011 * Math.sin( x * 37 + 1.3 ) * Math.cos( z * 29 + 0.4 ) + 0.007 * Math.sin( x * 71 + z * 53 ) + 0.024 * Math.exp( - bord / 0.018 )
			+ 0.01 * ( 1 - ( 2 * x / w ) ** 2 ) * ( 1 - ( 2 * z / w ) ** 2 ) );
		uv.setXY( i, uv.getX( i ) * 1.4, uv.getY( i ) * 1.4 );

	}
	surface.computeVertexNormals();
	const fond = new THREE.BoxGeometry( w - 0.002, H - 0.06 - E, w - 0.002 );
	return mesh( merge( [ { g: surface, m: mat( 0, H - 0.05, 0 ) }, { g: fond, m: mat( 0, ( H - 0.06 + E ) / 2, 0 ) } ] ), materiau, { cast: false } );

}

function sangle( N, L, materiau ) {

	const im = new THREE.InstancedMesh( new THREE.BoxGeometry( 1, 1, 1 ), materiau, N );
	im.castShadow = true; im.frustumCulled = false;
	const pts = Array.from( { length: 33 }, () => new THREE.Vector3() ), cum = new Float32Array( 33 );
	const creux = V( 0, - 0.45, - 1 ).normalize(), large = V( 1, 0, 0 );
	const m = new THREE.Matrix4(), t = new THREE.Vector3(), n = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Vector3(), s = new THREE.Vector3();
	const courbe = ( A, B, h ) => { for ( let i = 0; i <= 32; i ++ ) { const u = i / 32; pts[ i ].lerpVectors( A, B, u ).addScaledVector( creux, h * 4 * u * ( 1 - u ) ); } let c = 0; for ( let i = 1; i <= 32; i ++ ) { c += pts[ i ].distanceTo( pts[ i - 1 ] ); cum[ i ] = c; } return c; };
	return {
		mesh: im,
		poser( A, B ) {

			let h0 = 0, h1 = L;
			if ( courbe( A, B, 0 ) < L ) { for ( let k = 0; k < 22; k ++ ) { const h = ( h0 + h1 ) / 2; if ( courbe( A, B, h ) < L ) h0 = h; else h1 = h; } courbe( A, B, h0 ); }
			const pasL = cum[ 32 ] / N;
			let j = 1;
			for ( let i = 0; i < N; i ++ ) {

				const a = ( i + 0.5 ) * pasL;
				while ( j < 32 && cum[ j ] < a ) j ++;
				p.lerpVectors( pts[ j - 1 ], pts[ j ], ( a - cum[ j - 1 ] ) / Math.max( 1e-6, cum[ j ] - cum[ j - 1 ] ) );
				t.subVectors( pts[ j ], pts[ j - 1 ] ).normalize();
				n.crossVectors( t, large ).normalize(); b.crossVectors( n, t );
				m.makeBasis( t, n, b ).scale( s.set( pasL * 1.02, 0.004, 0.03 ) ).setPosition( p );
				im.setMatrixAt( i, m );

			}
			im.instanceMatrix.needsUpdate = true;

		},
	};

}

function convoyeur( M ) {

	const z0 = - 5.05, z1 = - 3.64, y = ARRIVEE.y, r = 0.03, cadre = [];
	for ( const s of [ - 1, 1 ] ) {

		cadre.push( { g: P( new THREE.BoxGeometry( 0.04, 0.09, z1 - z0 + 0.06 ), PEINTURES.grille ), m: mat( X + s * 0.28, y - r - 0.03, ( z0 + z1 ) / 2 ) } );
		for ( const z of [ z0 + 0.08, z1 - 0.12 ] ) cadre.push( { g: P( new THREE.BoxGeometry( 0.04, y - r - 0.075, 0.04 ), PEINTURES.grille ), m: mat( X + s * 0.28, ( y - r - 0.075 ) / 2, z ) } );

	}
	const bati = mesh( merge( cadre ), M.paint );
	const n = 13, geo = new THREE.CylinderGeometry( r, r, 0.52, 8 ).rotateZ( Math.PI / 2 ).toNonIndexed();
	geo.computeVertexNormals();
	const rouleaux = new THREE.InstancedMesh( geo, M.bolts, n );
	rouleaux.name = 'rouleaux'; rouleaux.castShadow = rouleaux.receiveShadow = true;
	const m = new THREE.Matrix4();
	const maj = ( s ) => { for ( let k = 0; k < n; k ++ ) { m.makeRotationX( s / r + k * 0.37 ).setPosition( X, y - r, z0 + k * ( z1 - z0 ) / ( n - 1 ) ); rouleaux.setMatrixAt( k, m ); } rouleaux.instanceMatrix.needsUpdate = true; };
	maj( 0 );
	return { bati, rouleaux, maj };

}

export function creerCaisseLivree( { M, Mx, bois, sound } ) {

	const livree = new THREE.Group(); livree.name = 'caisse livrée';
	const b = [], f = [];
	planche( b, C, H, E, 0, H / 2, C / 2 - E / 2 );
	planche( b, C, H, E, 0, H / 2, - C / 2 + E / 2 );
	for ( const s of [ - 1, 1 ] ) planche( b, E, H, C - 2 * E, s * ( C / 2 - E / 2 ), H / 2, 0 );
	planche( b, C - 2 * E, E, C - 2 * E, 0, E / 2, 0 );
	for ( const s of [ - 1, 1 ] ) {

		const z = s * ( C / 2 + BT / 2 );
		planche( b, C, BH, BT, 0, BH / 2, z );
		planche( b, C, BH, BT, 0, H - BH / 2, z );
		for ( const t of [ - 1, 1 ] ) planche( b, BW, H - 2 * BH, BT, t * ( C / 2 - BW / 2 ), H / 2, z );
		planche( b, BT, BH, C, s * ( C / 2 + BT / 2 ), BH / 2, 0 );
		planche( b, BT, BH, C, s * ( C / 2 + BT / 2 ), H - BH / 2, 0 );

	}
	livree.add( mesh( merge( b ), Mx.caisse ) );
	const face = etiquette( bois, C - 2 * BW - 0.004, H - 2 * BH - 0.004 );
	face.mesh.position.set( 0, H / 2, C / 2 + 0.0015 ); livree.add( face.mesh );
	for ( const s of [ - 1, 1 ] ) {

		planche( f, 0.032, 0.07, 0.004, s * 0.12, H - 0.03, - C / 2 - BT - 0.002 );
		planche( f, 0.04, 0.035, 0.005, s * 0.12, H - 0.028, C / 2 + BT + 0.0025 );

	}
	planche( f, 0.02, 0.04, 0.004, C / 2 - E - 0.002, H - 0.03, - C / 2 + E + 0.05 );
	livree.add( mesh( merge( f ), Mx.fer ) );
	livree.add( laine() );
	const couvercle = new THREE.Group(); couvercle.name = 'couvercle de la caisse'; couvercle.position.set( 0, H + TL, - C / 2 ); livree.add( couvercle );
	const cb = [], cf = [];
	for ( let k = 0; k < 3; k ++ ) planche( cb, C, TL, C / 3 - 0.003, 0, - TL / 2, C / 6 * ( 2 * k + 1 ) );
	for ( const s of [ - 1, 1 ] ) planche( cb, 0.035, 0.02, C - 2 * E - 0.02, s * ( C / 2 - E - 0.03 ), - TL - 0.01, C / 2 );
	couvercle.add( mesh( merge( cb ), Mx.caisse ) );
	for ( const s of [ - 1, 1 ] ) {

		planche( cf, 0.032, 0.004, 0.2, s * 0.12, 0.002, 0.1 );
		cf.push( { g: new THREE.CylinderGeometry( 0.009, 0.009, 0.05, 10 ).rotateZ( Math.PI / 2 ), m: mat( s * 0.12, 0, - 0.004 ) } );
		planche( cf, 0.03, 0.012, 0.01, s * 0.12, - 0.008, C + 0.005 );

	}
	cf.push( { g: new THREE.TorusGeometry( 0.03, 0.007, 8, 20 ), m: mat( 0, 0.036, C / 2 ) } );
	planche( cf, 0.024, 0.01, 0.014, 0, 0.005, C / 2 );
	couvercle.add( mesh( merge( cf ), Mx.fer ) );
	const leviers = [ - 1, 1 ].map( ( s ) => {

		const l = new THREE.Group(); l.position.set( s * 0.12, H - 0.04, C / 2 + BT + 0.009 ); livree.add( l );
		const p = [];
		planche( p, 0.012, 0.05, 0.006, 0, 0.022, 0 );
		planche( p, 0.03, 0.004, 0.02, 0, 0.066, - 0.008 );
		for ( const t of [ - 1, 1 ] ) planche( p, 0.003, 0.024, 0.003, t * 0.013, 0.054, 0 );
		l.add( mesh( merge( p ), M.bolts ) );
		return l;

	} );
	const A = V( C / 2 - E - 0.006, H - 0.03, - C / 2 + E + 0.05 ), Bl = V( C / 2 - E - 0.006, - TL, 0.15 ), axe = V( 1, 0, 0 );
	const bout = ( th ) => Bl.clone().applyAxisAngle( axe, - th ).add( couvercle.position );
	const cuir = sangle( 10, A.distanceTo( bout( LIM ) ), new THREE.MeshStandardMaterial( { color: 0x6e4a2c, roughness: 0.7, metalness: 0 } ) );
	livree.add( cuir.mesh );
	const conv = convoyeur( M );

	const arr = arrivee(), G3 = 3 * G / ( 2 * C );
	const lid = charniere( { acc: ( th, w ) => - G3 * Math.cos( th ) + 36 * Math.max( 0, 1.45 - th ) - 0.5 * w, w0: 1.2, lim: LIM, e: 0.12 } );
	const T0 = arr.T + 0.3, tR = T0 + 0.3, duree = tR + lid.fin + 0.25;
	const bas = bascule( [ { t: arr.T, k: 0.012 }, ...lid.chocs.map( ( c ) => ( { t: tR + c.t, k: - 0.0016 * c.v } ) ) ] );
	const pos = POS_GUICHET.clone().setY( ARRIVEE.y + 0.25 );
	const evenements = [
		{ t: 0, jouer: () => sound.moteur( true, V( X, 2, - 5 ), { lointain: true } ) },
		{ t: arr.tq, jouer: () => sound.glisse( pos, arr.T - arr.tq + 0.05 ) },
		{ t: arr.tq + 0.3, jouer: () => sound.moteur( false ) },
		{ t: arr.T, jouer: () => sound.livraison( pos ) },
		{ t: T0, jouer: () => sound.loquet( pos ) }, { t: T0 + 0.12, jouer: () => sound.loquet( pos ) },
		{ t: tR, jouer: () => { sound.bois( pos, 0.25 ); sound.charniereGrince( pos, 0.5 ); } },
		...lid.chocs.map( ( c ) => ( { t: tR + c.t, jouer: () => sound.cuir( pos, c.v / 2.5 ) } ) ),
	].sort( ( x, y ) => x.t - y.t );

	const base = V( X, ARRIVEE.y, 0 ), piv = new THREE.Vector3(), q = new THREE.Vector3();
	function poser( t ) {

		leviers.forEach( ( l, i ) => { const u = borne( ( t - T0 - 0.12 * i ) / 0.14 ); l.rotation.x = 1.9 * doux( u ) + ( u < 1 ? 0.12 * Math.sin( Math.PI * u ) : 0 ); } );
		const th = t < tR ? 0 : lid.at( t - tR );
		couvercle.rotation.x = - th;
		cuir.poser( A, bout( th ) );
		const p = bas( t );
		livree.rotation.set( p, 0, 0 );
		piv.set( 0, 0, p > 0 ? C / 2 : p < 0 ? - C / 2 : 0 );
		q.copy( piv ).applyEuler( livree.rotation );
		base.z = arr.z( t );
		livree.position.copy( base ).add( piv ).sub( q );
		conv.maj( arr.s( t ) );

	}
	poser( 0 );

	const lacet = 0.6, yw = H - 0.03;
	return {
		livree, poser, duree, evenements, dessiner: face.dessiner, bati: conv.bati, rouleaux: conv.rouleaux,
		manivelle: { position: V( - 0.11 * Math.cos( lacet ), yw, 0.11 * Math.sin( lacet ) ), rotation: new THREE.Euler( - Math.PI / 2, lacet, 0, 'YXZ' ), ancre: V( 0, yw + 0.03, 0 ) },
	};

}
