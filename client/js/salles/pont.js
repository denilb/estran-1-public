import * as THREE from 'three/webgpu';
import { texture, uv, instancedBufferAttribute, float } from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { P } from '/commun/materiaux.js';
import { merge, mesh, mat, scaleUVByNormal } from '/commun/geo.js';
import { canvasTexture, MONO } from '/commun/textures.js';
import { fit } from '/commun/ecrans.js';
import { PEINTURES } from './phare.js';

export const C = 0.44;
export const X_TRAVEES = [ - 1.95, - 0.65, 0.65, 1.95 ];
export const Z_TRAVEES = - 1.7;
export const HAUTEUR_MAX = 5;

export const TEMPS = {
	vitesseH: 2.4, vitesseV: 2.2, prise: 0.24, lacher: 0.2,
	manoeuvreMin: 2.0, manoeuvreMax: 3.1,
	remise: 0.9, reglage: 0.3,
};

const Y_RAIL = 4.95;
const Y_CHARIOT = 4.62;
const REPOS = 4.36;
const DX_PINCE = - 0.27;
const DX_CROCHET = 0.27;
const JEU = 0.03;
const ANNEAU = 0.04;
const MACHOIRE_REPOS = 0.12;
const G = 9.81;

const doux = ( u ) => u * u * u * ( u * ( u * 6 - 15 ) + 10 );

function faceCaisse( g, x, y, code, bois ) {

	g.save(); g.translate( x, y );
	g.fillStyle = '#9a8a6e'; g.fillRect( 0, 0, 256, 256 );
	if ( bois ) {

		g.drawImage( bois, 0, 0, bois.width * C, bois.height * C, 0, 0, 256, 256 );
		g.fillStyle = 'rgba(214,196,160,0.42)'; g.fillRect( 0, 0, 256, 256 );

	}
	g.strokeStyle = '#5a4630'; g.lineWidth = 6; g.strokeRect( 8, 8, 240, 240 );
	g.fillStyle = '#17120c'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
	fit( g, code, 128, 160, 226, 92, 800, MONO );
	g.restore();

}

