import * as THREE from 'three/webgpu';
import { Sound } from '/commun/son.js';

export class SonPhare extends Sound {

	constructor() {

		super();
		this.journal = [];
		this.gouttes = [];
		this.suintement = null;

	}

	note( nom ) { this.journal.push( { nom, t: performance.now() } ); if ( this.journal.length > 500 ) this.journal.shift(); }

	ambience() {

		const ctx = this.ctx, t = ctx.currentTime;
		const mer = this.src( this.brownBuf );
		const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 240;
		const g = ctx.createGain(); g.gain.value = 0.3;
		mer.connect( lp ).connect( g ).connect( this.master ); mer.start( t );
		const houle = ctx.createOscillator(); houle.frequency.value = 0.09;
		const hg = ctx.createGain(); hg.gain.value = 0.16; houle.connect( hg ).connect( g.gain ); houle.start( t );
		const filtre = ctx.createOscillator(); filtre.frequency.value = 0.09;
		const fg = ctx.createGain(); fg.gain.value = 120; filtre.connect( fg ).connect( lp.frequency ); filtre.start( t );
		const vent = this.src( this.noiseBuf );
		const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 620; bp.Q.value = 3;
		const vg = ctx.createGain(); vg.gain.value = 0.012;
		vent.connect( bp ).connect( vg ).connect( this.master ); vent.start( t );
		const souffle = ctx.createOscillator(); souffle.frequency.value = 0.05;
		const sg = ctx.createGain(); sg.gain.value = 0.009; souffle.connect( sg ).connect( vg.gain ); souffle.start( t );
		this.planifier( 'coupDeMer', 9000, 16000 );
		this.planifier( 'grincement', 14000, 30000 );
		this.planifier( 'goutteAuHasard', 1800, 5200 );
		if ( this.suintement ) this.eauQuiSuinte( this.suintement );

	}

	planifier( nom, a, b ) {

		setTimeout( () => { if ( this.ctx && this.ctx.state === 'running' && ! this.muted ) this[ nom ](); this.planifier( nom, a, b ); }, a + Math.random() * ( b - a ) );

	}

	coupDeMer() {

		const o = this.at( new THREE.Vector3( - 8, 0.5, 0 ), 1.6 );
		this.burst( o, { f: 140, q: 0.7, type: 'lowpass', dur: 1.4, a: 0.9 } );
		this.tone( o, { f0: 52, f1: 34, dur: 1.6, a: 0.35, attack: 0.05 } );
		this.burst( o, { f: 1400, q: 0.5, dur: 2.2, a: 0.09, t0: 0.3 } );

	}

	grincement() {

		const ctx = this.ctx, t = ctx.currentTime, d = 1.2 + Math.random() * 1.6;
		const o = this.at( new THREE.Vector3( ( Math.random() - 0.5 ) * 8, 4.8, ( Math.random() - 0.5 ) * 6 ), 0.7 );
		const n = this.src( this.noiseBuf, false );
		const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 22;
		bp.frequency.setValueAtTime( 420 + Math.random() * 300, t ); bp.frequency.linearRampToValueAtTime( 260 + Math.random() * 120, t + d );
		const g = ctx.createGain(); g.gain.setValueAtTime( 0, t ); g.gain.linearRampToValueAtTime( 0.5, t + 0.25 ); g.gain.linearRampToValueAtTime( 0, t + d );
		n.connect( bp ).connect( g ).connect( o ); n.start( t, Math.random() * 3 ); n.stop( t + d + 0.1 );

	}

	goutteAuHasard() { if ( this.gouttes.length ) this.drip( this.gouttes[ Math.floor( Math.random() * this.gouttes.length ) ] ); }

	eauQuiSuinte( pos ) {

		if ( ! this.ctx || this.filet ) return;
		const ctx = this.ctx, o = this.at( pos, 0.6 );
		const n = this.src( this.noiseBuf );
		const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 1.4;
		const g = ctx.createGain(); g.gain.value = 0.05;
		const lfo = ctx.createOscillator(); lfo.type = 'triangle'; lfo.frequency.value = 3.1;
		const lg = ctx.createGain(); lg.gain.value = 0.025; lfo.connect( lg ).connect( g.gain ); lfo.start();
		n.connect( bp ).connect( g ).connect( o ); n.start();
		this.filet = { n, lfo };

	}

