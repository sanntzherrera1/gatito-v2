// EditorScene: editor de niveles (desktop / mouse), integrado en la app.
//
// Capas de tiles APILADAS: el nivel tiene N capas (ej. "piso" abajo, "decorado"
// encima). Pintás sobre la capa ACTIVA (la elegís en el panel). Cada capa guarda
// GIDs y, en paralelo, ids de terreno por celda (para re-autotilar). Encima de
// todas las capas de tiles va la capa de OBJETOS (props del panel izquierdo).
//
// Render por profundidad: fondo(0) < tiles capa i (TILE_DEPTH+i) < objetos(50)
// < grid(60) < borde(61) < ghost(70).
class EditorScene extends Phaser.Scene {
  constructor() {
    super('EditorScene');
  }

  init() {
    this.project = window.PROJECT;
    this.level = this.project && this.project.level;
  }

  preload() {
    if (!this.project) return;
    for (const ts of this.project.tilesets) {
      const d = ts.def;
      this.load.spritesheet(ts.id, d.image, {
        frameWidth: d.tileWidth, frameHeight: d.tileHeight,
        margin: d.margin || 0, spacing: d.spacing || 0
      });
    }
    preloadPropImages(this);
  }

  create() {
    if (!this.project) { this.scene.start('MenuScene'); return; }
    this.cameras.main.setBackgroundColor('#0d1015');

    this.cols = this.level.cols;
    this.rows = this.level.rows;
    this.N = this.cols * this.rows;
    this.TILE_DEPTH = 1;

    this.tsm = new TilesetManager(this.project.tilesets);
    this.tsById = {};
    for (const ts of this.project.tilesets) this.tsById[ts.id] = ts;
    this.autotiler = new Autotiler(this.project.terrains);

    // Estado de edicion.
    this.autotileOn = false;
    this.currentTilesetId = this.project.tilesets[0].id;
    this.currentGid = this.project.tilesets[0].firstgid;
    this.tool = 'brush';            // 'brush' | 'eraser' | 'object'
    this.currentProp = null;
    this.currentFrame = 0;

    // Capa de objetos (props colocados): { prop, frame, col, row }.
    this.objects = (this.level.objects || []).map((o) => ({ prop: o.prop, frame: o.frame || 0, col: o.col, row: o.row }));
    this.objImgs = [];

    // Punto de inicio del gatito (spawn).
    const s = this.level.start || {};
    this.start = { col: s.col | 0, row: s.row | 0, facing: s.facing || 'down' };

    // Capas de tiles (copias de trabajo). Cada una: { name, data[], terrain[], tileset }.
    // `tileset` = id del tileset/terreno asociado a la capa (para mostrarlo y para
    // sincronizar la paleta al cambiar de capa). Se infiere de los tiles ya puestos.
    this.layers = (this.level.layers && this.level.layers.length ? this.level.layers : [{ name: 'piso' }])
      .map((l, i) => {
        const data = (l.data || new Array(this.N).fill(0)).slice();
        return {
          name: l.name || ('capa ' + (i + 1)),
          data,
          terrain: (l.terrain || new Array(this.N).fill(null)).slice(),
          tileset: l.tileset || this.inferTileset(data),
          walkable: !!l.walkable   // capa "camino": el personaje solo pisa donde tiene tile
        };
      });
    this.activeLayer = 0;

    document.body.classList.add('editing');
    if (window.buildEditorPanel) window.buildEditorPanel();
    if (window.buildPropsPanel) window.buildPropsPanel();

    if (this.gridVisible === undefined) this.gridVisible = true;
    this.input.keyboard.on('keydown-G', () => {
      this.gridVisible = !this.gridVisible;
      if (this.gridGfx) this.gridGfx.setVisible(this.gridVisible);
    });

    this.exposeApi();
    this.setupInput();
    this.buildScene();

    this.scale.on('resize', this.buildScene, this);
    this.events.once('shutdown', () => this.onShutdown());
  }

