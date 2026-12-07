import * as THREE from 'three/webgpu';
import { pass, renderOutput } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { loadTextures, COMMON_FILES, makeDropsNormal, makeCookie } from './textures.js';
import { makeNoise3DTexture } from './bruit.js';
import { createMaterials } from './materiaux.js';
import { Player, INPUT_REV, lettre } from './joueur.js';
import { Interactions } from './interaction.js';
import { createDust, createBeamCone } from './effets.js';
import { Hud } from './stats.js';
import { DocViewer } from './documents.js';
import { disposeTree, sharedSet } from './liberer.js';
import { Ecrans, chrono as chronoUi } from './interface.js';

export const GFX = { pr: Math.min( devicePixelRatio, 1.25 ), flash: 1024, neon: 512, dust: 2200 };

const $ = ( id ) => document.getElementById( id );
const nextFrame = () => new Promise( ( r ) => requestAnimationFrame( () => r() ) );
const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
async function until( cond, ms = 20000 ) { const t0 = performance.now(); while ( ! cond() && performance.now() - t0 < ms ) await nextFrame(); return cond(); }
export const mmss = ( s ) => {

	s = Math.max( 0, Math.floor( s ) );
	const h = Math.floor( s / 3600 ), m = Math.floor( s / 60 ) % 60, x = String( s % 60 ).padStart( 2, '0' );
	return h ? `${ h }:${ String( m ).padStart( 2, '0' ) }:${ x }` : `${ String( m ).padStart( 2, '0' ) }:${ x }`;

};

function markup() {

	return `
<div id="hud" style="display:none">Initialisation…</div>
<div id="chrono" class="hidden"><div class="t" id="chrono-t">--:--</div><div class="s" id="chrono-s"></div></div>
<div id="fondu"><pre id="sas-console"></pre></div>
<div id="crosshair"></div>
<div id="prompt"></div>
<div id="feedback"></div>
<div id="pause" class="hidden"><div class="box">Cliquer pour reprendre<small>H : commandes</small></div></div>
<div id="toast"></div>
<div id="banner" class="hidden">ZONE SUIVANTE DÉBLOQUÉE<div class="s" id="banner-s"></div></div>
<textarea id="catcher" aria-hidden="true" tabindex="-1" autocomplete="off" autocorrect="off" spellcheck="false"></textarea>`;

}

