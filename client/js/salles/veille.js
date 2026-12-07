import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { api } from '../api.js';
import { box, PLAYER, lettre } from '/commun/joueur.js';
import { mesh, merge, mat, boxUV, scaleUVByNormal, pipeGeometry } from '/commun/geo.js';
import { P } from '/commun/materiaux.js';
import { rng } from '/commun/bruit.js';
import { canvasTexture, MONO, COND } from '/commun/textures.js';
import { fond, fit, scan, message as ecranMessage, COULEURS } from '/commun/ecrans.js';
import { materiauxPhare, maconnerie, plancher, plafondBois, lanterne, cable, tonneau, seau, cordage, outils, teinter, PEINTURES } from './phare.js';
import { PALIER } from '../puits.js';
import { construireCabine, materiauxCabine, CABINE } from '../cabine.js';

const Y = PALIER;
const V = ( x, y, z ) => new THREE.Vector3( x, y, z );
const DIGIT = /^(Digit|Numpad)([0-9])$/;
const PIECE = { x0: - 17.0, x1: - 10.0, z0: - 1.0, z1: 6.0, h: 3.0 };
const TABLE = { x: - 13.35, z: 2.3, y: 1.0, r: 0.62, cadre: 0.8, pente: Math.PI / 4 };
const PANNEAU = { u: 1.12, l: 0.62, h: 0.92 };
const POSTE = { x: - 14.25, z: 2.75 };
const FICHE = { r: 0.42, plaque: 0.52, fleche: 0.09 };
const EMETTEUR = { x: PIECE.x1, z: 3.6 };
const TRAPPE = { x0: PIECE.x1 - 1.0, x1: PIECE.x1, z0: 0.95, z1: 2.05, puits: 0.35 };
const LANTERNES = [ [ - 15.4, 0.6, 7 ], [ - 12.0, 4.8, 7 ], [ - 15.4, 4.6, 6 ] ];
const LAMPE_BANC = { x: TABLE.x - 0.3, y: Y + 2.55, z: TABLE.z + 0.45 };
const LANTERNE = { x0: - 11.25, x1: - 8.25, z0: 0.0, z1: 3.0, y0: Y + PIECE.h + TRAPPE.puits, h: 2.4 };
const OPTIQUE = { x: - 9.55, z: ( TRAPPE.z0 + TRAPPE.z1 ) / 2, y: LANTERNE.y0 + 0.7, r: 0.3, h: 0.6 };
const COULEUR_NUIT = new THREE.Color( 0.5, 0.66, 1.0 ), COULEUR_FEU = new THREE.Color( 1.0, 0.93, 0.82 );
const groupe3 = ( n ) => { const s = String( n ); return s.replace( /\B(?=(\d{3})+(?!\d))/g, ' ' ); };
const lisse = ( u ) => u * u * ( 3 - 2 * u );
const bits = ( m ) => { let c = 0; while ( m ) { c += m & 1; m >>>= 1; } return c; };

function verifierParams( p ) {

	const angle = ( a ) => Number.isInteger( a ) && a >= 0 && a < 360;
	const f = p.fenetre;
	const ok = Array.isArray( p.fiches ) && p.fiches.length === 12
		&& p.fiches.every( ( x ) => x && /^[A-Z]{2}[0-9]{4}$/.test( x.indicatif ) && angle( x.place ) && angle( x.fleche ) )
		&& Array.isArray( p.gris ) && p.gris.length === 2 && p.gris.every( angle )
		&& f && Number.isInteger( f.debut ) && Number.isInteger( f.n ) && f.n > 0 && f.n <= 1000
		&& Array.isArray( p.voyants ) && p.voyants.length === f.n && p.voyants.every( ( v ) => Number.isInteger( v ) && v >= 0 && v < 4096 )
		&& p.drapeaux && typeof p.drapeaux === 'object'
		&& ( p.fin === null || ( p.fin && typeof p.fin.accuse === 'string' && Number.isInteger( p.fin.temps ) && Number.isInteger( p.fin.penalites ) ) );
	if ( ! ok ) throw new Error( 'Paramètres de salle inattendus.' );

}

function ecran( W, H, draw ) {

	const c = document.createElement( 'canvas' ); c.width = W; c.height = H;
	const g = c.getContext( '2d' );
	const tex = canvasTexture( c );
	const redraw = () => { draw( g, W, H ); tex.needsUpdate = true; };
	redraw();
	return { tex, redraw };

}

function materiauEcran( tex, k = 1.1 ) {

	const m = new THREE.MeshStandardMaterial( { color: 0x030303, roughness: 0.6, metalness: 0 } );
	m.emissiveMap = tex; m.emissive = new THREE.Color( 1, 1, 1 ); m.emissiveIntensity = k;
	return m;

}

export class Veille {

	constructor( ctx ) {

		Object.assign( this, ctx );
		this.vertical = true;
		this.fog = { color: 0x0b1013, density: 0.02 };
		this.environmentIntensity = 0.7;
		this.dust = { bounds: { x0: PIECE.x0, x1: PIECE.x1, y0: Y, y1: Y + PIECE.h, z0: PIECE.z0, z1: PIECE.z1 }, neons: LANTERNES.map( ( [ x, z ] ) => ( { x, y: Y + PIECE.h - 0.76, z } ) ) };
		this.cols = []; this.tweens = [];
		this.tenu = false;
		this.occupe = false;
		this.finLancee = false;
		this.lanterneNiveau = 0;
		this.molette = 0;

	}

	async prefetch( params ) {

		const p = params && params.salle ? params : await api.salle();
		if ( p.salle !== 'veille' ) throw new Error( 'Salle inattendue.' );
		verifierParams( p );
		this.params = p;

	}

	environment() {

		const env = new THREE.Scene();
		const b = new THREE.Mesh( new THREE.BoxGeometry( 7, PIECE.h, 7 ), new THREE.MeshBasicMaterial( { color: 0x07090a, side: THREE.BackSide } ) );
		b.position.set( 0, 0, 0 ); env.add( b );
		for ( const [ x, z ] of LANTERNES ) {

			const l = new THREE.Mesh( new THREE.SphereGeometry( 0.12, 12, 8 ), new THREE.MeshBasicMaterial( { color: new THREE.Color( 4, 2.4, 1.0 ) } ) );
			l.position.set( x - ( PIECE.x0 + PIECE.x1 ) / 2, PIECE.h / 2 - 0.76, z - ( PIECE.z0 + PIECE.z1 ) / 2 ); env.add( l );

		}
		return env;

	}

	build() {

		const p = this.params;
		const g = this.group = new THREE.Group(); g.name = 'veille';
		const M = this.M, Mx = this.Mx = materiauxPhare( this.T, this.X, { maree: null, sol: Y } );
		const peint = ( preset ) => ( { m: M.paint, prep: ( geo ) => P( geo, preset ) } );
		const chene = ( c ) => ( { m: Mx.chene, prep: ( geo ) => teinter( geo, c ) } );
		const mate = ( o ) => ( { m: new THREE.MeshStandardMaterial( { roughness: 0.6, metalness: 0, ...o } ) } );
		this.G = {
			chene: chene( 0x8a7560 ), cheneClair: chene( 0xa48d74 ), cheneSombre: chene( 0x5e4f40 ),
			equipement: peint( PEINTURES.equipement ), pont: peint( PEINTURES.pont ), ferNoir: peint( PEINTURES.grille ),
			tole: peint( { color: 0x27332c, rust: 0.04, chips: 0.03, scale: 2.4 } ),
			fonte: peint( { color: 0x2c2e2f, rust: 0.3, chips: 0.08, scale: 1.4 } ),
			fer: { m: Mx.fer }, laiton: { m: Mx.laiton }, acier: { m: M.bolts }, suie: { m: Mx.suie }, joint: { m: Mx.joint },
			email: mate( { color: 0xd9d2bf, roughness: 0.55 } ), bakelite: mate( { color: 0x17120f, roughness: 0.32 } ),
			ebonite: mate( { color: 0x1d1a17, roughness: 0.5 } ), porcelaine: mate( { color: 0xe6e2d8, roughness: 0.25 } ),
			creme: mate( { color: 0xe8e2d0 } ),
		};
		this.kit = ( geo, matiere, opts ) => mesh( matiere.prep ? matiere.prep( geo ) : geo, matiere.m, opts );
		this.etat = {
			drapeaux: { ...p.drapeaux }, champ: '', confirmation: null, terminal: null, envoi: false, curseur: true,
		};
		this.w0 = p.fenetre.debut; this.n = p.fenetre.n;
		this.decalage = 0;
		this.affiche = 0;
		this.volume = ( x0, y0, z0, x1, y1, z1, m, { collision = true, parent = g, cast = true } = {} ) => {

			const geo = boxUV( x1 - x0, y1 - y0, z1 - z0 );
			const o = m.isMaterial ? mesh( geo, m, { cast } ) : this.kit( geo, m, { cast } );
			o.position.set( ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, ( z0 + z1 ) / 2 ); parent.add( o );
			if ( collision ) this.cols.push( box( x0, y0, z0, x1, y1, z1 ) );
			return o;

		};
		this.construirePiece( g );
		this.construireAccessoires( g );
		this.construireBanc( g );
		this.construireEmetteur( g );
		this.construireTrappe( g );
		this.cabine = construireCabine( g, materiauxCabine( this.M, this.Mx ), Y, this.sound, { ouverte: false } );
		this.cols.push( ...this.cabine.colliders );
		this.construireLumieres( g );
		this.majVoyants();
		if ( p.fin ) this.finImmediate( p.fin );
		this.ecouteMolette = ( e ) => this.molettePartout( e );
		addEventListener( 'wheel', this.ecouteMolette, { passive: true } );
		return g;

	}

	poserPartie() {

		const p = this.params;
		if ( p.drapeaux.resolue || p.fin ) return false;
		this.etat.drapeaux = { ...p.drapeaux };
		this.w0 = p.fenetre.debut; this.n = p.fenetre.n; this.decalage = 0; this.affiche = 0;
		this.dessinerTable();
		this.poserFiches( p.fiches );
		this.majVoyants();
		this.toileCompteur.redraw();
		this.ecranEmetteur.redraw();

	}

