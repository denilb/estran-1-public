import * as THREE from 'three/webgpu';
import {
	texture, texture3D, uv, vec2, vec3, vec4, float, mix, smoothstep, saturate, positionWorld, positionLocal, positionGeometry,
	normalMap, cameraViewMatrix, instanceIndex, hash, attribute, uniform, luminance, step, fract, min, max,
	normalize, normalWorld, abs, instancedBufferAttribute
} from 'three/tsl';

export const PRESETS = {
	door: { color: 0x3c4c52, rust: 0.45, chips: 0.25, scale: 1.3 },
	equipment: { color: 0x2b3236, rust: 0.25, chips: 0.2, scale: 2.5 },
	equipLight: { color: 0x8d9696, rust: 0.35, chips: 0.25, scale: 2.0 },
	robotYellow: { color: 0xb88a0e, rust: 0.18, chips: 0.35, scale: 4 },
	robotDark: { color: 0x1c2023, rust: 0.05, chips: 0.15, scale: 4 },
	red: { color: 0x7a0f0b, rust: 0.1, chips: 0.2, scale: 3 },
	hazard: { color: 0xffffff, rust: 0.4, chips: 0.35, scale: 1.3, hazard: 1 },
	charger: { color: 0x1f3d36, rust: 0.3, chips: 0.3, scale: 2.2 },
	tunnel: { color: 0x1b2224, rust: 0.6, chips: 0.1, scale: 3 },
};

function fill( geo, name, size, values ) {

	const n = geo.attributes.position.count, a = new Float32Array( n * size );
	for ( let i = 0; i < n; i ++ ) for ( let k = 0; k < size; k ++ ) a[ i * size + k ] = values[ k ];
	geo.setAttribute( name, new THREE.Float32BufferAttribute( a, size ) );
	return geo;

}

function scaleUV( geo, k ) {

	if ( k === 1 || ! geo.attributes.uv ) return geo;
	const uv = geo.attributes.uv;
	for ( let i = 0; i < uv.count; i ++ ) uv.setXY( i, uv.getX( i ) * k, uv.getY( i ) * k );
	return geo;

}

export function P( geo, preset ) {

	const o = typeof preset === 'string' ? PRESETS[ preset ] : { ...PRESETS.equipment, ...preset };
	const c = new THREE.Color( o.color );
	fill( geo, 'color', 3, [ c.r, c.g, c.b ] );
	fill( geo, 'params', 3, [ o.rust ?? 0.3, o.chips ?? 0.2, o.hazard ?? 0 ] );
	return scaleUV( geo, o.scale ?? 1.3 );

}

export function S( geo, { rust = 1, wet = 1, tint = 1, uvk = 1 } = {} ) {

	fill( geo, 'color', 3, [ rust, wet, tint ] );
	return scaleUV( geo, uvk );

}

export function noiseNode( X ) { return ( p ) => texture3D( X.noise3D, p, 0 ).r; }

export function createMaterials( T, X ) {

	const n3 = ( p ) => texture3D( X.noise3D, p, 0 ).r;
	const M = { P, S };

	{

		const m = new THREE.MeshStandardNodeMaterial();
		const tuv = uv();
		const D = texture( T.paintDiff, tuv ), N = texture( T.paintNor, tuv ), A = texture( T.paintArm, tuv );
		const ruv = uv().mul( 0.7 ).add( vec2( 0.21, 0.63 ) );
		const RD = texture( T.rustDiff, ruv ), RN = texture( T.rustNor, ruv ), RA = texture( T.rustArm, ruv );
		const pr = attribute( 'params', 'vec3' );
		const pg = positionGeometry, pw = positionWorld;
		const detail = luminance( D.rgb ).div( 0.066 ).clamp( 0.55, 1.45 );
		const stripes = step( 0.5, fract( pg.x.add( pg.y ).add( pg.z ).mul( 3.4 ) ) );
		const base = mix( attribute( 'color', 'vec3' ), mix( vec3( 0.55, 0.36, 0.015 ), vec3( 0.018, 0.018, 0.018 ), stripes ), pr.z );
		const chipM = smoothstep( 0.68, 0.72, n3( pg.mul( 2.9 ).add( vec3( 1.3, 4.2, 0.7 ) ) ) ).mul( pr.y );
		const rustM = saturate( n3( pg.mul( 0.8 ).add( vec3( 9.1, 0.0, 3.3 ) ) ).sub( 0.5 ).mul( 2.6 ).add( smoothstep( 0.7, 0.0, pw.y ).mul( 0.45 ) ) ).mul( pr.x ).add( chipM.mul( 0.35 ) ).clamp( 0, 1 );
		let col = base.mul( detail );
		col = mix( col, vec3( 0.28, 0.28, 0.27 ), chipM );
		col = mix( col, RD.rgb, rustM );
		let r = mix( A.g, float( 0.35 ), chipM );
		r = mix( r, RA.g, rustM );
		m.colorNode = col;
		m.roughnessNode = r.clamp( 0.04, 1 );
		m.metalnessNode = mix( mix( float( 0 ), float( 0.95 ), chipM ), float( 0 ), rustM );
		m.normalNode = normalMap( mix( N.rgb, RN.rgb, rustM ) );
		m.aoNode = A.r;
		M.paint = m;

	}

	M.bolts = new THREE.MeshStandardNodeMaterial( { color: 0x5a5a58, roughness: 0.45, metalness: 0.9 } );
	M.copper = new THREE.MeshStandardNodeMaterial( { color: 0xb5724a, roughness: 0.32, metalness: 1.0 } );
	M.tunnel = new THREE.MeshStandardNodeMaterial( { color: 0x1b2224, roughness: 0.55, metalness: 0.4, side: THREE.DoubleSide } );

	{

		const m = new THREE.MeshStandardNodeMaterial();
		m.colorNode = attribute( 'color', 'vec3' );
		m.roughnessNode = n3( positionWorld.mul( 2.0 ) ).mul( 0.4 ).add( 0.35 );
		m.metalnessNode = float( 0 );
		M.rubber = m;

	}

	M.neonTube = ( intensity ) => {

		const m = new THREE.MeshBasicNodeMaterial();
		m.colorNode = vec3( 0.82, 0.95, 1.0 ).mul( intensity );
		return m;

	};

	M.deadTube = new THREE.MeshStandardNodeMaterial( { color: 0x9a9f9c, roughness: 0.25, metalness: 0.0 } );

	{

		const m = new THREE.MeshStandardNodeMaterial( { transparent: true, depthWrite: false } );
		const DR = texture( X.drops, uv().mul( 2.0 ) );
		const smudge = n3( positionWorld.mul( 7.0 ) );
		m.colorNode = vec3( 0.02, 0.04, 0.05 );
		m.opacityNode = smudge.mul( 0.1 ).add( 0.05 );
		m.roughnessNode = smudge.mul( 0.12 ).add( 0.02 );
		m.metalnessNode = float( 0 );
		m.normalNode = normalMap( DR.rgb, vec2( 0.22 ) );
		M.glass = m;

	}

	return M;

}