export async function demarrer( J ) {

	document.body.insertAdjacentHTML( 'beforeend', markup() );
	window.__socleBoot = true;
	const PASTE_KEY = /Mac|iPhone|iPad/.test( navigator.platform ) ? 'Cmd+V' : 'Ctrl+V';
	const ui = new Ecrans( J );
	const E = { etat: 'chargement', progression: 0, pseudo: null, message: '', epreuve: { penalite_s: 300, delai_s: 30 } };
	const poserDebut = ( champs ) => { Object.assign( E, champs ); if ( ! ui.el.debut.hidden ) return ui.debut( E ); };
	ui.debut( E );
	const charge = ( () => {

		const GENERIQUE = { textures: 300, construction: 400, compilation: 900, rendus: 100 };
		const cle = `socle.chargement.${ J.nom }`;
		let appris = {};
		try { appris = JSON.parse( localStorage.getItem( cle ) || '{}' ) || {}; } catch ( e ) {   }
		const facteur = {}, reel = {};
		let plan = [], pos = 0;
		const base = ( e ) => appris[ e.k ] ?? ( J.chargement && J.chargement[ e.k ] ) ?? GENERIQUE[ e.type ];
		const prevu = ( e ) => base( e ) * ( facteur[ e.type ] ?? 1 );
		const repartir = () => {

			const total = plan.reduce( ( s, e ) => s + prevu( e ), 0 ) || 1;
			let x = pos;
			for ( const e of plan ) { e.a = x; x += ( 1 - pos ) * prevu( e ) / total; e.b = x; }

		};
		const afficher = ( p, glisse = null ) => { E.progression = Math.max( E.progression, p ); ui.progres( E.progression, glisse ); };
		const etape = ( k ) => plan.find( ( e ) => e.k === k );
		const plafond = ( e ) => e.a + 0.9 * ( e.b - e.a );
		const rythme = ( e ) => ( e.b - e.a ) / Math.max( 1, prevu( e ) );
		const glisser = ( e, v ) => { const c = plafond( e ); if ( v >= c ) afficher( v ); else afficher( v, { vers: c, duree: ( c - v ) / rythme( e ) } ); };
		const attendue = ( e ) => Math.min( plafond( e ), e.a + ( performance.now() - e.t0 ) * rythme( e ) );
		return {
			planifier( liste ) { plan = [ ...plan.filter( ( e ) => e.t0 !== undefined ), ...liste.map( ( [ k, type ] ) => ( { k, type } ) ) ]; repartir(); },
			commencer( k ) {

				const e = etape( k );
				if ( ! e ) return Promise.resolve();
				e.t0 = performance.now();
				glisser( e, e.a );
				return new Promise( ( ok ) => requestAnimationFrame( () => setTimeout( ok, 0 ) ) );

			},
			avancer( k, f ) {

				const e = etape( k );
				if ( ! e || e.t0 === undefined ) return;
				const v = e.a + Math.min( 1, f ) * ( e.b - e.a );
				if ( v > attendue( e ) + 0.002 ) glisser( e, Math.min( v, plafond( e ) ) );

			},
			finir( k ) {

				const e = etape( k );
				if ( ! e || e.t0 === undefined ) return;
				reel[ k ] = Math.round( performance.now() - e.t0 );
				facteur[ e.type ] = reel[ k ] / base( e );
				pos = e.b;
				plan = plan.filter( ( x ) => x !== e );
				repartir();
				afficher( pos );

			},
			retirer( prefixe ) { plan = plan.filter( ( e ) => ! e.k.startsWith( prefixe ) ); repartir(); },
			terminer() {

				try { localStorage.setItem( cle, JSON.stringify( { ...appris, ...reel } ) ); } catch ( e ) {   }
				plan = []; pos = 1;
				afficher( 1 );

			},
		};

	} )();
	const aPreparer = ( premiere ) => { const parcours = Object.keys( J.salles ); return parcours.slice( parcours.indexOf( premiere ) + 1 ).filter( ( id ) => id !== premiere && J.neutres && J.neutres[ id ] ); };
	const etapesSalles = ( premiere ) => [ ...aPreparer( premiere ), premiere ].flatMap( ( id ) => [ [ `${ id }:construction`, 'construction' ], [ `${ id }:compilation`, 'compilation' ], [ `${ id }:rendus`, 'rendus' ] ] );
	charge.planifier( [ [ 'textures', 'textures' ], ...etapesSalles( J.fonds.debut.salle ) ] );
	const toast = ( msg, ms = 2600 ) => { const t = $( 'toast' ); t.textContent = msg; t.classList.add( 'on' ); clearTimeout( toast.h ); toast.h = setTimeout( () => t.classList.remove( 'on' ), ms ); };
	const api = J.api;

	const SYNC_MS = 300000;
	let A = null, perfBase = null, derniereSync = 0, ecartHorloge = Date.now() - performance.now();
	const serverNow = () => ( perfBase === null ? Date.now() : perfBase + performance.now() );
	const D = { erreur: null, bloque: null, charge: false };
	let st = null;
	async function lireAccueil() {

		const t0 = performance.now();
		const a = await api.accueil();
		const t1 = performance.now();
		perfBase = a.heure + ( t1 - t0 ) / 2 - t1;
		derniereSync = t1; ecartHorloge = Date.now() - performance.now();
		A = a;
		ui.competition = !! a.competition;
		E.epreuve = a.epreuve;
		if ( a.competition && a.joueur ) E.pseudo = a.joueur;
		return a;

	}

	async function accueilObstine() {

		for ( ;; ) {

			try { await lireAccueil(); D.erreur = null; majDebut(); return A; } catch ( e ) {   }
			for ( let n = 10; n > 0; n -- ) { D.erreur = { titre: 'Serveur injoignable', texte: `Nouvel essai dans ${ n } s.` }; majDebut(); await sleep( 1000 ); }

		}

	}

	function etatDebut() {

		if ( D.bloque || D.erreur ) return 'erreur';
		if ( ! A || ! D.charge ) return 'chargement';
		if ( ! A.competition ) return A.joueur !== null ? 'reprise' : 'pret';
		if ( A.joueur === null ) return 'inscription';
		if ( serverNow() < A.depart_joueur ) return 'attente';
		return A.entre ? 'reprise' : 'pret';

	}

	const tempsDebut = () => ( st ? J.temps( st, serverNow ).ecoule_s : A && A.depart_joueur !== null ? Math.max( 0, ( serverNow() - A.depart_joueur ) / 1000 ) : 0 );

	function majDebut() {

		const etat = etatDebut(), t = serverNow();
		const champs = { etat, erreur: D.bloque || D.erreur };
		if ( A && A.competition ) champs.departDans_s = A.depart !== null && t < A.depart ? ( A.depart - t ) / 1000 : null;
		champs.temps_s = tempsDebut();
		return poserDebut( champs );

	}

	async function inscrire( texte ) {

		poserDebut( { message: '' } );
		try {

			await api.entrer( texte );
			await lireAccueil();
			majDebut();

		} catch ( err ) { poserDebut( { message: err.message } ); const c = ui.el.debut.querySelector( '#ui-pseudo' ); if ( c ) c.focus(); }

	}

	ui.el.debut.addEventListener( 'keydown', ( e ) => { if ( e.target.id === 'ui-pseudo' && e.key === 'Enter' ) { e.preventDefault(); inscrire( e.target.value ); } } );
	const accueilP = accueilObstine();

	const renderer = new THREE.WebGPURenderer( { antialias: false, powerPreference: 'high-performance' } );
	renderer.setPixelRatio( GFX.pr );
	renderer.setSize( innerWidth, innerHeight );
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	renderer.toneMappingExposure = 1.0;
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFShadowMap;
	document.body.prepend( renderer.domElement );
	renderer.domElement.style.visibility = 'hidden';
	const bloquer = ( titre, texte, e ) => { D.bloque = { titre, texte }; majDebut(); if ( e ) console.error( e ); return new Promise( () => {} ); };
	if ( ! ( 'requestPointerLock' in Element.prototype ) ) await bloquer( 'Clavier et souris', 'Ce jeu se joue sur un ordinateur, au clavier et à la souris.' );
	try { await renderer.init(); } catch ( e ) { await bloquer( 'Navigateur', 'Ni WebGPU ni WebGL 2 : ouvrez le jeu dans un navigateur récent.', e ); }
	const backend = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2 (repli)';
	$( 'hud' ).textContent = `Rendu : ${ backend }\nChargement…`;
	let T;
	charge.commencer( 'textures' );
	try { T = await loadTextures( { ...COMMON_FILES, ...J.textures }, ( p ) => charge.avancer( 'textures', p ) ); } catch ( e ) { await bloquer( 'Chargement impossible', 'Une ressource manque : rechargez la page.', e ); }
	charge.finir( 'textures' );
	const X = { noise3D: makeNoise3DTexture( 64 ), drops: makeDropsNormal() };
	const M = createMaterials( T, X );
	const cookie = makeCookie();

	const scene = new THREE.Scene();
	scene.background = new THREE.Color( 0x000000 );
	const camera = new THREE.PerspectiveCamera( 72, innerWidth / innerHeight, 0.03, 90 );
	scene.add( camera );
	const docs = new DocViewer( camera );
	const sound = new ( J.Sound )();
	const player = new Player( camera, renderer.domElement );
	player.onStep = ( run ) => sound.footstep( new THREE.Vector3( player.pos.x, player.pos.y + 0.05, player.pos.z ), run );

	const FLASH_I = 8;
	const flash = new THREE.SpotLight( 0xfff1de, FLASH_I, 0, 0.44, 0.6, 1.35 );
	flash.map = cookie;
	flash.castShadow = true;
	flash.shadow.mapSize.set( GFX.flash, GFX.flash );
	flash.shadow.camera.near = 0.08; flash.shadow.camera.far = 14;
	flash.shadow.bias = - 0.0004; flash.shadow.normalBias = 0.015; flash.shadow.radius = 2;
	scene.add( flash, flash.target );
	let flashOn = true;
	const flashDir = new THREE.Vector3( 0, 0, - 1 );
	const cone = createBeamCone();
	scene.add( cone.mesh );
	let dust = null;

	const pipeline = new THREE.RenderPipeline( renderer );
	pipeline.outputColorTransform = false;
	const scenePass = pass( scene, camera );
	const col = scenePass.getTextureNode( 'output' );
	pipeline.outputNode = fxaa( renderOutput( col.add( bloom( col, 0.32, 0.35, 1.1 ) ) ) );

	let started = false, ready = false, holdRender = false, transit = null;
	let vueFond = null;
	let rappelH = null;
	const inter = new Interactions();
	let salle = null, salleId = null, colliders = [];
	let frames = 0;
	let placement = '';

	function feedback( text, kind = '', ms = 3000 ) {

		const f = $( 'feedback' );
		f.textContent = text; f.className = 'on ' + kind + ( placement ? ' ' + placement : '' );
		f.dataset.kind = kind;
		clearTimeout( feedback.h ); feedback.h = setTimeout( () => f.classList.remove( 'on' ), ms );

	}

	function banner( title, sub ) {

		$( 'banner' ).firstChild.textContent = title;
		$( 'banner-s' ).textContent = sub;
		$( 'banner' ).classList.remove( 'hidden' );
		clearTimeout( banner.h );
		banner.h = setTimeout( () => $( 'banner' ).classList.add( 'hidden' ), 4000 );

	}

	let stateSeq = 0;
	function pollState() {

		const seq = stateSeq;
		return api.etat().then( ( s ) => { if ( seq === stateSeq ) applyState( s ); } );

	}

	function applyState( s ) {

		stateSeq ++;
		const prev = st;
		st = s;
		const tm = J.temps( s, serverNow );
		if ( tm.server_ms ) perfBase = tm.server_ms - performance.now();
		if ( salle && salle.onState ) salle.onState( prev, s );

	}

	function chronoTick() {

		const c = $( 'chrono' );
		c.classList.remove( 'hidden' );
		const tm = J.temps( st, serverNow );
		const pen = tm.penalites_s ? `dont pénalités +${ Math.round( tm.penalites_s / 60 ) } min` : '';
		const t = `<small>${ tm.en_cours ? 'TEMPS' : 'ARRIVÉE' }</small>` + mmss( tm.ecoule_s );
		const title = `${ mmss( tm.ecoule_s ) } · ${ J.onglet }`;
		if ( $( 'chrono-t' ).innerHTML !== t ) $( 'chrono-t' ).innerHTML = t;
		$( 'chrono-s' ).textContent = pen;
		if ( document.title !== title ) document.title = title;

	}

	setInterval( () => { if ( document.hidden && started && st ) chronoTick(); }, 1000 );
	document.addEventListener( 'visibilitychange', () => { if ( ! document.hidden && started ) pollState().catch( () => {} ); } );
	setInterval( () => { if ( ready && started && ! finMontree ) pollState().catch( () => {} ); }, 3000 );

	let finMontree = false, sondeFin = 0;
	function showEnd( { instant } = {} ) { montrerFin( { etat: 'fini', instant } ); }
	async function montrerFin( { etat = 'fini', instant = false } = {} ) {

		if ( finMontree ) return;
		finMontree = true; started = true;
		ui.fermerDebut();
		document.body.classList.add( 'fin' );
		player.enabled = false;
		if ( document.pointerLockElement ) document.exitPointerLock();
		showPause( false );
		const fond = etat === 'fini' && J.fonds && J.fonds.fin;
		if ( fond && instant && fond.poser ) fond.poser( salle );
		vueFond = fond || ( decor ? J.fonds.debut : null );
		const tm = J.temps( st, serverNow );
		const total = tm.ecoule_s, pen = tm.penalites_s;
		if ( ! A.competition ) {

			let b = null;
			for ( let essai = 0; essai < 5 && ! b; essai ++ ) { try { b = await api.bilan(); } catch ( e ) { await sleep( 2000 ); } }
			ui.fin( { etat: 'fini', temps_s: b && b.temps_s != null ? b.temps_s : total, penalites_s: b ? b.penalites_s : pen,
				bilan: b ? b.bilan.map( ( x ) => ( { ...x, salle: J.libelle( x.salle ) } ) ) : [] } );
			return;

		}
		const lire = async () => {

			let k = null;
			try { k = await api.classement(); } catch ( e ) {   }
			if ( k ) {

				const moi = k.moi || { rang: k.joueurs, enigmes: 0, temps_s: null, penalites_s: pen };
				ui.fin( { etat, final: k.finie, pseudo: st && st.joueur, temps_s: moi.temps_s ?? total, penalites_s: moi.penalites_s ?? pen,
					enigmes: moi.enigmes, total: k.total, rang: moi.rang, joueurs: k.joueurs, en_jeu: k.en_jeu, lignes: k.lignes } );
				if ( k.finie ) return;

			}
			sondeFin = setTimeout( lire, 13000 + Math.random() * 4000 );

		};
		await lire();

	}

	setInterval( () => {

		if ( ! A || ! A.competition || A.fin === null || finMontree || ! ready || serverNow() < A.fin ) return;
		if ( started || ( A.joueur !== null && ! D.bloque ) ) montrerFin( { etat: st && st.chrono && st.chrono.fin ? 'fini' : 'finie' } );
		else if ( ! D.bloque ) { D.bloque = { titre: 'Épreuve terminée', texte: 'Les inscriptions sont closes.' }; majDebut(); }

	}, 1000 );

	function loadFailed( nom, e ) {

		console.error( e );
		feedback( `${ nom } : chargement impossible. Rechargez la page ; si ça persiste, prévenez l’organisation.`, 'bad', 10000 );
		api.evenement( 'erreur_chargement', { objet: nom, message: String( ( e && e.message ) || e ).slice( 0, 80 ) } );

	}

	const ctx = {
		M, T, X, scene, camera, renderer, inter, api, sound, player, docs, feedback, banner, toast, showEnd, mmss,
		getState: () => st, applyState: ( s ) => applyState( s ), pollState, serverNow, PASTE_KEY, GFX,
	};
	const keep = sharedSet( [ M, T, X ], [ cookie, inter.material, inter.ledGeo, docs.material ] );

	let envTex = null;
	function setColliders() { colliders = salle ? salle.colliders() : []; player.ladders = salle && salle.ladders ? salle.ladders() : []; }

	function ambiance( s ) {

		const fog = s.fog ? new THREE.FogExp2( s.fog.color, s.fog.density ) : null;
		let env = null;
		const envScene = s.environment ? s.environment() : null;
		if ( envScene ) {

			const pmrem = new THREE.PMREMGenerator( renderer );
			env = pmrem.fromScene( envScene, 0.03 ).texture;
			pmrem.dispose();

		}
		return { fog, env, d: s.dust ? createDust( { maxCount: GFX.dust, ...s.dust } ) : null };

	}

	function installer( s, id, { fog, env, d } ) {

		scene.add( s.group );
		player.vertical = !! s.vertical;
		scene.fog = fog;
		if ( envTex ) envTex.dispose();
		envTex = env;
		scene.environment = env;
		if ( env ) scene.environmentIntensity = s.environmentIntensity ?? 0.9;
		dust = d;
		if ( d ) scene.add( d.mesh );
		salle = s; salleId = id;
		setColliders();

	}

	async function buildRoom( id, params ) {

		const C = J.salles[ id ];
		if ( ! C ) throw new Error( `salle inconnue : ${ id }` );
		const s = new C( ctx );
		await s.prefetch( params );
		s.build();
		installer( s, id, ambiance( s ) );
		return s;

	}

	function disposeRoom() {

		if ( ! salle ) return;
		if ( docs.reading ) docs.hide();
		inter.removeUnder( salle.group );
		salle.dispose( disposeTree, keep );
		if ( dust ) { disposeTree( dust.mesh, keep ); dust = null; }
		salle = null;

	}

	const gpuFini = () => ( renderer.backend.isWebGPUBackend && renderer.backend.device ? renderer.backend.device.queue.onSubmittedWorkDone() : Promise.resolve() );
	async function compileAll( s = salle, rendus = 0, id = null ) {

		inter.showAll( true ); docs.mesh.visible = true;
		const extra = s && s.compilables ? s.compilables().filter( ( o ) => ! o.visible ) : [];
		for ( const o of extra ) o.visible = true;
		const culled = [];
		scene.traverse( ( o ) => { if ( o.isMesh && o.frustumCulled ) { o.frustumCulled = false; culled.push( o ); } } );
		charge.commencer( `${ id }:compilation` );
		const suivi = id ? ( e ) => { if ( e.total ) charge.avancer( `${ id }:compilation`, e.loaded / e.total ); } : null;
		try { await renderer.compileAsync( scene, camera, null, suivi ); } catch ( e ) { console.warn( e ); }
		charge.finir( `${ id }:compilation` );
		await charge.commencer( `${ id }:rendus` );
		for ( let i = 0; i < rendus; i ++ ) { try { pipeline.render(); } catch ( e ) { console.warn( e ); } await nextFrame(); }
		if ( rendus ) { try { await gpuFini(); } catch ( e ) { console.warn( e ); } }
		charge.finir( `${ id }:rendus` );
		for ( const o of culled ) o.frustumCulled = true;
		for ( const o of extra ) o.visible = false;
		inter.showAll( false ); docs.mesh.visible = false;

	}

	const chauffees = new Map();
	function relaisSon() {

		const r = { actif: false, differes: [] };
		r.son = new Proxy( {}, {
			get: ( _, k ) => { if ( ! r.actif ) return () => {}; const v = sound[ k ]; return typeof v === 'function' ? v.bind( sound ) : v; },
			set: ( _, k, v ) => { if ( r.actif ) sound[ k ] = v; else r.differes.push( [ k, v ] ); return true; },
		} );
		r.activer = () => { r.actif = true; for ( const [ k, v ] of r.differes ) sound[ k ] = v; r.differes.length = 0; };
		return r;

	}

	async function chauffer( id ) {

		const relais = relaisSon();
		const s = new J.salles[ id ]( { ...ctx, sound: relais.son } );
		await s.prefetch( J.neutres[ id ] );
		const surCamera = new Set( camera.children );
		const avant = { fog: scene.fog, env: scene.environment, k: scene.environmentIntensity };
		let a = null, items = [], aCamera = [];
		try {

			await charge.commencer( `${ id }:construction` );
			s.build();
			scene.add( s.group );
			a = ambiance( s );
			scene.fog = a.fog; scene.environment = a.env;
			if ( a.env ) scene.environmentIntensity = s.environmentIntensity ?? 0.9;
			if ( a.d ) scene.add( a.d.mesh );
			charge.finir( `${ id }:construction` );
			await compileAll( s, 2, id );

		} finally {

			if ( s.group ) { items = inter.retirerSous( s.group ); scene.remove( s.group ); }
			aCamera = camera.children.filter( ( o ) => ! surCamera.has( o ) );
			for ( const o of aCamera ) camera.remove( o );
			if ( a && a.d ) scene.remove( a.d.mesh );
			scene.fog = avant.fog; scene.environment = avant.env; scene.environmentIntensity = avant.k;

		}
		chauffees.set( id, { s, a, items, aCamera, relais } );

	}

	async function entrerSalle( id, params ) {

		const c = chauffees.get( id );
		if ( ! c || ! c.s.poserPartie ) return buildRoom( id, params );
		const s = c.s;
		await s.prefetch( params );
		if ( s.poserPartie() === false ) return buildRoom( id, params );
		chauffees.delete( id );
		c.relais.activer();
		s.sound = sound;
		inter.remettre( c.items );
		for ( const o of c.aCamera ) camera.add( o );
		installer( s, id, c.a );
		return s;

	}

	function libererChauffe( id ) {

		const c = chauffees.get( id );
		if ( ! c ) return;
		chauffees.delete( id );
		c.s.dispose( disposeTree, keep );
		if ( c.a.d ) disposeTree( c.a.d.mesh, keep );
		if ( c.a.env ) c.a.env.dispose();

	}

	const fade = ( on ) => { $( 'fondu' ).classList.toggle( 'on', on ); return sleep( 380 ); };

	const sasConsole = {
		el: $( 'sas-console' ), lines: [], n: 0, ok: false, timer: 0,
		start( lignes ) {

			const dots = ( t ) => t + ' ' + '.'.repeat( Math.max( 3, 29 - t.length ) ) + ' ';
			this.lines = [ lignes[ 0 ], dots( lignes[ 1 ] ) + 'OK', dots( lignes[ 2 ] ) ];
			this.n = 0; this.ok = false;
			const total = this.lines.join( '\n' ).length;
			clearInterval( this.timer );
			this.timer = setInterval( () => { this.n = Math.min( total, this.n + 3 ); this.draw(); if ( this.n >= total ) clearInterval( this.timer ); }, 20 );
			this.draw();

		},
		typed( i ) { const k = this.lines.slice( 0, i + 1 ).join( '\n' ).length; return until( () => this.n >= k, 5000 ); },
		draw() {

			const shown = this.lines.join( '\n' ).slice( 0, this.n ).split( '\n' );
			this.el.innerHTML = shown.map( ( t, i ) => `<span>${ t }${ i === shown.length - 1 ? ( this.ok ? 'OK' : '<i class="cur"></i>' ) : '' }</span>` ).join( '' );

		},
		done() { clearInterval( this.timer ); this.n = this.lines.join( '\n' ).length; this.ok = true; this.draw(); },
		clear() { clearInterval( this.timer ); this.el.textContent = ''; },
	};

	function checkTransit() {

		if ( transit || ! started || ! salle || ! salle.exit ) return;
		if ( salle.exit.wants( player ) ) transit = runTransit().catch( ( e ) => console.error( 'sas : ' + ( ( e && e.stack ) || e ) ) ).finally( () => { transit = null; } );

	}

	async function runTransit() {

		const from = salle, ex = from.exit, t0 = performance.now(), steps = {};
		const step = ( k ) => { steps[ k ] = Math.round( performance.now() - t0 ); };
		player.enabled = false;
		api.evenement( 'sas', { etape: 'cycle' } );
		const prep = from.exit.next();
		prep.catch( () => {} );
		await from.exit.close();
		step( 'fermee' );
		const tClosed = performance.now();
		if ( ex.cycle !== false ) sound.cycleSas( ex.center, 4.2 );
		let next;
		try { next = await prep; } catch ( e ) {

			await from.exit.reopen( e );
			player.enabled = true;
			return;

		}

		step( 'parametres' );
		await sleep( ex.attente ?? 900 );
		const lignes = ex.console ? ex.console( next ) : null;
		if ( lignes ) sasConsole.start( lignes );
		await fade( true );
		step( 'noir' );
		const tBlack = performance.now();
		if ( lignes ) await sasConsole.typed( 1 );
		holdRender = true;
		const tSwap = performance.now();
		try {

			disposeRoom();
			const s = await entrerSalle( next.id, next.params );
			s.spawn( player, true );
			player.update( 0, colliders, [] );
			await compileAll();
			libererChauffe( next.id );

		} catch ( e ) {

			holdRender = false; await fade( false ); sasConsole.clear();
			loadFailed( J.libelle( next.id ), e );
			player.enabled = true;
			return;

		}

		holdRender = false;
		const swapMs = performance.now() - tSwap;
		step( 'compilee' );
		for ( let i = 0; i < 3; i ++ ) await nextFrame();
		if ( lignes ) { await sasConsole.typed( 2 ); sasConsole.done(); }
		await sleep( Math.max( 300, 800 - ( performance.now() - tBlack ) ) );
		await sleep( Math.max( 0, ( ex.duree ?? 4200 ) - ( performance.now() - tClosed ) ) );
		step( 'clair' );
		if ( salle.enter ) salle.enter();
		player.enabled = true;
		await fade( false );
		sasConsole.clear();
		step( 'image' );
		const total = Math.round( performance.now() - t0 );
		api.evenement( 'sas', { etape: 'ouvert', duree_ms: total, salle_ms: Math.round( swapMs ) } );

	}

	await accueilP;
	if ( ! A.pret ) D.bloque = { titre: 'Jeu indisponible', texte: 'Le serveur n\'est pas prêt : prévenez l\'organisateur.' };
	if ( A.competition && A.fin !== null && serverNow() >= A.fin && A.joueur === null ) D.bloque = { titre: 'Épreuve terminée', texte: 'Les inscriptions sont closes.' };
	let decor = ! ( A.joueur !== null && serverNow() >= A.depart_joueur ) || ! A.pret;
	let premiere = J.fonds.debut.salle;
	try {

		if ( ! decor ) { const e = await api.etat(); if ( e ) applyState( e ); premiere = J.salle( st ); }
		charge.planifier( etapesSalles( premiere ) );
		for ( const id of aPreparer( premiere ) ) {

			try { await chauffer( id ); } catch ( e ) { console.warn( `préparation de la salle ${ id } :`, e ); charge.retirer( `${ id }:` ); }

		}
		await charge.commencer( `${ premiere }:construction` );
		if ( decor ) {

			const f = J.fonds.debut;
			await buildRoom( f.salle, f.params );
			vueFond = f;

		} else {

			const s = await buildRoom( premiere );
			s.spawn( player, false );

		}
		charge.finir( `${ premiere }:construction` );

	} catch ( e ) { loadFailed( 'Scène', e ); await bloquer( 'Chargement impossible', 'La scène ne se construit pas : rechargez la page.', e ); }

	let entree = null;
	const peutEntrer = () => ready && ! started && ! entree && ! finMontree && [ 'pret', 'reprise' ].includes( etatDebut() );
	function entrer() {

		if ( entree || started ) return entree;
		entree = ( async () => {

			try {

				if ( ! A.competition && A.joueur === null ) { await api.entrer( null ); A.joueur = ''; }
				const e = await api.etat();
				if ( e ) applyState( e );
				if ( decor ) {

					await fade( true );
					holdRender = true;
					try {

						const id = J.salle( st ), surPlace = salle && salleId === id && salle.poserPartie;
						if ( ! surPlace ) disposeRoom();
						let s = null;
						for ( let essai = 0; ! s; essai ++ ) {

							try {

								if ( surPlace ) { await salle.prefetch(); salle.poserPartie(); s = salle; } else s = await buildRoom( id );

							} catch ( err ) { if ( essai >= 12 || ! /départ/i.test( err.message ) ) throw err; await sleep( 500 ); }

						}
						s.spawn( player, false );
						player.update( 0, colliders, [] );
						await compileAll();
						libererChauffe( id );
						decor = false;

					} finally { holdRender = false; }
					for ( let i = 0; i < 3; i ++ ) await nextFrame();

				}
				begin();
				await fade( false );

			} catch ( err ) {

				console.error( err );
				holdRender = false; await fade( false );
				entree = null;
				D.erreur = { titre: 'Entrée impossible', texte: err.message };
				majDebut();
				setTimeout( () => { D.erreur = null; majDebut(); }, 6000 );

			}

		} )();
		return entree;

	}

	const enMain = () => ( ! docs.reading && salle && salle.enMain ? salle.enMain() : null );
	function pickNow() { if ( enMain() ) return null; scene.updateMatrixWorld(); camera.updateMatrixWorld(); return inter.pick( camera ); }

	const lastNoTarget = { t: 0 };
	function noTarget( type, cur ) {

		const now = performance.now();
		if ( now - lastNoTarget.t < 1000 ) return;
		lastNoTarget.t = now;
		api.evenement( type, cur ? { hors_portee: cur.id, distance_m: + cur.distance.toFixed( 2 ) } : {} );

	}

	function pressE() {

		if ( salle && salle.pressE && salle.pressE() ) return 'salle';
		const cur = pickNow();
		if ( ! cur || ! cur.inRange || ! cur.enabled ) { noTarget( 'e_sans_cible', cur ); return null; }
		cur.item.onE();
		return cur.id;

	}

	function onPaste( text ) {

		if ( ! started ) return null;
		const cur = pickNow();
		if ( cur && cur.item.onPaste && cur.inRange && cur.enabled ) { cur.item.onPaste( text ); return cur.id; }
		feedback( J.collageSansCible( st ), 'warn' );
		noTarget( 'collage_sans_cible', cur );
		return null;

	}

	const catcher = $( 'catcher' );
	const focusCatcher = () => { if ( started && document.activeElement !== catcher ) catcher.focus( { preventScroll: true } ); };
	const releaseCatcher = () => { if ( document.activeElement === catcher ) catcher.blur(); };
	const isMod = ( e ) => e.key === 'Meta' || e.key === 'OS' || e.key === 'Control';
	addEventListener( 'keydown', ( e ) => {

		if ( ! started || e.target.id === 'ui-pseudo' ) return;
		if ( isMod( e ) || e.metaKey || e.ctrlKey ) focusCatcher();
		else releaseCatcher();

	}, true );
	addEventListener( 'keyup', ( e ) => { if ( isMod( e ) ) releaseCatcher(); }, true );
	addEventListener( 'blur', releaseCatcher );
	catcher.addEventListener( 'keydown', ( e ) => { if ( ! e.ctrlKey && ! e.metaKey && ( e.key.length === 1 || [ 'Enter', 'Backspace', 'Tab', 'Delete' ].includes( e.key ) ) ) e.preventDefault(); } );
	catcher.addEventListener( 'input', () => { catcher.value = ''; } );
	let pasteSeen = 0;
	document.addEventListener( 'paste', ( e ) => {

		if ( ! started || e.target.id === 'ui-pseudo' ) return;
		e.preventDefault();
		pasteSeen = performance.now();
		onPaste( ( e.clipboardData || window.clipboardData ).getData( 'text' ) );

	} );
	addEventListener( 'keydown', ( e ) => {

		if ( ! started || lettre( e ) !== 'V' || ! ( e.ctrlKey || e.metaKey ) || e.target.id === 'ui-pseudo' ) return;
		const t = performance.now();
		setTimeout( () => {

			if ( pasteSeen >= t ) return;
			focusCatcher();
			feedback( `Collage non reçu : réessayez. Sinon : Échap, un clic, puis ${ PASTE_KEY }.`, 'warn', 6000 );
			api.evenement( 'collage_non_recu', { verrou: !! document.pointerLockElement } );

		}, 700 );

	}, true );

	function toggleFlash() {

		flashOn = ! flashOn;
		flash.intensity = flashOn ? FLASH_I : 0;
		cone.on.value = flashOn ? 1 : 0;
		if ( dust ) dust.U.flashOn.value = flashOn ? 1 : 0;
		sound.flashClick( camera.position );

	}

	const hud = new Hud( $( 'hud' ) );
	hud.visible = false;
	if ( hud.visible ) $( 'hud' ).style.display = '';

	renderer.domElement.addEventListener( 'mousedown', ( e ) => {

		if ( ! started || document.body.classList.contains( 'fin' ) || e.button !== 0 ) return;
		if ( ! player.locked ) { player.lock(); return; }
		pressE();

	} );

	addEventListener( 'wheel', ( e ) => {

		if ( ! started || ! salle || ! salle.wheel ) return;
		const cur = inter.current;
		if ( cur && cur.inRange && cur.enabled ) salle.wheel( cur, e.deltaY < 0 ? 1 : - 1 );

	}, { passive: true } );

	addEventListener( 'keydown', ( e ) => {

		if ( e.target.id === 'ui-pseudo' || e.repeat || e.ctrlKey || e.metaKey || e.altKey ) return;
		if ( started && ! finMontree && salle && salle.key && salle.key( e ) ) { e.preventDefault(); return; }
		if ( e.key === 'Enter' && peutEntrer() ) { player.lock(); entrer(); return; }
		const l = lettre( e );
		if ( l === 'E' && started && ! finMontree ) pressE();
		if ( l === 'F' ) toggleFlash();
		if ( l === 'H' && started && ! finMontree ) { ui.commandes( ! ui.commandesOuvertes ); if ( rappelH ) { ui.rappel( false ); rappelH = null; } }
		if ( l === 'M' ) sound.basculer();

	} );

	document.addEventListener( 'pointerlockchange', () => {

		if ( ! started || finMontree ) return;
		showPause( ! player.locked );
		api.evenement( player.locked ? 'reprise' : 'souris_liberee' );

	} );

	function showPause( on ) {

		$( 'pause' ).classList.toggle( 'hidden', ! on );
		document.body.classList.toggle( 'paused', on );

	}

	function begin() {

		if ( ! ready || started ) return;
		started = true;
		entrerUi();
		sound.start();
		if ( ! player.locked ) showPause( true );

	}

	function entrerUi() {

		ui.fermerDebut();
		vueFond = null;
		const cle = `socle.rappelH.${ J.nom }`;
		let vu = false; try { vu = localStorage.getItem( cle ) === '1'; localStorage.setItem( cle, '1' ); } catch ( e ) {   }
		if ( ! vu ) { ui.rappel( true ); rappelH = { x: player.pos.x, z: player.pos.z, t: 0 }; }

	}

	ui.el.debut.addEventListener( 'click', ( e ) => { if ( e.target.closest( 'input' ) || ! peutEntrer() ) return; player.lock(); entrer(); } );
	const premierGeste = () => { sound.start(); removeEventListener( 'keydown', premierGeste, true ); removeEventListener( 'pointerdown', premierGeste, true ); };
	addEventListener( 'keydown', premierGeste, true ); addEventListener( 'pointerdown', premierGeste, true );

	addEventListener( 'resize', () => {

		camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
		renderer.setSize( innerWidth, innerHeight );

	} );

	const kbd = ( k ) => `<kbd>${ k }</kbd>`;
	const _b = new THREE.Box3(), _bm = new THREE.Box3(), _p = new THREE.Vector3();
	function screenSide( item ) {

		_b.makeEmpty();
		for ( const z of item.zoneMeshes ) { z.updateWorldMatrix( true, false ); if ( ! z.geometry.boundingBox ) z.geometry.computeBoundingBox(); _b.union( _bm.copy( z.geometry.boundingBox ).applyMatrix4( z.matrixWorld ) ); }
		let xMax = - Infinity, yMin = Infinity, yMax = - Infinity;
		for ( let i = 0; i < 8; i ++ ) {

			_p.set( i & 1 ? _b.max.x : _b.min.x, i & 2 ? _b.max.y : _b.min.y, i & 4 ? _b.max.z : _b.min.z ).project( camera );
			xMax = Math.max( xMax, _p.x ); yMin = Math.min( yMin, _p.y ); yMax = Math.max( yMax, _p.y );

		}
		const x = ( xMax + 1 ) / 2 * innerWidth + 18, y = ( 1 - ( yMin + yMax ) / 2 ) / 2 * innerHeight;
		if ( x > innerWidth - 320 || y < 60 || y > innerHeight - 110 ) return { place: 'bas' };
		return { place: 'cote', x, y };

	}

	function renderPrompt( cur ) {

		const on = cur && cur.inRange && cur.enabled;
		const html = on ? `<b>${ cur.item.name }</b>` + cur.st.actions.map( ( [ k, t ] ) => `<br>${ kbd( k ) } : ${ t }` ).join( '' ) : '';
		const p = $( 'prompt' ), f = $( 'feedback' );
		if ( p.innerHTML !== html ) p.innerHTML = html;
		const side = on && cur.item.screen && ! docs.reading ? screenSide( cur.item ) : null;
		placement = side ? side.place : '';
		if ( side && side.place === 'cote' ) for ( const el of [ p, f ] ) { el.style.setProperty( '--x', `${ Math.round( side.x ) }px` ); el.style.setProperty( '--y', `${ Math.round( side.y ) }px` ); }
		p.className = html ? 'on' + ( placement ? ' ' + placement : '' ) : '';
		f.classList.toggle( 'cote', placement === 'cote' ); f.classList.toggle( 'bas', placement === 'bas' );
		$( 'crosshair' ).className = on && ! cur.tenu ? 'hot' : '';

	}

	const firstHover = new Set();
	let hoverOn = true;

	player.update( 0, colliders, [] );
	await compileAll( salle, 2, premiere );
	renderer.domElement.style.visibility = '';
	ready = true;
	if ( st ) applyState( st );
	charge.terminer();
	await sleep( 250 );
	D.charge = true;
	if ( ! finMontree ) {

		if ( A.competition && A.fin !== null && serverNow() >= A.fin && A.joueur !== null && ! D.bloque ) montrerFin( { etat: A.fini ? 'fini' : 'finie', instant: true } );
		else majDebut();

	}

	let dernierEtat = null;
	const bipDepart = () => { if ( sound.ok && sound.ok() ) { sound.tone( sound.master, { f0: 880, dur: 0.12, a: 0.16 } ); sound.tone( sound.master, { f0: 1320, t0: 0.16, dur: 0.2, a: 0.16 } ); } };
	function tickDebut() {

		if ( ! D.charge || started || finMontree || ui.el.debut.hidden || ! A ) return;
		const e = etatDebut(), t = serverNow();
		if ( e !== dernierEtat ) { if ( dernierEtat === 'attente' && e === 'pret' ) bipDepart(); dernierEtat = e; majDebut(); }
		let titre = J.onglet;
		if ( A.competition && A.depart !== null && t < A.depart ) { const d = chronoUi( Math.ceil( ( A.depart - t ) / 1000 ) ); ui.maj( 'decompte', d ); titre = `Départ dans ${ d } · ${ J.onglet }`; } else if ( A.competition && e === 'pret' ) titre = `Départ donné · ${ J.onglet }`;
		ui.maj( 'temps', chronoUi( tempsDebut() ) );
		if ( document.title !== titre ) document.title = titre;

	}
	setInterval( () => {

		if ( document.hidden ) tickDebut();
		if ( ! A || started || finMontree || ui.el.debut.hidden ) return;
		const saut = Math.abs( Date.now() - performance.now() - ecartHorloge ) > 2000;
		if ( saut || performance.now() - derniereSync > SYNC_MS ) lireAccueil().then( () => majDebut() ).catch( () => { derniereSync = performance.now(); } );

	}, 1000 );

	const tmp = new THREE.Vector3(), fwd = new THREE.Vector3(), up = new THREE.Vector3();
	const clock = new THREE.Timer();
	let tRendu = - 1;
	const _o = new THREE.Vector3(), _o2 = new THREE.Vector3(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
	const calme = matchMedia( '(prefers-reduced-motion: reduce)' );
	function poserVueFond( t ) {

		const V = vueFond.vues;
		if ( ! V || ! V.length ) return;
		const a = V[ 0 ], b = V[ 1 ] || V[ 0 ];
		const u = V.length > 1 && ! calme.matches ? 0.5 - 0.5 * Math.cos( ( vueFond.t ?? t ) * Math.PI * 2 / ( vueFond.periode || 60 ) ) : 0;
		_o.fromArray( a.oeil ).lerp( _o2.fromArray( b.oeil ), u );
		_v.fromArray( a.vise ).lerp( _v2.fromArray( b.vise ), u );
		camera.position.copy( _o ); camera.lookAt( _v ); camera.updateMatrixWorld();

	}

	function frame() {

		clock.update();
		const rawDt = clock.getDelta(), dt = Math.min( rawDt, 0.05 ), t = clock.getElapsed();
		player.update( dt, colliders, salle && salle.obstacles ? salle.obstacles() : [] );
		if ( salle ) salle.update( dt, t );
		checkTransit();
		if ( started ) chronoTick();
		if ( vueFond ) poserVueFond( t );
		tickDebut();
		if ( rappelH ) {

			if ( ! rappelH.t && Math.hypot( player.pos.x - rappelH.x, player.pos.z - rappelH.z ) > 0.3 ) rappelH.t = t;
			if ( rappelH.t ) { const u = ( t - rappelH.t - 1 ) / 0.6; ui.el.rappel.style.opacity = String( Math.max( 0, Math.min( 1, 1 - u ) ) ); if ( u >= 1 ) { ui.rappel( false ); ui.el.rappel.style.opacity = ''; rappelH = null; } }

		}

		camera.getWorldDirection( fwd );
		flashDir.lerp( fwd, 1 - Math.exp( - dt * 16 ) ).normalize();
		tmp.set( 0.17, - 0.2, - 0.05 ).applyQuaternion( camera.quaternion ).add( camera.position );
		flash.position.copy( tmp );
		flash.target.position.copy( tmp ).addScaledVector( flashDir, 4 );
		flash.target.updateMatrixWorld();
		cone.mesh.position.copy( tmp );
		cone.mesh.lookAt( tmp.clone().sub( flashDir ) );
		if ( dust ) { dust.U.flashPos.value.copy( tmp ); dust.U.flashDir.value.copy( flashDir ); }

		const tenu = enMain();
		const cur = inter.update( camera, started && hoverOn && ! transit && ! docs.reading && ! tenu, t );
		renderPrompt( docs.reading ? { inRange: true, enabled: true, item: { name: docs.title || 'Document' }, st: { actions: [ [ 'E', 'ranger' ] ] } } : tenu ? { ...tenu, tenu: true } : cur );
		if ( cur && cur.inRange && ! firstHover.has( cur.id ) ) { firstHover.add( cur.id ); api.evenement( 'premier_survol', { objet: cur.id, distance_m: + cur.distance.toFixed( 2 ) } ); }

		camera.getWorldDirection( fwd ); up.set( 0, 1, 0 ).applyQuaternion( camera.quaternion );
		sound.listener( camera.position, fwd, up );

		const lent = ! started && ! ui.el.debut.hidden;
		if ( ! holdRender && ( ! lent || t - tRendu >= 1 / 30 - 0.002 ) ) { pipeline.render(); frames ++; tRendu = t; }

		hud.frame( rawDt );
		hud.update( {
			backend, quality: `unique ×${ GFX.pr }`,
			drawCalls: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles,
			res: `${ renderer.domElement.width }×${ renderer.domElement.height } (×${ renderer.getPixelRatio().toFixed( 2 ) })`,
			input: { held: [ ...player.held ], trace: player.trace, rev: INPUT_REV },
		} );

	}

	renderer.setAnimationLoop( frame );

}