export function creerPont( groupe, { M, Mx, sound, T } ) {

	const structure = [];
	for ( const dz of [ - 0.62, 0.62 ] ) {

		structure.push( { g: P( scaleUVByNormal( new RoundedBoxGeometry( 5.5, 0.14, 0.12, 2, 0.012 ), 5.5, 0.14, 0.12 ), PEINTURES.pont ), m: mat( 0, Y_RAIL, Z_TRAVEES + dz ) } );
		for ( const x of [ - 2.66, 2.66 ] ) structure.push( { g: P( scaleUVByNormal( new RoundedBoxGeometry( 0.16, Y_RAIL, 0.16, 2, 0.015 ), 0.16, Y_RAIL, 0.16 ), PEINTURES.pont ), m: mat( x, Y_RAIL / 2, Z_TRAVEES + dz ) } );

	}
	groupe.add( mesh( merge( structure ), M.paint ) );
	const boulons = [];
	for ( const dz of [ - 0.62, 0.62 ] ) for ( const x of [ - 2.66, 2.66 ] ) {

		boulons.push( { g: new THREE.BoxGeometry( 0.3, 0.02, 0.3 ), m: mat( x, 0.01, Z_TRAVEES + dz ) } );
		for ( const [ a, b ] of [ [ - 1, - 1 ], [ 1, - 1 ], [ - 1, 1 ], [ 1, 1 ] ] ) boulons.push( { g: new THREE.CylinderGeometry( 0.014, 0.014, 0.03, 6 ), m: mat( x + a * 0.11, 0.025, Z_TRAVEES + dz + b * 0.11 ) } );

	}
	groupe.add( mesh( merge( boulons ), M.bolts ) );

	const chariot = new THREE.Group();
	chariot.name = 'chariot';
	groupe.add( chariot );
	const poutre = mesh( P( scaleUVByNormal( new RoundedBoxGeometry( 0.16, 0.14, 1.36, 2, 0.015 ), 0.16, 0.14, 1.36 ), PEINTURES.pont ), M.paint );
	poutre.position.set( 0, Y_RAIL - 0.1, 0 ); chariot.add( poutre );
	const caisson = mesh( P( scaleUVByNormal( new RoundedBoxGeometry( 0.95, 0.2, 0.46, 2, 0.02 ), 0.95, 0.2, 0.46 ), PEINTURES.equipement ), M.paint );
	caisson.position.set( 0, Y_CHARIOT + 0.1, 0 ); chariot.add( caisson );
	chariot.position.set( X_TRAVEES[ 0 ] - DX_PINCE, 0, Z_TRAVEES );

	const piece = ( w, h, d, x, y, z, parent ) => { const m = mesh( P( new THREE.BoxGeometry( w, h, d ), PEINTURES.equipement ), M.paint ); m.position.set( x, y, z ); parent.add( m ); return m; };
	const filin = ( r, parent ) => { const m = mesh( new THREE.CylinderGeometry( r, r, 1, 8 ), M.bolts ); parent.add( m ); return m; };

	const pince = new THREE.Group();
	pince.name = 'pince';
	chariot.add( pince );
	pince.position.set( DX_PINCE, REPOS, 0 );
	const cablePince = filin( 0.015, pince );
	piece( 0.6, 0.07, 0.36, 0, 0.035, 0, pince );
	const machoires = [ - 1, 1 ].map( ( s ) => {

		const m = piece( 0.035, 1, 0.34, s * ( C / 2 + 0.045 ), - 0.5, 0, pince );
		m.userData.s = s;
		return m;

	} );

	const crochet = new THREE.Group();
	crochet.name = 'crochet';
	chariot.add( crochet );
	crochet.position.set( DX_CROCHET, REPOS, 0 );
	const cableCrochet = filin( 0.01, crochet );
	piece( 0.12, 0.14, 0.1, 0, 0.17, 0, crochet );
	const croc = mesh( new THREE.TorusGeometry( 0.045, 0.012, 8, 16, Math.PI * 1.4 ), M.bolts );
	croc.position.set( 0, 0.055, 0 );
	croc.rotation.z = - Math.PI * 0.2;
	crochet.add( croc );

	function majCables() {

		const lp = Y_CHARIOT - pince.position.y - 0.07;
		cablePince.scale.y = Math.max( 0.01, lp );
		cablePince.position.y = 0.07 + lp / 2;
		const lc = Y_CHARIOT - crochet.position.y - 0.24;
		cableCrochet.scale.y = Math.max( 0.01, lc );
		cableCrochet.position.y = 0.24 + lc / 2;

	}
	function longueurMachoires( l, serre = 0 ) {

		for ( const m of machoires ) {

			m.scale.y = l;
			m.position.y = - l / 2;
			m.position.x = m.userData.s * ( C / 2 + 0.045 - serre );

		}

	}
	longueurMachoires( MACHOIRE_REPOS );
	majCables();

	const MAX = 16;
	const caisses = new Map();
	const geoCaisse = scaleUVByNormal( new RoundedBoxGeometry( C, C, C, 2, 0.012 ), C, C, C );
	const bois = T.caisseDiff && T.caisseDiff.image;
	const atlas = document.createElement( 'canvas' ); atlas.width = atlas.height = 1024;
	const ctxAtlas = atlas.getContext( '2d' ); ctxAtlas.fillStyle = '#9a8a6e'; ctxAtlas.fillRect( 0, 0, 1024, 1024 );
	const texAtlas = canvasTexture( atlas );
	const cases = new THREE.InstancedBufferAttribute( new Float32Array( MAX * 2 ), 2 );
	const matFace = new THREE.MeshStandardNodeMaterial();
	matFace.colorNode = texture( texAtlas, uv().mul( 0.25 ).add( instancedBufferAttribute( cases ) ) ).rgb;
	matFace.roughnessNode = float( 0.92 ); matFace.metalnessNode = float( 0 );
	const corps = new THREE.InstancedMesh( geoCaisse, Mx.caisse, MAX );
	const faces = new THREE.InstancedMesh( new THREE.PlaneGeometry( C - 0.016, C - 0.016 ), matFace, MAX );
	const anneaux = new THREE.InstancedMesh( new THREE.TorusGeometry( 0.03, 0.008, 6, 12 ), M.bolts, MAX );
	for ( const im of [ corps, faces, anneaux ] ) { im.count = 0; im.frustumCulled = false; im.castShadow = im !== faces; im.receiveShadow = true; groupe.add( im ); }
	const reperes = [];
	const _m = new THREE.Matrix4(), dFace = new THREE.Matrix4().makeTranslation( 0, 0, C / 2 + 0.002 ), dAnneau = new THREE.Matrix4().makeTranslation( 0, C / 2 + 0.02, 0 );

	function creerCaisse( code ) {

		const m = new THREE.Object3D();
		m.name = `caisse ${ code }`;
		const k = reperes.length, col = k % 4, ligne = Math.floor( k / 4 );
		faceCaisse( ctxAtlas, col * 256, ligne * 256, code, bois );
		texAtlas.needsUpdate = true;
		cases.setXY( k, col * 0.25, 1 - ( ligne + 1 ) * 0.25 ); cases.needsUpdate = true;
		reperes.push( m );
		for ( const im of [ corps, faces, anneaux ] ) im.count = reperes.length;
		groupe.add( m );
		caisses.set( code, m );
		return m;

	}

	function synchroniser() {

		reperes.forEach( ( m, k ) => {

			m.updateMatrix();
			corps.setMatrixAt( k, m.matrix );
			faces.setMatrixAt( k, _m.multiplyMatrices( m.matrix, dFace ) );
			anneaux.setMatrixAt( k, _m.multiplyMatrices( m.matrix, dAnneau ) );

		} );
		corps.instanceMatrix.needsUpdate = faces.instanceMatrix.needsUpdate = anneaux.instanceMatrix.needsUpdate = true;

	}

	const piles = [ [], [], [], [] ];
	const tassements = [];

	function positionPile( p, h, cible = new THREE.Vector3() ) {

		return cible.set( X_TRAVEES[ p ], h * C + C / 2, Z_TRAVEES );

	}

	function poser( pilesServeur ) {

		tassements.length = 0;
		for ( let p = 0; p < 4; p ++ ) {

			piles[ p ] = [ ...pilesServeur[ p ] ];
			piles[ p ].forEach( ( code, h ) => {

				const m = caisses.get( code ) || creerCaisse( code );
				if ( m.parent !== groupe ) groupe.attach( m );
				positionPile( p, h, m.position );
				m.rotation.set( 0, 0, 0 );

			} );

		}
		synchroniser();

	}

	const balance = { pince: { th: 0, w: 0 }, crochet: { th: 0, w: 0 } };
	let xPrec = chariot.position.x, vPrec = 0;
	let portees = [], offsets = [], outilPorteur = null;

	function suivre() {

		if ( outilPorteur ) portees.forEach( ( m, i ) => { m.position.x = chariot.position.x + outilPorteur.position.x; m.position.y = outilPorteur.position.y + offsets[ i ]; m.rotation.z = outilPorteur.rotation.z; } );

	}

	function majPoids( dt ) {

		if ( dt <= 0 ) return;
		const v = ( chariot.position.x - xPrec ) / dt, a = ( v - vPrec ) / dt;
		xPrec = chariot.position.x; vPrec = v;
		sound.vitesse( v );
		for ( const [ nom, outil ] of [ [ 'pince', pince ], [ 'crochet', crochet ] ] ) {

			const b = balance[ nom ], L = Math.max( 0.2, Y_CHARIOT - outil.position.y );
			const w0 = Math.sqrt( G / L );
			b.w += ( - w0 * w0 * b.th - 2 * 0.28 * w0 * b.w - Math.max( - 6, Math.min( 6, a ) ) / L ) * dt;
			b.th = Math.max( - 0.06, Math.min( 0.06, b.th + b.w * dt ) );
			outil.position.x = ( nom === 'pince' ? DX_PINCE : DX_CROCHET ) + L * Math.sin( b.th );
			outil.rotation.z = - b.th;

		}
		suivre();
		for ( let i = tassements.length - 1; i >= 0; i -- ) {

			const s = tassements[ i ];
			s.t += dt;
			const u = Math.min( 1, s.t / 0.18 ), dy = - 0.012 * Math.sin( Math.PI * u ) * ( 1 - u );
			s.caisses.forEach( ( m, k ) => { m.position.y = s.y0[ k ] + dy; } );
			if ( u >= 1 ) tassements.splice( i, 1 );

		}

	}

	const journal = [];
	let segments = [];
	let indice = 0;
	let tSeg = 0;
	let finir = null;

	function noter( phase, extra = {} ) { journal.push( { phase, t: performance.now(), ...extra } ); if ( journal.length > 600 ) journal.shift(); }
	const posSon = () => new THREE.Vector3( chariot.position.x, Y_RAIL - 0.2, Z_TRAVEES );

	function segmentsGeste( g, sim ) {

		const estPince = g.engin === 1;
		const outil = estPince ? pince : crochet;
		const dx = estPince ? DX_PINCE : DX_CROCHET;
		const k = g.caisses.length;
		const nS = sim.piles[ g.de ].length;
		const nD = sim.piles[ g.vers ].length;
		const xS = X_TRAVEES[ g.de ] - dx;
		const xD = X_TRAVEES[ g.vers ] - dx;
		const marge = estPince ? JEU : ANNEAU;
		const yPrise = nS * C + marge;
		const a = Math.min( g.de, g.vers ), b = Math.max( g.de, g.vers );
		let hMax = 0;
		for ( let p = a; p <= b; p ++ ) hMax = Math.max( hMax, p === g.de ? nS - k : sim.piles[ p ].length );
		const yTransport = hMax * C + 0.06 + k * C + marge;
		const yDepot = ( nD + k ) * C + marge;
		const lMach = k * C + JEU;
		const x0 = sim.x;
		sim.piles[ g.de ] = sim.piles[ g.de ].slice( 0, nS - k );
		sim.piles[ g.vers ] = sim.piles[ g.vers ].concat( g.caisses );
		sim.x = xD;
		const seg = ( nom, duree, maj, debut, fin, mouvement = 'v' ) => ( { nom, duree, maj, debut, fin, mouvement } );
		const vertical = ( y0, y1 ) => Math.max( 0.12, Math.abs( y1 - y0 ) / TEMPS.vitesseV );
		const horizontal = ( x0_, x1 ) => Math.max( 0.12, Math.abs( x1 - x0_ ) / TEMPS.vitesseH );
		return [
			seg( 'aller', horizontal( x0, xS ), ( u ) => { chariot.position.x = x0 + ( xS - x0 ) * u; }, null, () => sound.frein( posSon() ), 'h' ),
			seg( 'descente', vertical( REPOS, yPrise ), ( u ) => {

				outil.position.y = REPOS + ( yPrise - REPOS ) * u;
				if ( estPince ) longueurMachoires( MACHOIRE_REPOS + ( lMach - MACHOIRE_REPOS ) * u );

			} ),
			seg( 'prise', TEMPS.prise, ( u ) => { if ( estPince ) longueurMachoires( lMach, 0.02 * u ); },
				() => { sound.prise( posSon() ); noter( 'prise' ); },
				() => {

					const pile = piles[ g.de ];
					const haut = pile.slice( pile.length - k );
					if ( haut.join() !== g.caisses.join() ) noter( 'ecart' );
					piles[ g.de ] = pile.slice( 0, pile.length - k );
					portees = g.caisses.map( ( c ) => caisses.get( c ) );
					offsets = portees.map( ( m ) => m.position.y - outil.position.y );
					outilPorteur = outil;

				}, 'p' ),
			seg( 'montee', vertical( yPrise, yTransport ), ( u ) => { outil.position.y = yPrise + ( yTransport - yPrise ) * u; } ),
			seg( 'transfert', horizontal( xS, xD ), ( u ) => { chariot.position.x = xS + ( xD - xS ) * u; }, null, () => sound.frein( posSon() ), 'h' ),
			seg( 'pose', vertical( yTransport, yDepot ), ( u ) => { outil.position.y = yTransport + ( yDepot - yTransport ) * u; } ),
			seg( 'lacher', TEMPS.lacher, ( u ) => { if ( estPince ) longueurMachoires( lMach, 0.02 * ( 1 - u ) ); },
				() => {

					const base = piles[ g.vers ].length;
					const yReel = portees[ 0 ] ? portees[ 0 ].position.y : null;
					sound.pose( posSon(), k );
					noter( 'pose', { y: yReel, attendu: base * C + C / 2 } );
					portees.forEach( ( m, i ) => { positionPile( g.vers, base + i, m.position ); m.rotation.z = 0; } );
					tassements.push( { caisses: portees.slice(), y0: portees.map( ( m ) => m.position.y ), t: 0 } );
					piles[ g.vers ] = piles[ g.vers ].concat( g.caisses );
					portees = []; outilPorteur = null;

				}, null, 'p' ),
			seg( 'retour', vertical( yDepot, REPOS ), ( u ) => {

				outil.position.y = yDepot + ( REPOS - yDepot ) * u;
				if ( estPince ) longueurMachoires( lMach + ( MACHOIRE_REPOS - lMach ) * u );

			} ),
		];

	}

	function lancer( liste, { min = 0, max = Infinity } = {} ) {

		const total = liste.reduce( ( s, x ) => s + x.duree, 0 );
		const cible = Math.min( max, Math.max( min, total ) );
		const echelle = total > 0 ? cible / total : 1;
		for ( const s of liste ) s.duree *= echelle;
		return new Promise( ( resolve ) => {

			segments = liste;
			indice = - 1;
			tSeg = 0;
			finir = resolve;
			suivant();

		} );

	}

	function suivant() {

		if ( indice >= 0 ) {

			const s = segments[ indice ];
			s.maj( 1 );
			suivre();
			s.fin?.();

		}
		indice ++;
		tSeg = 0;
		if ( indice >= segments.length ) {

			segments = [];
			const f = finir;
			finir = null;
			f?.( true );
			return;

		}
		const s = segments[ indice ];
		s.debut?.();
		if ( s.mouvement === 'v' && s.duree > 0.15 ) sound.chaine( posSon(), s.duree );

	}

	function maj( dt ) {

		if ( segments.length ) {

			tSeg += dt;
			let s = segments[ indice ];
			while ( s && tSeg >= s.duree ) {

				tSeg -= s.duree;
				suivant();
				if ( ! segments.length ) break;
				s = segments[ indice ];

			}
			if ( segments.length && s ) s.maj( doux( Math.min( 1, tSeg / s.duree ) ) );

		}
		majPoids( dt );
		majCables();
		synchroniser();

	}

	function interrompre() {

		if ( ! segments.length ) return false;
		segments = []; indice = - 1; tSeg = 0;
		portees = []; offsets = []; outilPorteur = null; tassements.length = 0;
		sound.moteur( false ); sound.arreterChaine?.();
		noter( 'interruption' );
		const f = finir;
		finir = null;
		f?.( false );
		return true;

	}

	async function manoeuvre( gestes ) {

		const sim = { piles: piles.map( ( p ) => [ ...p ] ), x: chariot.position.x };
		const liste = gestes.flatMap( ( g ) => segmentsGeste( g, sim ) );
		liste[ 0 ].debut = ( ( d ) => () => { sound.moteur( true, posSon() ); noter( 'debut' ); d?.(); } )( liste[ 0 ].debut );
		const der = liste[ liste.length - 1 ];
		der.fin = ( ( f ) => () => { f?.(); sound.moteur( false ); noter( 'fin' ); } )( der.fin );
		await lancer( liste, { min: TEMPS.manoeuvreMin, max: TEMPS.manoeuvreMax } );

	}

	async function remise( pilesCible ) {

		const depart = new Map();
		for ( const [ code, m ] of caisses ) depart.set( code, m.position.clone() );
		const arrivee = new Map();
		pilesCible.forEach( ( pile, p ) => pile.forEach( ( code, h ) => {

			if ( ! caisses.has( code ) ) creerCaisse( code );
			arrivee.set( code, positionPile( p, h ) );

		} ) );
		const xc0 = chariot.position.x, yp0 = pince.position.y, yc0 = crochet.position.y, lm0 = machoires[ 0 ].scale.y;
		const rz0 = new Map( [ ...caisses ].map( ( [ code, m ] ) => [ code, m.rotation.z ] ) );
		const fini = await lancer( [ {
			nom: 'remise', duree: TEMPS.remise,
			debut: () => { sound.remise( posSon() ); noter( 'remise' ); },
			maj: ( u ) => {

				for ( const [ code, m ] of caisses ) {

					const a = depart.get( code ), b = arrivee.get( code );
					if ( ! b ) continue;
					m.position.lerpVectors( a, b, u );
					m.position.y += Math.sin( Math.PI * u ) * 0.25;
					m.rotation.z = rz0.get( code ) * ( 1 - u );

				}
				pince.position.y = yp0 + ( REPOS - yp0 ) * u;
				crochet.position.y = yc0 + ( REPOS - yc0 ) * u;
				longueurMachoires( lm0 + ( MACHOIRE_REPOS - lm0 ) * u );
				chariot.position.x = xc0;

			},
		} ] );
		if ( fini ) poser( pilesCible );
		return fini;

	}

	return {
		caisses, piles, journal, chariot, pince, crochet,
		poser, manoeuvre, remise, maj, interrompre,
		get occupe() { return segments.length > 0; },
		attendre: ( s ) => lancer( [ { nom: 'pause', duree: s, maj: () => {} } ] ),
	};

}
