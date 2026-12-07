import * as THREE from 'three/webgpu';

const EYE = 1.64, RADIUS = 0.26;
export const PLAYER = { EYE, RADIUS, HEIGHT: 1.75, STEP: 0.3, GRAVITY: 14, CLIMB: 1.7 };

export function box( x0, y0, z0, x1, y1, z1 ) {

	return { minX: Math.min( x0, x1 ), maxX: Math.max( x0, x1 ), minY: Math.min( y0, y1 ), maxY: Math.max( y0, y1 ),
		minZ: Math.min( z0, z1 ), maxZ: Math.max( z0, z1 ), off: false };

}
export const INPUT_REV = 4;

export function lettre( e ) {

	const k = e.key && e.key.length === 1 ? e.key.toUpperCase() : '';
	if ( /^[A-Z]$/.test( k ) ) return k;
	if ( k && /\p{L}/u.test( k ) && ! /[À-ɏ]/.test( k ) ) { const m = /^Key([A-Z])$/.exec( e.code || '' ); return m ? m[ 1 ] : ''; }
	return '';

}
const MOVE = new Set( [ 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight' ] );

export class Player {

	constructor( camera, dom ) {

		this.camera = camera; this.dom = dom;
		this.pos = new THREE.Vector3( 0.3, 0, 2.9 );
		this.vel = new THREE.Vector3();
		this.yaw = 0.12; this.pitch = - 0.06;
		this.held = new Set();
		this.trace = [];
		const short = ( e ) => ( e.metaKey && e.key !== 'Meta' ? '⌘' : '' ) + e.code.replace( /^Key|^Digit/, '' ).replace( /(Left|Right)$/, '' );
		const note = ( s ) => { this.trace.push( s ); if ( this.trace.length > 8 ) this.trace.shift(); };
		this.enabled = true;
		this.stepDist = 0; this.bob = 0;
		this.onStep = null;
		this.tween = null;
		this.vertical = false; this.ladders = []; this.vy = 0; this.onGround = true; this.climbing = false;

		const clear = () => this.held.clear();
		addEventListener( 'keydown', ( e ) => {

			if ( ! e.repeat ) note( '↓' + short( e ) );
			if ( e.key === 'Meta' || e.key === 'OS' || e.metaKey ) { clear(); return; }
			if ( MOVE.has( e.code ) && ! e.ctrlKey && ! e.altKey ) this.held.add( e.code );

		} );
		addEventListener( 'keyup', ( e ) => { note( '↑' + short( e ) ); this.held.delete( e.code ); if ( e.key === 'Meta' || e.key === 'OS' ) clear(); } );
		addEventListener( 'blur', () => { note( 'fenêtre quittée' ); clear(); } );
		document.addEventListener( 'visibilitychange', () => { if ( document.visibilityState !== 'visible' ) { note( 'onglet caché' ); clear(); } } );
		document.addEventListener( 'pointerlockchange', () => { if ( ! this.locked ) clear(); } );
		document.addEventListener( 'mousemove', ( e ) => {

			if ( document.pointerLockElement !== this.dom || ! this.enabled ) return;
			this.yaw -= e.movementX * 0.0021;
			this.pitch = Math.max( - 1.45, Math.min( 1.45, this.pitch - e.movementY * 0.0021 ) );

		} );

	}

	get locked() { return document.pointerLockElement === this.dom; }

	lock() { if ( ! this.locked ) { const p = this.dom.requestPointerLock(); if ( p && p.catch ) p.catch( () => {} ); } }

	unlock() { if ( this.locked ) document.exitPointerLock(); }

	has( ...codes ) { return codes.some( ( c ) => this.held.has( c ) ); }

	focus( toPos, lookAt, dur = 0.55 ) {

		const q0 = this.camera.quaternion.clone(), p0 = this.camera.position.clone();
		const m = new THREE.Matrix4().lookAt( toPos, lookAt, new THREE.Vector3( 0, 1, 0 ) );
		const q1 = new THREE.Quaternion().setFromRotationMatrix( m );
		this.tween = { p0, q0, p1: toPos.clone(), q1, t: 0, dur };
		this.enabled = false;

	}

	release( dur = 0.45 ) {

		const p0 = this.camera.position.clone(), q0 = this.camera.quaternion.clone();
		const p1 = this.pos.clone(); p1.y = this.pos.y + EYE;
		const q1 = new THREE.Quaternion().setFromEuler( new THREE.Euler( this.pitch, this.yaw, 0, 'YXZ' ) );
		this.tween = { p0, q0, p1, q1, t: 0, dur, release: true };

	}

	update( dt, colliders, circles ) {

		const cam = this.camera;
		if ( this.tween ) {

			const tw = this.tween;
			tw.t += dt;
			const k = Math.min( 1, tw.t / tw.dur ), e = k * k * ( 3 - 2 * k );
			cam.position.lerpVectors( tw.p0, tw.p1, e );
			cam.quaternion.slerpQuaternions( tw.q0, tw.q1, e );
			if ( k >= 1 ) { if ( tw.release ) this.enabled = true; this.tween = null; }
			return;

		}

		if ( ! this.enabled ) return;

		const f = ( this.has( 'KeyW', 'ArrowUp' ) ? 1 : 0 ) - ( this.has( 'KeyS', 'ArrowDown' ) ? 1 : 0 );
		const s = ( this.has( 'KeyD', 'ArrowRight' ) ? 1 : 0 ) - ( this.has( 'KeyA', 'ArrowLeft' ) ? 1 : 0 );
		const run = this.has( 'ShiftLeft', 'ShiftRight' );
		const speed = run ? 2.7 : 1.45;
		const fwd = new THREE.Vector3( - Math.sin( this.yaw ), 0, - Math.cos( this.yaw ) );
		const right = new THREE.Vector3( Math.cos( this.yaw ), 0, - Math.sin( this.yaw ) );
		const wish = fwd.multiplyScalar( f ).add( right.multiplyScalar( s ) );
		if ( wish.lengthSq() > 0 ) wish.normalize().multiplyScalar( speed );
		const a = 1 - Math.exp( - dt * ( wish.lengthSq() > 0 ? 9 : 12 ) );
		this.vel.lerp( wish, a );

		const before = this.pos.clone();
		this.pos.addScaledVector( this.vel, dt );
		this.collide( colliders, circles );
		if ( this.vertical ) this.verticalStep( dt, f, colliders );
		const moved = Math.hypot( this.pos.x - before.x, this.pos.z - before.z );

		const sp = this.vel.length();
		this.bob += moved * ( run ? 5.4 : 6.2 );
		this.stepDist += moved;
		if ( this.stepDist > ( run ? 0.85 : 0.68 ) ) { this.stepDist = 0; this.onStep && this.onStep( run ); }
		const bobAmt = Math.min( 1, sp / 1.4 ) * 0.014;

		cam.position.set( this.pos.x, this.pos.y + EYE + Math.sin( this.bob * 2 ) * bobAmt, this.pos.z );
		cam.quaternion.setFromEuler( new THREE.Euler( this.pitch, this.yaw + Math.sin( this.bob ) * bobAmt * 0.12, Math.sin( this.bob ) * bobAmt * 0.25, 'YXZ' ) );

	}

	verticalStep( dt, forward, colliders ) {

		const p = this.pos;
		const inside = ( b ) => p.x > b.minX && p.x < b.maxX && p.z > b.minZ && p.z < b.maxZ && p.y + 0.1 > b.minY && p.y + 0.1 < b.maxY;
		this.climbing = this.ladders.some( inside );
		if ( this.climbing ) this.vy = forward > 0 ? PLAYER.CLIMB : forward < 0 ? - PLAYER.CLIMB : 0;
		else this.vy = Math.max( this.vy - PLAYER.GRAVITY * dt, - 12 );
		const y0 = p.y;
		p.y += this.vy * dt;
		this.onGround = false;
		const over = ( b ) => p.x + RADIUS > b.minX && p.x - RADIUS < b.maxX && p.z + RADIUS > b.minZ && p.z - RADIUS < b.maxZ;
		for ( const b of colliders ) {

			if ( b.off || b.maxY === undefined || ! over( b ) ) continue;
			if ( this.vy <= 0 && b.maxY > p.y && b.maxY <= y0 + PLAYER.STEP + 1e-4 ) { p.y = b.maxY; this.vy = 0; this.onGround = true; }
			else if ( this.vy > 0 && b.minY < p.y + PLAYER.HEIGHT && b.minY >= y0 + PLAYER.HEIGHT - 1e-4 ) { p.y = b.minY - PLAYER.HEIGHT; this.vy = 0; }

		}

	}

	collide( colliders, circles ) {

		const p = this.pos;
		for ( let it = 0; it < 3; it ++ ) {

			for ( const b of colliders ) {

				if ( b.off ) continue;
				if ( this.vertical && b.maxY !== undefined && ( p.y + PLAYER.HEIGHT <= b.minY || b.maxY <= p.y + PLAYER.STEP ) ) continue;
				const cx = Math.max( b.minX, Math.min( b.maxX, p.x ) ), cz = Math.max( b.minZ, Math.min( b.maxZ, p.z ) );
				const dx = p.x - cx, dz = p.z - cz, d = Math.hypot( dx, dz );
				if ( d < RADIUS ) {

					if ( d > 1e-5 ) { p.x = cx + dx / d * RADIUS; p.z = cz + dz / d * RADIUS; } else {

						const e = [ p.x - b.minX, b.maxX - p.x, p.z - b.minZ, b.maxZ - p.z ], k = e.indexOf( Math.min( ...e ) );
						if ( k === 0 ) p.x = b.minX - RADIUS; else if ( k === 1 ) p.x = b.maxX + RADIUS; else if ( k === 2 ) p.z = b.minZ - RADIUS; else p.z = b.maxZ + RADIUS;

					}

				}

			}

			for ( const c of circles ) {

				const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot( dx, dz ), m = RADIUS + c.r;
				if ( d < m && d > 1e-5 ) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; }

			}

		}

	}

}
