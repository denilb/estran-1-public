import * as THREE from 'three/webgpu';
import {
	texture, texture3D, uv, vec2, vec3, float, mix, smoothstep, saturate, positionWorld, normalMap, attribute,
	luminance, abs, time, sin, normalize, max, hash, uniform
} from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { merge, mesh, mat, pipeGeometry, scaleUVByNormal, boxUV } from '/commun/geo.js';
import { P, S } from '/commun/materiaux.js';
import { rng } from '/commun/bruit.js';
import { canvasTexture } from '/commun/textures.js';
import { box } from '/commun/joueur.js';

export const FICHIERS_PHARE = {
	pierreDiff: [ '/textures/rock_surface/diff.jpg', true ], pierreNor: [ '/textures/rock_surface/nor.jpg', false ], pierreArm: [ '/textures/rock_surface/arm.jpg', false ],
	paveDiff: [ '/textures/seaside_rock/diff.jpg', true ], paveNor: [ '/textures/seaside_rock/nor.jpg', false ], paveArm: [ '/textures/seaside_rock/arm.jpg', false ],
	plancheDiff: [ '/textures/old_planks_02/diff.jpg', true ], plancheNor: [ '/textures/old_planks_02/nor.jpg', false ], plancheArm: [ '/textures/old_planks_02/arm.jpg', false ],
	cheneDiff: [ '/textures/oak_wood_planks/diff.jpg', true ], cheneNor: [ '/textures/oak_wood_planks/nor.jpg', false ], cheneArm: [ '/textures/oak_wood_planks/arm.jpg', false ],
	caisseDiff: [ '/textures/wood_planks/diff.jpg', true ], caisseNor: [ '/textures/wood_planks/nor.jpg', false ], caisseArm: [ '/textures/wood_planks/arm.jpg', false ],
};

export const PEINTURES = {
	pont: { color: 0x243329, rust: 0.18, chips: 0.08, scale: 1.2 },
	equipement: { color: 0x2a2f31, rust: 0.12, chips: 0.06, scale: 1.2 },
	grille: { color: 0x17191a, rust: 0.45, chips: 0.04, scale: 1.5 },
	porte: { color: 0x1f2a2c, rust: 0.3, chips: 0.08, scale: 1.0 },
};
export const LAITON = 0x80704f;

