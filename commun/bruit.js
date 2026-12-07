import * as THREE from 'three/webgpu';

export function rng( germe = 1 ) {

	let s = germe >>> 0;
	return function () {

		s = ( s + 0x6D2B79F5 ) >>> 0;
		let t = s;
		t = Math.imul( t ^ ( t >>> 15 ), t | 1 );
		t ^= t + Math.imul( t ^ ( t >>> 7 ), t | 61 );
		return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296;

	};

}

const fade = ( t ) => t * t * ( 3 - 2 * t );

export function makeNoise2D( period = 64, germe = 7 ) {

	const r = rng( germe );
	const lat = new Float32Array( period * period );
	for ( let i = 0; i < lat.length; i ++ ) lat[ i ] = r();
	const at = ( x, y ) => lat[ ( ( y % period + period ) % period ) * period + ( ( x % period + period ) % period ) ];
	return function ( x, y ) {

		const ix = Math.floor( x ), iy = Math.floor( y );
		const fx = fade( x - ix ), fy = fade( y - iy );
		const a = at( ix, iy ), b = at( ix + 1, iy ), c = at( ix, iy + 1 ), d = at( ix + 1, iy + 1 );
		return ( a + ( b - a ) * fx ) + ( ( c + ( d - c ) * fx ) - ( a + ( b - a ) * fx ) ) * fy;

	};

}

export function fbm2( noise, x, y, oct = 4 ) {

	let v = 0, a = 0.5, n = 0, f = 1;
	for ( let i = 0; i < oct; i ++ ) {

		v += noise( x * f, y * f ) * a; n += a; a *= 0.5; f *= 2;

	}

	return v / n;

}

export function makeNoise3DTexture( size = 64, germe = 1234 ) {

	const r = rng( germe );
	const octaves = [ [ 4, 0.5 ], [ 8, 0.25 ], [ 16, 0.14 ], [ 32, 0.08 ] ];
	const acc = new Float32Array( size * size * size );
	let norm = 0;
	for ( const [ n, amp ] of octaves ) {

		norm += amp;
		const L = new Float32Array( n * n * n );
		for ( let i = 0; i < L.length; i ++ ) L[ i ] = r();
		const i0 = new Int32Array( size ), i1 = new Int32Array( size ), w = new Float32Array( size );
		for ( let x = 0; x < size; x ++ ) {

			const f = x / size * n, fi = Math.floor( f ), t = f - fi;
			i0[ x ] = fi % n; i1[ x ] = ( fi + 1 ) % n; w[ x ] = t * t * ( 3 - 2 * t );

		}

		let idx = 0;
		for ( let z = 0; z < size; z ++ ) {

			const z0 = i0[ z ] * n * n, z1 = i1[ z ] * n * n, tz = w[ z ];
			for ( let y = 0; y < size; y ++ ) {

				const y0 = i0[ y ] * n, y1 = i1[ y ] * n, ty = w[ y ];
				const a00 = z0 + y0, a10 = z0 + y1, a01 = z1 + y0, a11 = z1 + y1;
				for ( let x = 0; x < size; x ++ ) {

					const x0 = i0[ x ], x1 = i1[ x ], tx = w[ x ];
					const c00 = L[ a00 + x0 ] + ( L[ a00 + x1 ] - L[ a00 + x0 ] ) * tx;
					const c10 = L[ a10 + x0 ] + ( L[ a10 + x1 ] - L[ a10 + x0 ] ) * tx;
					const c01 = L[ a01 + x0 ] + ( L[ a01 + x1 ] - L[ a01 + x0 ] ) * tx;
					const c11 = L[ a11 + x0 ] + ( L[ a11 + x1 ] - L[ a11 + x0 ] ) * tx;
					const c0 = c00 + ( c10 - c00 ) * ty, c1 = c01 + ( c11 - c01 ) * ty;
					acc[ idx ++ ] += ( c0 + ( c1 - c0 ) * tz ) * amp;

				}

			}

		}

	}

	const data = new Uint8Array( acc.length );
	for ( let i = 0; i < acc.length; i ++ ) {

		const v = ( acc[ i ] / norm - 0.5 ) * 2.4 + 0.5;
		data[ i ] = v <= 0 ? 0 : v >= 1 ? 255 : v * 255;

	}

	const tex = new THREE.Data3DTexture( data, size, size, size );
	tex.format = THREE.RedFormat;
	tex.minFilter = THREE.LinearFilter;
	tex.magFilter = THREE.LinearFilter;
	tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
	tex.unpackAlignment = 1;
	tex.needsUpdate = true;
	return tex;

}