  // Capa activa y sus arrays (getters: las mutaciones in-place se propagan).
  get aLayer() { return this.layers[this.activeLayer]; }
  get ground() { return this.aLayer.data; }
  get terrainGrid() { return this.aLayer.terrain; }

  onShutdown() {
    this.scale.off('resize', this.buildScene, this);
    document.body.classList.remove('editing');
    this.level.layers = this.layers.map((l) => ({ name: l.name, tileset: l.tileset || null, walkable: !!l.walkable, data: l.data.slice(), terrain: l.terrain.slice() }));
    this.level.objects = this.objects.map((o) => ({ prop: o.prop, frame: o.frame || 0, col: o.col, row: o.row }));
    this.level.start = { col: this.start.col, row: this.start.row, facing: this.start.facing };
    if (window.resetPropsPanel) window.resetPropsPanel();
    window.GatitoEditor = null;
  }

  buildScene() {
    this.children.removeAll();
    const fit = fitBoard(this.scale.width, this.scale.height, this.cols, this.rows);
    this.tile = fit.tile;
    this.ox = fit.offsetX;
    this.oy = fit.offsetY;

    // Imágenes por capa: layerImgs[li][cellIdx].
    this.layerImgs = this.layers.map(() => new Array(this.N).fill(null));
    this.drawBackground();
    this.redrawAll();
    this.renderObjects();
    this.renderSpawn();
    this.makeGhost();

    makeButton(this, 80, 30, '← Niveles', () => this.scene.start('EditorMenuScene'),
      { width: 130, height: 38, fontSize: '15px' }).setDepth(100);
    makeButton(this, 224, 30, '▶ Probar', () => this.scene.start('PlayScene', { returnTo: 'EditorScene' }),
      { width: 130, height: 38, fontSize: '15px', variant: 'accent' }).setDepth(100);
  }

  // ---- Capa de objetos (props) ----
  // Ancla inferior-izquierda: la celda (col,row) es el tile base del objeto.
  objImage(o) {
    const p = getProp(o.prop);
    if (!p) return null;
    const depth = p.flat ? 40 : 50; // la tierra (flat) va debajo de los objetos
    return addPropImage(this, p, o.frame || 0, this.ox, this.oy, o.col, o.row, this.tile, depth);
  }

  // ¿Se puede colocar el prop en (col,row)? Dentro del mapa y, si el prop no
  // permite superponerse (casas), sin pisar la huella de otro objeto.
  canPlace(prop, frame, col, row) {
    const fp = propFootprint(prop, frame || 0);
    const y0 = row - fp.h + 1;
    if (col < 0 || y0 < 0 || col + fp.w > this.cols || row >= this.rows) return false;
    if (propOverlap(prop)) return true;
    for (const o of this.objects) {
      const op = getProp(o.prop); if (!op) continue;
      const ofp = propFootprint(op, o.frame || 0);
      const ay0 = o.row - ofp.h + 1;
      const hit = !(col + fp.w <= o.col || o.col + ofp.w <= col || y0 + fp.h <= ay0 || ay0 + ofp.h <= y0);
      if (hit) return false;
    }
    return true;
  }

  renderObjects() {
    this.objImgs.forEach((i) => i && i.destroy());
    this.objImgs = this.objects.map((o) => this.objImage(o));
  }

  objCovers(o, c, r) {
    const p = getProp(o.prop);
    if (!p) return false;
    const fp = propFootprint(p, o.frame || 0);
    return c >= o.col && c < o.col + fp.w && r <= o.row && r > o.row - fp.h;
  }

  placeObjectAt(c, r) {
    if (!this.currentProp) return;
    if (this.objects.some((o) => o.prop === this.currentProp.id && o.frame === this.currentFrame && o.col === c && o.row === r)) return;
    const o = { prop: this.currentProp.id, frame: this.currentFrame, col: c, row: r };
    this.objects.push(o);
    this.objImgs.push(this.objImage(o));
  }