	arreterSalle( { garderMoteur = false } = {} ) {

		if ( this.filet ) { try { this.filet.n.stop(); this.filet.lfo.stop(); } catch ( e ) {   } this.filet = null; }
		if ( ! garderMoteur ) this.moteur( false );
		this.gouttes = []; this.suintement = null;

	}

	moteur( actif, pos, { lointain = false } = {} ) {

		if ( ! actif && ! this.moteurEnMarche ) return;
		this.moteurEnMarche = actif;
		this.note( actif ? 'moteur+' : 'moteur-' );
		if ( ! this.ok() ) return;
		const ctx = this.ctx;
		if ( actif && ! this.moteurPont ) {

			const o = this.at( pos, lointain ? 0.5 : 0.9 );
			const s = ctx.createOscillator(); s.type = 'sawtooth'; s.frequency.value = lointain ? 44 : 58;
			const s2 = ctx.createOscillator(); s2.type = 'square'; s2.frequency.value = lointain ? 88 : 116;
			const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = lointain ? 200 : 520;
			const g = ctx.createGain(); g.gain.setValueAtTime( 0.0001, ctx.currentTime ); g.gain.exponentialRampToValueAtTime( lointain ? 0.12 : 0.2, ctx.currentTime + 0.18 );
			const g2 = ctx.createGain(); g2.gain.value = 0.25;
			s.connect( lp ); s2.connect( g2 ).connect( lp ); lp.connect( g ).connect( o );
			s.start(); s2.start();
			this.moteurPont = { s, s2, g, lp, o, lointain };

		} else if ( ! actif && this.moteurPont ) {

			const { s, s2, g } = this.moteurPont, t = ctx.currentTime;
			g.gain.cancelScheduledValues( t ); g.gain.setTargetAtTime( 0.0001, t, 0.06 );
			s.stop( t + 0.4 ); s2.stop( t + 0.4 );
			this.moteurPont = null;

		}

	}

	vitesse( v ) {

		const m = this.moteurPont;
		if ( ! m || ! this.ctx ) return;
		const t = this.ctx.currentTime, k = Math.min( 1, Math.abs( v ) / 2.4 );
		m.s.frequency.setTargetAtTime( ( m.lointain ? 44 : 58 ) * ( 1 + 0.55 * k ), t, 0.05 );
		m.s2.frequency.setTargetAtTime( ( m.lointain ? 88 : 116 ) * ( 1 + 0.55 * k ), t, 0.05 );
		m.lp.frequency.setTargetAtTime( ( m.lointain ? 200 : 520 ) * ( 1 + 0.8 * k ), t, 0.05 );

	}

	placer( pos ) { const m = this.moteurPont; if ( m && m.o.parent === undefined && this.ctx ) {   } }

	chaine( pos, duree ) {

		this.note( 'chaine' );
		if ( ! this.ok() ) return;
		const o = this.ctx.createGain(); o.connect( this.at( pos, 0.5 ) );
		const n = Math.max( 2, Math.round( duree * 14 ) );
		for ( let i = 0; i < n; i ++ ) this.burst( o, { f: 3200 + Math.random() * 1400, q: 9, dur: 0.03, a: 0.05 + Math.random() * 0.04, t0: i * duree / n } );
		this.chaineEnCours = o;

	}

	arreterChaine() {

		this.note( 'chaine-' );
		const o = this.chaineEnCours;
		this.chaineEnCours = null;
		if ( o && this.ctx ) o.gain.setTargetAtTime( 0, this.ctx.currentTime, 0.02 );

	}

	frein( pos ) { this.note( 'frein' ); if ( ! this.ok() ) return; const o = this.at( pos, 0.6 ); this.burst( o, { f: 2600, q: 3, dur: 0.08, a: 0.18 } ); this.burst( o, { f: 600, q: 1, type: 'lowpass', dur: 0.1, a: 0.3, t0: 0.02 } ); }

	prise( pos ) { this.note( 'prise' ); if ( ! this.ok() ) return; const o = this.at( pos, 0.9 ); this.burst( o, { f: 1700, q: 5, dur: 0.07, a: 0.35 } ); this.burst( o, { f: 500, q: 1, type: 'lowpass', dur: 0.12, a: 0.45, t0: 0.03 } ); this.tone( o, { f0: 120, f1: 80, dur: 0.15, a: 0.2, t0: 0.03 } ); }

