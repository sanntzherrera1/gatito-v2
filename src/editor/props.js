// Catálogo de props (objetos colocables) de SproutLands-Sprites.
// El catálogo (props/props.catalog.json) lo carga BootScene y queda en
// window.PROPS_CATALOG.
//
// Dos tipos de prop:
//   - rect:[x,y,w,h]               -> un único frame fijo (objeto curado).
//   - sheet:{frame:[fw,fh], rect?} -> hoja de animación/variantes; se corta en
//                                     frames del tamaño dado dentro de la región
//                                     (rect) o de toda la imagen.
//
// Una "unidad colocable" es (prop, frameIndex). El frameIndex es el índice lineal
// en la grilla de la hoja (row*cols + col), estable entre editor y juego.

function propsCatalog() {
  return window.PROPS_CATALOG || { tileSize: 16, categories: [] };
}
function eachProp(fn) {
  propsCatalog().categories.forEach((c) => c.props.forEach((p) => fn(p, c)));
}
function getProp(id) {
  let found = null;
  eachProp((p) => { if (p.id === id) found = p; });
  return found;
}

// Tamaño de frame (px) del prop (para hojas uniformes / rect simple / anim).
function propFrameSize(prop) {
  if (prop.anim) return { fw: prop.anim.frame[0], fh: prop.anim.frame[1] };
  if (prop.sheet) return { fw: prop.sheet.frame[0], fh: prop.sheet.frame[1] };
  return { fw: prop.rect[2], fh: prop.rect[3] };
}
// Tamaño (px) de un frame concreto. Soporta frames explícitos de tamaño variable.
function frameSize(prop, index) {
  if (prop.frames) { const r = prop.frames[index] || prop.frames[0]; return { fw: r[2], fh: r[3] }; }
  return propFrameSize(prop);
}
// Región (px) de la imagen donde vive el prop. Para sheet/anim sin rect = imagen entera.
function propRegion(prop, texW, texH) {
  const sh = prop.sheet || prop.anim;
  if (sh) {
    const r = sh.rect;
    return r ? { ox: r[0], oy: r[1], rw: r[2], rh: r[3] } : { ox: 0, oy: 0, rw: texW, rh: texH };
  }
  const r = prop.rect;
  return { ox: r[0], oy: r[1], rw: r[2], rh: r[3] };
}
// Columnas de la grilla de frames (necesita el ancho de la región).
function propCols(prop, texW, texH) {
  const { fw } = propFrameSize(prop);
  const { rw } = propRegion(prop, texW, texH);
  return Math.max(1, Math.floor(rw / fw));
}
// Rect [x,y,fw,fh] de un frame por índice.
//   - frames explícitos: el rect viene del catálogo (tamaño variable).
//   - hoja uniforme: índice lineal en la grilla (necesita dimensiones).
function frameRect(prop, index, texW, texH) {
  if (prop.frames) return prop.frames[index] || prop.frames[0];
  const { fw, fh } = propFrameSize(prop);
  const reg = propRegion(prop, texW, texH);
  const cols = Math.max(1, Math.floor(reg.rw / fw));
  const c = index % cols, r = Math.floor(index / cols);
  return [reg.ox + c * fw, reg.oy + r * fh, fw, fh];
}
// Huella en celdas (ancho, alto) del frame indicado. `foot` la fuerza (útil para
// sprites grandes con arte chico, ej. personaje 48px que ocupa 1 celda).
function propFootprint(prop, index) {
  if (prop.foot) return { w: prop.foot[0], h: prop.foot[1] };
  const t = propsCatalog().tileSize || 16;
  const { fw, fh } = frameSize(prop, index || 0);
  return { w: Math.max(1, Math.ceil(fw / t)), h: Math.max(1, Math.ceil(fh / t)) };
}

// Encola la carga de todas las imágenes de props (deduplicadas).
function preloadPropImages(scene) {
  const seen = new Set();
  const load = (img) => {
    if (!img || seen.has(img)) return;
    seen.add(img);
    if (!scene.textures.exists(img)) scene.load.image(img, img);
  };
  eachProp((p) => {
    load(p.image);
    if (p.fruit) load(p.fruit.image);
    if (p.chop && p.chop.image) load(p.chop.image);       // hoja de caída
    if (p.chop && p.chop.stump) load(p.chop.stump.image);  // tronco partido
  });
}