	construirePiece( g ) {

		const Mx = this.Mx, { x0: X0, x1: X1, z0: Z0, z1: Z1, h: H } = PIECE, R = 0.055;
		const zb0 = CABINE.z0 - 0.1, zb1 = CABINE.z1 + 0.1;
		g.add( mesh( plancher( { x0: X0, x1: X1, z0: Z0, z1: Z1, y: Y } ), Mx.planche, { cast: false } ) );
		this.cols.push( box( X0, Y - 0.2, Z0, X1, Y, Z1 ) );
		g.add( mesh( plafondBois( { x0: X0, x1: X1, z0: Z0, z1: Z1, y: Y + H, germe: 61, trous: [ TRAPPE ] } ), Mx.planche, { cast: false } ) );
		const pan = ( x, y, z, n, longueur, hauteur, germe ) => g.add( mesh( maconnerie( { longueur, hauteur, origine: V( x, y, z ), normale: n, germe } ), Mx.pierre, { cast: false } ) );
		pan( X0, Y, Z0, V( 0, 0, 1 ), X1 - X0, H, 71 );
		pan( X1, Y, Z1, V( 0, 0, - 1 ), X1 - X0, H, 72 );
		pan( X1, Y, Z0, V( - 1, 0, 0 ), Z1 - Z0, H, 73 );
		pan( X0, Y, Z1, V( 1, 0, 0 ), Z1 - zb1, H, 74 );
		pan( X0, Y, zb0, V( 1, 0, 0 ), zb0 - Z0, H, 75 );
		pan( X0, Y + CABINE.h, zb1, V( 1, 0, 0 ), zb1 - zb0, H - CABINE.h, 76 );
		const j = { collision: false, cast: false };
		this.volume( X0 - 0.35, Y + H + 0.035, Z0 - 0.35, TRAPPE.x0, Y + H + 0.2, Z1 + 0.35, Mx.joint, j );
		this.volume( TRAPPE.x0, Y + H + 0.035, Z0 - 0.35, X1 + 0.35, Y + H + 0.2, TRAPPE.z0, Mx.joint, j );
		this.volume( TRAPPE.x0, Y + H + 0.035, TRAPPE.z1, X1 + 0.35, Y + H + 0.2, Z1 + 0.35, Mx.joint, j );
		this.volume( X0 - 0.35, Y, Z0 - 0.35, X1 + 0.35, Y + H, Z0 - R, Mx.joint, j );
		this.volume( X0 - 0.35, Y, Z1 + R, X1 + 0.35, Y + H, Z1 + 0.35, Mx.joint, j );
		this.volume( X1 + R, Y, Z0, X1 + 0.35, Y + H, Z1, Mx.joint, j );
		this.volume( X0 - 0.35, Y, Z0, X0 - R, Y + H, zb0, Mx.joint, j );
		this.volume( X0 - 0.35, Y, zb1, X0 - R, Y + H, Z1, Mx.joint, j );
		this.volume( X0 - 0.35, Y + CABINE.h, zb0, X0 - R, Y + H, zb1, Mx.joint, j );
		this.cols.push( box( X0, Y, Z0 - 0.3, X1, Y + H, Z0 ), box( X0, Y, Z1, X1, Y + H, Z1 + 0.3 ), box( X1, Y, Z0, X1 + 0.3, Y + H, Z1 ),
			box( X0 - 0.3, Y, Z0, X0, Y + H, zb0 ), box( X0 - 0.3, Y, zb1, X0, Y + H, Z1 ) );
		const taille = [];
		const pierre = ( w, h, d, x, y, z, k ) => taille.push( { g: scaleUVByNormal( new RoundedBoxGeometry( w, h, d, 2, 0.025 ), w, h, d ), m: mat( x, y, z ), c: new THREE.Color( 0.8 * k, 0.79 * k, 0.78 * k ) } );
		for ( const [ z, k ] of [ [ zb0 - 0.13, 1 ], [ zb1 + 0.13, 0.96 ] ] ) for ( let y = 0, i = 0; y < CABINE.h - 0.01; y += 0.6, i ++ ) pierre( 0.2, Math.min( 0.58, CABINE.h - y - 0.02 ), 0.26, X0 - 0.06, Y + y + Math.min( 0.58, CABINE.h - y - 0.02 ) / 2, z, k * ( 0.95 + 0.05 * ( i % 2 ) ) );
		pierre( 0.2, 0.36, zb1 - zb0 + 0.52, X0 - 0.06, Y + CABINE.h + 0.18, ( zb0 + zb1 ) / 2, 1.02 );
		g.add( mesh( merge( taille, { color: true } ), Mx.pierre ) );

	}

	construireAccessoires( g ) {

		const M = this.M, Mx = this.Mx, G = this.G;
		const sol = new THREE.Group(); sol.position.y = Y; g.add( sol );
		tonneau( sol, Mx, - 10.45, - 0.45, 0.6 );
		seau( sol, Mx, - 16.45, - 0.45 );
		cordage( sol, Mx, - 16.35, 5.45 );
		outils( sol, M, Mx, - 13.6, 2.05, PIECE.z1, Math.PI );
		const t = [ { g: new THREE.CylinderGeometry( 0.17, 0.17, 0.04, 20 ), m: mat( - 11.35, Y + 0.6, 5.35 ) } ];
		for ( let k = 0; k < 3; k ++ ) {

			const a = k * Math.PI * 2 / 3 + 0.4, dx = Math.cos( a ), dz = Math.sin( a );
			t.push( { g: new THREE.CylinderGeometry( 0.018, 0.022, 0.62, 8 ), m: mat( - 11.35 + dx * 0.12, Y + 0.3, 5.35 + dz * 0.12, - dz * 0.18, 0, dx * 0.18 ) } );

		}
		t.push( { g: new THREE.TorusGeometry( 0.135, 0.01, 6, 20 ).rotateX( Math.PI / 2 ), m: mat( - 11.35, Y + 0.24, 5.35 ) } );
		g.add( this.kit( merge( t ), G.chene ) );
		this.cols.push( box( - 10.75, Y, - 0.75, - 10.15, Y + 0.86, - 0.15 ), box( - 16.7, Y, - 0.65, - 16.25, Y + 0.3, - 0.25 ),
			box( - 16.6, Y, 5.2, - 16.1, Y + 0.3, 5.7 ), box( - 11.55, Y, 5.15, - 11.15, Y + 0.62, 5.55 ) );

	}

	construireBanc( g ) {

		const G = this.G, T = TABLE, p = this.params;
		const c = Math.cos( T.pente ), s = Math.sin( T.pente ), B = 0.04;
		const px0 = - T.cadre - B, px1 = PANNEAU.u + PANNEAU.l / 2 + 0.02 + B, py = T.cadre + B;
		const sousPlateau = ( x ) => T.y + ( x - T.x ) * s / c - 0.05 / c;
		const xf = T.x - py * c + 0.06, xr = T.x + py * c - 0.03, z0 = T.z + px0 + 0.03, z1 = T.z + px1 - 0.03;
		const V2 = ( x, y ) => new THREE.Vector2( x, y );
		const flanc = new THREE.ExtrudeGeometry( new THREE.Shape( [ V2( xf, 0 ), V2( xr, 0 ), V2( xr, sousPlateau( xr ) ), V2( xf, sousPlateau( xf ) ) ] ), { depth: 0.04, bevelEnabled: false } );
		const hf = sousPlateau( xf ) - 0.01, zi0 = z0 + 0.04, zi1 = z1 - 0.04;
		const boite = ( x0, y0, za, x1, y1, zb ) => ( { g: boxUV( x1 - x0, y1 - y0, zb - za ), m: mat( ( x0 + x1 ) / 2, Y + ( y0 + y1 ) / 2, ( za + zb ) / 2 ) } );
		const cadre = [ { g: flanc, m: mat( 0, Y, z0 ) }, { g: flanc, m: mat( 0, Y, z1 - 0.04 ) },
			boite( xr - 0.03, 0.1, zi0, xr, sousPlateau( xr ), zi1 ),
			boite( xf, 0.1, zi0, xf + 0.025, 0.17, zi1 ), boite( xf, hf - 0.06, zi0, xf + 0.025, hf, zi1 ),
		];
		for ( const z of [ zi0, ( zi0 + zi1 ) / 2 - 0.035, zi1 - 0.07 ] ) cadre.push( boite( xf, 0.17, z, xf + 0.025, hf - 0.06, z + 0.07 ) );
		g.add( this.kit( merge( cadre ), G.chene ) );
		const sombre = [ boite( xf + 0.02, 0.17, zi0, xf + 0.035, hf - 0.06, zi1 ), boite( xf + 0.015, 0, z0, xr, 0.1, z1 ) ];
		g.add( this.kit( merge( sombre ), G.cheneSombre ) );
		this.cols.push( box( T.x - T.cadre * c, Y, z0, xr, Y + T.y + py * s, z1 ) );
		const plan = this.plan = new THREE.Group(); plan.name = 'plan du banc';
		plan.position.set( T.x, Y + T.y, T.z );
		const ex = V( 0, 0, 1 ), ny = V( c, s, 0 ), nz = new THREE.Vector3().crossVectors( ex, ny );
		plan.quaternion.setFromRotationMatrix( new THREE.Matrix4().makeBasis( ex, ny, nz ) );
		g.add( plan );
		const dessus = this.kit( boxUV( px1 - px0, 2 * py, 0.05 ), G.cheneSombre );
		dessus.position.set( ( px0 + px1 ) / 2, 0, - 0.026 ); plan.add( dessus );
		const R = T.cadre, e = 0.03, hb = 0.018;
		const baguette = [ [ - R - e, - R - e, - R, R + e ], [ R, - R - e, R + e, R + e ], [ - R, - R - e, R, - R ], [ - R, R, R, R + e ] ]
			.map( ( [ x0, y0, x1, y1 ] ) => ( { g: boxUV( x1 - x0, y1 - y0, hb ), m: mat( ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, hb / 2 ) } ) );
		plan.add( this.kit( merge( baguette ), G.cheneClair ) );
		const laiton = [ { g: new THREE.TorusGeometry( T.r + 0.004, 0.006, 8, 120 ), m: mat( 0, 0, 0.003 ) },
			{ g: new THREE.CylinderGeometry( 0.016, 0.02, 0.012, 20 ).rotateX( Math.PI / 2 ), m: mat( 0, 0, 0.006 ) } ];
		plan.add( this.kit( merge( laiton ), G.laiton, { cast: false } ) );
		this.construireTable( plan );
		this.construireFiches( plan, p.fiches );
		this.construirePanneau( plan );
		plan.updateMatrixWorld( true );

	}

	construireTable( plan ) {

		const T = TABLE, W = 1024;
		const c = this.toileTableC = document.createElement( 'canvas' ); c.width = W; c.height = W;
		this.texTable = canvasTexture( c );
		this.dessinerTable();
		const m = new THREE.Mesh( new THREE.PlaneGeometry( 2 * T.cadre, 2 * T.cadre ), new THREE.MeshStandardMaterial( { map: this.texTable, roughness: 0.95 } ) );
		m.position.z = 0.001; m.receiveShadow = true; plan.add( m );
		this.toileTable = m;

	}