	pose( pos, k = 1 ) {

		this.note( 'pose' );
		if ( ! this.ok() ) return;
		const o = this.at( pos, 0.9 + 0.12 * k );
		this.burst( o, { f: 260, q: 1.2, type: 'lowpass', dur: 0.22, a: 0.85 } );
		this.tone( o, { f0: 78 - 4 * k, f1: 48, dur: 0.28, a: 0.38 } );
		this.burst( o, { f: 1300, q: 2.5, dur: 0.06, a: 0.2, t0: 0.01 } );
		this.burst( o, { f: 420, q: 2, dur: 0.08, a: 0.25, t0: 0.11 } );

	}

	remise( pos ) { this.note( 'remise' ); if ( ! this.ok() ) return; const o = this.at( pos, 0.8 ); this.burst( o, { f: 300, q: 0.8, dur: 0.7, a: 0.4 } ); this.burst( o, { f: 220, q: 1, type: 'lowpass', dur: 0.25, a: 0.6, t0: 0.65 } ); }

	levier( pos ) { this.note( 'levier' ); this.clunk( pos ); if ( this.ok() ) this.burst( this.at( pos, 0.5 ), { f: 2200, q: 4, dur: 0.04, a: 0.2 } ); }
	selecteur( pos ) { this.note( 'selecteur' ); if ( ! this.ok() ) return; const o = this.at( pos, 0.7 ); this.burst( o, { f: 1500, q: 3, dur: 0.05, a: 0.4 } ); this.tone( o, { type: 'square', f0: 190, dur: 0.05, a: 0.08 } ); }
	cran( pos ) { this.note( 'cran' ); if ( ! this.ok() ) return; const o = this.at( pos, 0.6 ); this.burst( o, { f: 2800, q: 5, dur: 0.03, a: 0.3 } ); }
	livraison( pos ) { this.note( 'livraison' ); this.clunk( pos ); }
	manivelle( pos ) { this.note( 'manivelle' ); if ( ! this.ok() ) return; const o = this.at( pos, 0.8 ); for ( let i = 0; i < 6; i ++ ) this.burst( o, { f: 1700, q: 6, dur: 0.05, a: 0.3, t0: i * 0.28 } ); }
	trappe( pos, duree ) { this.note( 'trappe' ); if ( ! this.ok() ) return; this.hatchClose( pos, duree ); }
	trappeOuverture( pos, duree ) {

		this.note( 'trappe ouverte' );
		if ( ! this.ok() ) return;
		const o = this.at( pos, 1.0 );
		this.burst( o, { f: 2400, q: 5, dur: 0.04, a: 0.5 } );
		this.burst( o, { f: 600, q: 1, type: 'lowpass', dur: 0.12, a: 0.6, t0: 0.02 } );
		this.tone( o, { type: 'sawtooth', f0: 210, f1: 150, t0: 0.15, dur: duree * 0.55, a: 0.05, attack: 0.1 } );
		this.tone( o, { type: 'sawtooth', f0: 160, f1: 120, t0: 0.15 + duree * 0.5, dur: duree * 0.45, a: 0.06, attack: 0.05 } );
		this.burst( o, { f: 900, q: 9, dur: duree * 0.9, a: 0.07, t0: 0.12 } );
		this.burst( o, { f: 260, q: 1, type: 'lowpass', dur: duree * 0.8, a: 0.15, t0: 0.2 } );

	}
	trappeButee( pos ) {

		this.note( 'trappe en butée' );
		if ( ! this.ok() ) return;
		const o = this.at( pos, 1.0 );
		this.burst( o, { f: 220, q: 1, type: 'lowpass', dur: 0.3, a: 0.95 } );
		this.tone( o, { f0: 75, f1: 45, dur: 0.32, a: 0.35 } );
		this.burst( o, { f: 1300, q: 2, dur: 0.06, a: 0.3, t0: 0.01 } );
		this.burst( o, { f: 3200, q: 0.7, dur: 0.8, a: 0.05, t0: 0.08 } );

	}
	barreau( pos ) { this.note( 'barreau' ); if ( ! this.ok() ) return; const o = this.at( pos, 0.6 ); this.burst( o, { f: 2300, q: 7, dur: 0.04, a: 0.22 } ); this.burst( o, { f: 500, q: 1, type: 'lowpass', dur: 0.06, a: 0.3 } ); }