export function materiauxPhare( T, X, { maree = 0.85, sol = 0 } = {} ) {

	const n3 = ( p ) => texture3D( X.noise3D, p, 0 ).r;
	const p = positionWorld;
	const Mx = {};
	const tide = maree ?? - 10;

	const bord = n3( vec3( p.x.mul( 1.3 ), p.y.mul( 0.4 ), p.z.mul( 1.3 ) ) ).sub( 0.5 ).mul( 0.3 );
	const mouille = smoothstep( float( tide + 0.12 ), float( tide - 0.12 ), p.y.add( bord ) );
	const sel = smoothstep( 0.5, 0.75, n3( p.mul( 3.5 ).add( vec3( 3.3, 7.7, 1.1 ) ) ) ).mul( smoothstep( 0.07, 0.0, abs( p.y.add( bord ).sub( tide + 0.02 ) ) ) ).mul( 0.6 );
	const mousse = smoothstep( 0.5, 0.64, n3( p.mul( 2.2 ).add( vec3( 1.7, 0.3, 5.1 ) ) ) ).mul( smoothstep( float( tide ), float( tide - 0.55 ), p.y ) );
	const gouttes = texture( X.drops, uv().mul( 2.6 ) );

	{

		const m = new THREE.MeshStandardNodeMaterial();
		const tuv = uv().mul( 1 / 1.3 );
		const D = texture( T.pierreDiff, tuv ), N = texture( T.pierreNor, tuv ), A = texture( T.pierreArm, tuv );
		const teinte = attribute( 'color', 'vec3' );
		let col = mix( vec3( luminance( D.rgb ) ), D.rgb, 0.1 ).mul( teinte ).mul( 1.05 );
		col = col.mul( mix( float( 1 ), float( 0.55 ), smoothstep( 2.2, 5.0, p.y.sub( sol ) ).mul( n3( p.mul( 0.7 ) ).mul( 0.6 ).add( 0.5 ) ) ) );
		col = mix( col, col.mul( 1.4 ), smoothstep( 0.66, 0.74, n3( p.mul( 23.0 ) ) ).mul( 0.45 ) );
		col = mix( col, col.mul( 0.4 ), smoothstep( 0.7, 0.78, n3( p.mul( 31.0 ).add( vec3( 4.1, 1.7, 9.3 ) ) ) ).mul( 0.55 ) );
		const coul = smoothstep( 0.58, 0.72, n3( vec3( p.x.mul( 6.0 ), p.y.mul( 0.18 ), p.z.mul( 6.0 ) ) ) ).mul( smoothstep( 0.6, 3.0, p.y.sub( sol ) ) ).mul( 0.55 );
		col = col.mul( mix( float( 1 ), float( 0.68 ), coul ) );
		let r = mix( A.g, float( 0.5 ), coul.mul( 0.6 ) );
		if ( maree != null ) {

			col = col.mul( mix( float( 1 ), float( 0.48 ), mouille ) );
			col = mix( col, vec3( 0.045, 0.06, 0.035 ), mousse.mul( 0.85 ) );
			col = mix( col, vec3( 0.6, 0.6, 0.56 ), sel.mul( 0.75 ) );
			r = mix( r, float( 0.16 ), mouille.mul( 0.9 ) );
			r = mix( r, float( 0.85 ), mousse.mul( 0.8 ) );
			r = mix( r, float( 0.95 ), sel );
			const nb = N.rgb.mul( 2 ).sub( 1 ), nd = gouttes.rgb.mul( 2 ).sub( 1 );
			m.normalNode = normalMap( normalize( vec3( nb.xy.add( nd.xy.mul( mouille.mul( 0.8 ) ) ), nb.z ) ).mul( 0.5 ).add( 0.5 ) );

		} else m.normalNode = normalMap( N.rgb, vec2( 1.6 ) );
		m.colorNode = col; m.roughnessNode = r; m.metalnessNode = float( 0 ); m.aoNode = A.r;
		Mx.pierre = m;

	}

	{

		const m = new THREE.MeshStandardNodeMaterial();
		let col = vec3( 0.12, 0.118, 0.11 ).mul( n3( p.mul( 4.0 ) ).mul( 0.5 ).add( 0.75 ) );
		let r = float( 0.95 );
		if ( maree != null ) { col = col.mul( mix( float( 1 ), float( 0.5 ), mouille ) ); col = mix( col, vec3( 0.5, 0.5, 0.47 ), sel.mul( 0.6 ) ); r = mix( r, float( 0.25 ), mouille ); }
		m.colorNode = col; m.roughnessNode = r; m.metalnessNode = float( 0 );
		Mx.joint = m;

	}

	{

		const m = new THREE.MeshStandardNodeMaterial();
		const tuv = uv().mul( 1 / 0.9 );
		const D = texture( T.paveDiff, tuv ), N = texture( T.paveNor, tuv ), A = texture( T.paveArm, tuv );
		const teinte = attribute( 'color', 'vec3' );
		let col = mix( vec3( luminance( D.rgb ) ), D.rgb, 0.35 ).mul( teinte ).mul( 1.5 );
		let r = A.g;
		if ( maree != null ) {

			const flaque = smoothstep( 0.55, 0.63, n3( p.mul( 0.33 ).add( vec3( 7.1, 0.5, 2.3 ) ) ) );
			col = col.mul( 0.55 ).mul( mix( float( 1 ), float( 0.5 ), flaque ) );
			r = mix( r.mul( 0.3 ), float( 0.03 ), flaque );
			m.normalNode = normalMap( N.rgb, vec2( flaque.mul( - 0.9 ).add( 1 ) ) );

		} else m.normalNode = normalMap( N.rgb );
		m.colorNode = col; m.roughnessNode = r; m.metalnessNode = float( 0 ); m.aoNode = A.r;
		Mx.pave = m;

	}

	{

		const m = new THREE.MeshStandardNodeMaterial();
		const flot = uniform( 0 );
		const r1 = texture( X.drops, uv().mul( 1.6 ).add( vec2( 0, time.mul( 0.11 ) ) ) ), r2 = texture( X.drops, uv().mul( 2.3 ).add( vec2( time.mul( 0.04 ), time.mul( - 0.07 ) ) ) );
		m.colorNode = vec3( 0.012, 0.016, 0.017 );
		m.roughnessNode = float( 0.03 );
		m.metalnessNode = float( 0 );
		m.normalNode = normalMap( r1.rgb.add( r2.rgb ).mul( 0.5 ), vec2( 0.35 ) );
		Mx.eau = m;
		Mx.flot = flot;

	}

	const bois = ( D_, N_, A_, k ) => {

		const m = new THREE.MeshStandardNodeMaterial();
		const tuv = uv().mul( k );
		const D = texture( D_, tuv ), N = texture( N_, tuv ), A = texture( A_, tuv );
		let col = mix( vec3( luminance( D.rgb ) ), D.rgb, 0.7 ).mul( attribute( 'color', 'vec3' ) );
		let r = A.g;
		if ( maree != null ) { col = col.mul( mix( float( 1 ), float( 0.55 ), mouille ) ); r = mix( r, float( 0.3 ), mouille.mul( 0.8 ) ); }
		m.colorNode = col; m.roughnessNode = r; m.metalnessNode = float( 0 ); m.normalNode = normalMap( N.rgb ); m.aoNode = A.r;
		return m;

	};
	Mx.planche = bois( T.plancheDiff, T.plancheNor, T.plancheArm, 1 / 1.6 );
	Mx.chene = bois( T.cheneDiff, T.cheneNor, T.cheneArm, 1 / 1.4 );
	{

		const m = new THREE.MeshStandardNodeMaterial();
		const D = texture( T.caisseDiff, uv() ), N = texture( T.caisseNor, uv() ), A = texture( T.caisseArm, uv() );
		m.colorNode = mix( vec3( luminance( D.rgb ) ), D.rgb, 0.7 ).mul( vec3( 0.95, 0.88, 0.76 ) ); m.roughnessNode = A.g; m.metalnessNode = float( 0 ); m.normalNode = normalMap( N.rgb ); m.aoNode = A.r;
		Mx.caisse = m;

	}

	{

		const m = new THREE.MeshStandardNodeMaterial();
		const pat = smoothstep( 0.45, 0.85, n3( p.mul( 45.0 ) ) );
		m.colorNode = mix( vec3( 0.216, 0.162, 0.078 ), vec3( 0.14, 0.12, 0.075 ), pat.mul( 0.3 ) );
		m.roughnessNode = mix( float( 0.32 ), float( 0.55 ), pat );
		m.metalnessNode = mix( float( 1 ), float( 0.6 ), pat.mul( 0.5 ) );
		Mx.laiton = m;

	}

	{

		const m = new THREE.MeshStandardNodeMaterial();
		const tuv = uv().mul( 0.7 );
		const D = texture( T.rustDiff, tuv ), A = texture( T.rustArm, tuv );
		m.colorNode = D.rgb.mul( 0.55 );
		m.roughnessNode = A.g;
		m.metalnessNode = float( 0.1 );
		m.normalNode = normalMap( texture( T.rustNor, tuv ).rgb );
		Mx.fer = m;

	}

	Mx.flamme = uniform( 1 );
	{ const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = vec3( 1.0, 0.62, 0.26 ).mul( Mx.flamme ).mul( 2.2 ); Mx.lanterne = m; }
	Mx.ciel = uniform( 1 );
	{ const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = vec3( 0.55, 0.72, 0.85 ).mul( Mx.ciel ).mul( 1.6 ); m.fog = false; Mx.hublot = m; }
	Mx.corde = new THREE.MeshStandardNodeMaterial( { color: 0x6f6046, roughness: 0.95, metalness: 0 } );
	Mx.suie = new THREE.MeshStandardNodeMaterial( { color: 0x0d0d0c, roughness: 0.9, metalness: 0 } );
	return Mx;

}

