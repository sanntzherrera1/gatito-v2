// Gestor de tilesets al estilo Tiled: cada nivel referencia uno o mas tilesets,
// cada uno con un `firstgid`. Un GID (global tile id) en una capa se resuelve a
// (tileset, indice local). 0 = celda vacia.
class TilesetManager {
  constructor(tilesets) {
    // Ordenados por firstgid ascendente para resolver por rango.
    this.sets = tilesets.slice().sort((a, b) => a.firstgid - b.firstgid);
  }

  tileCount(ts) {
    return ts.def.columns * ts.def.rows;
  }

  // GID -> { ts, localIndex } o null si es 0 / invalido.
  resolve(gid) {
    if (!gid || gid < 1) return null;
    for (let i = this.sets.length - 1; i >= 0; i--) {
      const ts = this.sets[i];
      if (gid >= ts.firstgid && gid < ts.firstgid + this.tileCount(ts)) {
        return { ts, localIndex: gid - ts.firstgid };
      }
    }
    return null;
  }

  // (tileset, indice local) -> GID.
  toGid(ts, localIndex) {
    return ts.firstgid + localIndex;
  }
}

window.TilesetManager = TilesetManager;
