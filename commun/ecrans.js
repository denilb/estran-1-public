import { MONO, COND } from './textures.js';

export const COULEURS = { ambre: '#ffb547', sombre: '#6b4a16', vert: '#5dffa8', rouge: '#ff6a4a', bleu: '#cfe3ff', cyan: '#7fe8ff' };
const PAR_TYPE = { ok: COULEURS.vert, refus: COULEURS.rouge, format: COULEURS.ambre, confirm: COULEURS.ambre, info: COULEURS.ambre, attente: COULEURS.bleu, busy: COULEURS.bleu };

export function scan( g, W, H ) { g.fillStyle = 'rgba(0,0,0,0.14)'; for ( let y = 0; y < H; y += 4 ) g.fillRect( 0, y, W, 1.5 ); }

export function fit( g, text, x, y, maxW, size, weight = 800, font = MONO, min = 26 ) {

	let z = size; g.font = `${ weight } ${ z }px ${ font }`;
	while ( g.measureText( text ).width > maxW && z > min ) { z -= 2; g.font = `${ weight } ${ z }px ${ font }`; }
	g.fillText( text, x, y );

}

export function fond( g, W, H ) { g.fillStyle = '#060504'; g.fillRect( 0, 0, W, H ); g.textBaseline = 'middle'; g.textAlign = 'center'; }

export function message( g, W, H, m, taille = 84 ) {

	const col = PAR_TYPE[ m.kind ] || COULEURS.ambre;
	g.strokeStyle = col; g.lineWidth = 6; g.strokeRect( 12, 12, W - 24, H - 24 );
	if ( m.kind === 'refus' || m.kind === 'format' ) { g.setLineDash( [ 18, 12 ] ); g.strokeRect( 26, 26, W - 52, H - 52 ); g.setLineDash( [] ); }
	g.fillStyle = col;
	if ( m.sub ) { fit( g, m.title, W / 2, H * 0.36, W - 50, taille ); fit( g, m.sub, W / 2, H * 0.64, W - 50, taille ); } else fit( g, m.title, W / 2, H / 2, W - 50, taille );

}

export { MONO, COND };