	dessinerTable() {

		const T = TABLE, W = 1024, q = W / 2048, k = W / ( 2 * T.cadre ), cx = W / 2, cy = W / 2;
		const [ b, a ] = this.params.gris;
		const x = this.toileTableC.getContext( '2d' );
		const pt = ( ang, r ) => [ cx + Math.sin( ang * Math.PI / 180 ) * r * k, cy - Math.cos( ang * Math.PI / 180 ) * r * k ];
		x.fillStyle = '#2c2e2f'; x.fillRect( 0, 0, W, W );
		const r = rng( 23 );
		for ( let i = 0; i < 1200; i ++ ) { x.fillStyle = `rgba(${ r() < 0.5 ? '255,255,255' : '0,0,0' },${ 0.025 + r() * 0.03 })`; x.fillRect( r() * W, r() * W, ( 2 + r() * 6 ) * q, ( 1 + r() * 2 ) * q ); }
		x.fillStyle = '#d4cdba'; x.beginPath(); x.arc( cx, cy, T.r * k, 0, Math.PI * 2 ); x.fill();
		const rad = ( d ) => ( d - 90 ) * Math.PI / 180;
		x.fillStyle = '#8f8b84'; x.beginPath(); x.moveTo( cx, cy ); x.arc( cx, cy, 0.585 * k, rad( b ), rad( a ) ); x.closePath(); x.fill();
		x.save(); x.beginPath(); x.moveTo( cx, cy ); x.arc( cx, cy, 0.585 * k, rad( b ), rad( a ) ); x.closePath(); x.clip();
		x.strokeStyle = 'rgba(40,38,35,0.35)'; x.lineWidth = 4 * q;
		for ( let d = - W; d < W; d += 26 * q ) { x.beginPath(); x.moveTo( d, 0 ); x.lineTo( d + W, W ); x.stroke(); }
		x.restore();
		x.strokeStyle = '#2b2825'; x.lineWidth = 6 * q;
		for ( const ang of [ a, b ] ) { const [ px, py ] = pt( ang, 0.585 ); x.beginPath(); x.moveTo( cx, cy ); x.lineTo( px, py ); x.stroke(); }
		x.textAlign = 'center'; x.textBaseline = 'middle';
		for ( const ang of [ a, b ] ) {

			const [ px, py ] = pt( ang, 0.25 );
			x.fillStyle = '#2b2825'; x.fillRect( px - 62 * q, py - 32 * q, 124 * q, 64 * q );
			x.fillStyle = '#e6e1d2'; fit( x, String( ang ).padStart( 3, '0' ), px, py + 2 * q, 116 * q, 54 * q, 800, COND, 30 * q );

		}
		x.strokeStyle = '#1f1d1b';
		for ( let d = 0; d < 360; d += 5 ) {

			const r0 = d % 30 === 0 ? 0.555 : d % 10 === 0 ? 0.57 : 0.59;
			const [ x0, y0 ] = pt( d, r0 ), [ x1, y1 ] = pt( d, T.r );
			x.lineWidth = ( d % 30 === 0 ? 6 : 3 ) * q; x.beginPath(); x.moveTo( x0, y0 ); x.lineTo( x1, y1 ); x.stroke();

		}
		x.fillStyle = '#e4dfd0';
		for ( let d = 0; d < 360; d += 30 ) { const [ px, py ] = pt( d, 0.69 ); fit( x, String( d ).padStart( 3, '0' ), px, py, 150 * q, 64 * q, 800, COND, 30 * q ); }
		x.fillStyle = '#1f1d1b'; const [ nx, ny ] = pt( 0, 0.545 );
		x.beginPath(); x.moveTo( nx, ny - 30 * q ); x.lineTo( nx - 18 * q, ny + 12 * q ); x.lineTo( nx + 18 * q, ny + 12 * q ); x.closePath(); x.fill();
		x.fillStyle = '#e4dfd0'; const [ mx, my ] = pt( 0, 0.755 ); fit( x, 'N', mx, my, 80 * q, 60 * q, 800, COND, 30 * q );
		this.texTable.needsUpdate = true;

	}

	construireFiches( plan, fiches ) {

		const G = this.G, LW = 384, LH = 142;
		const atlas = document.createElement( 'canvas' ); atlas.width = 2 * LW; atlas.height = 6 * LH;
		const texAtlas = canvasTexture( atlas );
		this.fiches = fiches.map( () => {

			const lm = new THREE.MeshStandardMaterial( { color: 0x262624, roughness: 0.22, emissive: new THREE.Color( 1, 0.97, 0.9 ), emissiveIntensity: 0 } );
			const voyant = mesh( new THREE.SphereGeometry( 0.013, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2 ).rotateX( Math.PI / 2 ), lm, { cast: false } );
			plan.add( voyant );
			const repere = new THREE.Object3D(); plan.add( repere );
			return { voyant: lm, voyantMesh: voyant, plaque: repere, allume: false };

		} );
		const fusion = ( matiere, opts ) => ( { m: mesh( new THREE.BufferGeometry(), matiere.m, opts ), prep: matiere.prep } );
		this.posesFiches = {
			atlas, texAtlas, LW, LH,
			laiton: fusion( G.laiton ), fleches: fusion( G.ferNoir, { cast: false } ),
			plaques: fusion( { m: new THREE.MeshStandardMaterial( { map: texAtlas, roughness: 0.9 } ) }, { cast: false } ),
		};
		this.poserFiches( fiches );
		plan.add( this.posesFiches.laiton.m, this.posesFiches.fleches.m, this.posesFiches.plaques.m );

	}

	poserFiches( fiches ) {

		const F = this.posesFiches, { LW, LH } = F, k = F.atlas.getContext( '2d' );
		const laiton = [], fleches = [], plaques = [];
		fiches.forEach( ( f, i ) => {

			const a = f.place * Math.PI / 180, b = f.fleche * Math.PI / 180;
			const px = Math.sin( a ) * FICHE.r, py = Math.cos( a ) * FICHE.r;
			laiton.push( { g: new THREE.CylinderGeometry( 0.034, 0.037, 0.012, 28 ).rotateX( Math.PI / 2 ), m: mat( px, py, 0.006 ) } );
			const dx = Math.sin( b ), dy = Math.cos( b ), L = FICHE.fleche;
			fleches.push( { g: new THREE.BoxGeometry( 0.006, L - 0.02, 0.003 ), m: mat( px + dx * ( L - 0.02 ) / 2, py + dy * ( L - 0.02 ) / 2, 0.0135, 0, 0, - b ) } );
			fleches.push( { g: new THREE.ConeGeometry( 0.011, 0.024, 3 ).scale( 1, 1, 0.3 ), m: mat( px + dx * ( L - 0.012 ), py + dy * ( L - 0.012 ), 0.0135, 0, 0, - b ) } );
			const o = this.fiches[ i ];
			o.voyantMesh.position.set( px, py, 0.012 );
			const col = i % 2, row = Math.floor( i / 2 ), ox = col * LW, oy = row * LH;
			k.fillStyle = '#efe9d8'; k.fillRect( ox, oy, LW, LH ); k.strokeStyle = '#2a2724'; k.lineWidth = 6; k.strokeRect( ox + 3, oy + 3, LW - 6, LH - 6 );
			k.fillStyle = '#141414'; k.textAlign = 'center'; k.textBaseline = 'alphabetic'; fit( k, f.indicatif, ox + LW / 2, oy + 118, 360, 132, 800, COND, 60 );
			const qx = Math.sin( a ) * FICHE.plaque, qy = Math.cos( a ) * FICHE.plaque;
			const pg = new THREE.PlaneGeometry( 0.135, 0.05 ), uv = pg.attributes.uv;
			for ( let v = 0; v < uv.count; v ++ ) uv.setXY( v, ( col + uv.getX( v ) ) / 2, 1 - ( row + 1 - uv.getY( v ) ) / 6 );
			plaques.push( { g: pg, m: mat( qx, qy, 0.005 ) } );
			laiton.push( { g: new THREE.BoxGeometry( 0.143, 0.058, 0.0025 ), m: mat( qx, qy, 0.00225 ) } );
			o.plaque.position.set( qx, qy, 0.005 ); o.plaque.name = `fiche ${ f.indicatif }`;
			Object.assign( o, f, { allume: false } );

		} );
		for ( const [ cle, liste ] of [ [ 'laiton', laiton ], [ 'fleches', fleches ], [ 'plaques', plaques ] ] ) {

			const { m, prep } = F[ cle ], avant = m.geometry, geo = merge( liste );
			m.geometry = prep ? prep( geo ) : geo;
			avant.dispose();

		}
		F.texAtlas.needsUpdate = true;

	}