export function maconnerie( { longueur, hauteur, origine, normale, profondeur = 0.16, trous = [], germe = 1 } ) {

	const r = rng( germe );
	const items = [];
	const N = normale.clone().normalize(), V = new THREE.Vector3( 0, 1, 0 ), U = new THREE.Vector3().crossVectors( V, N );
	const base = new THREE.Matrix4().makeBasis( U, V, N );
	const libre = ( u0, u1, v0, v1 ) => ! trous.some( ( t ) => u1 > t.u0 && u0 < t.u1 && v1 > t.v0 && v0 < t.v1 );
	let v = 0, rang = 0;
	const gris = [ [ 0.78, 0.78, 0.8 ], [ 0.86, 0.84, 0.83 ], [ 0.72, 0.73, 0.75 ], [ 0.9, 0.87, 0.85 ], [ 0.8, 0.79, 0.77 ] ];
	while ( v < hauteur - 0.05 ) {

		const h = Math.min( hauteur - v, 0.42 + r() * 0.2 );
		let u = rang % 2 ? - r() * 0.5 : 0;
		while ( u < longueur ) {

			const w = 0.7 + r() * 0.65;
			const u0 = Math.max( 0, u ), u1 = Math.min( longueur, u + w );
			if ( u1 - u0 > 0.12 && libre( u0, u1, v, v + h ) ) {

				const bw = u1 - u0 - 0.015, bh = h - 0.015, bd = profondeur + ( r() - 0.5 ) * 0.02;
				const g = scaleUVByNormal( new RoundedBoxGeometry( bw, bh, bd, 2, 0.025 + r() * 0.015 ), bw, bh, bd );
				const pa = g.attributes.position, bosse = 0.01 + r() * 0.02;
				for ( let i = 0; i < pa.count; i ++ ) {

					if ( pa.getZ( i ) < bd / 2 - 0.03 ) continue;
					const fx = 1 - Math.abs( pa.getX( i ) ) / ( bw / 2 ), fy = 1 - Math.abs( pa.getY( i ) ) / ( bh / 2 );
					pa.setZ( i, pa.getZ( i ) + bosse * Math.min( 1, Math.min( fx, fy ) * 3 ) );

				}
				g.computeVertexNormals();
				const uvA = g.attributes.uv, ou = r() * 7, ov = r() * 7;
				for ( let i = 0; i < uvA.count; i ++ ) uvA.setXY( i, uvA.getX( i ) + ou, uvA.getY( i ) + ov );
				const m = new THREE.Matrix4().makeRotationZ( ( r() - 0.5 ) * 0.008 ).premultiply( base );
				const pos = origine.clone().addScaledVector( U, ( u0 + u1 ) / 2 ).addScaledVector( V, v + h / 2 ).addScaledVector( N, - bd / 2 + ( r() - 0.5 ) * 0.012 );
				m.setPosition( pos );
				const c = gris[ Math.floor( r() * gris.length ) ].map( ( x ) => x * ( 0.92 + r() * 0.16 ) );
				items.push( { g, m, c: new THREE.Color( ...c ) } );

			}
			u += w;

		}
		v += h; rang ++;

	}

	return merge( items, { color: true } );

}