// Registra (si falta) un frame con un rect arbitrario sobre una textura ya
// cargada y devuelve {key, frame}. Para hojas que no son props (caída, tronco).
function ensureImageRect(scene, image, rect, name) {
  if (!scene.textures.exists(image)) return null;
  const tex = scene.textures.get(image);
  if (!tex.has(name)) { const [x, y, w, h] = rect; tex.add(name, 0, x, y, w, h); }
  return { key: image, frame: name };
}

// Factor de escala de los props respecto del tile (16px nativo). <1 los hace un
// poco más chicos para que armonicen con el gatito (que va a tile/20 ≈ 0.8).
const OBJ_SCALE = 0.8;

// ¿El prop permite superponerse a otros al colocar? (default sí; casas no).
function propOverlap(prop) { return prop && prop.overlap === false ? false : true; }

// ¿Se puede picar (pico) este frame del prop? (rocas). `mine:true` todo el prop,
// o `mineFrames:[...]` por índice de frame.
function propMineable(prop, frame) {
  if (!prop) return false;
  if (prop.mine === true) return true;
  return Array.isArray(prop.mineFrames) && prop.mineFrames.includes(frame || 0);
}

// ¿El prop bloquea el paso del gato? Por defecto: árboles/casas sí, animales/
// ítems no, y en "objetos" los grandes (≥2 celdas) sí (rocas, muebles).
function propSolid(prop, frame) {
  if (!prop) return false;
  if (prop.flat) return false;            // piso: nunca bloquea
  if (prop.solid === true) return true;
  if (prop.solid === false) return false;
  const cat = prop.category;
  if (cat === 'trees' || cat === 'casas') return true;
  if (cat === 'animals' || cat === 'items' || cat === 'animation') return false;
  const fp = propFootprint(prop, frame || 0);
  return fp.w >= 2 || fp.h >= 2;
}

// Índices de frames de la animación de un prop animado.
function animFrameIndices(prop) {
  const a = prop.anim;
  if (!a) return [0];
  if (Array.isArray(a.frames)) return a.frames;
  if (a.start != null && a.end != null) {
    const out = []; for (let i = a.start; i <= a.end; i++) out.push(i); return out;
  }
  const n = a.count || 1, out = [];
  for (let i = 0; i < n; i++) out.push(i);
  return out;
}

// Crea (si falta) la animación Phaser de un prop animado y devuelve su key.
function ensureAnim(scene, prop) {
  if (!prop.anim) return null;
  const key = 'panim_' + prop.id;
  if (scene.anims.exists(key)) return key;
  const idxs = animFrameIndices(prop);
  const frames = idxs.map((i) => { ensureFrame(scene, prop, i); return { key: prop.image, frame: prop.id + '#' + i }; });
  if (!frames.length) return null;
  scene.anims.create({ key, frames, frameRate: prop.anim.fps || 6, repeat: -1 });
  return key;
}

// Zona de colisión del prop (qué BLOQUEA al gato), distinta de la huella de
// edición (cuántas celdas ocupa visualmente). Devuelve { w, h } en celdas,
// anclada abajo-centro de la huella, o null si no bloquea.
//   - casas: la huella entera.
//   - árboles: solo el tronco (1x1, abajo-centro) para no robar casillas.
//   - rocas/muebles grandes: la fila base (ancho completo, 1 alto).
// Override por prop con `collision`: 'full' | { w, h }.
function propCollision(prop, frame) {
  if (!propSolid(prop, frame)) return null;
  const fp = propFootprint(prop, frame || 0);
  if (prop.collision === 'full') return { w: fp.w, h: fp.h };
  if (prop.collision && typeof prop.collision === 'object') {
    return { w: Math.min(prop.collision.w || fp.w, fp.w), h: Math.min(prop.collision.h || fp.h, fp.h) };
  }
  const cat = prop.category;
  // Casas: base central (deja 1 columna libre a cada lado para pasar por el costado).
  if (cat === 'casas') return { w: Math.max(1, fp.w - 2), h: 1 };
  if (cat === 'trees') return { w: 1, h: 1 };
  return { w: fp.w, h: 1 };
}