  removeObjectAt(c, r) {
    for (let i = this.objects.length - 1; i >= 0; i--) {
      if (this.objCovers(this.objects[i], c, r)) {
        const img = this.objImgs[i];
        if (img) img.destroy();
        this.objects.splice(i, 1);
        this.objImgs.splice(i, 1);
        return true;
      }
    }
    return false;
  }

  // ---- Spawn (inicio del gatito) ----
  renderSpawn() {
    if (this.spawnMarker) this.spawnMarker.forEach((o) => o && o.destroy());
    const { x, y } = this.cellCenter(this.start.col, this.start.row);
    const ring = this.add.graphics().setDepth(54);
    ring.lineStyle(2, 0xffee88, 1);
    ring.strokeRect(this.ox + this.start.col * this.tile + 1, this.oy + this.start.row * this.tile + 1, this.tile - 2, this.tile - 2);
    const cat = this.add.image(x, y, 'premium', 0).setDepth(55).setScale(this.tile / 20);
    this.spawnMarker = [ring, cat];
  }
  setSpawn(c, r) {
    this.start.col = c; this.start.row = r;
    this.renderSpawn();
  }

  // ---- Capas de tiles ----
  // Infiere el tileset de una capa a partir del primer tile no vacío.
  inferTileset(data) {
    for (const gid of data) {
      if (gid > 0) { const res = this.tsm.resolve(gid); if (res) return res.ts.id; }
    }
    return null;
  }
  addLayer(name) {
    this.layers.push({ name: name || ('capa ' + (this.layers.length + 1)), data: new Array(this.N).fill(0), terrain: new Array(this.N).fill(null), tileset: null });
    this.activeLayer = this.layers.length - 1;
    this.buildScene();
  }
  removeLayer(i) {
    if (this.layers.length <= 1) return;
    this.layers.splice(i, 1);
    if (this.activeLayer >= this.layers.length) this.activeLayer = this.layers.length - 1;
    this.buildScene();
  }
  // Marca/desmarca una capa como "camino" (el personaje solo pisa donde tiene tile).
  toggleWalkable(i) {
    if (i >= 0 && i < this.layers.length) this.layers[i].walkable = !this.layers[i].walkable;
  }
  // Cambia la capa activa y sincroniza el tileset activo con el de la capa.
  // Devuelve el id del tileset de la capa (o null) para que el panel lo refleje.
  setActiveLayer(i) {
    if (i < 0 || i >= this.layers.length) return null;
    this.activeLayer = i;
    const tsid = this.aLayer.tileset;
    if (tsid && this.tsById[tsid]) {
      this.currentTilesetId = tsid;
      this.currentGid = this.tsById[tsid].firstgid;
    }
    return tsid || null;
  }

  // ---- Helpers ----
  idx(c, r) { return r * this.cols + c; }
  inBounds(c, r) { return c >= 0 && r >= 0 && c < this.cols && r < this.rows; }
  cellCenter(c, r) {
    return { x: this.ox + c * this.tile + this.tile / 2, y: this.oy + r * this.tile + this.tile / 2 };
  }
  scaleFor(img) { img.setScale(this.tile / this.level.tileSize); }

  canAutotile(tsId) { return !!this.project.terrains[tsId || this.currentTilesetId]; }
  usingAutotile() { return this.autotileOn && this.canAutotile(this.currentTilesetId); }

  // GID resultante de autotilar la celda de la capa activa (o null si no es terreno).
  gidForTerrainCell(c, r) {
    const tid = this.terrainGrid[this.idx(c, r)];
    if (tid == null) return null;
    const terrain = this.project.terrains[tid];
    const ts = this.tsById[terrain.tileset];
    const pos = this.autotiler.tileFor(this.terrainGrid, c, r, tid, this.cols, this.rows);
    const localIndex = pos.row * ts.def.columns + pos.col;
    return ts.firstgid + localIndex;
  }

