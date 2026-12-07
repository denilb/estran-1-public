import * as THREE from 'three/webgpu';
import { texture, float } from 'three/tsl';
import { canvasTexture } from './textures.js';

export const PAGE = { w: 1024, h: 1400 };

export class DocViewer {

	constructor( camera ) {

		this.camera = camera;
		const vide = Object.assign( document.createElement( 'canvas' ), { width: 4, height: 4 } );
		vide.getContext( '2d' ).fillRect( 0, 0, 4, 4 );
		const blank = canvasTexture( vide );
		this.tex = blank;
		this.material = new THREE.MeshBasicNodeMaterial( { depthTest: false, depthWrite: true } );
		this.material.fog = false;
		this.texNode = texture( blank );
		this.material.colorNode = this.texNode.rgb.mul( float( 0.92 ) );
		this.mesh = new THREE.Mesh( new THREE.PlaneGeometry( 0.56 * PAGE.w / PAGE.h, 0.56 ), this.material );
		this.mesh.position.set( 0, - 0.015, - 0.5 ); this.mesh.rotation.x = 0.04;
		this.mesh.renderOrder = 999; this.mesh.frustumCulled = false; this.mesh.visible = false;
		camera.add( this.mesh );
		this.kind = null;

	}

	showTexture( kind, tex, aspect ) {

		this.texNode.value = tex;
		this.mesh.scale.x = aspect / ( PAGE.w / PAGE.h );
		this.mesh.visible = true; this.kind = kind;
		document.body.classList.add( 'reading' );

	}

	hide() { this.mesh.visible = false; this.kind = null; this.mesh.scale.x = 1; document.body.classList.remove( 'reading' ); }

	get reading() { return this.kind; }

}

export function paper( g, r, tint = '#ebe6d6' ) {

	g.fillStyle = tint; g.fillRect( 0, 0, PAGE.w, PAGE.h );
	for ( let i = 0; i < 1600; i ++ ) { g.fillStyle = `rgba(120,110,90,${ 0.03 + r() * 0.05 })`; g.fillRect( r() * PAGE.w, r() * PAGE.h, 2 + r() * 3, 2 + r() * 3 ); }
	g.globalCompositeOperation = 'multiply';
	const lg = g.createLinearGradient( 0, 0, 0, 70 ); lg.addColorStop( 0, 'rgb(210,190,150)' ); lg.addColorStop( 1, 'rgb(255,255,255)' );
	g.fillStyle = lg; g.fillRect( 0, 0, PAGE.w, 70 );
	g.globalCompositeOperation = 'source-over';

}