export function paves( { x0, x1, z0, z1, germe = 3 } ) {

	const r = rng( germe );
	const items = [];
	const L = 0.3, Lz = 0.2;
	let z = z0, rang = 0;
	while ( z < z1 - 0.02 ) {

		const lz = Math.min( Lz, z1 - z );
		let x = x0 - ( rang % 2 ? L / 2 : 0 );
		while ( x < x1 ) {

			const a = Math.max( x0, x ), b = Math.min( x1, x + L );
			if ( b - a > 0.05 ) {

				const w = b - a - 0.018, d = lz - 0.018, h = 0.09;
				const g = scaleUVByNormal( new RoundedBoxGeometry( w, h, d, 1, 0.016 ), w, h, d );
				const uvA = g.attributes.uv, ou = r() * 5, ov = r() * 5;
				for ( let i = 0; i < uvA.count; i ++ ) uvA.setXY( i, uvA.getX( i ) + ou, uvA.getY( i ) + ov );
				const m = mat( ( a + b ) / 2, - h / 2 + ( r() - 0.5 ) * 0.008, z + lz / 2, ( r() - 0.5 ) * 0.01, ( r() - 0.5 ) * 0.03, ( r() - 0.5 ) * 0.01 );
				const k = 0.82 + r() * 0.3;
				items.push( { g, m, c: new THREE.Color( k, k * ( 0.97 + r() * 0.04 ), k * ( 0.95 + r() * 0.06 ) ) } );

			}
			x += L;

		}
		z += lz; rang ++;

	}

	return merge( items, { color: true } );

}

function planches( items, r, { x0, x1, z0, z1, trous }, yc ) {

	for ( let z = z0; z < z1; z += 0.24 ) {

		const zz = Math.min( z1, z + 0.235 );
		let x = x0;
		while ( x < x1 ) {

			const L = 1.6 + r() * 1.8, b = Math.min( x1, x + L );
			const segs = [];
			let a = x;
			for ( const t of trous ) if ( zz > t.z0 && z < t.z1 && b > t.x0 && a < t.x1 ) {

				if ( t.x0 > a ) segs.push( [ a, t.x0 ] );
				const xa = Math.max( a, t.x0 ), xb = Math.min( b, t.x1 );
				for ( const [ za, zb ] of [ [ z, Math.min( zz, t.z0 ) ], [ Math.max( z, t.z1 ), zz ] ] ) if ( zb - za > 0.02 && xb - xa > 0.05 ) {

					const k = 0.62 + r() * 0.22;
					items.push( { g: boxUV( xb - xa - 0.006, 0.035, zb - za - 0.004, r() * 4, r() * 4 ), m: mat( ( xa + xb ) / 2, yc, ( za + zb ) / 2 ), c: new THREE.Color( k, k * 0.95, k * 0.9 ) } );

				}
				a = Math.max( a, t.x1 );

			}
			if ( b > a ) segs.push( [ a, b ] );
			for ( const [ sa, sb ] of segs ) {

				if ( sb - sa < 0.05 ) continue;
				const g = boxUV( sb - sa - 0.006, 0.035, zz - z - 0.006, r() * 4, r() * 4 );
				const k = 0.62 + r() * 0.22;
				items.push( { g, m: mat( ( sa + sb ) / 2, yc, ( z + zz ) / 2 ), c: new THREE.Color( k, k * 0.95, k * 0.9 ) } );

			}
			x = b;

		}

	}

}

export function plancher( { x0, x1, z0, z1, y, trous = [], germe = 9 } ) {

	const items = [];
	planches( items, rng( germe ), { x0, x1, z0, z1, trous }, y - 0.0175 );
	return merge( items, { color: true } );

}

