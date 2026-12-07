import * as THREE from 'three/webgpu';
import { uniform, vec3, float, normalView, positionViewDirection, positionLocal, normalLocal } from 'three/tsl';

export const RANGE = 2.8;
export const MARGIN = 0.015;
const SEEK = 12;

const AMBER = [ 1.0, 0.55, 0.08 ], GREEN = [ 0.15, 1.0, 0.35 ], RED = [ 1.0, 0.1, 0.05 ], WHITE = [ 0.75, 0.85, 1.0 ];
const TAU = Math.PI * 2;
export const PATTERNS = {
	off: () => [ AMBER, 0 ],
	invite: ( t ) => [ AMBER, 0.25 + 0.75 * ( 0.5 + 0.5 * Math.sin( t * TAU * 0.45 ) ) ],
	hover: () => [ AMBER, 1 ],
	confirm: ( t ) => [ AMBER, ( t * 2.5 ) % 1 < 0.5 ? 1 : 0.1 ],
	ok: () => [ GREEN, 1 ],
	refus: ( t ) => [ RED, ( t * 7 ) % 1 < 0.5 ? 1 : 0 ],
	format: ( t ) => { const p = t % 1.1; return [ AMBER, p < 0.1 || ( p > 0.22 && p < 0.32 ) ? 1 : 0.05 ]; },
	attente: ( t ) => [ WHITE, 0.15 + 0.85 * Math.max( 0, Math.sin( t * TAU * 0.4 ) ) ],
	busy: ( t ) => [ WHITE, ( t * 1.5 ) % 1 < 0.15 ? 1 : 0.1 ],
};

function highlightMaterial( level ) {

	const m = new THREE.MeshBasicNodeMaterial( { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false } );
	m.positionNode = positionLocal.add( normalLocal.mul( 0.0035 ) );
	const rim = float( 1 ).sub( normalView.dot( positionViewDirection ).abs().clamp( 0, 1 ) ).pow( 2.0 );
	m.colorNode = vec3( 1.0, 0.66, 0.22 ).mul( rim.mul( 1.7 ).add( 0.12 ) ).mul( level );
	m.polygonOffset = true; m.polygonOffsetFactor = - 1; m.polygonOffsetUnits = - 4;
	return m;

}

export class Interactions {

	constructor() {

		this.items = [];
		this.ray = new THREE.Raycaster();
		this.level = uniform( 1 );
		this.material = highlightMaterial( this.level );
		this.center = new THREE.Vector2( 0, 0 );
		this.current = null;
		this.ledGeo = new THREE.SphereGeometry( 1, 12, 8 );

	}

	add( item ) {

		const it = { range: RANGE, pattern: null, patternUntil: 0, ...item };
		const zoneMat = new THREE.MeshBasicNodeMaterial( { visible: false } );
		const shown = ( o ) => o.isMesh && ! o.isInstancedMesh && o.material && o.material.visible !== false;
		const boxes = it.parts.map( ( p ) => {

			p.updateWorldMatrix( true, true );
			const inv = p.matrixWorld.clone().invert(), box = new THREE.Box3(), b = new THREE.Box3(), m = new THREE.Matrix4();
			p.traverse( ( o ) => {

				if ( ! shown( o ) ) return;
				if ( ! o.geometry.boundingBox ) o.geometry.computeBoundingBox();
				box.union( b.copy( o.geometry.boundingBox ).applyMatrix4( m.multiplyMatrices( inv, o.matrixWorld ) ) );

			} );
			return box;

		} );
		it.zoneMeshes = it.parts.map( ( p, i ) => {

			const size = boxes[ i ].getSize( new THREE.Vector3() ).addScalar( 2 * MARGIN );
			const zone = new THREE.Mesh( new THREE.BoxGeometry( size.x, size.y, size.z ), zoneMat );
			boxes[ i ].getCenter( zone.position );
			zone.userData.item = it;
			zone.userData.partSize = boxes[ i ].getSize( new THREE.Vector3() );
			p.add( zone );
			return zone;

		} );
		const meshes = [];
		for ( const p of it.parts ) p.traverse( ( o ) => { if ( shown( o ) && ! o.userData.item && ! o.userData.noHighlight ) meshes.push( o ); } );
		it.overlays = meshes.map( ( o ) => {

			const h = new THREE.Mesh( o.geometry, this.material );
			h.visible = false; h.castShadow = false; h.receiveShadow = false; h.renderOrder = 5;
			h.raycast = () => {};
			o.add( h );
			return h;

		} );
		const ledColor = uniform( new THREE.Color( ...AMBER ) ), ledI = uniform( 0 );
		let led = null;
		if ( it.led ) {

			const lm = new THREE.MeshBasicNodeMaterial(); lm.colorNode = ledColor.mul( ledI ).mul( 4 );
			led = new THREE.Mesh( this.ledGeo, lm );
			led.scale.setScalar( it.led.radius || 0.006 ); led.position.copy( it.led.position ); led.raycast = () => {};
			( it.led.parent || it.root ).add( led );
			for ( const ex of it.extraLeds || [] ) {

				const l2 = new THREE.Mesh( this.ledGeo, lm );
				l2.scale.setScalar( ex.radius || it.led.radius || 0.006 ); l2.position.copy( ex.position ); l2.raycast = () => {};
				( ex.parent || it.root ).add( l2 );

			}

		}
		it.ledMesh = led; it.ledColor = ledColor; it.ledI = ledI;
		this.items.push( it );
		return it;

	}

