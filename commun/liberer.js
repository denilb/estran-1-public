export function texturesOf( material, out = new Set() ) {

	const seen = new Set();
	const walk = ( n ) => {

		if ( ! n || seen.has( n ) ) return;
		seen.add( n );
		if ( n.isTextureNode && n.value && n.value.isTexture ) out.add( n.value );
		if ( n.getChildren ) for ( const c of n.getChildren() ) walk( c );

	};
	for ( const k of Object.keys( material ) ) {

		const v = material[ k ];
		if ( v && v.isTexture ) out.add( v ); else if ( v && v.isNode ) walk( v );

	}

	return out;

}

export function disposeTree( root, keep ) {

	const geos = new Set(), mats = new Set(), texs = new Set();
	root.traverse( ( o ) => {

		if ( o.geometry ) geos.add( o.geometry );
		if ( o.material ) for ( const m of [].concat( o.material ) ) mats.add( m );
		if ( o.isLight ) { if ( o.shadow && o.shadow.dispose ) o.shadow.dispose(); o.dispose(); }

	} );
	root.removeFromParent();
	for ( const m of mats ) { if ( keep.has( m ) ) continue; texturesOf( m, texs ); m.dispose(); }
	for ( const g of geos ) if ( ! keep.has( g ) ) g.dispose();
	for ( const t of texs ) if ( ! keep.has( t ) ) t.dispose();
	return { geometries: geos.size, materials: mats.size, textures: texs.size };

}

export function sharedSet( catalogs, extra = [] ) {

	const keep = new Set( extra );
	for ( const C of catalogs ) for ( const v of Object.values( C ) ) {

		if ( v && v.isMaterial ) { keep.add( v ); texturesOf( v, keep ); } else if ( v && ( v.isTexture || v.isBufferGeometry ) ) keep.add( v );

	}

	return keep;

}
