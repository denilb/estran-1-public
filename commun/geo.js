import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const KEEP = [ 'position', 'normal', 'uv', 'color', 'params' ];

export function boxUV( w, h, d, ox = 0, oy = 0 ) {

	const g = new THREE.BoxGeometry( w, h, d );
	const uv = g.attributes.uv;
	const dims = [ [ d, h ], [ d, h ], [ w, d ], [ w, d ], [ w, h ], [ w, h ] ];
	for ( let f = 0; f < 6; f ++ ) for ( let k = 0; k < 4; k ++ ) {

		const i = f * 4 + k;
		uv.setXY( i, uv.getX( i ) * dims[ f ][ 0 ] + ox, uv.getY( i ) * dims[ f ][ 1 ] + oy );

	}

	return g;

}

export function scaleUVByNormal( g, w, h, d, k = 1 ) {

	const uv = g.attributes.uv, n = g.attributes.normal;
	for ( let i = 0; i < uv.count; i ++ ) {

		const ax = Math.abs( n.getX( i ) ), ay = Math.abs( n.getY( i ) ), az = Math.abs( n.getZ( i ) );
		let su = w, sv = h;
		if ( ax >= ay && ax >= az ) { su = d; sv = h; } else if ( ay >= az ) { su = w; sv = d; }
		uv.setXY( i, uv.getX( i ) * su * k, uv.getY( i ) * sv * k );

	}

	return g;

}

export function scaleUV( g, su, sv = su ) {

	const uv = g.attributes.uv;
	for ( let i = 0; i < uv.count; i ++ ) uv.setXY( i, uv.getX( i ) * su, uv.getY( i ) * sv );
	return g;

}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3( 1, 1, 1 ), _e = new THREE.Euler();

export function mat( x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1 ) {

	_e.set( rx, ry, rz ); _q.setFromEuler( _e ); _s.set( s, s, s );
	return new THREE.Matrix4().compose( new THREE.Vector3( x, y, z ), _q, _s );

}

export function merge( items, { color = false } = {} ) {

	const list = items.map( ( { g, m, c } ) => {

		let x = g.index ? g.toNonIndexed() : g.clone();
		if ( m ) x.applyMatrix4( m );
		for ( const k of Object.keys( x.attributes ) ) if ( ! KEEP.includes( k ) ) x.deleteAttribute( k );
		if ( ! x.attributes.uv ) x.setAttribute( 'uv', new THREE.Float32BufferAttribute( new Float32Array( x.attributes.position.count * 2 ), 2 ) );
		if ( color ) {

			const col = new THREE.Color( c ?? 0xffffff );
			const a = new Float32Array( x.attributes.position.count * 3 );
			for ( let i = 0; i < a.length; i += 3 ) { a[ i ] = col.r; a[ i + 1 ] = col.g; a[ i + 2 ] = col.b; }
			x.setAttribute( 'color', new THREE.Float32BufferAttribute( a, 3 ) );

		}
		x.morphAttributes = {};
		x.clearGroups();
		return x;

	} );
	const out = mergeGeometries( list, false );
	out.computeBoundingSphere();
	out.computeBoundingBox();
	return out;

}

export function mesh( geo, material, { cast = true, receive = true, name = '' } = {} ) {

	const m = new THREE.Mesh( geo, material );
	m.castShadow = cast; m.receiveShadow = receive; m.name = name;
	return m;

}

export function pipeGeometry( points, radius, { bend = 2.2, radial = 12, perMeter = 10 } = {} ) {

	const path = new THREE.CurvePath();
	const P = points.map( ( p ) => new THREE.Vector3( ...p ) );
	let cur = P[ 0 ].clone();
	for ( let i = 1; i < P.length; i ++ ) {

		const a = P[ i - 1 ], b = P[ i ];
		if ( i < P.length - 1 ) {

			const c = P[ i + 1 ];
			const r = Math.min( radius * bend, a.distanceTo( b ) * 0.45, b.distanceTo( c ) * 0.45 );
			const p1 = b.clone().add( a.clone().sub( b ).normalize().multiplyScalar( r ) );
			const p2 = b.clone().add( c.clone().sub( b ).normalize().multiplyScalar( r ) );
			path.add( new THREE.LineCurve3( cur.clone(), p1 ) );
			path.add( new THREE.QuadraticBezierCurve3( p1, b.clone(), p2 ) );
			cur = p2;

		} else path.add( new THREE.LineCurve3( cur.clone(), b.clone() ) );

	}

	const len = path.getLength();
	const g = new THREE.TubeGeometry( path, Math.max( 8, Math.ceil( len * perMeter ) ), radius, radial, false );
	scaleUV( g, len, Math.PI * 2 * radius );
	return { g, path, len };

}

export function fuseStatic( root, exclus = [] ) {

	const skip = new Set( exclus );
	const inSkip = ( o ) => { for ( let p = o; p && p !== root; p = p.parent ) if ( skip.has( p ) ) return true; return false; };
	root.updateMatrixWorld( true );
	const inv = root.matrixWorld.clone().invert();
	const groups = new Map();
	const victims = [];
	root.traverse( ( o ) => {

		if ( ! o.isMesh || o.isInstancedMesh || Array.isArray( o.material ) || ! o.visible || o.userData.noFuse || inSkip( o ) ) return;
		if ( o.children.length ) return;
		const g = o.geometry, attrs = Object.keys( g.attributes ).filter( ( k ) => KEEP.includes( k ) ).sort().join( ',' );
		if ( ! attrs.includes( 'normal' ) ) return;
		const key = `${ o.material.uuid }|${ attrs }|${ o.castShadow }|${ o.receiveShadow }|${ o.renderOrder }`;
		if ( ! groups.has( key ) ) groups.set( key, { material: o.material, cast: o.castShadow, receive: o.receiveShadow, order: o.renderOrder, items: [] } );
		groups.get( key ).items.push( { g, m: new THREE.Matrix4().multiplyMatrices( inv, o.matrixWorld ), o } );
		victims.push( o );

	} );
	let after = 0;
	for ( const grp of groups.values() ) {

		after ++;
		if ( grp.items.length < 2 ) continue;
		const merged = mesh( merge( grp.items ), grp.material, { cast: grp.cast, receive: grp.receive, name: 'décor fusionné' } );
		merged.renderOrder = grp.order;
		root.add( merged );
		for ( const it of grp.items ) it.o.removeFromParent();

	}
	return { before: victims.length, after };

}