	byId( id ) { return this.items.find( ( it ) => it.id === id ); }

	removeUnder( root ) { this.retirerSous( root ); }

	retirerSous( root ) {

		const inside = ( o ) => { for ( let p = o; p; p = p.parent ) if ( p === root ) return true; return false; };
		const retires = this.items.filter( ( it ) => inside( it.root ) );
		this.items = this.items.filter( ( it ) => ! inside( it.root ) );
		if ( this.current && ! this.items.includes( this.current.item ) ) this.current = null;
		return retires;

	}

	remettre( items ) { this.items.push( ...items ); }

	flash( id, pattern, seconds = 4 ) { const it = this.byId( id ); if ( it ) { it.pattern = pattern; it.patternUntil = performance.now() + seconds * 1000; } }

	setOverlays( it, on ) { for ( const h of it.overlays ) h.visible = on; }

	showAll( on ) { for ( const it of this.items ) this.setOverlays( it, on ); }

	anchorWorld( it, v = new THREE.Vector3() ) { return it.root.localToWorld( v.copy( it.anchor ) ); }

	visible( it, eye ) {

		if ( ! it.occluders ) return true;
		const a = this.anchorWorld( it );
		const d = a.clone().sub( eye ), len = d.length();
		this.ray.set( eye, d.divideScalar( len ) ); this.ray.far = len - 0.03;
		return this.ray.intersectObjects( it.occluders, true ).every( ( h ) => h.object.userData.item );

	}

	pick( camera ) {

		this.ray.setFromCamera( this.center, camera );
		this.ray.far = SEEK;
		const origin = this.ray.ray.origin.clone(), dir = this.ray.ray.direction.clone();
		const hits = this.ray.intersectObjects( this.items.flatMap( ( it ) => it.zoneMeshes ), false );
		let best = null;
		const seen = new Set();
		for ( const h of hits ) {

			const it = h.object.userData.item;
			if ( seen.has( it ) ) continue;
			seen.add( it );
			const st = it.state();
			if ( st.hidden ) continue;
			const a = this.anchorWorld( it ).sub( origin );
			const angle = a.angleTo( dir );
			if ( ! best || angle < best.angle ) best = { item: it, distance: h.distance, angle, st };

		}

		if ( best && ! this.visible( best.item, origin ) ) {

			const others = [ ...seen ].filter( ( it ) => it !== best.item && ! it.state().hidden && this.visible( it, origin ) );
			best = null;
			for ( const it of others ) {

				const h = hits.find( ( x ) => x.object.userData.item === it );
				const angle = this.anchorWorld( it ).sub( origin ).angleTo( dir );
				if ( ! best || angle < best.angle ) best = { item: it, distance: h.distance, angle, st: it.state() };

			}

		}

		if ( ! best ) return null;
		return { item: best.item, id: best.item.id, distance: best.distance, inRange: best.distance <= best.item.range, enabled: !! best.st.enabled, st: best.st };

	}

	update( camera, active, t ) {

		const cur = active ? this.pick( camera ) : null;
		const lit = cur && cur.inRange && cur.enabled ? cur.item : null;
		for ( const it of this.items ) {

			const on = it === lit;
			if ( it.overlays.length && it.overlays[ 0 ].visible !== on ) this.setOverlays( it, on );
			let name = it.pattern && performance.now() < it.patternUntil ? it.pattern : null;
			if ( ! name ) { it.pattern = null; const st = it.state(); name = st.led || ( on ? 'hover' : st.enabled ? 'invite' : 'off' ); }
			const [ c, i ] = PATTERNS[ name ]( t );
			it.ledColor.value.setRGB( ...c ); it.ledI.value = i;
			it.ledName = name;

		}

		this.level.value = 0.75 + Math.sin( t * 5 ) * 0.25;
		this.current = cur;
		return cur;

	}

}