export function plafondBois( { x0, x1, z0, z1, y, trous = [], germe = 5 } ) {

	const r = rng( germe );
	const items = [];
	const libre = ( a, b, c, d ) => ! trous.some( ( t ) => b > t.x0 && a < t.x1 && d > t.z0 && c < t.z1 );
	planches( items, r, { x0, x1, z0, z1, trous }, y + 0.0175 );
	for ( let x = x0 + 0.5; x < x1; x += 1.25 ) {

		const g = scaleUVByNormal( new RoundedBoxGeometry( 0.2, 0.26, z1 - z0, 2, 0.025 ), 0.2, 0.26, z1 - z0 );
		const k = 0.5 + r() * 0.1;
		if ( libre( x - 0.1, x + 0.1, z0, z1 ) ) items.push( { g, m: mat( x, y - 0.13, ( z0 + z1 ) / 2 ), c: new THREE.Color( k, k * 0.92, k * 0.85 ) } );
		else for ( const t of trous ) {
			const a = z0, b = t.z0, c = t.z1, d = z1;
			if ( b - a > 0.2 ) items.push( { g: scaleUVByNormal( new RoundedBoxGeometry( 0.2, 0.26, b - a, 2, 0.025 ), 0.2, 0.26, b - a ), m: mat( x, y - 0.13, ( a + b ) / 2 ), c: new THREE.Color( k, k * 0.92, k * 0.85 ) } );
			if ( d - c > 0.2 ) items.push( { g: scaleUVByNormal( new RoundedBoxGeometry( 0.2, 0.26, d - c, 2, 0.025 ), 0.2, 0.26, d - c ), m: mat( x, y - 0.13, ( c + d ) / 2 ), c: new THREE.Color( k, k * 0.92, k * 0.85 ) } );
		}

	}

	return merge( items, { color: true } );

}

export function anneau( groupe, Mx, coulure, x, y, z, ry ) {

	const g = new THREE.Group(); g.position.set( x, y, z ); g.rotation.y = ry; groupe.add( g );
	const plaque = mesh( new THREE.CylinderGeometry( 0.05, 0.055, 0.025, 16 ).rotateX( Math.PI / 2 ), Mx.fer ); plaque.position.z = 0.012; g.add( plaque );
	const piton = mesh( new THREE.CylinderGeometry( 0.014, 0.014, 0.07, 8 ).rotateX( Math.PI / 2 ), Mx.fer ); piton.position.z = 0.05; g.add( piton );
	const a = mesh( new THREE.TorusGeometry( 0.075, 0.013, 8, 24 ), Mx.fer ); a.position.set( 0, - 0.07, 0.085 ); a.rotation.x = 0.25; g.add( a );
	const c = new THREE.Mesh( new THREE.PlaneGeometry( 0.2, 0.9 ), coulure ); c.position.set( 0, - 0.5, 0.003 ); c.renderOrder = 2; g.add( c );
	return g;

}

export function materiauCoulure() {

	const c = document.createElement( 'canvas' ); c.width = 64; c.height = 256;
	const g = c.getContext( '2d' ), r = rng( 17 );
	for ( let i = 0; i < 9; i ++ ) {

		const x = 20 + r() * 24, w = 2 + r() * 7, len = 80 + r() * 170;
		const lg = g.createLinearGradient( 0, 0, 0, len ); lg.addColorStop( 0, 'rgba(70,32,12,0.75)' ); lg.addColorStop( 1, 'rgba(70,32,12,0)' );
		g.fillStyle = lg; g.fillRect( x - w / 2, 0, w, len );

	}
	const m = new THREE.MeshStandardNodeMaterial( { transparent: true, depthWrite: false, roughness: 0.7, metalness: 0 } );
	m.map = canvasTexture( c );
	m.polygonOffset = true; m.polygonOffsetFactor = - 2; m.polygonOffsetUnits = - 4;
	return m;

}

export function lanterne( groupe, Mx, x, z, yBas, plafond ) {

	const items = [], lait = [];
	lait.push( { g: new THREE.CylinderGeometry( 0.008, 0.008, plafond - yBas - 0.4, 6 ), m: mat( x, ( plafond + yBas + 0.4 ) / 2, z ) } );
	lait.push( { g: new THREE.CylinderGeometry( 0.12, 0.09, 0.05, 12 ), m: mat( x, yBas + 0.4, z ) } );
	lait.push( { g: new THREE.CylinderGeometry( 0.1, 0.1, 0.025, 12 ), m: mat( x, yBas, z ) } );
	for ( let k = 0; k < 4; k ++ ) { const a = k * Math.PI / 2 + Math.PI / 4; lait.push( { g: new THREE.BoxGeometry( 0.014, 0.37, 0.014 ), m: mat( x + Math.cos( a ) * 0.075, yBas + 0.2, z + Math.sin( a ) * 0.075 ) } ); }
	lait.push( { g: new THREE.TorusGeometry( 0.05, 0.008, 6, 16 ), m: mat( x, yBas + 0.46, z ) } );
	groupe.add( mesh( merge( lait ), Mx.laiton ) );
	const verre = mesh( new THREE.CylinderGeometry( 0.068, 0.068, 0.33, 12 ), Mx.lanterne, { cast: false } );
	verre.position.set( x, yBas + 0.19, z ); groupe.add( verre );
	return verre;

}

