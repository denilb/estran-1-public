export class Hud {

	constructor( el ) {

		this.el = el; this.frames = 0; this.acc = 0; this.fps = 0; this.ms = 0; this.worst = 0; this.maxDt = 0;
		this.visible = true;
		try { performance.setResourceTimingBufferSize( 2000 ); } catch ( e ) {   }

	}

	static weight() {

		const list = [ ...performance.getEntriesByType( 'navigation' ), ...performance.getEntriesByType( 'resource' ) ];
		let bytes = 0, decoded = 0, cached = 0, n = 0;
		for ( const e of list ) {

			const b = e.transferSize > 0 ? e.transferSize : e.encodedBodySize;
			if ( e.transferSize === 0 && e.encodedBodySize > 0 ) cached ++;
			bytes += b || 0; decoded += e.decodedBodySize || 0; n ++;

		}

		return { bytes, decoded, cached, n };

	}

	frame( dt ) { this.frames ++; this.acc += dt; this.maxDt = Math.max( this.maxDt, dt ); }

	update( info ) {

		if ( this.acc < 0.5 ) return false;
		this.fps = this.frames / this.acc; this.ms = this.acc / this.frames * 1000; this.worst = this.maxDt * 1000;
		this.frames = 0; this.acc = 0; this.maxDt = 0;
		if ( ! this.visible ) return true;
		const w = Hud.weight();
		const mo = ( b ) => ( b / 1048576 ).toFixed( 2 ) + ' Mo';
		const k = ( n ) => n >= 1e6 ? ( n / 1e6 ).toFixed( 2 ) + ' M' : n >= 1e3 ? ( n / 1e3 ).toFixed( 1 ) + ' k' : String( n );
		this.el.innerHTML =
			`<b>HADAL-7</b> <span class="k">· sas 01 · prototype</span>\n` +
			`<span class="k">Rendu     </span>${ info.backend }\n` +
			`<span class="k">Qualité   </span>${ info.quality } <span class="k">(G)</span>\n` +
			`<span class="k">FPS       </span><b>${ this.fps.toFixed( 0 ) }</b> <span class="k">· ${ this.ms.toFixed( 1 ) } ms · pire ${ this.worst.toFixed( 0 ) } ms</span>\n` +
			`<span class="k">Draw calls</span> ${ info.drawCalls }\n` +
			`<span class="k">Triangles </span> ${ k( info.triangles ) }\n` +
			`<span class="k">Téléchargé</span> ${ mo( w.bytes ) } <span class="k">· ${ w.n } fichiers${ w.cached ? ` (${ w.cached } en cache)` : '' }</span>\n` +
			`<span class="k">Définition</span> ${ info.res }` +
			( info.input ? `\n<span class="k">Touches   </span> ${ info.input.held.length ? info.input.held.map( ( c ) => c.replace( /^Key/, '' ) ).join( ' ' ) : '—' } <span class="k">· gestion v${ info.input.rev }</span>` +
				`\n<span class="k">           ${ info.input.trace.join( ' ' ) }</span>` : '' );
		return true;

	}

}