	construirePanneau( plan ) {

		const G = this.G, u0 = PANNEAU.u, inter = this.inter, zt = 0.012, zp = zt + 0.0045;
		const fondP = this.kit( boxUV( PANNEAU.l, PANNEAU.h, zt ), G.tole ); fondP.position.set( u0, 0, zt / 2 ); plan.add( fondP );
		const lunettes = [];
		const lunette = ( cx, cy, w, h, e = 0.014, d = 0.009 ) => {

			for ( const [ x0, y0, x1, y1 ] of [ [ - w / 2 - e, h / 2, w / 2 + e, h / 2 + e ], [ - w / 2 - e, - h / 2 - e, w / 2 + e, - h / 2 ], [ - w / 2 - e, - h / 2, - w / 2, h / 2 ], [ w / 2, - h / 2, w / 2 + e, h / 2 ] ] )
				lunettes.push( { g: new THREE.BoxGeometry( x1 - x0, y1 - y0, d ), m: mat( cx + ( x0 + x1 ) / 2, cy + ( y0 + y1 ) / 2, zt + d / 2 ) } );

		};
		this.toileCompteur = ecran( 1024, 220, ( x, W, H ) => {

			x.fillStyle = '#0b0b0b'; x.fillRect( 0, 0, W, H );
			const v = this.w0 + this.affiche, ent = Math.floor( v ), frac = v - ent;
			const ch = String( ent ).padStart( 8, '0' ), suiv = String( ent + 1 ).padStart( 8, '0' );
			const lw = 110, gap = [ 0, 0, 22, 0, 0, 22, 0, 0 ];
			let xx = ( W - ( 8 * lw + 44 ) ) / 2;
			x.textAlign = 'center'; x.textBaseline = 'middle';
			for ( let i = 0; i < 8; i ++ ) {

				xx += gap[ i ];
				x.fillStyle = i >= 6 ? '#e8e2d0' : '#d6d0bf'; x.fillRect( xx + 6, 16, lw - 12, H - 32 );
				x.save(); x.beginPath(); x.rect( xx + 6, 16, lw - 12, H - 32 ); x.clip();
				x.fillStyle = '#101010'; x.font = `800 150px ${ MONO }`;
				const roule = ch[ i ] !== suiv[ i ] ? frac : 0;
				x.fillText( ch[ i ], xx + lw / 2, H / 2 + 6 - roule * ( H - 32 ) );
				if ( roule ) x.fillText( suiv[ i ], xx + lw / 2, H / 2 + 6 + ( 1 - roule ) * ( H - 32 ) );
				x.restore();
				xx += lw;

			}

		} );
		const compteur = new THREE.Mesh( new THREE.PlaneGeometry( 0.5, 0.107 ), new THREE.MeshStandardMaterial( { map: this.toileCompteur.tex, roughness: 0.7 } ) );
		compteur.position.set( u0, 0.3, zp ); plan.add( compteur );
		this.compteur = compteur;
		lunette( u0, 0.3, 0.5, 0.107 );
		const cv = document.createElement( 'canvas' ); cv.width = 512; cv.height = 320;
		const k = cv.getContext( '2d' );
		k.fillStyle = '#e4dece'; k.fillRect( 0, 0, 512, 320 ); k.strokeStyle = '#1e1c1a'; k.lineWidth = 6; k.strokeRect( 3, 3, 506, 314 );
		k.lineWidth = 4;
		for ( let i = 0; i <= 12; i ++ ) {

			const t = ( - 60 + i * 10 ) * Math.PI / 180, r0 = i % 6 === 0 ? 170 : 190;
			k.beginPath(); k.moveTo( 256 + Math.sin( t ) * r0, 290 - Math.cos( t ) * r0 ); k.lineTo( 256 + Math.sin( t ) * 220, 290 - Math.cos( t ) * 220 ); k.stroke();

		}
		k.fillStyle = '#1e1c1a'; k.textAlign = 'center'; k.textBaseline = 'alphabetic'; fit( k, 'ACCUSÉS', 256, 200, 300, 60, 800, COND, 30 );
		const cadranA = new THREE.Mesh( new THREE.PlaneGeometry( 0.34, 0.2125 ), new THREE.MeshStandardMaterial( { map: canvasTexture( cv ), roughness: 0.6 } ) );
		cadranA.position.set( u0, 0.04, zp ); plan.add( cadranA );
		lunette( u0, 0.04, 0.34, 0.2125 );
		const pivot = 0.04 - 0.2125 / 2 + 0.2125 * 30 / 320;
		this.aiguille = new THREE.Group(); this.aiguille.position.set( u0, pivot, zp + 0.004 ); plan.add( this.aiguille );
		const ai = this.kit( new THREE.BoxGeometry( 0.004, 0.14, 0.002 ), G.suie, { cast: false } ); ai.position.y = 0.07; this.aiguille.add( ai );
		lunettes.push( { g: new THREE.CylinderGeometry( 0.008, 0.009, 0.006, 16 ).rotateX( Math.PI / 2 ), m: mat( u0, pivot, zp + 0.006 ) } );
		this.angleAiguille = - Math.PI / 3; this.vitAiguille = 0;
		this.aiguille.rotation.z = Math.PI / 3;
		const y0 = - 0.27, xc = u0 - 0.12;
		const cc = document.createElement( 'canvas' ); cc.width = cc.height = 256;
		const q = cc.getContext( '2d' );
		q.fillStyle = '#e4dece'; q.beginPath(); q.arc( 128, 128, 126, 0, Math.PI * 2 ); q.fill();
		q.strokeStyle = '#1e1c1a';
		for ( let i = 0; i < 50; i ++ ) { const t = i / 50 * Math.PI * 2, r0 = i % 5 === 0 ? 92 : 104; q.lineWidth = i % 5 === 0 ? 4 : 2; q.beginPath(); q.moveTo( 128 + Math.sin( t ) * r0, 128 - Math.cos( t ) * r0 ); q.lineTo( 128 + Math.sin( t ) * 120, 128 - Math.cos( t ) * 120 ); q.stroke(); }
		const couronne = new THREE.Mesh( new THREE.CircleGeometry( 0.11, 48 ), new THREE.MeshStandardMaterial( { map: canvasTexture( cc ), roughness: 0.6, transparent: true, alphaTest: 0.5 } ) );
		couronne.position.set( xc, y0, zp ); plan.add( couronne );
		lunettes.push( { g: new THREE.TorusGeometry( 0.112, 0.005, 6, 48 ), m: mat( xc, y0, zt + 0.003 ) } );
		const gr = new THREE.Group(); gr.name = 'cadran'; gr.position.set( xc, y0, zt ); plan.add( gr );
		const corps = new THREE.Group(); gr.add( corps );
		const r = 0.07;
		const molette = new THREE.CylinderGeometry( r, r * 1.06, 0.045, 40 ).rotateX( Math.PI / 2 ).translate( 0, 0, 0.0285 );
		corps.add( this.kit( molette, G.bakelite ) );
		corps.add( this.kit( new THREE.CylinderGeometry( r * 1.13, r * 1.16, 0.008, 40 ).rotateX( Math.PI / 2 ).translate( 0, 0, 0.004 ), G.laiton ) );
		corps.add( this.kit( new THREE.CylinderGeometry( 0.022, 0.024, 0.004, 24 ).rotateX( Math.PI / 2 ).translate( 0, 0, 0.0525 ), G.laiton, { cast: false } ) );
		const trait = this.kit( new THREE.BoxGeometry( 0.006, r * 0.62, 0.003 ), G.creme, { cast: false } ); trait.position.set( 0, r * 0.6, 0.0515 ); corps.add( trait );
		this.bouton = { gr, corps };
		inter.add( {
			id: 'cadran', name: 'Cadran', root: gr, parts: [ corps ], anchor: V( 0, 0, 0.03 ),
			led: { parent: gr, position: V( 0.095, 0.075, 0.004 ), radius: 0.006 },
			state: () => this.etatCadran(),
			onE: () => this.prendreCadran(),
		} );
		const xe = u0 + 0.17;
		const essai = new THREE.Group(); essai.name = 'bouton essai'; essai.position.set( xe, y0, zt ); plan.add( essai );
		const champi = this.kit( new THREE.CylinderGeometry( 0.038, 0.042, 0.03, 28 ).rotateX( Math.PI / 2 ).translate( 0, 0, 0.022 ), G.suie ); essai.add( champi );
		lunettes.push( { g: new THREE.CylinderGeometry( 0.05, 0.052, 0.01, 28 ).rotateX( Math.PI / 2 ), m: mat( xe, y0, zt + 0.005 ) } );
		this.essaiCorps = champi;
		const pl = document.createElement( 'canvas' ); pl.width = 240; pl.height = 80;
		const w = pl.getContext( '2d' ); w.fillStyle = '#d4ccb6'; w.fillRect( 0, 0, 240, 80 ); w.fillStyle = '#141414'; w.textAlign = 'center'; w.textBaseline = 'alphabetic'; fit( w, 'ESSAI', 120, 62, 220, 60, 800, COND );
		const plaque = new THREE.Mesh( new THREE.PlaneGeometry( 0.15, 0.05 ), new THREE.MeshStandardMaterial( { map: canvasTexture( pl ), roughness: 0.75 } ) );
		plaque.position.set( xe, y0 - 0.086, zp ); plan.add( plaque );
		lunette( xe, y0 - 0.086, 0.15, 0.05, 0.006, 0.006 );
		this.plaqueEssai = plaque;
		this.temoin = new THREE.MeshStandardMaterial( { color: 0x1a1a1a, roughness: 0.2, emissive: new THREE.Color( 0, 0, 0 ), emissiveIntensity: 3 } );
		const tm = mesh( new THREE.SphereGeometry( 0.012, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2 ).rotateX( Math.PI / 2 ), this.temoin, { cast: false } );
		tm.position.set( xe, y0 + 0.068, zt + 0.006 ); plan.add( tm );
		lunettes.push( { g: new THREE.TorusGeometry( 0.0145, 0.0035, 8, 24 ), m: mat( xe, y0 + 0.068, zt + 0.006 ) } );
		this.temoinT = 0;
		plan.add( this.kit( merge( lunettes ), G.laiton ) );
		inter.add( {
			id: 'essai', name: 'Bouton ESSAI', root: essai, parts: [ champi ], anchor: V( 0, 0, 0.03 ),
			led: { parent: essai, position: V( - 0.065, 0.045, 0.004 ), radius: 0.006 },
			state: () => ( this.occupe || this.finLancee ? { enabled: false } : { enabled: true, actions: [ [ 'E', 'émettre un essai' ] ] } ),
			onE: () => this.essayer(),
		} );

	}

	get frequence() { return this.w0 + this.decalage; }
	posCadran() { return this.bouton.gr.getWorldPosition( V() ); }

	etatCadran() {

		if ( this.finLancee ) return { enabled: false };
		if ( this.tenu ) return { hidden: true, enabled: false };
		return { enabled: true, actions: [ [ 'E', 'prendre en main' ] ] };

	}

	prendreCadran() { if ( this.finLancee ) return; this.tenu = true; this.sound.cran( this.posCadran() ); }
	lacherCadran() { if ( ! this.tenu ) return; this.tenu = false; this.sound.cran( this.posCadran() ); }

	tourner( pas ) {

		const v = Math.max( 0, Math.min( this.n - 1, this.decalage + pas ) );
		if ( v === this.decalage ) { this.sound.clunk( this.posCadran() ); return; }
		this.decalage = v;
		this.apresReglage();

	}

	chiffre( d ) {

		const v = ( this.decalage % 10 ) * 10 + d;
		this.decalage = Math.max( 0, Math.min( this.n - 1, v ) );
		this.apresReglage();

	}

	apresReglage() {

		const t = performance.now();
		if ( ! this.dernierCran || t - this.dernierCran > 35 ) { this.sound.cran( this.posCadran() ); this.dernierCran = t; }
		this.majVoyants();

	}

	majVoyants() {

		const m = this.params.voyants[ this.decalage ];
		this.fiches.forEach( ( f, i ) => { const on = !! ( m & ( 1 << i ) ); f.allume = on; f.voyant.emissiveIntensity = on ? 2.6 : 0; f.voyant.color.setHex( on ? 0xf4f1ea : 0x202020 ); } );
		this.accuses = bits( m );

	}

	molettePartout( e ) {

		if ( ! this.tenu ) return;
		if ( Math.abs( e.deltaY ) >= 50 ) { this.tourner( e.deltaY < 0 ? 1 : - 1 ); return; }
		this.molette += e.deltaY;
		while ( Math.abs( this.molette ) >= 30 ) { this.tourner( this.molette < 0 ? 1 : - 1 ); this.molette -= Math.sign( this.molette ) * 30; }

	}

	pressE() {

		if ( ! this.tenu ) return false;
		this.lacherCadran();
		return true;

	}

	enMain() {

		if ( ! this.tenu ) return null;
		return { inRange: true, enabled: true, item: { name: 'Cadran' }, st: { actions: [ [ '0-9', 'régler' ], [ 'molette', 'tourner' ], [ 'E', 'reposer' ] ] } };

	}

	async essayer() {

		if ( this.occupe || this.finLancee ) return;
		this.occupe = true; this.enfonce = 0.18;
		const f = this.frequence, pos = this.plaqueEssai.getWorldPosition( V() );
		this.sound.blip( pos );
		try {

			const r = await api.geste( 'essai', { frequence: f } );
			if ( ! r || typeof r.accepte !== 'boolean' ) throw new Error( 'Réponse inattendue du banc.' );
			this.dernierEssai = { frequence: f, accepte: r.accepte };
			this.temoinT = 2.5;
			if ( r.accepte ) {

				this.temoin.emissive.setRGB( 0.2, 1, 0.45 );
				this.inter.flash( 'essai', 'ok', 2 ); this.sound.granted( pos );
				this.feedback( 'Essai accepté.', 'ok' );

			} else {

				this.temoin.emissive.setRGB( 1, 0.08, 0.04 );
				this.inter.flash( 'essai', 'refus', 2 ); this.sound.denied( pos );
				this.feedback( 'Essai refusé.', 'bad' );

			}

		} catch ( err ) { this.feedback( 'Erreur : ' + err.message, 'bad' ); } finally { this.occupe = false; }

	}

