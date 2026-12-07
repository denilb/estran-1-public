import * as THREE from 'three/webgpu';
import {
	Fn, float, vec2, vec3, vec4, uniform, uv, time, hash, instanceIndex, sin, cos, floor, length, dot, smoothstep,
	positionLocal, positionView, normalView, abs, texture3D, max, mix, exp, pow, screenCoordinate, clamp
} from 'three/tsl';

export function createDust( { maxCount, neons, bounds = { x0: - 3.85, x1: 3.85, y0: 0, y1: 2.92, z0: - 3.85, z1: 3.85 } } ) {

	const U = {
		flashPos: uniform( new THREE.Vector3() ), flashDir: uniform( new THREE.Vector3( 0, 0, - 1 ) ), flashOn: uniform( 1 ),
		cosOuter: uniform( Math.cos( 0.42 ) ), cosInner: uniform( Math.cos( 0.2 ) ),
		neon: neons.map( ( n ) => ( { pos: uniform( new THREE.Vector3( n.x, n.y ?? 2.86, n.z ) ), i: uniform( 0 ) } ) ),
	};
	const m = new THREE.SpriteNodeMaterial( { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } );
	m.fog = false;
	const i = float( instanceIndex );
	const h1 = hash( i.mul( 5 ).add( 1 ) ), h2 = hash( i.mul( 5 ).add( 2 ) ), h3 = hash( i.mul( 5 ).add( 3 ) ), h4 = hash( i.mul( 5 ).add( 4 ) );
	const t = time;
	const B = bounds, H = B.y1 - B.y0;
	const base = vec3( h1.mul( B.x1 - B.x0 ).add( B.x0 ), h2.mul( H ), h3.mul( B.z1 - B.z0 ).add( B.z0 ) );
	const drift = vec3( sin( t.mul( 0.07 ).add( h4.mul( 40 ) ) ).mul( 0.25 ), t.mul( h4.sub( 0.55 ).mul( 0.018 ) ), cos( t.mul( 0.05 ).add( h1.mul( 40 ) ) ).mul( 0.25 ) );
	const q = base.add( drift );
	const y = q.y.sub( floor( q.y.div( H ) ).mul( H ) ).add( B.y0 + 0.03 );
	const p = vec3( q.x, y, q.z );
	m.positionNode = p;
	m.scaleNode = h3.mul( 0.005 ).add( 0.0035 );

	const toP = p.sub( U.flashPos ), d = length( toP );
	const beam = smoothstep( U.cosOuter, U.cosInner, dot( toP.div( d ), U.flashDir ) ).mul( U.flashOn ).div( d.mul( d ).mul( 0.45 ).add( 0.35 ) );
	let neonSum = float( 0 );
	for ( const n of U.neon ) {

		const v = p.sub( n.pos ), dd = length( v );
		neonSum = neonSum.add( smoothstep( 0.45, 0.85, v.y.negate().div( dd ) ).mul( n.i ).div( dd.mul( dd ).mul( 0.6 ).add( 0.4 ) ) );

	}

	const c = length( uv().sub( 0.5 ) );
	const shape = smoothstep( 0.5, 0.05, c );
	const twinkle = sin( t.mul( h2.mul( 3 ).add( 1 ) ).add( h1.mul( 30 ) ) ).mul( 0.35 ).add( 0.65 );
	const light = vec3( 1.0, 0.88, 0.72 ).mul( beam.mul( 0.9 ) ).add( vec3( 0.55, 0.72, 0.8 ).mul( neonSum.mul( 0.08 ) ) ).add( 0.006 );
	m.colorNode = light.mul( twinkle );
	m.opacityNode = shape;
	const mesh = new THREE.Mesh( new THREE.PlaneGeometry( 1, 1 ), m );
	mesh.count = maxCount; mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.name = 'poussière';
	return { mesh, U };

}

export function createBeamCone( { length: L = 5.5, angle = 0.42, color = new THREE.Color( 1, 0.9, 0.75 ), strength = 0.05 } = {} ) {

	const r = Math.tan( angle * 0.8 ) * L;
	const g = new THREE.ConeGeometry( r, L, 48, 12, true );
	g.translate( 0, - L / 2, 0 ); g.rotateX( Math.PI / 2 );
	const on = uniform( 1 );
	const m = new THREE.MeshBasicNodeMaterial( { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide } );
	m.fog = false;
	const d = length( positionLocal ).div( L );
	const along = smoothstep( 0.0, 0.08, d ).mul( pow( d.oneMinus(), 2.2 ) );
	const edge = pow( abs( dot( normalView, positionView.normalize() ) ), 1.6 );
	m.colorNode = vec3( color.r, color.g, color.b ).mul( along ).mul( edge ).mul( strength ).mul( on );
	const mesh = new THREE.Mesh( g, m );
	mesh.renderOrder = 6; mesh.frustumCulled = false; mesh.name = 'faisceau';
	return { mesh, on };

}

export function createDrip( scene, at ) {

	const phase = uniform( 0 );
	const group = new THREE.Group();
	const dropM = new THREE.MeshStandardNodeMaterial( { color: 0x9fc4c8, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.7 } );
	const drop = new THREE.Mesh( new THREE.SphereGeometry( 0.006, 10, 8 ).scale( 1, 1.8, 1 ), dropM );
	drop.castShadow = false;
	group.add( drop );
	const ringM = new THREE.MeshBasicNodeMaterial( { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } );
	const r = length( uv().sub( 0.5 ) ).mul( 2 );
	const age = phase;
	let ring = float( 0 );
	for ( const k of [ 0, 0.35, 0.7 ] ) {

		const a = age.sub( k ).max( 0 );
		ring = ring.add( smoothstep( 0.05, 0.0, abs( r.sub( a.mul( 1.1 ) ) ) ).mul( float( 1 ).sub( a ).max( 0 ) ) );

	}

	ringM.colorNode = vec3( 0.55, 0.7, 0.75 ).mul( ring ).mul( 0.07 ).mul( smoothstep( 1, 0.6, r ) );
	const ripple = new THREE.Mesh( new THREE.PlaneGeometry( 0.5, 0.5 ).rotateX( - Math.PI / 2 ), ringM );
	ripple.position.set( at.x, 0.004, at.z ); ripple.renderOrder = 3;
	group.add( ripple );
	scene.add( group );
	const period = 3.1, top = 2.82;
	let last = 0;
	return {
		update( t, onImpact ) {

			const c = t % period;
			const fallT = Math.sqrt( 2 * top / 9.81 );
			const hang = period - fallT - 1.2;
			if ( c < hang ) { drop.position.set( at.x, top - 0.006 * ( c / hang ), at.z ); drop.scale.setScalar( 0.4 + 0.6 * c / hang ); }
			else if ( c < hang + fallT ) { const tt = c - hang; drop.position.set( at.x, top - 0.5 * 9.81 * tt * tt, at.z ); drop.scale.set( 0.8, 1.4, 0.8 ); }
			else { drop.position.y = - 1; }
			const impact = c - hang - fallT;
			phase.value = impact > 0 ? impact / 1.2 : 2;
			const cyc = Math.floor( t / period );
			if ( impact > 0 && cyc !== last ) { last = cyc; onImpact && onImpact(); }

		}
	};

}