  // ---- Render ----
  drawBackground() {
    const ts = this.tile;
    const bg = this.add.graphics().setDepth(0);
    bg.fillStyle(0x202830, 1);
    bg.fillRect(this.ox, this.oy, this.cols * ts, this.rows * ts);

    this.gridGfx = this.add.graphics().setDepth(60).setVisible(this.gridVisible);
    this.gridGfx.lineStyle(1, 0xffffff, 0.4);
    for (let c = 0; c <= this.cols; c++) this.gridGfx.lineBetween(this.ox + c * ts, this.oy, this.ox + c * ts, this.oy + this.rows * ts);
    for (let r = 0; r <= this.rows; r++) this.gridGfx.lineBetween(this.ox, this.oy + r * ts, this.ox + this.cols * ts, this.oy + r * ts);

    const border = this.add.graphics().setDepth(61);
    border.lineStyle(3, 0x3da06a, 1);
    border.strokeRect(this.ox, this.oy, this.cols * ts, this.rows * ts);
  }

  makeGhost() {
    this.ghost = this.add.image(0, 0, this.tsm.sets[0].id, 0)
      .setDepth(70).setAlpha(0.5).setVisible(false);
    this.scaleFor(this.ghost);
    // Recuadro de validez (verde = se puede colocar, rojo = se interpone).
    this.ghostBox = this.add.graphics().setDepth(69).setVisible(false);
  }

  // Renderiza la celda (c,r) de la capa li.
  renderCell(li, c, r) {
    if (!this.inBounds(c, r)) return;
    const i = this.idx(c, r);
    const data = this.layers[li].data;
    const imgs = this.layerImgs[li];
    const res = this.tsm.resolve(data[i]);
    const existing = imgs[i];

    if (!res) {
      if (existing) { existing.destroy(); imgs[i] = null; }
      return;
    }
    const { x, y } = this.cellCenter(c, r);
    if (existing && existing.texture.key === res.ts.id) {
      existing.setFrame(res.localIndex);
    } else {
      if (existing) existing.destroy();
      const img = this.add.image(x, y, res.ts.id, res.localIndex).setDepth(this.TILE_DEPTH + li);
      this.scaleFor(img);
      imgs[i] = img;
    }
  }
  renderActive(c, r) { this.renderCell(this.activeLayer, c, r); }

  redrawAll() {
    for (let li = 0; li < this.layers.length; li++)
      for (let r = 0; r < this.rows; r++)
        for (let c = 0; c < this.cols; c++) this.renderCell(li, c, r);
  }