	construireEmetteur( g ) {

		const G = this.G, e = this.etat, inter = this.inter;
		const t = this.emetteur = new THREE.Group(); t.name = 'émetteur'; t.position.set( EMETTEUR.x, Y, EMETTEUR.z ); t.rotation.y = - Math.PI / 2; g.add( t );
		const arrondi = ( w, h, d, x, y, z, m = G.equipement, parent = t ) => { const o = this.kit( scaleUVByNormal( new RoundedBoxGeometry( w, h, d, 2, 0.018 ), w, h, d ), m ); o.position.set( x, y, z ); parent.add( o ); return o; };
		arrondi( 1.0, 0.95, 0.45, 0, 0.475, 0.225 );
		arrondi( 0.9, 0.81, 0.17, 0, 1.355, 0.085 );
		this.cols.push( box( EMETTEUR.x - 0.5, Y, EMETTEUR.z - 0.52, EMETTEUR.x, Y + 1.96, EMETTEUR.z + 0.52 ) );
		const pupitre = new THREE.Group(); pupitre.position.set( 0, 0.97, 0.31 ); pupitre.rotation.x = 0.3; t.add( pupitre );
		arrondi( 1.0, 0.03, 0.3, 0, 0, 0, G.equipement, pupitre );
		this.ecranEmetteur = ecran( 768, 506, ( c, W, H ) => {

			fond( c, W, H );
			const A = COULEURS.ambre, D = COULEURS.sombre, Gv = COULEURS.vert;
			const big = ( text, y, col, size, font = MONO, weight = 800 ) => { c.fillStyle = col; fit( c, text, W / 2, y, W - 50, size, weight, font, 26 ); };
			if ( e.fin ) {

				if ( e.fin.etape === 'emission' ) {

					big( 'ÉMISSION', 130, A, 84, COND );
					big( groupe3( e.fin.frequence ), 240, A, 70 );
					c.strokeStyle = A; c.lineWidth = 4; c.strokeRect( 84, 330, W - 168, 46 );
					c.fillStyle = A; c.fillRect( 92, 338, ( W - 184 ) * e.fin.u, 30 );

				} else {

					big( 'ACCUSÉ DE RÉCEPTION', 140, Gv, 62, COND );
					big( e.fin.accuse, 270, Gv, 96 );
					big( groupe3( e.fin.frequence ), 380, Gv, 54 );

				}

			} else if ( e.terminal ) ecranMessage( c, W, H, e.terminal, 76 );
			else if ( e.confirmation ) {

				big( groupe3( e.confirmation.texte ), 130, A, 84 );
				c.strokeStyle = A; c.lineWidth = 5; c.strokeRect( 36, 250, W - 72, 150 );
				big( 'ÉMETTRE ?', 325, A, 80 );

			} else {

				big( 'ÉMETTEUR DE SECOURS', 60, A, 50, COND );
				c.fillStyle = A; fit( c, 'FRÉQUENCE', W / 2, 190, 400, 36, 800, COND, 22 );
				c.strokeStyle = A; c.lineWidth = 6; c.strokeRect( 84, 226, W - 168, 150 );
				c.fillStyle = e.champ ? A : D; fit( c, ( e.champ ? groupe3( e.champ ) : '' ) + ( e.curseur ? '_' : ' ' ), W / 2, 305, W - 200, 92, 800, MONO );

			}
			scan( c, W, H );

		} );
		const vitre = this.vitreEmetteur = new THREE.Mesh( new THREE.PlaneGeometry( 0.76, 0.5 ), materiauEcran( this.ecranEmetteur.tex ) );
		vitre.position.set( 0, 1.42, 0.172 ); vitre.userData.noHighlight = true; t.add( vitre );
		const cadre = new THREE.Group(); t.add( cadre );
		for ( const [ x0, y0, x1, y1 ] of [ [ - 0.42, 1.14, 0.42, 1.17 ], [ - 0.42, 1.67, 0.42, 1.70 ], [ - 0.42, 1.14, - 0.39, 1.70 ], [ 0.39, 1.14, 0.42, 1.70 ] ] ) {

			const o = this.kit( new THREE.BoxGeometry( x1 - x0, y1 - y0, 0.03 ), G.laiton ); o.position.set( ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, 0.175 ); cadre.add( o );

		}
		this.plaquesEmetteur = [];
		const boutons = [ 'EXEMPLE', 'REGISTRE' ].map( ( mot, i ) => {

			const x = i === 0 ? - 0.22 : 0.22;
			const gb = new THREE.Group(); gb.position.set( x, 0.015, 0.0 ); pupitre.add( gb );
			gb.add( this.kit( new THREE.CylinderGeometry( 0.045, 0.05, 0.04, 24 ).translate( 0, 0.02, 0 ), G.suie ) );
			gb.add( this.kit( new THREE.CylinderGeometry( 0.058, 0.058, 0.012, 24 ).translate( 0, 0.006, 0 ), G.laiton ) );
			const cv = document.createElement( 'canvas' ); cv.width = 256; cv.height = 64;
			const k = cv.getContext( '2d' ); k.fillStyle = '#c9c2ae'; k.fillRect( 0, 0, 256, 64 ); k.fillStyle = '#141414'; k.textAlign = 'center'; k.textBaseline = 'alphabetic'; fit( k, mot, 128, 49, 240, 46, 800, COND );
			const plaque = new THREE.Mesh( new THREE.PlaneGeometry( 0.2, 0.05 ), new THREE.MeshStandardMaterial( { map: canvasTexture( cv ), roughness: 0.55, metalness: 0.3 } ) );
			plaque.position.set( x, 1.07, 0.176 ); t.add( plaque );
			this.plaquesEmetteur.push( plaque );
			return gb;

		} );
		[ 'exemple', 'registre' ].forEach( ( nom, i ) => inter.add( {
			id: `emetteur_${ nom }`, name: `Bouton ${ nom.toUpperCase() }`, root: boutons[ i ], parts: [ boutons[ i ] ], anchor: V( 0, 0.03, 0 ),
			led: { parent: t, position: V( i ? 0.22 : - 0.22, 1.115, 0.18 ), radius: 0.006 },
			state: () => ( { enabled: true, actions: [ [ 'E', nom === 'exemple' ? 'copier l\'exemple' : 'copier le registre' ] ] } ),
			onE: () => this.copier( nom ),
		} ) );
		inter.add( {
			id: 'emetteur_saisie', name: 'Émetteur', root: t, parts: [ cadre ], anchor: V( 0, 1.42, 0.17 ), screen: true,
			led: { parent: t, position: V( 0.36, 1.73, 0.18 ), radius: 0.007 },
			state: () => this.etatEmetteur(),
			onE: () => this.cliquer(), onPaste: ( txt ) => this.coller( txt ),
		} );

		const yb = 1.76, cage = [], fer = [], laitonC = [];
		cage.push( { g: new THREE.BoxGeometry( 0.6, 0.012, 0.15 ), m: mat( 0, yb + 0.006, 0.085 ) } );
		cage.push( { g: new THREE.BoxGeometry( 0.6, 0.012, 0.15 ), m: mat( 0, yb + 0.194, 0.085 ) } );
		cage.push( { g: new THREE.BoxGeometry( 0.6, 0.2, 0.012 ), m: mat( 0, yb + 0.1, 0.016 ) } );
		for ( const x of [ - 0.294, 0.294 ] ) cage.push( { g: new THREE.BoxGeometry( 0.012, 0.2, 0.15 ), m: mat( x, yb + 0.1, 0.085 ) } );
		cage.push( { g: new THREE.BoxGeometry( 0.5, 0.025, 0.07 ), m: mat( 0, yb + 0.024, 0.08 ) } );
		t.add( this.kit( merge( cage ), G.fonte ) );
		this.verreTubes = new THREE.MeshStandardMaterial( { color: 0xd8dcd6, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false,
			emissive: new THREE.Color( 1.0, 0.36, 0.07 ), emissiveIntensity: 0 } );
		this.lueurTubes = new THREE.MeshStandardMaterial( { color: 0x1c140c, roughness: 0.5, metalness: 0.4, emissive: new THREE.Color( 1.0, 0.33, 0.05 ), emissiveIntensity: 0 } );
		const verres = [], lueurs = [], plaques = [];
		for ( const x of [ - 0.16, 0, 0.16 ] ) {

			verres.push( { g: new THREE.CylinderGeometry( 0.03, 0.03, 0.1, 18, 1, true ), m: mat( x, yb + 0.096, 0.08 ) } );
			verres.push( { g: new THREE.SphereGeometry( 0.03, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2 ), m: mat( x, yb + 0.146, 0.08 ) } );
			lueurs.push( { g: new THREE.CylinderGeometry( 0.011, 0.011, 0.05, 10 ), m: mat( x, yb + 0.1, 0.08 ) } );
			for ( const dz of [ - 0.017, 0.017 ] ) plaques.push( { g: new THREE.BoxGeometry( 0.03, 0.07, 0.003 ), m: mat( x, yb + 0.1, 0.08 + dz ) } );
			laitonC.push( { g: new THREE.CylinderGeometry( 0.033, 0.033, 0.02, 18 ), m: mat( x, yb + 0.046, 0.08 ) } );

		}
		for ( let k = 0; k < 9; k ++ ) fer.push( { g: new THREE.CylinderGeometry( 0.003, 0.003, 0.176, 6 ), m: mat( - 0.28 + k * 0.07, yb + 0.1, 0.155 ) } );
		for ( const [ x0, y0, x1, y1 ] of [ [ - 0.3, yb + 0.188, 0.3, yb + 0.2 ], [ - 0.3, yb, 0.3, yb + 0.012 ] ] )
			laitonC.push( { g: new THREE.BoxGeometry( x1 - x0, y1 - y0, 0.012 ), m: mat( ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, 0.16 ) } );
		t.add( this.kit( merge( plaques ), G.acier, { cast: false } ), mesh( merge( lueurs ), this.lueurTubes, { cast: false } ) );
		const verre = mesh( merge( verres ), this.verreTubes, { cast: false } ); verre.renderOrder = 1; t.add( verre );
		t.add( this.kit( merge( fer ), G.ferNoir, { cast: false } ), this.kit( merge( laitonC ), G.laiton ) );
		this.voyantEmission = new THREE.MeshStandardMaterial( { color: 0x3a0806, roughness: 0.2, emissive: new THREE.Color( 1.0, 0.07, 0.03 ), emissiveIntensity: 0 } );
		const ve = mesh( new THREE.SphereGeometry( 0.014, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2 ).rotateX( Math.PI / 2 ), this.voyantEmission, { cast: false } );
		ve.position.set( - 0.36, 1.735, 0.172 ); t.add( ve );
		const bague = this.kit( new THREE.TorusGeometry( 0.016, 0.004, 8, 24 ), G.laiton ); bague.position.set( - 0.36, 1.735, 0.172 ); t.add( bague );
		const so = this.sonnerie = new THREE.Group(); so.position.set( 0.66, 1.9, 0 ); t.add( so );
		so.add( this.kit( boxUV( 0.14, 0.24, 0.022 ), G.cheneSombre ).translateZ( 0.011 ) );
		so.add( this.kit( new THREE.BoxGeometry( 0.07, 0.06, 0.045 ), G.fonte ).translateY( - 0.08 ).translateZ( 0.045 ) );
		const timbre = this.kit( new THREE.SphereGeometry( 0.06, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2 ).rotateX( Math.PI / 2 ), G.laiton );
		timbre.position.set( 0, 0.04, 0.032 ); so.add( timbre );
		so.add( this.kit( new THREE.CylinderGeometry( 0.006, 0.006, 0.03, 8 ).rotateX( Math.PI / 2 ), G.laiton ).translateY( 0.04 ).translateZ( 0.016 ) );
		const marteau = this.marteau = new THREE.Group(); marteau.position.set( 0, - 0.06, 0.08 ); so.add( marteau );
		marteau.add( this.kit( new THREE.CylinderGeometry( 0.0025, 0.0025, 0.06, 6 ).translate( 0, 0.03, 0 ), G.ferNoir, { cast: false } ) );
		marteau.add( this.kit( new THREE.SphereGeometry( 0.011, 12, 8 ).translate( 0, 0.062, 0 ), G.fer, { cast: false } ) );
		this.posSonnerie = t.localToWorld( V( 0.66, 1.94, 0.05 ) );
		const xb = EMETTEUR.x - 0.22, zb = EMETTEUR.z + 0.86;
		const caisse = [];
		for ( const [ x0, x1, z0, z1 ] of [ [ - 0.2, 0.2, - 0.2, - 0.18 ], [ - 0.2, 0.2, 0.18, 0.2 ], [ - 0.2, - 0.18, - 0.18, 0.18 ], [ 0.18, 0.2, - 0.18, 0.18 ] ] )
			caisse.push( { g: boxUV( x1 - x0, 0.3, z1 - z0 ), m: mat( xb + ( x0 + x1 ) / 2, Y + 0.15, zb + ( z0 + z1 ) / 2 ) } );
		g.add( this.kit( merge( caisse ), G.chene ) );
		const bacs = [], bornes = [], barrettes = [];
		for ( const [ dx, dz ] of [ [ - 0.088, - 0.088 ], [ 0.088, - 0.088 ], [ - 0.088, 0.088 ], [ 0.088, 0.088 ] ] ) {

			bacs.push( { g: boxUV( 0.16, 0.32, 0.16 ), m: mat( xb + dx, Y + 0.16, zb + dz ) } );
			for ( const s of [ - 1, 1 ] ) bornes.push( { g: new THREE.CylinderGeometry( 0.011, 0.013, 0.03, 10 ), m: mat( xb + dx + s * 0.045, Y + 0.335, zb + dz ) } );

		}
		for ( const dz of [ - 0.088, 0.088 ] ) barrettes.push( { g: new THREE.BoxGeometry( 0.1, 0.006, 0.018 ), m: mat( xb, Y + 0.35, zb + dz ) } );
		barrettes.push( { g: new THREE.BoxGeometry( 0.018, 0.006, 0.19 ), m: mat( xb + 0.133, Y + 0.35, zb ) } );
		g.add( this.kit( merge( bacs ), G.ebonite ), this.kit( merge( bornes ), G.laiton, { cast: false } ), this.kit( merge( barrettes ), G.fer, { cast: false } ) );
		this.cols.push( box( xb - 0.21, Y, zb - 0.21, EMETTEUR.x, Y + 0.36, zb + 0.21 ) );
		cable( g, this.M, this.Mx, [ [ xb - 0.133, Y + 0.35, zb - 0.088 ], [ xb - 0.133, Y + 0.5, zb - 0.3 ], [ xb - 0.1, Y + 0.55, EMETTEUR.z + 0.505 ] ], 0.01 );
		const xa = EMETTEUR.x - 0.06, za = EMETTEUR.z - 0.25;
		cable( g, this.M, this.Mx, [ [ EMETTEUR.x - 0.08, Y + 1.955, za ], [ xa, Y + 2.06, za ], [ xa, Y + PIECE.h + 0.05, za ] ], 0.014 );
		const iso = [];
		for ( let y = 2.3; y < PIECE.h - 0.2; y += 0.35 ) iso.push( { g: new THREE.CylinderGeometry( 0.013, 0.016, 0.05, 10 ).rotateZ( Math.PI / 2 ), m: mat( EMETTEUR.x - 0.03, Y + y, za ) } );
		g.add( this.kit( merge( iso ), G.porcelaine, { cast: false } ) );

	}