// Celdas que ocupa la colisión de un objeto colocado en (col,row). null si no bloquea.
function collisionCells(prop, frame, col, row) {
  const c = propCollision(prop, frame);
  if (!c) return null;
  const fp = propFootprint(prop, frame || 0);
  return { col0: col + Math.floor((fp.w - c.w) / 2), row0: row - c.h + 1, w: c.w, h: c.h };
}

// Posición/escala para dibujar un prop: anclado abajo-centro de su huella.
function propPlacement(prop, frame, ox, oy, col, row, tile) {
  const ts = propsCatalog().tileSize || 16;
  const fp = propFootprint(prop, frame || 0);
  return {
    x: ox + (col + fp.w / 2) * tile,
    y: oy + (row + 1) * tile,
    scale: (tile / ts) * OBJ_SCALE
  };
}

// Crea el objeto visual de un prop colocado (editor y juego comparten esto).
//   - flat: piso, escala completa, anclado abajo-izq (cubre su huella).
//   - anim: sprite que reproduce la animación.
//   - normal: imagen anclada abajo-centro, achicada por OBJ_SCALE.
function addPropImage(scene, prop, frame, ox, oy, col, row, tile, depth) {
  const ts = propsCatalog().tileSize || 16;

  if (prop.flat) {
    const f = ensureFrame(scene, prop, frame || 0);
    if (!f) return null;
    return scene.add.image(ox + col * tile, oy + (row + 1) * tile, f.key, f.frame)
      .setOrigin(0, 1).setDepth(depth).setScale(tile / ts);
  }

  if (prop.anim) {
    const animKey = ensureAnim(scene, prop);
    const first = ensureFrame(scene, prop, animFrameIndices(prop)[0]);
    if (!first) return null;
    const pl = propPlacement(prop, frame, ox, oy, col, row, tile);
    const spr = scene.add.sprite(pl.x, pl.y, first.key, first.frame)
      .setOrigin(0.5, 1).setDepth(depth).setScale(pl.scale);
    if (animKey) spr.play(animKey);
    return spr;
  }

  const f = ensureFrame(scene, prop, frame || 0);
  if (!f) return null;
  const pl = propPlacement(prop, frame, ox, oy, col, row, tile);
  // Sprite (no image) para poder reproducir animaciones después (ej. talar árbol).
  return scene.add.sprite(pl.x, pl.y, f.key, f.frame)
    .setOrigin(0.5, 1).setDepth(depth).setScale(pl.scale);
}

function texSize(scene, key) {
  const src = scene.textures.get(key).getSourceImage();
  return { w: src.width, h: src.height };
}

// Registra (si falta) el frame Phaser de (prop, index) y devuelve {key, frame}.
function ensureFrame(scene, prop, index) {
  const key = prop.image;
  if (!scene.textures.exists(key)) return null;
  const fname = prop.id + '#' + index;
  const tex = scene.textures.get(key);
  if (!tex.has(fname)) {
    const { w, h } = texSize(scene, key);
    const [x, y, fw, fh] = frameRect(prop, index, w, h);
    tex.add(fname, 0, x, y, fw, fh);
  }
  return { key, frame: fname };
}

window.propsCatalog = propsCatalog;
window.eachProp = eachProp;
window.getProp = getProp;
window.propFrameSize = propFrameSize;
window.frameSize = frameSize;
window.propRegion = propRegion;
window.propCols = propCols;
window.frameRect = frameRect;
window.propFootprint = propFootprint;
window.preloadPropImages = preloadPropImages;
window.ensureFrame = ensureFrame;
window.ensureImageRect = ensureImageRect;
window.OBJ_SCALE = OBJ_SCALE;
window.propOverlap = propOverlap;
window.propMineable = propMineable;
window.propSolid = propSolid;
window.propCollision = propCollision;
window.collisionCells = collisionCells;
window.propPlacement = propPlacement;
window.addPropImage = addPropImage;