export function tuyau( groupe, M, points, rayon = 0.06, preset = PEINTURES.equipement ) {

	const { g, path, len } = pipeGeometry( points, rayon );
	groupe.add( mesh( P( g, preset ), M.paint ) );
	const brides = [];
	for ( let s = 0.6; s < len - 0.3; s += 1.1 ) {

		const t = s / len, q = path.getPointAt( t ), d = path.getTangentAt( t );
		const m = new THREE.Matrix4().lookAt( new THREE.Vector3(), d, Math.abs( d.y ) > 0.9 ? new THREE.Vector3( 1, 0, 0 ) : new THREE.Vector3( 0, 1, 0 ) );
		m.multiply( new THREE.Matrix4().makeRotationX( Math.PI / 2 ) ).setPosition( q );
		brides.push( { g: P( new THREE.CylinderGeometry( rayon * 1.45, rayon * 1.45, 0.03, 16 ), preset ), m } );

	}
	if ( brides.length ) groupe.add( mesh( merge( brides ), M.paint ) );

}

export function cable( groupe, M, Mx, points, rayon = 0.012 ) {

	const { g } = pipeGeometry( points, rayon, { radial: 8, perMeter: 6 } );
	const c = new THREE.Color( 0x2a2520 ), a = new Float32Array( g.attributes.position.count * 3 );
	for ( let i = 0; i < a.length; i += 3 ) { a[ i ] = c.r; a[ i + 1 ] = c.g; a[ i + 2 ] = c.b; }
	g.setAttribute( 'color', new THREE.Float32BufferAttribute( a, 3 ) );
	groupe.add( mesh( g, M.rubber, { cast: false } ) );

}

export function tonneau( groupe, Mx, x, z, rot = 0, h = 0.86 ) {

	const items = [ { g: scaleUVByNormal( new THREE.CylinderGeometry( 0.27, 0.27, h, 22 ), 1.7, h, 1.7 ), m: mat( x, h / 2, z, 0, rot ), c: new THREE.Color( 0.55, 0.47, 0.38 ) } ];
	groupe.add( mesh( merge( items, { color: true } ), Mx.chene ) );
	const fers = [];
	for ( const y of [ 0.1, h / 2, h - 0.1 ] ) fers.push( { g: new THREE.TorusGeometry( 0.278, 0.012, 6, 28 ).rotateX( Math.PI / 2 ), m: mat( x, y, z ) } );
	groupe.add( mesh( merge( fers ), Mx.fer ) );

}

export function cordage( groupe, Mx, x, z, n = 6 ) {

	const items = [];
	for ( let i = 0; i < n; i ++ ) items.push( { g: new THREE.TorusGeometry( 0.24 - i * 0.012, 0.026, 8, 30 ).rotateX( Math.PI / 2 ), m: mat( x + ( i % 2 ) * 0.01, 0.026 + i * 0.046, z ) } );
	groupe.add( mesh( merge( items ), Mx.corde ) );

}