  // Autotile sobre la capa activa.
  recomputeAutoCell(c, r) {
    if (!this.inBounds(c, r)) return;
    const i = this.idx(c, r);
    if (this.terrainGrid[i] == null) return;
    this.ground[i] = this.gidForTerrainCell(c, r);
    this.renderActive(c, r);
  }
  recomputeBlock(c, r) {
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) this.recomputeAutoCell(c + dc, r + dr);
  }

  // ---- Input (mouse) ----
  setupInput() {
    this.painting = null;
    this.input.on('pointerdown', (p) => {
      this.painting = p.rightButtonDown() || this.tool === 'eraser' ? 'erase' : 'paint';
      this.applyAt(p);
    });
    this.input.on('pointermove', (p) => { this.updateGhost(p); if (this.painting) this.applyAt(p); });
    this.input.on('pointerup', () => { this.painting = null; });
    this.input.on('gameout', () => { this.painting = null; if (this.ghost) this.ghost.setVisible(false); });
  }

  pointerToCell(p) {
    const c = Math.floor((p.x - this.ox) / this.tile);
    const r = Math.floor((p.y - this.oy) / this.tile);
    return this.inBounds(c, r) ? { c, r } : null;
  }

  applyAt(p) {
    const cell = this.pointerToCell(p);
    if (!cell) return;
    const i = this.idx(cell.c, cell.r);

    if (this.painting === 'erase') {
      // Borra: primero un objeto bajo el cursor; si no hay, el tile de la capa activa.
      if (this.removeObjectAt(cell.c, cell.r)) return;
      if (this.ground[i] === 0 && this.terrainGrid[i] == null) return;
      this.ground[i] = 0; this.terrainGrid[i] = null;
      this.renderActive(cell.c, cell.r);
      this.recomputeBlock(cell.c, cell.r);
    } else if (this.tool === 'spawn') {
      this.setSpawn(cell.c, cell.r);
    } else if (this.tool === 'object' && this.currentProp) {
      if (!this.canPlace(this.currentProp, this.currentFrame, cell.c, cell.r)) return; // rojo: no coloca
      this.placeObjectAt(cell.c, cell.r);
    } else if (this.usingAutotile()) {
      if (this.terrainGrid[i] === this.currentTilesetId) return;
      this.terrainGrid[i] = this.currentTilesetId;
      this.recomputeBlock(cell.c, cell.r);
    } else { // stamp: tile suelto en la capa activa
      if (this.ground[i] === this.currentGid && this.terrainGrid[i] == null) return;
      this.ground[i] = this.currentGid; this.terrainGrid[i] = null;
      this.renderActive(cell.c, cell.r);
      this.recomputeBlock(cell.c, cell.r);
    }
  }

  updateGhost(p) {
    const cell = this.pointerToCell(p);
    if (!cell || this.tool === 'eraser') { this.ghost.setVisible(false); this.ghostBox.setVisible(false); return; }
    if (this.tool !== 'object') this.ghostBox.setVisible(false);

    // Modo spawn: preview del gatito en la celda apuntada.
    if (this.tool === 'spawn') {
      const { x, y } = this.cellCenter(cell.c, cell.r);
      this.ghost.setOrigin(0.5).setTexture('premium', 0)
        .setPosition(x, y).setScale(this.tile / 20).setVisible(true);
      return;
    }

    if (this.tool === 'object' && this.currentProp) {
      const f = ensureFrame(this, this.currentProp, this.currentFrame);
      if (f) {
        if (this.currentProp.flat) {
          this.ghost.setTexture(f.key, f.frame).setOrigin(0, 1)
            .setPosition(this.ox + cell.c * this.tile, this.oy + (cell.r + 1) * this.tile)
            .setScale(this.tile / (window.propsCatalog().tileSize || 16)).setVisible(true);
        } else {
          const pl = propPlacement(this.currentProp, this.currentFrame, this.ox, this.oy, cell.c, cell.r, this.tile);
          this.ghost.setTexture(f.key, f.frame).setOrigin(0.5, 1)
            .setPosition(pl.x, pl.y).setScale(pl.scale).setVisible(true);
        }
        // Recuadro: contorno = huella de edición (verde = se puede / rojo = se
        // interpone); relleno ámbar = zona que BLOQUEA al gato en el juego.
        const fp = propFootprint(this.currentProp, this.currentFrame);
        const ok = this.canPlace(this.currentProp, this.currentFrame, cell.c, cell.r);
        const color = ok ? 0x55dd66 : 0xff5555;
        const x0 = this.ox + cell.c * this.tile;
        const y0 = this.oy + (cell.r - fp.h + 1) * this.tile;
        this.ghostBox.clear();
        this.ghostBox.fillStyle(color, 0.12).fillRect(x0, y0, fp.w * this.tile, fp.h * this.tile);
        this.ghostBox.lineStyle(2, color, 1).strokeRect(x0, y0, fp.w * this.tile, fp.h * this.tile);
        const cc = collisionCells(this.currentProp, this.currentFrame, cell.c, cell.r);
        if (cc) {
          this.ghostBox.fillStyle(0xfbbf24, 0.4)
            .fillRect(this.ox + cc.col0 * this.tile, this.oy + cc.row0 * this.tile, cc.w * this.tile, cc.h * this.tile);
        }
        this.ghostBox.setVisible(true);
      }
      return;
    }
    this.ghost.setOrigin(0.5);

    let key, frame;
    if (this.usingAutotile()) {
      const terrain = this.project.terrains[this.currentTilesetId];
      const ts = this.tsById[terrain.tileset];
      const ns = terrain.nineslice;
      key = ts.id;
      frame = (ns.row + 1) * ts.def.columns + (ns.col + 1);
    } else {
      const res = this.tsm.resolve(this.currentGid);
      if (!res) { this.ghost.setVisible(false); return; }
      key = res.ts.id; frame = res.localIndex;
    }
    const { x, y } = this.cellCenter(cell.c, cell.r);
    this.ghost.setScale(this.tile / this.level.tileSize).setTexture(key, frame).setPosition(x, y).setVisible(true);
  }

  // ---- API para el panel HTML ----
  exposeApi() {
    window.GatitoEditor = {
      setTool: (tool) => {
        this.tool = tool;
        if (tool !== 'object') this.currentProp = null;
        if (tool === 'eraser' && this.ghost) this.ghost.setVisible(false);
      },
      setTileset: (id) => {
        this.currentTilesetId = id; this.currentGid = this.tsById[id].firstgid;
        this.tool = 'brush'; this.currentProp = null;
        this.aLayer.tileset = id;   // la capa activa queda asociada a este terreno
      },
      setGid: (gid) => {
        this.currentGid = gid; this.tool = 'brush'; this.currentProp = null;
        const res = this.tsm.resolve(gid);
        if (res) { this.currentTilesetId = res.ts.id; this.aLayer.tileset = res.ts.id; }
      },
      setProp: (id) => { this.currentProp = getProp(id); this.currentFrame = 0; this.tool = this.currentProp ? 'object' : 'brush'; },
      setFrame: (index) => { this.currentFrame = index | 0; },
      setAutotile: (on) => { this.autotileOn = !!on; },
      canAutotile: (id) => this.canAutotile(id),
      clear: () => { this.ground.fill(0); this.terrainGrid.fill(null); this.layerImgs[this.activeLayer].forEach((im, k) => { if (im) { im.destroy(); this.layerImgs[this.activeLayer][k] = null; } }); },
      clearObjects: () => { this.objects = []; this.renderObjects(); },

      // --- Capas ---
      getLayers: () => ({
        layers: this.layers.map((l) => ({
          name: l.name,
          tileset: l.tileset || null,
          tilesetName: (l.tileset && this.tsById[l.tileset]) ? this.tsById[l.tileset].def.name : null,
          walkable: !!l.walkable
        })),
        active: this.activeLayer
      }),
      setActiveLayer: (i) => this.setActiveLayer(i),
      addLayer: (name) => this.addLayer(name),
      removeLayer: (i) => this.removeLayer(i),
      toggleWalkable: (i) => this.toggleWalkable(i),

      getLevel: () => {
        const out = JSON.parse(JSON.stringify(this.level));
        out.layers = this.layers.map((l) => ({ name: l.name, tileset: l.tileset || null, walkable: !!l.walkable, data: l.data.slice(), terrain: l.terrain.slice() }));
        out.objects = this.objects.map((o) => ({ prop: o.prop, frame: o.frame || 0, col: o.col, row: o.row }));
        out.start = { col: this.start.col, row: this.start.row, facing: this.start.facing };
        return out;
      },
      loadLevelData: (lvl) => {
        const src = (lvl.layers || []);
        if (!src.length || (src[0].data || []).length !== this.N) {
          alert('El nivel importado no coincide en dimensiones.');
          return false;
        }
        this.layers = src.map((l, i) => {
          const data = (l.data || new Array(this.N).fill(0)).slice();
          return {
            name: l.name || ('capa ' + (i + 1)),
            data,
            terrain: (l.terrain || new Array(this.N).fill(null)).slice(),
            tileset: l.tileset || this.inferTileset(data),
            walkable: !!l.walkable
          };
        });
        this.activeLayer = 0;
        this.objects = (lvl.objects || []).map((o) => ({ prop: o.prop, frame: o.frame || 0, col: o.col, row: o.row }));
        if (lvl.start) this.start = { col: lvl.start.col | 0, row: lvl.start.row | 0, facing: lvl.start.facing || 'down' };
        this.buildScene();
        if (window.refreshEditorLayers) window.refreshEditorLayers();
        return true;
      }
    };
  }
}

window.EditorScene = EditorScene;
