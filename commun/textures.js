import * as THREE from 'three/webgpu';
import { rng, makeNoise2D, fbm2 } from './bruit.js';

export const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif';
export const COND = '"Arial Narrow", "Roboto Condensed", "Helvetica Neue", Arial, sans-serif';
export const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

export async function loadTextures( files, onProgress ) {

	const loader = new THREE.TextureLoader();
	const T = {};
	const keys = Object.keys( files );
	let done = 0;
	await Promise.all( keys.map( async ( k ) => {

		const [ file, srgb ] = files[ k ];
		const t = await loader.loadAsync( file );
		t.wrapS = t.wrapT = THREE.RepeatWrapping;
		t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
		t.anisotropy = 8;
		T[ k ] = t;
		onProgress && onProgress( ++ done / keys.length );

	} ) );
	return T;

}

export const COMMON_FILES = {
	paintDiff: [ '/commun/textures/paint_diff.jpg', true ], paintNor: [ '/commun/textures/paint_nor.jpg', false ], paintArm: [ '/commun/textures/paint_arm.jpg', false ],
	rustDiff: [ '/commun/textures/rust_diff.jpg', true ], rustNor: [ '/commun/textures/rust_nor.jpg', false ], rustArm: [ '/commun/textures/rust_arm.jpg', false ],
};

function canvas( w, h ) {

	const c = document.createElement( 'canvas' );
	c.width = w; c.height = h;
	return [ c, c.getContext( '2d', { willReadFrequently: false } ) ];

}

export function canvasTexture( c, { srgb = true, aniso = 8, flipY = true, repeat = false } = {} ) {

	const t = new THREE.CanvasTexture( c );
	t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
	t.anisotropy = aniso;
	t.flipY = flipY;
	if ( repeat ) t.wrapS = t.wrapT = THREE.RepeatWrapping;
	return t;

}

export function makeDropsNormal( size = 512 ) {

	const [ c, g ] = canvas( size, size );
	const img = g.createImageData( size, size ), d = img.data;
	for ( let i = 0; i < d.length; i += 4 ) { d[ i ] = 128; d[ i + 1 ] = 128; d[ i + 2 ] = 255; d[ i + 3 ] = 255; }
	const r = rng( 5 );
	const drop = ( cx, cy, rad, stretch ) => {

		for ( let y = - rad * stretch; y <= rad * stretch; y ++ ) for ( let x = - rad; x <= rad; x ++ ) {

			const nx = x / rad, ny = y / ( rad * stretch );
			const q = nx * nx + ny * ny;
			if ( q > 1 ) continue;
			const nz = Math.sqrt( 1 - q );
			const px = ( ( Math.round( cx + x ) % size ) + size ) % size, py = ( ( Math.round( cy + y ) % size ) + size ) % size;
			const i = ( py * size + px ) * 4;
			d[ i ] = 128 + nx * 110; d[ i + 1 ] = 128 - ny * 110; d[ i + 2 ] = 128 + nz * 127;

		}

	};

	for ( let k = 0; k < 900; k ++ ) { const rad = 1.5 + Math.pow( r(), 3 ) * 7; drop( r() * size, r() * size, rad, 1 + ( r() < 0.15 ? r() * 1.2 : 0 ) ); }
	g.putImageData( img, 0, 0 );
	return canvasTexture( c, { srgb: false, repeat: true } );

}

export function makeCookie() {

	const s = 256, [ c, g ] = canvas( s, s );
	g.fillStyle = '#000'; g.fillRect( 0, 0, s, s );
	const grd = g.createRadialGradient( s / 2, s / 2, 0, s / 2, s / 2, s / 2 );
	grd.addColorStop( 0, '#f2f0ea' ); grd.addColorStop( 0.22, '#d2cec6' ); grd.addColorStop( 0.36, '#8e8b84' );
	grd.addColorStop( 0.42, '#8f8b83' ); grd.addColorStop( 0.55, '#45433f' ); grd.addColorStop( 0.82, '#181716' ); grd.addColorStop( 1, '#000' );
	g.fillStyle = grd; g.fillRect( 0, 0, s, s );
	const r = rng( 11 );
	g.globalCompositeOperation = 'multiply';
	for ( let i = 0; i < 18; i ++ ) {

		const x = s / 2 + ( r() - 0.5 ) * s * 0.6, y = s / 2 + ( r() - 0.5 ) * s * 0.6, rad = 4 + r() * 16;
		const gg = g.createRadialGradient( x, y, 0, x, y, rad );
		gg.addColorStop( 0, `rgba(120,120,120,${ 0.5 + r() * 0.4 })` ); gg.addColorStop( 1, 'rgba(255,255,255,1)' );
		g.fillStyle = gg; g.beginPath(); g.arc( x, y, rad, 0, 7 ); g.fill();

	}

	return canvasTexture( c, { srgb: true, aniso: 1 } );

}

export function makeLabel( w, h, draw ) {

	const [ c, g ] = canvas( w, h );
	draw( g, w, h );
	return canvasTexture( c );

}

export function wrapText( g, text, x, y, maxW, lh ) {

	const words = text.split( ' ' );
	let line = '';
	for ( const w of words ) {

		const t = line ? line + ' ' + w : w;
		if ( g.measureText( t ).width > maxW && line ) { g.fillText( line, x, y ); y += lh; line = w; } else line = t;

	}

	if ( line ) g.fillText( line, x, y );
	return y + lh;

}
