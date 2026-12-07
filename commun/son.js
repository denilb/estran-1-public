export class Sound {

	constructor() { this.ctx = null; this.muted = false; }

	basculer() { this.muted = ! this.muted; if ( this.master ) this.master.gain.value = this.muted ? 0 : 0.8; return this.muted; }

	start() {

		if ( this.ctx ) { this.ctx.resume(); return; }
		const AC = window.AudioContext || window.webkitAudioContext;
		if ( ! AC ) return;
		const ctx = this.ctx = new AC();
		this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.8;
		const comp = ctx.createDynamicsCompressor(); comp.threshold.value = - 14; comp.ratio.value = 4;
		this.master.connect( comp ).connect( ctx.destination );
		this.noiseBuf = this.makeNoise( 4, 'white' );
		this.brownBuf = this.makeNoise( 6, 'brown' );
		this.ambience();

	}

	makeNoise( sec, type ) {

		const ctx = this.ctx, n = ctx.sampleRate * sec, b = ctx.createBuffer( 1, n, ctx.sampleRate ), d = b.getChannelData( 0 );
		let last = 0;
		for ( let i = 0; i < n; i ++ ) {

			const w = Math.random() * 2 - 1;
			if ( type === 'brown' ) { last = ( last + 0.02 * w ) / 1.02; d[ i ] = last * 3.5; } else d[ i ] = w;

		}

		return b;

	}

	src( buf, loop = true ) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = loop; return s; }

	ambience() {}

	listener( p, F, U ) {

		if ( ! this.ctx ) return;
		const L = this.ctx.listener;
		if ( L.positionX ) {

			const t = this.ctx.currentTime;
			L.positionX.setTargetAtTime( p.x, t, 0.02 ); L.positionY.setTargetAtTime( p.y, t, 0.02 ); L.positionZ.setTargetAtTime( p.z, t, 0.02 );
			L.forwardX.setTargetAtTime( F.x, t, 0.02 ); L.forwardY.setTargetAtTime( F.y, t, 0.02 ); L.forwardZ.setTargetAtTime( F.z, t, 0.02 );
			L.upX.setTargetAtTime( U.x, t, 0.02 ); L.upY.setTargetAtTime( U.y, t, 0.02 ); L.upZ.setTargetAtTime( U.z, t, 0.02 );

		} else { L.setPosition( p.x, p.y, p.z ); L.setOrientation( F.x, F.y, F.z, U.x, U.y, U.z ); }

	}

	at( pos, gain = 1 ) {

		const ctx = this.ctx;
		const p = ctx.createPanner();
		p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 0.8; p.rolloffFactor = 1.3;
		if ( p.positionX ) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition( pos.x, pos.y, pos.z );
		const g = ctx.createGain(); g.gain.value = gain;
		g.connect( p ).connect( this.master );
		return g;

	}

	tone( out, { type = 'sine', f0, f1 = f0, t0 = 0, dur, a = 0.3, attack = 0.005 } ) {

		const ctx = this.ctx, t = ctx.currentTime + t0;
		const o = ctx.createOscillator(); o.type = type;
		o.frequency.setValueAtTime( f0, t ); if ( f1 !== f0 ) o.frequency.exponentialRampToValueAtTime( f1, t + dur );
		const g = ctx.createGain(); g.gain.setValueAtTime( 0, t ); g.gain.linearRampToValueAtTime( a, t + attack ); g.gain.exponentialRampToValueAtTime( 0.0008, t + dur );
		o.connect( g ).connect( out ); o.start( t ); o.stop( t + dur + 0.05 );

	}

	burst( out, { f = 800, q = 1, type = 'bandpass', dur = 0.1, a = 0.3, t0 = 0 } ) {

		const ctx = this.ctx, t = ctx.currentTime + t0;
		const n = this.src( this.noiseBuf, false );
		const bp = ctx.createBiquadFilter(); bp.type = type; bp.frequency.value = f; bp.Q.value = q;
		const g = ctx.createGain(); g.gain.setValueAtTime( a, t ); g.gain.exponentialRampToValueAtTime( 0.0008, t + dur );
		n.connect( bp ).connect( g ).connect( out ); n.start( t, Math.random() * 3 ); n.stop( t + dur + 0.05 );

	}

	ok() { return this.ctx && ! this.muted; }

	footstep( pos, run ) {

		if ( ! this.ok() ) return;
		const o = this.at( pos, run ? 0.5 : 0.35 );
		this.burst( o, { f: 300 + Math.random() * 160, q: 2.5, dur: 0.12, a: 0.5 } );
		this.burst( o, { f: 1900 + Math.random() * 900, q: 18, dur: 0.25, a: 0.12 } );

	}

	flashClick( pos ) { if ( ! this.ok() ) return; const o = this.at( pos, 0.4 ); this.burst( o, { f: 3500, q: 4, dur: 0.03, a: 0.6 } ); this.burst( o, { f: 2200, q: 6, dur: 0.03, a: 0.4, t0: 0.05 } ); }

	keyBeep( pos, f = 1320 ) { if ( ! this.ok() ) return; const o = this.at( pos, 0.7 ); this.tone( o, { type: 'square', f0: f, dur: 0.09, a: 0.12 } ); }

	denied( pos ) {

		if ( ! this.ok() ) return;
		const o = this.at( pos, 0.9 );
		this.tone( o, { type: 'sawtooth', f0: 210, dur: 0.22, a: 0.22 } );
		this.tone( o, { type: 'sawtooth', f0: 215, dur: 0.22, a: 0.15 } );
		this.tone( o, { type: 'sawtooth', f0: 158, t0: 0.25, dur: 0.5, a: 0.22 } );
		this.tone( o, { type: 'sawtooth', f0: 161, t0: 0.25, dur: 0.5, a: 0.15 } );

	}

	servo( pos, dur, k = 1 ) {

		if ( ! this.ok() ) return;
		const ctx = this.ctx, t = ctx.currentTime, o = this.at( pos, 0.55 * k );
		const s = ctx.createOscillator(); s.type = 'sawtooth'; s.frequency.setValueAtTime( 85, t ); s.frequency.linearRampToValueAtTime( 110, t + dur * 0.5 ); s.frequency.linearRampToValueAtTime( 80, t + dur );
		const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 2;
		const g = ctx.createGain(); g.gain.setValueAtTime( 0, t ); g.gain.linearRampToValueAtTime( 0.3, t + 0.08 ); g.gain.setValueAtTime( 0.3, t + dur - 0.1 ); g.gain.linearRampToValueAtTime( 0, t + dur );
		s.connect( bp ).connect( g ).connect( o ); s.start( t ); s.stop( t + dur + 0.05 );
		this.tone( o, { f0: 420, f1: 520, dur, a: 0.03, attack: 0.1 } );

	}

	clunk( pos ) { if ( ! this.ok() ) return; const o = this.at( pos, 0.7 ); this.burst( o, { f: 500, q: 1, type: 'lowpass', dur: 0.14, a: 0.6 } ); this.tone( o, { f0: 95, f1: 60, dur: 0.18, a: 0.3 } ); }

	blip( pos ) { if ( ! this.ok() ) return; const o = this.at( pos, 0.6 ); this.tone( o, { type: 'square', f0: 1560, dur: 0.07, a: 0.08 } ); }

	chirp( pos ) { if ( ! this.ok() ) return; const o = this.at( pos, 0.6 ); this.tone( o, { type: 'square', f0: 1050, dur: 0.06, a: 0.07 } ); this.tone( o, { type: 'square', f0: 1580, t0: 0.08, dur: 0.08, a: 0.07 } ); }
	formatBeep( pos ) { if ( ! this.ok() ) return; const o = this.at( pos, 0.7 ); this.tone( o, { type: 'triangle', f0: 740, dur: 0.1, a: 0.16 } ); this.tone( o, { type: 'triangle', f0: 740, t0: 0.18, dur: 0.1, a: 0.16 } ); }
	waitBeep( pos ) { if ( ! this.ok() ) return; const o = this.at( pos, 0.6 ); this.tone( o, { f0: 440, f1: 420, dur: 0.45, a: 0.12 } ); }
	confirmTone( pos ) { if ( ! this.ok() ) return; const o = this.at( pos, 0.6 ); this.tone( o, { type: 'square', f0: 990, dur: 0.07, a: 0.08 } ); this.tone( o, { type: 'square', f0: 990, t0: 0.1, dur: 0.07, a: 0.08 } ); this.tone( o, { type: 'square', f0: 1320, t0: 0.2, dur: 0.12, a: 0.08 } ); }

	granted( pos ) { if ( ! this.ok() ) return; const o = this.at( pos, 0.8 ); [ 660, 880, 1320 ].forEach( ( f, i ) => this.tone( o, { type: 'square', f0: f, t0: i * 0.12, dur: 0.14, a: 0.1 } ) ); }

	doorOpen( pos ) {

		if ( ! this.ok() ) return;
		const o = this.at( pos, 1.2 );
		this.burst( o, { f: 600, q: 1, type: 'lowpass', dur: 0.2, a: 0.8 } );
		this.burst( o, { f: 3200, q: 0.8, dur: 1.4, a: 0.25, t0: 0.4 } );
		this.tone( o, { type: 'sawtooth', f0: 55, f1: 38, t0: 1.4, dur: 2.6, a: 0.12, attack: 0.4 } );
		this.burst( o, { f: 400, q: 1, type: 'lowpass', dur: 0.4, a: 0.7, t0: 3.9 } );

	}

	hatchOpen( pos, { spin, swing, stop } ) {

		if ( ! this.ok() ) return;
		const o = this.at( pos, 1.0 );
		this.burst( o, { f: 700, q: 1, type: 'lowpass', dur: 0.08, a: 0.5 } );
		for ( let i = 0; i < 5; i ++ ) this.burst( o, { f: 2600, q: 5, dur: 0.025, a: 0.16, t0: 0.05 + i * ( spin - 0.1 ) / 4 } );
		this.burst( o, { f: 500, q: 1, type: 'lowpass', dur: 0.16, a: 0.75, t0: spin } );
		this.burst( o, { f: 3000, q: 0.8, dur: 0.35, a: 0.1, t0: spin + 0.02 } );
		this.tone( o, { type: 'sawtooth', f0: 70, f1: 48, t0: swing, dur: stop - swing, a: 0.09, attack: 0.08 } );
		this.burst( o, { f: 350, q: 1, type: 'lowpass', dur: 0.22, a: 0.6, t0: stop } );

	}

	hatchClose( pos, close ) {

		if ( ! this.ok() ) return;
		const o = this.at( pos, 1.0 );
		this.tone( o, { type: 'sawtooth', f0: 52, f1: 72, dur: close, a: 0.08, attack: 0.08 } );
		this.burst( o, { f: 500, q: 1, type: 'lowpass', dur: 0.14, a: 0.8, t0: close } );
		this.tone( o, { f0: 95, f1: 60, t0: close, dur: 0.2, a: 0.3 } );

	}

	cycleSas( pos, dur ) {

		if ( ! this.ok() ) return;
		const ctx = this.ctx, t = ctx.currentTime, o = this.at( pos, 1.0 );
		this.tone( o, { type: 'square', f0: 660, dur: 0.18, a: 0.07 } ); this.tone( o, { type: 'square', f0: 520, t0: 0.22, dur: 0.24, a: 0.07 } );
		this.burst( o, { f: 600, q: 1, type: 'lowpass', dur: 0.16, a: 0.6, t0: 0.05 } );
		const n = this.src( this.noiseBuf, true );
		const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.9;
		bp.frequency.setValueAtTime( 900, t + 0.4 ); bp.frequency.linearRampToValueAtTime( 2600, t + dur * 0.6 ); bp.frequency.linearRampToValueAtTime( 1200, t + dur );
		const g = ctx.createGain(); g.gain.setValueAtTime( 0, t ); g.gain.linearRampToValueAtTime( 0.22, t + 0.9 ); g.gain.setValueAtTime( 0.22, t + dur * 0.7 ); g.gain.linearRampToValueAtTime( 0.0008, t + dur );
		n.connect( bp ).connect( g ).connect( o ); n.start( t, Math.random() * 2 ); n.stop( t + dur + 0.05 );
		this.tone( o, { type: 'sawtooth', f0: 42, f1: 58, t0: 0.3, dur: dur - 0.3, a: 0.07, attack: 0.6 } );

	}

	stopBuzz() {

		if ( ! this.buzz ) return;
		this.buzz.gain.setTargetAtTime( 0, this.ctx.currentTime, 0.02 );
		this.buzzSrc.stop( this.ctx.currentTime + 0.2 );
		this.buzz = this.buzzSrc = null;

	}

	hatchBlocked( pos, bump ) {

		if ( ! this.ok() ) return;
		const o = this.at( pos, 0.7 );
		this.burst( o, { f: 2600, q: 5, dur: 0.025, a: 0.12 } );
		this.burst( o, { f: 500, q: 1, type: 'lowpass', dur: 0.14, a: 0.6, t0: bump } );
		this.tone( o, { f0: 95, f1: 60, t0: bump, dur: 0.18, a: 0.3 } );

	}

	drip( pos ) { if ( ! this.ok() ) return; const o = this.at( pos, 0.5 ); this.tone( o, { f0: 1700 + Math.random() * 500, f1: 700, dur: 0.12, a: 0.18, attack: 0.002 } ); }

	neonBuzz( pos ) {

		if ( ! this.ctx || this.buzz ) return;
		const ctx = this.ctx, o = this.at( pos, 1 );
		const s = ctx.createOscillator(); s.type = 'sawtooth'; s.frequency.value = 100;
		const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2300; bp.Q.value = 1.2;
		const g = ctx.createGain(); g.gain.value = 0;
		s.connect( bp ).connect( g ).connect( o ); s.start();
		this.buzz = g; this.buzzSrc = s;

	}

	setBuzz( level, spark ) {

		if ( ! this.buzz ) return;
		this.buzz.gain.setTargetAtTime( 0.035 * level + ( spark ? 0.05 : 0 ), this.ctx.currentTime, 0.01 );

	}

}