	posEmetteur() { return this.emetteur.localToWorld( V( 0, 1.42, 0.2 ) ); }

	etatEmetteur() {

		const e = this.etat;
		if ( e.envoi ) return { enabled: false, led: 'busy' };
		if ( e.drapeaux.resolue ) return { enabled: false, led: 'ok' };
		if ( e.confirmation ) return { enabled: true, actions: [ [ 'Entrée', 'confirmer' ] ], led: 'confirm' };
		if ( e.champ ) return { enabled: true, actions: [ [ 'Entrée', 'valider' ], [ 'Retour', 'effacer' ] ] };
		return { enabled: true, actions: [ [ '0-9', 'taper' ], [ this.PASTE_KEY, 'coller' ] ] };

	}

	say( kind, title, sub = '', seconds = 4 ) { this.etat.terminal = { kind, title, sub }; this.terminalT = seconds; this.ecranEmetteur.redraw(); }

	async copier( nom ) {

		const pos = this.emetteur.localToWorld( V( 0, 1.0, 0.3 ) );
		try {

			await api.fichier( nom );
			this.inter.flash( `emetteur_${ nom }`, 'ok', 1.5 );
			this.sound.chirp( pos );
			this.feedback( nom === 'exemple' ? 'Exemple copié.' : 'Registre copié.', 'ok' );

		} catch ( err ) {

			this.inter.flash( `emetteur_${ nom }`, 'refus', 1.5 );
			this.sound.denied( pos );
			this.feedback( err.message, 'bad' );

		}

	}

	annulerConfirmation() { if ( this.etat.confirmation ) { this.etat.confirmation = null; this.ecranEmetteur.redraw(); } }

	key( ev ) {

		const cur = this.inter.current;
		const m = DIGIT.exec( ev.code );
		const entree = ev.code === 'Enter' || ev.code === 'NumpadEnter';
		if ( this.etat.confirmation && ! ( cur && cur.id === 'emetteur_saisie' && ( entree || lettre( ev ) === 'E' ) ) ) { this.annulerConfirmation(); return false; }
		const vise = cur && cur.inRange && cur.enabled;
		if ( m && this.tenu && ! this.finLancee ) { this.chiffre( + m[ 2 ] ); return true; }
		if ( ! vise || cur.id !== 'emetteur_saisie' ) return false;
		const e = this.etat, pos = this.posEmetteur();
		if ( m ) {

			if ( e.champ.length < 8 ) { e.champ += m[ 2 ]; e.terminal = null; this.sound.keyBeep( pos, 1250 ); this.ecranEmetteur.redraw(); }
			return true;

		}
		if ( ev.code === 'Backspace' ) {

			e.champ = e.champ.slice( 0, - 1 ); e.terminal = null; this.sound.keyBeep( pos, 900 ); this.ecranEmetteur.redraw();
			return true;

		}
		if ( entree ) { this.valider(); return true; }
		return false;

	}

	cliquer() { if ( this.etat.confirmation ) this.valider(); }

	coller( texte ) {

		const e = this.etat;
		if ( e.drapeaux.resolue || e.envoi ) return;
		const morceaux = String( texte ).trim().split( /\s+/ );
		e.terminal = null; e.confirmation = null;
		if ( morceaux.length === 1 && /^[0-9]{1,8}$/.test( morceaux[ 0 ] ) ) {

			e.champ = morceaux[ 0 ];
			this.sound.keyBeep( this.posEmetteur(), 1100 );
			this.ecranEmetteur.redraw();
			this.valider();
			return;

		}
		e.champ = '';
		this.ecranEmetteur.redraw();
		this.envoyer( String( texte ).slice( 0, 200 ), false );

	}

	valider() {

		const e = this.etat;
		if ( e.drapeaux.resolue || e.envoi ) return;
		if ( e.confirmation ) {

			if ( performance.now() - e.confirmation.depuis < 350 ) return;
			const texte = e.confirmation.texte;
			e.confirmation = null;
			this.envoyer( texte, true );
			return;

		}
		if ( e.champ ) this.envoyer( e.champ, false );

	}

	async envoyer( texte, confirmer ) {

		const e = this.etat, pos = this.posEmetteur();
		e.envoi = true;
		if ( confirmer ) this.say( 'busy', 'ÉMISSION…', '', 6 );
		let r;
		try { r = await api.reponse( texte, confirmer ); } catch ( err ) { r = { etat: 'erreur', message: err.message }; }
		e.envoi = false;
		if ( r.chrono ) this.applyState( { ...this.getState(), chrono: r.chrono } );
		switch ( r.etat ) {

			case 'confirmer':
				e.confirmation = { texte: r.texte, depuis: performance.now() };
				e.terminal = null; this.terminalT = 0;
				this.ecranEmetteur.redraw();
				this.sound.confirmTone( pos );
				this.feedback( 'Entrée : confirmer. Toute autre touche annule.', 'warn', 4000 );
				break;
			case 'format':
				this.say( 'format', '! FORMAT', 'INVALIDE', 6 );
				this.inter.flash( 'emetteur_saisie', 'format', 5 );
				this.sound.formatBeep( pos );
				this.feedback( r.message, 'warn', 5000 );
				break;
			case 'fichier':
				this.say( 'info', 'REGISTRE', 'NON COPIÉ', 4 );
				this.inter.flash( 'emetteur_saisie', 'format', 3 );
				this.sound.formatBeep( pos );
				this.feedback( 'Copiez d’abord le registre (bouton REGISTRE).', 'warn' );
				break;
			case 'attente':
				this.say( 'attente', 'ATTENDRE', `${ r.reste } S`, 4 );
				this.inter.flash( 'emetteur_saisie', 'attente', 4 );
				this.sound.waitBeep( pos );
				this.feedback( `Nouvel essai dans ${ r.reste } s.`, 'warn' );
				break;
			case 'faux': {

				const pm = Math.round( r.penalite / 60 );
				e.champ = '';
				this.say( 'refus', '✗ REFUSÉE', `+${ pm } MIN`, 5 );
				this.inter.flash( 'emetteur_saisie', 'refus', 5 );
				this.sound.denied( pos );
				this.feedback( `Fréquence refusée : +${ pm } min.`, 'bad' );
				break;

			}
			case 'juste':
			case 'deja':
				if ( r.fin && typeof r.fin.accuse === 'string' ) this.sequenceFin( r.fin, Number( texte ) || this.frequence );
				break;
			default:
				this.say( 'refus', 'ERREUR', 'RÉSEAU', 4 );
				this.feedback( 'Erreur : ' + ( r.message || r.etat ), 'bad' );

		}

	}