export function outils( groupe, M, Mx, x, y, z, ry ) {

	const g = new THREE.Group(); g.position.set( x, y, z ); g.rotation.y = ry; groupe.add( g );
	const fer = [], bois = [];
	const C = ( r, v, b ) => new THREE.Color( r, v, b );
	bois.push( { g: scaleUVByNormal( new RoundedBoxGeometry( 1.0, 0.12, 0.025, 2, 0.006 ), 1.0, 0.12, 0.025 ), m: mat( 0, - 0.06, 0.0125 ), c: C( 0.4, 0.35, 0.29 ) } );
	for ( const dx of [ - 0.45, 0.45 ] ) fer.push( { g: new THREE.CylinderGeometry( 0.008, 0.008, 0.006, 10 ).rotateX( Math.PI / 2 ), m: mat( dx, - 0.06, 0.027 ) } );
	const crochet = ( cx, cy ) => {

		fer.push( { g: new THREE.CylinderGeometry( 0.013, 0.013, 0.008, 12 ).rotateX( Math.PI / 2 ), m: mat( cx, cy, 0.029 ) } );
		fer.push( { g: new THREE.CylinderGeometry( 0.0065, 0.0065, 0.13, 8 ).rotateX( Math.PI / 2 ), m: mat( cx, cy, 0.09 ) } );
		fer.push( { g: new THREE.CylinderGeometry( 0.0065, 0.0055, 0.045, 8 ), m: mat( cx, cy + 0.02, 0.152 ) } );
		fer.push( { g: new THREE.SphereGeometry( 0.0065, 8, 6 ), m: mat( cx, cy, 0.155 ) } );

	};
	crochet( - 0.36, - 0.035 ); crochet( 0.36, - 0.035 ); crochet( 0, - 0.09 );
	const yg = - 0.035 + 0.0065 + 0.018, zg = 0.12, xb = - 0.9, xh = 1.1;
	bois.push( { g: new THREE.CylinderGeometry( 0.018, 0.018, xh - xb, 10 ).rotateZ( Math.PI / 2 ), m: mat( ( xb + xh ) / 2, yg, zg ), c: C( 0.4, 0.36, 0.31 ) } );
	fer.push( { g: new THREE.CylinderGeometry( 0.02, 0.02, 0.03, 10 ).rotateZ( Math.PI / 2 ), m: mat( xb - 0.01, yg, zg ) } );
	fer.push( { g: new THREE.CylinderGeometry( 0.019, 0.022, 0.09, 10 ).rotateZ( Math.PI / 2 ), m: mat( xh + 0.03, yg, zg ) } );
	fer.push( { g: new THREE.ConeGeometry( 0.012, 0.13, 8 ).rotateZ( - Math.PI / 2 ), m: mat( xh + 0.14, yg, zg ) } );
	fer.push( { g: new THREE.TorusGeometry( 0.045, 0.008, 6, 16, Math.PI * 1.15 ), m: mat( xh + 0.06, yg + 0.045, zg, 0, 0, - Math.PI * 0.62 ) } );
	const yt = - 0.09 + 0.0065 + 0.014, zp = 0.115, yd = yt - 0.13, ym = yd - 0.8, yl = ym - 0.11;
	bois.push( { g: new THREE.CylinderGeometry( 0.014, 0.014, 0.12, 10 ).rotateZ( Math.PI / 2 ), m: mat( 0, yt, zp ), c: C( 0.44, 0.38, 0.32 ) } );
	for ( const s of [ - 1, 1 ] ) fer.push( { g: new THREE.BoxGeometry( 0.012, Math.hypot( 0.13, 0.05 ), 0.008 ), m: mat( s * 0.03, ( yt + yd ) / 2, zp, 0, 0, s * Math.atan2( 0.05, 0.13 ) ) } );
	bois.push( { g: new THREE.CylinderGeometry( 0.017, 0.018, yd - ym, 10 ), m: mat( 0, ( yd + ym ) / 2, zp ), c: C( 0.42, 0.37, 0.31 ) } );
	fer.push( { g: new THREE.CylinderGeometry( 0.021, 0.026, 0.12, 10 ), m: mat( 0, ym - 0.05, zp ) } );
	const forme = new THREE.Shape( [ new THREE.Vector2( - 0.11, 0 ), new THREE.Vector2( 0.11, 0 ), new THREE.Vector2( 0.11, - 0.2 ), new THREE.Vector2( 0, - 0.285 ), new THREE.Vector2( - 0.11, - 0.2 ) ] );
	const lame = new THREE.ExtrudeGeometry( forme, { depth: 0.004, bevelEnabled: false } );
	const pos = lame.attributes.position;
	for ( let k = 0; k < pos.count; k ++ ) pos.setZ( k, pos.getZ( k ) + 1.6 * pos.getX( k ) ** 2 );
	lame.computeVertexNormals();
	fer.push( { g: lame, m: mat( 0, yl, zp - 0.012 ) } );
	g.add( mesh( merge( fer ), Mx.fer ) );
	g.add( mesh( merge( bois, { color: true } ), Mx.chene ) );

}