	sonnette( pos ) { this.note( 'sonnette' ); if ( ! this.ok() ) return; const o = this.at( pos, 1.0 ); this.tone( o, { f0: 1480, dur: 0.7, a: 0.16, attack: 0.003 } ); this.tone( o, { f0: 2960, dur: 0.35, a: 0.05, attack: 0.003 } ); this.tone( o, { f0: 1175, t0: 0.32, dur: 0.9, a: 0.16, attack: 0.003 } ); this.tone( o, { f0: 2350, t0: 0.32, dur: 0.4, a: 0.05, attack: 0.003 } ); }
	volet( pos, dur ) { this.note( 'volet' ); if ( ! this.ok() ) return; const o = this.at( pos, 0.9 ); this.burst( o, { f: 1700, q: 1.6, dur, a: 0.14 } ); for ( let i = 0; i < 7; i ++ ) this.burst( o, { f: 2600, q: 6, dur: 0.025, a: 0.12, t0: i * dur / 7 } ); this.burst( o, { f: 500, q: 1, type: 'lowpass', dur: 0.1, a: 0.4, t0: dur } ); }
	voletFerme( pos ) { this.note( 'volet fermé' ); if ( ! this.ok() ) return; const o = this.at( pos, 0.9 ); this.burst( o, { f: 1700, q: 1.6, dur: 0.45, a: 0.12 } ); this.burst( o, { f: 420, q: 1, type: 'lowpass', dur: 0.16, a: 0.7, t0: 0.45 } ); this.tone( o, { f0: 110, f1: 70, t0: 0.45, dur: 0.15, a: 0.2 } ); }

	sonnerie( pos ) {

		this.note( 'sonnerie' );
		if ( ! this.ok() ) return;
		const o = this.at( pos, 0.9 );
		for ( const [ debut, fin ] of [ [ 0, 0.9 ], [ 1.15, 2.05 ] ] ) for ( let t0 = debut; t0 < fin; t0 += 1 / 13 ) {

			this.tone( o, { f0: 2240, t0, dur: 0.28, a: 0.045, attack: 0.002 } );
			this.tone( o, { f0: 3390, t0, dur: 0.12, a: 0.018, attack: 0.002 } );
			this.burst( o, { f: 4200, q: 4, dur: 0.012, a: 0.06, t0 } );

		}

	}

	loquet( pos ) { this.note( 'loquet' ); if ( ! this.ok() ) return; const o = this.at( pos, 0.7 ); this.burst( o, { f: 2900, q: 6, dur: 0.025, a: 0.4 } ); this.burst( o, { f: 1100, q: 3, dur: 0.04, a: 0.25, t0: 0.015 } ); }
	bois( pos, k ) { this.note( 'bois' ); if ( ! this.ok() ) return; k = Math.min( 1, k ); const o = this.at( pos, 0.9 ); this.burst( o, { f: 380, q: 1, type: 'lowpass', dur: 0.14, a: 0.7 * k } ); this.burst( o, { f: 1500, q: 2.5, dur: 0.04, a: 0.35 * k } ); this.tone( o, { f0: 160, f1: 95, dur: 0.09, a: 0.25 * k } ); }
	cuir( pos, k ) { this.note( 'cuir' ); if ( ! this.ok() ) return; k = Math.min( 1, k ); const o = this.at( pos, 0.8 ); this.burst( o, { f: 260, q: 1, type: 'lowpass', dur: 0.1, a: 0.55 * k } ); this.tone( o, { f0: 115, f1: 70, dur: 0.08, a: 0.2 * k } ); }
	charniereGrince( pos, dur ) { this.note( 'charnière' ); if ( ! this.ok() ) return; const o = this.at( pos, 0.5 ); this.tone( o, { type: 'sawtooth', f0: 520, f1: 610, dur, a: 0.02, attack: 0.05 } ); this.burst( o, { f: 900, q: 12, dur, a: 0.05 } ); }
	glisse( pos, dur ) { this.note( 'glisse' ); if ( ! this.ok() ) return; const o = this.at( pos, 0.6 ); this.burst( o, { f: 2200, q: 1.2, dur, a: 0.08 } ); this.burst( o, { f: 260, q: 1, type: 'lowpass', dur, a: 0.18 } ); }

}