	construireTrappe( g ) {

		const G = this.G, T = TRAPPE, H = PIECE.h, X1 = PIECE.x1, Mx = this.Mx, Lt = LANTERNE;
		const bas = X1 - 0.95, haut = X1 - 0.14, ang = Math.atan2( haut - bas, H ), L = Math.hypot( haut - bas, H );
		const bois = [];
		for ( const z of [ 1.185, 1.815 ] ) bois.push( { g: boxUV( 0.05, L, 0.05 ), m: mat( ( bas + haut ) / 2, Y + H / 2, z, 0, 0, - ang ) } );
		for ( let k = 1; k < 12; k ++ ) { const u = k / 12; bois.push( { g: boxUV( 0.17, 0.035, 0.6 ), m: mat( bas + ( haut - bas ) * u + 0.01, Y + H * u, 1.5 ) } ); }
		g.add( this.kit( merge( bois ), G.chene ) );
		const rampes = [];
		for ( const z of [ 1.14, 1.86 ] ) {

			const P0 = ( u, dy = 0 ) => [ bas + ( haut - bas ) * u, Y + H * u + dy, z ];
			rampes.push( { g: pipeGeometry( [ P0( 0.07, 0.8 ), P0( 0.66, 0.8 ) ], 0.014 ).g } );
			for ( const u of [ 0.09, 0.62 ] ) { const [ x, y ] = P0( u ); rampes.push( { g: new THREE.CylinderGeometry( 0.011, 0.011, 0.8, 8 ), m: mat( x, y + 0.4, z ) } ); }

		}
		g.add( this.kit( merge( rampes ), G.ferNoir ) );
		this.cols.push( box( X1 - 1.0, Y, 1.1, X1, Y + H, 1.9 ) );
		const habillage = [ { g: boxUV( 0.05, 0.16, T.z1 - T.z0 + 0.1 ), m: mat( T.x0 - 0.025, Y + H - 0.04, ( T.z0 + T.z1 ) / 2 ) } ];
		for ( const z of [ T.z0 - 0.025, T.z1 + 0.025 ] ) habillage.push( { g: boxUV( T.x1 - T.x0, 0.16, 0.05 ), m: mat( ( T.x0 + T.x1 ) / 2, Y + H - 0.04, z ) } );
		g.add( this.kit( merge( habillage ), G.cheneSombre ) );
		const y0 = Y + H + 0.035, hp = Lt.y0 - 0.04 - y0, R = 0.055;
		const pan = ( x, z, n, longueur, germe ) => g.add( mesh( maconnerie( { longueur, hauteur: hp, origine: V( x, y0, z ), normale: n, germe } ), Mx.pierre, { cast: false } ) );
		pan( T.x0, T.z0, V( 0, 0, 1 ), T.x1 - T.x0, 81 );
		pan( T.x1, T.z1, V( 0, 0, - 1 ), T.x1 - T.x0, 82 );
		pan( T.x0, T.z1, V( 1, 0, 0 ), T.z1 - T.z0, 83 );
		pan( T.x1, T.z0, V( - 1, 0, 0 ), T.z1 - T.z0, 84 );
		const j = { collision: false, cast: false };
		this.volume( T.x0 - 0.3, y0, T.z0 - 0.3, T.x1 + 0.3, y0 + hp, T.z0 - R, Mx.joint, j );
		this.volume( T.x0 - 0.3, y0, T.z1 + R, T.x1 + 0.3, y0 + hp, T.z1 + 0.3, Mx.joint, j );
		this.volume( T.x0 - 0.3, y0, T.z0 - R, T.x0 - R, y0 + hp, T.z1 + R, Mx.joint, j );
		this.volume( T.x1 + R, y0, T.z0 - R, T.x1 + 0.3, y0 + hp, T.z1 + R, Mx.joint, j );
		const yf = Lt.y0, plancherL = [];
		for ( const [ x0, z0, x1, z1 ] of [ [ Lt.x0, Lt.z0, Lt.x1, T.z0 ], [ Lt.x0, T.z1, Lt.x1, Lt.z1 ], [ Lt.x0, T.z0, T.x0, T.z1 ], [ T.x1, T.z0, Lt.x1, T.z1 ] ] )
			plancherL.push( { g: boxUV( x1 - x0, 0.04, z1 - z0 ), m: mat( ( x0 + x1 ) / 2, yf - 0.02, ( z0 + z1 ) / 2 ) } );
		plancherL.push( { g: boxUV( Lt.x1 - Lt.x0, 0.06, Lt.z1 - Lt.z0 ), m: mat( ( Lt.x0 + Lt.x1 ) / 2, yf + Lt.h + 0.03, ( Lt.z0 + Lt.z1 ) / 2 ) } );
		g.add( this.kit( merge( plancherL ), G.fonte, { cast: false } ) );
		const sb = 0.9, soubassement = [], montants = [];
		for ( const [ x0, z0, x1, z1 ] of [ [ Lt.x0, Lt.z0, Lt.x1, Lt.z0 + 0.05 ], [ Lt.x0, Lt.z1 - 0.05, Lt.x1, Lt.z1 ], [ Lt.x0, Lt.z0, Lt.x0 + 0.05, Lt.z1 ], [ Lt.x1 - 0.05, Lt.z0, Lt.x1, Lt.z1 ] ] ) {

			soubassement.push( { g: boxUV( x1 - x0, sb, z1 - z0 ), m: mat( ( x0 + x1 ) / 2, yf + sb / 2, ( z0 + z1 ) / 2 ) } );
			montants.push( { g: new THREE.BoxGeometry( x1 - x0 + 0.02, 0.05, z1 - z0 + 0.02 ), m: mat( ( x0 + x1 ) / 2, yf + sb + 0.025, ( z0 + z1 ) / 2 ) } );

		}
		for ( let k = 0; k <= 5; k ++ ) for ( const [ x, z ] of [ [ Lt.x0 + 0.03 + k * ( Lt.x1 - Lt.x0 - 0.06 ) / 5, Lt.z0 + 0.03 ], [ Lt.x0 + 0.03 + k * ( Lt.x1 - Lt.x0 - 0.06 ) / 5, Lt.z1 - 0.03 ], [ Lt.x0 + 0.03, Lt.z0 + 0.03 + k * ( Lt.z1 - Lt.z0 - 0.06 ) / 5 ], [ Lt.x1 - 0.03, Lt.z0 + 0.03 + k * ( Lt.z1 - Lt.z0 - 0.06 ) / 5 ] ] )
			montants.push( { g: new THREE.BoxGeometry( 0.04, Lt.h - sb, 0.04 ), m: mat( x, yf + sb + ( Lt.h - sb ) / 2, z ) } );
		g.add( this.kit( merge( soubassement ), G.equipement, { cast: false } ), this.kit( merge( montants ), G.ferNoir, { cast: false } ) );
		const nuit = new THREE.MeshStandardMaterial( { color: 0x05080b, roughness: 0.05, metalness: 0, emissive: new THREE.Color( 0.018, 0.03, 0.055 ), emissiveIntensity: 1 } );
		const vitres = [];
		for ( const [ x, z, ry, l ] of [ [ ( Lt.x0 + Lt.x1 ) / 2, Lt.z0 + 0.03, 0, Lt.x1 - Lt.x0 ], [ ( Lt.x0 + Lt.x1 ) / 2, Lt.z1 - 0.03, Math.PI, Lt.x1 - Lt.x0 ], [ Lt.x0 + 0.03, ( Lt.z0 + Lt.z1 ) / 2, Math.PI / 2, Lt.z1 - Lt.z0 ], [ Lt.x1 - 0.03, ( Lt.z0 + Lt.z1 ) / 2, - Math.PI / 2, Lt.z1 - Lt.z0 ] ] )
			vitres.push( { g: new THREE.PlaneGeometry( l, Lt.h - sb ), m: mat( x, yf + sb + ( Lt.h - sb ) / 2, z, 0, ry, 0 ) } );
		g.add( mesh( merge( vitres ), nuit, { cast: false } ) );
		const O = OPTIQUE, opt = this.optique = new THREE.Group(); opt.name = 'optique de la lanterne'; opt.position.set( O.x, O.y, O.z ); g.add( opt );
		const fonte = [ { g: new THREE.CylinderGeometry( 0.26, 0.3, 0.08, 32 ), m: mat( 0, yf - O.y + 0.04, 0 ) },
			{ g: new THREE.CylinderGeometry( 0.1, 0.13, O.y - yf - 0.12, 20 ), m: mat( 0, ( yf - O.y ) / 2 + 0.02, 0 ) },
			{ g: new THREE.CylinderGeometry( O.r + 0.05, O.r + 0.02, 0.08, 36 ), m: mat( 0, - 0.04, 0 ) } ];
		opt.add( this.kit( merge( fonte ), G.fonte ) );
		this.verreOptique = new THREE.MeshStandardMaterial( { color: 0x5d5446, roughness: 0.08, metalness: 0.2, emissive: new THREE.Color( 1.0, 0.86, 0.62 ), emissiveIntensity: 0 } );
		opt.add( mesh( new THREE.CylinderGeometry( O.r, O.r, O.h, 36 ).translate( 0, O.h / 2, 0 ), this.verreOptique, { cast: false } ) );
		const cercles = [];
		for ( let k = 0; k <= 7; k ++ ) cercles.push( { g: new THREE.TorusGeometry( O.r + 0.006, 0.008, 6, 40 ).rotateX( Math.PI / 2 ), m: mat( 0, 0.02 + k * ( O.h - 0.04 ) / 7, 0 ) } );
		for ( let k = 0; k < 8; k ++ ) { const a = k * Math.PI / 4; cercles.push( { g: new THREE.BoxGeometry( 0.018, O.h, 0.018 ), m: mat( Math.cos( a ) * ( O.r + 0.008 ), O.h / 2, Math.sin( a ) * ( O.r + 0.008 ), 0, - a, 0 ) } ); }
		cercles.push( { g: new THREE.SphereGeometry( O.r + 0.02, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2 ).scale( 1, 0.45, 1 ), m: mat( 0, O.h, 0 ) } );
		opt.add( this.kit( merge( cercles ), G.laiton, { cast: false } ) );
		const pivot = this.trappe = new THREE.Group(); pivot.name = 'trappe de la lanterne';
		pivot.position.set( ( T.x0 + T.x1 ) / 2, Y + H + 0.02, T.z0 + 0.03 ); g.add( pivot );
		const lx = T.x1 - T.x0 - 0.012, lz = T.z1 - T.z0 - 0.04, planches = [];
		for ( let k = 0; k < 3; k ++ ) planches.push( { g: boxUV( lx / 3 - 0.004, 0.045, lz ), m: mat( - lx / 2 + ( k + 0.5 ) * lx / 3, 0, lz / 2 ) } );
		pivot.add( this.kit( merge( planches ), G.chene ) );
		const ferrures = [];
		for ( const x of [ - 0.3, 0.3 ] ) {

			ferrures.push( { g: new THREE.BoxGeometry( 0.05, 0.008, lz * 0.8 ), m: mat( x, - 0.0265, lz * 0.4 ) } );
			ferrures.push( { g: new THREE.CylinderGeometry( 0.016, 0.016, 0.11, 10 ).rotateZ( Math.PI / 2 ), m: mat( x, - 0.01, 0 ) } );

		}
		ferrures.push( { g: new THREE.TorusGeometry( 0.04, 0.007, 6, 18 ).rotateX( Math.PI / 2 ), m: mat( 0, - 0.04, lz - 0.1 ) } );
		pivot.add( this.kit( merge( ferrures ), G.ferNoir ) );
		this.posTrappe = V( ( T.x0 + T.x1 ) / 2, Y + H, ( T.z0 + T.z1 ) / 2 );

	}

	poserTrappe( u ) { this.ouvertureTrappe = u; this.trappe.rotation.x = - 1.52 * u; }

	poserLanterne( u ) { this.lanterneNiveau = u; if ( u === 0 ) { this.feu.intensity = 0; this.faisceau.intensity = 0; this.verreOptique.emissiveIntensity = 0; } }