export function seau( groupe, Mx, x, z, rot = 0.6 ) {

	const g = new THREE.Group(); g.position.set( x, 0, z ); g.rotation.y = rot; groupe.add( g );
	const N = 16, H = 0.3, r0 = 0.122, r1 = 0.152, e = 0.014, douves = [], fer = [];
	const pente = Math.atan2( r1 - r0, H );
	for ( let k = 0; k < N; k ++ ) {

		const a = ( k + 0.5 ) / N * Math.PI * 2, oreille = k === 0 || k === N / 2, h = oreille ? H + 0.06 : H;
		const rm = ( r0 + r1 ) / 2 - e / 2, larg = 2 * Math.PI * ( r0 + r1 ) / 2 / N - 0.003;
		const geo = new THREE.BoxGeometry( larg, h, e ).translate( 0, h / 2 - H / 2, 0 );
		const m = new THREE.Matrix4().makeRotationY( - a ).multiply( new THREE.Matrix4().makeTranslation( 0, H / 2, rm ) ).multiply( new THREE.Matrix4().makeRotationX( pente ) );
		const v = 0.92 + 0.16 * ( ( k * 7 ) % 5 ) / 4;
		douves.push( { g: scaleUVByNormal( geo, larg, h, e ), m, c: new THREE.Color( 0.5 * v, 0.43 * v, 0.35 * v ) } );

	}
	douves.push( { g: new THREE.CylinderGeometry( r0 - 0.008, r0 - 0.008, 0.02, N ), m: mat( 0, 0.03, 0 ), c: new THREE.Color( 0.36, 0.31, 0.26 ) } );
	g.add( mesh( merge( douves, { color: true } ), Mx.chene ) );
	for ( const [ yy, rr ] of [ [ 0.05, r0 + 0.005 ], [ 0.245, r0 + ( r1 - r0 ) * 0.245 / H + 0.004 ] ] )
		fer.push( { g: new THREE.TorusGeometry( rr, 0.0055, 6, 40 ).rotateX( Math.PI / 2 ).scale( 1, 2.6, 1 ), m: mat( 0, yy, 0 ) } );
	g.add( mesh( merge( fer ), Mx.fer ) );
	const xo = r1 + 0.004;
	const anse = new THREE.CatmullRomCurve3( [ new THREE.Vector3( 0, H + 0.035, xo ), new THREE.Vector3( 0.06, H + 0.1, xo * 0.6 ), new THREE.Vector3( 0.085, H + 0.13, 0 ),
		new THREE.Vector3( 0.06, H + 0.1, - xo * 0.6 ), new THREE.Vector3( 0, H + 0.035, - xo ) ] );
	const corde = mesh( new THREE.TubeGeometry( anse, 24, 0.0075, 6 ), Mx.corde ); corde.rotation.y = Math.PI / N; g.add( corde );
	const eau = mesh( new THREE.CircleGeometry( r0 + ( r1 - r0 ) * 0.7 - e, N ).rotateX( - Math.PI / 2 ), Mx.eau, { cast: false } ); eau.position.y = H * 0.7; g.add( eau );

}

export function cookieMer() {

	const S = 256, c = document.createElement( 'canvas' ); c.width = c.height = S;
	const g = c.getContext( '2d' ), r = rng( 41 );
	g.fillStyle = '#000'; g.fillRect( 0, 0, S, S );
	g.globalCompositeOperation = 'lighter';
	for ( let i = 0; i < 140; i ++ ) {

		const x = r() * S, y = r() * S, rad = 6 + r() * 22;
		const rg = g.createRadialGradient( x, y, rad * 0.55, x, y, rad );
		rg.addColorStop( 0, 'rgba(255,255,255,0)' ); rg.addColorStop( 0.8, `rgba(255,255,255,${ 0.12 + r() * 0.2 })` ); rg.addColorStop( 1, 'rgba(255,255,255,0)' );
		g.fillStyle = rg; g.beginPath(); g.arc( x, y, rad, 0, Math.PI * 2 ); g.fill();

	}
	g.globalCompositeOperation = 'destination-in';
	const v = g.createRadialGradient( S / 2, S / 2, S * 0.2, S / 2, S / 2, S * 0.5 ); v.addColorStop( 0, '#fff' ); v.addColorStop( 1, 'rgba(255,255,255,0)' );
	g.fillStyle = v; g.fillRect( 0, 0, S, S );
	const t = canvasTexture( c, { srgb: false, aniso: 1 } );
	t.wrapS = t.wrapT = THREE.RepeatWrapping;
	return t;

}

export function environnement( lanternes, hublot ) {

	const env = new THREE.Scene();
	const b = new THREE.Mesh( new THREE.BoxGeometry( 10, 5.2, 8.2 ), new THREE.MeshBasicMaterial( { color: 0x07090a, side: THREE.BackSide } ) );
	b.position.set( 0, 2.6 - 1.64, 0.5 ); env.add( b );
	for ( const [ x, z ] of lanternes ) {

		const s = new THREE.Mesh( new THREE.SphereGeometry( 0.12, 12, 8 ), new THREE.MeshBasicMaterial( { color: new THREE.Color( 4, 2.4, 1.0 ) } ) );
		s.position.set( x, 3.55 - 1.64, z ); env.add( s );

	}
	if ( hublot ) { const h = new THREE.Mesh( new THREE.CircleGeometry( 0.32, 20 ), new THREE.MeshBasicMaterial( { color: new THREE.Color( 1.2, 1.6, 2.0 ) } ) ); h.position.set( hublot.x + 0.02, hublot.y - 1.64, hublot.z ); h.rotation.y = Math.PI / 2; env.add( h ); }
	return env;

}

export function teinter( geo, couleur = 0xffffff ) {

	const c = new THREE.Color( couleur ), a = new Float32Array( geo.attributes.position.count * 3 );
	for ( let i = 0; i < a.length; i += 3 ) { a[ i ] = c.r; a[ i + 1 ] = c.g; a[ i + 2 ] = c.b; }
	geo.setAttribute( 'color', new THREE.Float32BufferAttribute( a, 3 ) );
	return geo;

}

export { box };