	construireLumieres( g ) {

		g.add( new THREE.HemisphereLight( 0x7d8c98, 0x14120f, 0.22 ) );
		for ( const [ x, z, i ] of LANTERNES ) {

			lanterne( g, this.Mx, x, z, Y + PIECE.h - 0.95, Y + PIECE.h - 0.26 );
			cable( g, this.M, this.Mx, [ [ x, Y + PIECE.h - 0.28, z ], [ x, Y + PIECE.h - 0.28, PIECE.z0 + 0.2 ], [ x, Y + 2.3, PIECE.z0 + 0.08 ] ], 0.012 );
			const l = new THREE.PointLight( 0xffc68a, i, 10, 1.5 ); l.position.set( x, Y + PIECE.h - 0.76, z ); g.add( l );

		}
		const Lb = LAMPE_BANC, G = this.G;
		const lampe = new THREE.Group(); lampe.name = 'lampe du banc'; lampe.position.set( Lb.x, Lb.y, Lb.z ); g.add( lampe );
		lampe.add( this.kit( new THREE.CylinderGeometry( 0.05, 0.19, 0.15, 28, 1, true ).translate( 0, - 0.075, 0 ), G.pont ) );
		const dedans = mesh( new THREE.CylinderGeometry( 0.048, 0.187, 0.148, 28, 1, true ).translate( 0, - 0.075, 0 ), new THREE.MeshStandardMaterial( { color: 0xe9e4d6, roughness: 0.5, side: THREE.BackSide } ), { cast: false } );
		lampe.add( dedans );
		lampe.add( this.kit( new THREE.CylinderGeometry( 0.022, 0.03, 0.05, 16 ).translate( 0, 0.02, 0 ), G.laiton ) );
		lampe.add( mesh( new THREE.SphereGeometry( 0.035, 16, 10 ).translate( 0, - 0.06, 0 ), new THREE.MeshBasicMaterial( { color: new THREE.Color( 3.2, 2.7, 2.1 ) } ), { cast: false } ) );
		lampe.add( this.kit( new THREE.CylinderGeometry( 0.004, 0.004, Y + PIECE.h - Lb.y - 0.04, 6 ).translate( 0, ( Y + PIECE.h - Lb.y ) / 2 + 0.02, 0 ), G.suie, { cast: false } ) );
		const spot = new THREE.SpotLight( 0xfff1de, 3.2, 5, 0.95, 0.85, 1.0 );
		spot.position.set( Lb.x, Lb.y - 0.07, Lb.z ); spot.target.position.set( TABLE.x, Y + TABLE.y, TABLE.z + 0.35 );
		spot.castShadow = true; spot.shadow.mapSize.set( this.GFX.neon, this.GFX.neon ); spot.shadow.bias = - 0.0005; spot.shadow.normalBias = 0.01;
		g.add( spot, spot.target );
		const cab = new THREE.PointLight( 0xffc68a, 3, 4, 1.6 ); cab.position.set( ( CABINE.x0 + CABINE.x1 ) / 2, Y + CABINE.plafond - 0.2, ( CABINE.z0 + CABINE.z1 ) / 2 ); g.add( cab );
		const O = OPTIQUE, T = TRAPPE;
		this.feu = new THREE.PointLight( 0xfff0d6, 0, 1.3, 1 ); this.feu.position.set( O.x, O.y + O.h / 2, O.z ); g.add( this.feu );
		this.faisceau = new THREE.SpotLight( 0xfff0d6, 0, 7, 0.55, 0.7, 1.2 );
		this.faisceau.position.set( ( T.x0 + T.x1 ) / 2, Y + PIECE.h - 0.06, ( T.z0 + T.z1 ) / 2 );
		this.faisceau.target.position.set( T.x0 - 0.2, Y, ( T.z0 + T.z1 ) / 2 + 0.2 );
		g.add( this.faisceau, this.faisceau.target );

	}

	tween( duree, maj ) { return new Promise( ( resolve ) => { this.tweens.push( { t: 0, duree, maj, fin: resolve } ); } ); }
	attendre( s ) { return this.tween( s, () => {} ); }

	regarde( p ) {

		const dir = V(), vers = V();
		this.camera.getWorldDirection( dir );
		vers.copy( p ).sub( this.camera.getWorldPosition( V() ) ).normalize();
		return dir.angleTo( vers ) < 0.6;

	}

	async sequenceFin( fin, frequence ) {

		if ( this.finLancee ) return;
		this.finLancee = true; this.lacherCadran();
		const e = this.etat, pos = this.posEmetteur();
		e.drapeaux.resolue = true; e.champ = ''; e.terminal = null; e.confirmation = null;
		e.fin = { etape: 'emission', frequence, accuse: fin.accuse, u: 0 };
		this.sound.granted( pos );
		this.feedback( 'Message émis.', 'ok', 3000 );
		const traits = [ 1, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1, 0, 1, 0, 1 ];
		this.morse = traits.map( ( d, i ) => [ 0.35 + i * 0.17, d ? 0.15 : 0.06 ] );
		this.emissionT = 0; this.tubesCible = 1;
		if ( this.sound.ok && this.sound.ok() ) { const o = this.sound.at( pos, 0.6 ); for ( const [ t0, dur ] of this.morse ) this.sound.tone( o, { type: 'sine', f0: 820, t0, dur, a: 0.12 } ); }
		this.sound.note && this.sound.note( 'emission' );
		await this.tween( 2.8, ( u ) => { e.fin.u = u; this.ecranEmetteur.redraw(); } );
		this.morse = null;
		e.fin.etape = 'accuse'; this.ecranEmetteur.redraw();
		this.sound.note && this.sound.note( 'accuse' );
		this.sonner();
		this.inter.flash( 'emetteur_saisie', 'ok', 3 );
		this.feedback( `Accusé de réception : ${ fin.accuse }.`, 'ok', 4500 );
		await this.attendre( 2.4 );
		this.tubesCible = 0;
		this.sound.trappeOuverture( this.posTrappe, 1.8 );
		await this.tween( 1.8, ( u ) => this.poserTrappe( u * u ) );
		this.sound.trappeButee( this.posTrappe );
		this.poserTrappe( 1 );
		this.feedback( 'La trappe de la lanterne s’ouvre.', '', 3000 );
		await new Promise( ( fin_ ) => { const tw = { t: 0, duree: 8, maj: () => { if ( this.regarde( this.posTrappe ) ) tw.t = tw.duree; }, fin: fin_ }; this.tweens.push( tw ); } );
		this.sound.note && this.sound.note( 'lanterne' );
		if ( this.sound.ok && this.sound.ok() ) { const o = this.sound.at( this.posTrappe, 1.0 ); this.sound.burst( o, { f: 300, q: 0.7, dur: 1.4, a: 0.35 } ); this.sound.tone( o, { f0: 60, f1: 90, dur: 2.5, a: 0.15, attack: 0.4 } ); }
		this.eclatT0 = this.horloge + 1.6;
		await this.tween( 1.6, ( u ) => this.poserLanterne( lisse( u ) ) );
		await this.attendre( 4.5 );
		this.showEnd( {} );
		this.finAffichee = true;

	}

	sonner() {

		this.sonnerieT = 0;
		if ( this.sound.sonnerie ) this.sound.sonnerie( this.posSonnerie );

	}

	finImmediate( fin ) {

		this.finLancee = true;
		this.etat.drapeaux.resolue = true;
		this.etat.fin = { etape: 'accuse', frequence: '', accuse: fin.accuse, u: 1 };
		this.poserTrappe( 1 ); this.poserLanterne( 1 );
		this.ecranEmetteur.redraw();
		setTimeout( () => { this.showEnd( { instant: true } ); this.finAffichee = true; }, 0 );

	}

	update( dt, t ) {

		for ( const tw of this.tweens.slice() ) {

			tw.t += dt;
			const u = Math.min( 1, tw.t / tw.duree );
			tw.maj( u, tw.t );
			if ( u >= 1 ) { this.tweens.splice( this.tweens.indexOf( tw ), 1 ); tw.fin(); }

		}
		const avant = this.affiche;
		this.affiche += ( this.decalage - this.affiche ) * ( 1 - Math.exp( - dt / 0.06 ) );
		if ( Math.abs( this.decalage - this.affiche ) < 0.004 ) this.affiche = this.decalage;
		if ( this.affiche !== avant ) this.toileCompteur.redraw();
		this.bouton.corps.rotation.z = - this.affiche * Math.PI * 2 / 50;
		const cible = ( - 60 + this.accuses * 10 ) * Math.PI / 180;
		this.vitAiguille += ( 90 * ( cible - this.angleAiguille ) - 12 * this.vitAiguille ) * dt;
		this.angleAiguille += this.vitAiguille * dt;
		this.aiguille.rotation.z = - this.angleAiguille;
		if ( this.enfonce > 0 ) { this.enfonce = Math.max( 0, this.enfonce - dt ); this.essaiCorps.position.z = - 0.009 * Math.sin( Math.min( 1, this.enfonce / 0.18 ) * Math.PI ); }
		if ( this.temoinT > 0 ) { this.temoinT -= dt; if ( this.temoinT <= 0 ) this.temoin.emissive.setRGB( 0, 0, 0 ); }
		if ( this.tenu && Math.hypot( this.player.pos.x - POSTE.x, this.player.pos.z - POSTE.z ) > 1.6 ) { this.lacherCadran(); this.feedback( 'Cadran reposé.', '', 1500 ); }
		let impulsion = false;
		if ( this.morse ) { this.emissionT += dt; impulsion = this.morse.some( ( [ t0, d ] ) => this.emissionT >= t0 && this.emissionT < t0 + d ); }
		const tc = this.tubesCible || 0;
		this.tubes = ( this.tubes || 0 ) + ( tc - ( this.tubes || 0 ) ) * ( 1 - Math.exp( - dt / ( tc > ( this.tubes || 0 ) ? 0.25 : 0.6 ) ) );
		const vacille = this.tubes * ( impulsion ? 1.25 : 1 ) * ( 0.96 + 0.04 * Math.sin( t * 53 ) );
		this.lueurTubes.emissiveIntensity = 4 * vacille; this.verreTubes.emissiveIntensity = 0.45 * vacille;
		this.voyantEmission.emissiveIntensity = impulsion ? 6 : 0;
		if ( this.sonnerieT !== undefined ) {

			this.sonnerieT += dt;
			const s = this.sonnerieT, actif = s < 0.9 || ( s > 1.15 && s < 2.05 );
			this.marteau.rotation.x = actif ? 0.32 * Math.abs( Math.sin( s * Math.PI * 13 ) ) : 0;
			if ( s > 2.1 ) this.sonnerieT = undefined;

		}
		this.horloge = ( this.horloge || 0 ) + dt;
		const nuit = 7 * ( this.ouvertureTrappe || 0 ), u = this.lanterneNiveau;
		if ( u > 0 ) {

			const eclat = Math.pow( Math.max( 0, Math.cos( ( this.horloge - ( this.eclatT0 || 0 ) ) * Math.PI * 2 / 5 ) ), 6 );
			this.feu.intensity = u * ( 3 + 5 * eclat );
			this.faisceau.intensity = Math.max( nuit, u * ( 30 + 90 * eclat ) );
			this.faisceau.color.copy( COULEUR_NUIT ).lerp( COULEUR_FEU, Math.min( 1, u * 3 ) );
			this.verreOptique.emissiveIntensity = u * ( 1.6 + 4.5 * eclat );
			this.optique.rotation.y = this.horloge * Math.PI * 2 / 20;

		} else if ( nuit > 0 ) { this.faisceau.intensity = nuit; this.faisceau.color.copy( COULEUR_NUIT ); }
		this.clignote = ( this.clignote || 0 ) + dt;
		if ( this.clignote > 0.5 ) { this.clignote = 0; this.etat.curseur = ! this.etat.curseur; if ( ! this.etat.terminal && ! this.etat.confirmation && ! this.etat.fin ) this.ecranEmetteur.redraw(); }
		if ( this.terminalT > 0 ) { this.terminalT -= dt; if ( this.terminalT <= 0 ) { this.etat.terminal = null; this.ecranEmetteur.redraw(); } }
		if ( this.etat.confirmation && performance.now() - this.etat.confirmation.depuis > 12000 ) this.annulerConfirmation();

	}

	spawn( player, depuisSas ) {

		if ( depuisSas ) return;
		player.pos.set( - 16.0, Y, 2.5 ); player.yaw = - Math.PI / 2; player.pitch = - 0.1;
		this.camera.position.set( player.pos.x, player.pos.y + PLAYER.EYE, player.pos.z );
		this.camera.quaternion.setFromEuler( new THREE.Euler( player.pitch, player.yaw, 0, 'YXZ' ) );

	}

	enter() {

		this.sound.moteur( false ); this.sound.clunk( this.cabine.centre );
		return this.cabine.ouvrir();

	}

	colliders() { return this.cols; }
	ladders() { return []; }
	compilables() { return []; }
	onState() {}

	dispose( disposeTree, keep ) {

		if ( this.ecouteMolette ) removeEventListener( 'wheel', this.ecouteMolette );
		this.sound.arreterSalle();
		disposeTree( this.group, keep );

	}

}
