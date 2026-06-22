// PlayScene: juega/prueba un nivel `.level.json`. Renderiza la capa de tiles y
// mueve al gatito celda por celda con las flechas. Se usa tanto desde el menu
// (jugar un nivel) como desde el editor (boton Probar, con los cambios en vivo).
class PlayScene extends Phaser.Scene {
  constructor() {
    super('PlayScene');
  }

  init(data) {
    this.project = window.PROJECT;
    this.level = this.project && this.project.level;
    this.returnTo = (data && data.returnTo) || 'MenuScene';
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
    this.cameras.main.setBackgroundColor('#10161d');

    this.cols = this.level.cols;
    this.rows = this.level.rows;
    this.tsm = new TilesetManager(this.project.tilesets);
    this.layers = (this.level.layers && this.level.layers.length) ? this.level.layers : [];

    const start = this.level.start || { col: 0, row: 0, facing: 'down' };
    this.cat = { col: start.col, row: start.row, facing: start.facing || 'down' };
    this.cursors = this.input.keyboard.createCursorKeys();
    this.keyAxe = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.Z);  // hacha
    this.keyPick = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.X); // pico
    this.isActing = false;
    this.pickups = [];
    this.fruitCount = 0;
    this.fruitCounts = {};   // por tipo de fruta (manzano/naranjo/duraznero)
    this.activeTool = null;  // herramienta resaltada en el inventario
    this.buildSolid();
    this.buildWalk();

    // Grid apenas visible, alternable con la tecla G (estado persiste al redibujar).
    if (this.gridVisible === undefined) this.gridVisible = true;
    this.input.keyboard.on('keydown-G', () => {
      this.gridVisible = !this.gridVisible;
      if (this.gridGfx) this.gridGfx.setVisible(this.gridVisible);
    });

    this.buildScene();
    this.scale.on('resize', this.buildScene, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.buildScene, this));
  }

  buildScene() {
    this.children.removeAll();
    this.tweens.killAll();
    this.isMoving = false;
    this.pickups = []; // las frutas sueltas se rehacen al jugar (no en resize)

    const fit = fitBoard(this.scale.width, this.scale.height, this.cols, this.rows);
    this.tile = fit.tile; this.ox = fit.offsetX; this.oy = fit.offsetY;

    this.drawTiles();
    this.drawObjects();
    this.drawCat();
    this.drawHud();
    this.drawScore();
    this.drawInventory();

    makeButton(this, 70, 28, '← Volver', () => this.scene.start(this.returnTo),
      { width: 110, height: 38, fontSize: '15px', color: 0x232c38, border: 0x3a4654 }).setDepth(2000);
  }

  cellCenter(c, r) {
    return { x: this.ox + c * this.tile + this.tile / 2, y: this.oy + r * this.tile + this.tile / 2 };
  }
  inBounds(c, r) { return c >= 0 && r >= 0 && c < this.cols && r < this.rows; }

  // Grilla de celdas sólidas a partir de los objetos que bloquean (árboles,
  // casas, rocas...). El gato no puede entrar a una celda sólida.
  buildSolid() {
    this.solid = Array.from({ length: this.rows }, () => new Array(this.cols).fill(false));
    for (const o of (this.level.objects || [])) {
      const p = getProp(o.prop);
      if (!p) continue;
      const cc = collisionCells(p, o.frame || 0, o.col, o.row);
      if (!cc) continue;
      for (let r = cc.row0; r < cc.row0 + cc.h; r++) {
        for (let c = cc.col0; c < cc.col0 + cc.w; c++) {
          if (this.inBounds(c, r)) this.solid[r][c] = true;
        }
      }
    }
  }

  // Máscara de celdas caminables a partir de las capas marcadas como "camino".
  // Si hay al menos una, el personaje SOLO puede moverse donde esa capa tiene tile.
  buildWalk() {
    this.walkRestricted = false;
    this.walkMask = null;
    const walkLayers = (this.level.layers || []).filter((l) => l.walkable);
    if (!walkLayers.length) return;
    this.walkRestricted = true;
    this.walkMask = Array.from({ length: this.rows }, () => new Array(this.cols).fill(false));
    for (const layer of walkLayers) {
      const data = layer.data || [];
      for (let r = 0; r < this.rows; r++)
        for (let c = 0; c < this.cols; c++)
          if (data[r * this.cols + c]) this.walkMask[r][c] = true;
    }
  }

  drawTiles() {
    const ts = this.tile;
    const g = this.add.graphics().setDepth(0);
    g.fillStyle(0x182028, 1);
    g.fillRect(this.ox, this.oy, this.cols * ts, this.rows * ts);

    // Grid apenas visible, en su propia capa para poder alternarlo con G.
    this.gridGfx = this.add.graphics().setDepth(6).setVisible(this.gridVisible);
    this.gridGfx.lineStyle(1, 0xffffff, 0.22);
    for (let c = 0; c <= this.cols; c++) this.gridGfx.lineBetween(this.ox + c * ts, this.oy, this.ox + c * ts, this.oy + this.rows * ts);
    for (let r = 0; r <= this.rows; r++) this.gridGfx.lineBetween(this.ox, this.oy + r * ts, this.ox + this.cols * ts, this.oy + r * ts);

    // Capas de tiles apiladas (capa i al frente de la i-1).
    this.layers.forEach((layer, li) => {
      const data = layer.data || [];
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          const res = this.tsm.resolve(data[r * this.cols + c]);
          if (!res) continue;
          const { x, y } = this.cellCenter(c, r);
          this.add.image(x, y, res.ts.id, res.localIndex)
            .setDepth(1 + li).setScale(ts / this.level.tileSize);
        }
      }
    });
  }

  // Objetos colocados. Profundidad por fila base (y-sort): los de más abajo se
  // dibujan al frente. Guardamos cada sprite con su huella para la transparencia.
  drawObjects() {
    this.objSprites = [];
    for (const o of (this.level.objects || [])) {
      const p = getProp(o.prop);
      if (!p) continue;
      // Tierra (flat): debajo de todo, fija. Resto: y-sort por fila base.
      const depth = p.flat ? 5 : (100 + o.row * 10 + 5);
      const img = addPropImage(this, p, o.frame || 0, this.ox, this.oy, o.col, o.row, this.tile, depth);
      if (!img || p.flat) continue; // los flat no participan de la transparencia
      const fp = propFootprint(p, o.frame || 0);
      this.objSprites.push({ img, prop: o.prop, frame: o.frame || 0, col: o.col, row: o.row, w: fp.w, h: fp.h });
    }
  }

  // El gato detrás de un objeto (dentro de su huella, por encima de la base) lo
  // vuelve semitransparente para que se lo siga viendo (no parece "pisarlo").
  updateObjectAlpha() {
    if (!this.objSprites) return;
    for (const s of this.objSprites) {
      const behind = this.cat.col >= s.col && this.cat.col < s.col + s.w &&
        this.cat.row < s.row && this.cat.row >= s.row - s.h + 1;
      s.img.setAlpha(behind ? 0.45 : 1);
    }
  }

  catDepth() { return 100 + this.cat.row * 10 + 6; }

  drawCat() {
    const p = this.cellCenter(this.cat.col, this.cat.row);
    this.sprite = this.add.sprite(p.x, p.y, 'premium').setDepth(this.catDepth());
    // Tamaño mediano (~0.8 de celda): ni diminuto ni llenando el tile.
    this.sprite.setScale(this.tile / 20);
    this.updateObjectAlpha();
    this.faceIdle(this.cat.facing);
  }

  // Frame de quieto del personaje premium por dirección (primer frame de su fila).
  idleFrame(dir) { return { down: 0, up: 8, left: 24, right: 16 }[dir]; }

  faceIdle(dir) {
    this.sprite.anims.stop();
    this.sprite.setFlipX(false).setTexture('premium', this.idleFrame(dir));
  }

  // Objeto cuya ZONA DE COLISIÓN (tronco/base) cubre la celda (c,r). Es el que te
  // está bloqueando enfrente -> el correcto para talar/picar en un bosque.
  blockingObjectAt(c, r) {
    if (!this.objSprites) return null;
    for (let i = this.objSprites.length - 1; i >= 0; i--) {
      const s = this.objSprites[i];
      const cc = collisionCells(getProp(s.prop), s.frame, s.col, s.row);
      if (cc && c >= cc.col0 && c < cc.col0 + cc.w && r >= cc.row0 && r < cc.row0 + cc.h) return s;
    }
    return null;
  }

  // Objeto colocado que cubre la celda (c,r), o null.
  objectAt(c, r) {
    if (!this.objSprites) return null;
    for (let i = this.objSprites.length - 1; i >= 0; i--) {
      const s = this.objSprites[i];
      if (c >= s.col && c < s.col + s.w && r <= s.row && r >= s.row - s.h + 1) return s;
    }
    return null;
  }

  // Usa una herramienta hacia donde mira el gato: 'axe' (Z) tala árboles, 'pick'
  // (X) pica rocas. La animación va siempre en la dirección que mira.
  useTool(tool) {
    if (this.isActing) return;
    this.isActing = true;
    const dir = this.cat.facing;
    const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir];
    const fc = this.cat.col + d[0], fr = this.cat.row + d[1];
    // Apuntar al objeto cuyo TRONCO/base (celda sólida) está enfrente; si no hay
    // (no estás pegado a uno), caer a la huella. Evita talar el árbol de atrás.
    const target = this.blockingObjectAt(fc, fr) || this.objectAt(fc, fr);
    if (target) {
      const p = getProp(target.prop);
      if (tool === 'axe' && p && p.chop) this.choppedTree(target);
      else if (tool === 'pick' && propMineable(p, target.frame)) this.mineRock(target);
    }
    this.sprite.setFlipX(false);
    this.sprite.once('animationcomplete', () => { this.isActing = false; this.faceIdle(this.cat.facing); });
    this.sprite.play((tool === 'axe' ? 'axe-' : 'pick-') + dir);
  }

  // Tala un árbol. Frutal: anima la caída de fruta (en su propia hoja) y deja una
  // fruta recogible. Sin fruta (chop.image): reproduce la animación de CAÍDA en
  // otra hoja y al terminar reemplaza el árbol por un tronco partido (chop.stump).
  choppedTree(s) {
    const p = getProp(s.prop);
    const ch = p.chop;
    if (ch.stump && s.chopping) return; // ya está cayendo
    const key = 'treechop_' + p.id;
    if (!this.anims.exists(key)) {
      const frames = [];
      if (ch.image) { // animación de caída en una hoja aparte (frame grid)
        const tex = this.textures.get(ch.image);
        const imgW = tex ? tex.getSourceImage().width : ch.frame[0];
        const cols = Math.max(1, Math.floor(imgW / ch.frame[0]));
        for (let i = ch.from; i <= ch.to; i++) {
          const c = i % cols, r = Math.floor(i / cols);
          const f = ensureImageRect(this, ch.image, [c * ch.frame[0], r * ch.frame[1], ch.frame[0], ch.frame[1]], 'fall_' + p.id + '_' + i);
          if (f) frames.push({ key: f.key, frame: f.frame });
        }
      } else { // frames dentro de la propia hoja del árbol (frutal)
        for (let i = ch.from; i <= ch.to; i++) {
          const f = ensureFrame(this, p, i);
          if (f) frames.push({ key: f.key, frame: f.frame });
        }
      }
      if (frames.length) this.anims.create({ key, frames, frameRate: ch.fps || 8, repeat: 0 });
    }
    if (this.anims.exists(key)) s.img.play(key);

    if (ch.stump) { // al terminar la caída, reemplazar por el tronco
      s.chopping = true;
      s.img.once('animationcomplete', () => this.replaceWithStump(s, ch.stump));
    }
    this.spawnFruit(s);
  }

  // Reemplaza el árbol caído por un tronco partido y quita su colisión.
  replaceWithStump(s, stump) {
    const p = getProp(s.prop);
    const cc = collisionCells(p, s.frame, s.col, s.row);
    if (cc && this.solid) {
      for (let r = cc.row0; r < cc.row0 + cc.h; r++)
        for (let c = cc.col0; c < cc.col0 + cc.w; c++)
          if (this.inBounds(c, r)) this.solid[r][c] = false;
    }
    const fp = propFootprint(p, s.frame);
    const x = this.ox + (s.col + fp.w / 2) * this.tile;
    const y = this.oy + (s.row + 1) * this.tile;

    this.tweens.killTweensOf(s.img);
    s.img.destroy();
    const idx = this.objSprites.indexOf(s);
    if (idx >= 0) this.objSprites.splice(idx, 1);

    const f = ensureImageRect(this, stump.image, stump.rect, 'stump_' + p.id);
    if (f) {
      this.add.image(x, y, f.key, f.frame).setOrigin(0.5, 1)
        .setDepth(100 + s.row * 10 + 3).setScale(this.tile / 16 * (window.OBJ_SCALE || 0.8));
    }
  }

  // Pica una roca: la sacude y achica. La colisión se ACHICA junto con la roca
  // (te dejás acercar, pero no la atravesás hasta que se rompe a los 3 golpes).
  mineRock(s) {
    const p = getProp(s.prop);
    // En el primer golpe, registramos su colisión base (la que puso buildSolid).
    if (!s.baseCC) {
      s.baseCC = collisionCells(p, s.frame, s.col, s.row);
      s.solidCells = [];
      if (s.baseCC) for (let i = 0; i < s.baseCC.w; i++) s.solidCells.push([s.baseCC.col0 + i, s.baseCC.row0]);
    }
    s.hits = (s.hits || 0) + 1;

    // Quitar la colisión actual.
    if (this.solid) for (const [c, r] of (s.solidCells || [])) if (this.inBounds(c, r)) this.solid[r][c] = false;
    s.solidCells = [];

    if (s.hits >= 3) { // se rompe: limpiar TODA su base y destruir (sin tween colgado)
      if (s.baseCC && this.solid) {
        for (let i = 0; i < s.baseCC.w; i++) {
          const c = s.baseCC.col0 + i, r = s.baseCC.row0;
          if (this.inBounds(c, r)) this.solid[r][c] = false;
        }
      }
      this.tweens.killTweensOf(s.img);
      s.img.destroy();
      const idx = this.objSprites.indexOf(s);
      if (idx >= 0) this.objSprites.splice(idx, 1);
      return;
    }

    // Sacudir + achicar (la roca sigue viva: el tween es seguro).
    const x0 = s.img.x;
    this.tweens.add({ targets: s.img, x: x0 + 3, duration: 50, yoyo: true, repeat: 1, onComplete: () => { if (s.img && s.img.active) s.img.setX(x0); } });
    s.img.setScale(s.img.scaleX * 0.78);

    // Nueva colisión, más angosta, centrada en la base (proporcional a lo que queda).
    if (s.baseCC && this.solid) {
      const newW = Math.max(1, Math.round(s.baseCC.w * Math.pow(0.78, s.hits)));
      const startCol = s.baseCC.col0 + Math.floor(s.baseCC.w / 2) - Math.floor(newW / 2);
      for (let i = 0; i < newW; i++) {
        const c = startCol + i, r = s.baseCC.row0;
        if (this.inBounds(c, r)) { this.solid[r][c] = true; s.solidCells.push([c, r]); }
      }
    }
  }

  // Suelta una fruta recogible en una celda libre cerca de la base del árbol.
  spawnFruit(s) {
    const p = getProp(s.prop);
    if (!p.fruit || s.harvested) return;
    s.harvested = true;
    const baseCol = s.col + Math.floor(s.w / 2);
    const cand = [[baseCol, s.row + 1], [baseCol + 1, s.row + 1], [baseCol - 1, s.row + 1], [baseCol + 1, s.row], [baseCol - 1, s.row]];
    let cell = null;
    for (const [c, r] of cand) {
      if (!this.inBounds(c, r)) continue;
      if (this.solid && this.solid[r][c]) continue;
      if (this.pickups.some((pk) => pk.col === c && pk.row === r)) continue;
      cell = { col: c, row: r }; break;
    }
    if (!cell) return;

    const tex = this.textures.get(p.fruit.image);
    const fname = 'fruit_' + p.id;
    if (!tex.has(fname)) { const [x, y, w, h] = p.fruit.rect; tex.add(fname, 0, x, y, w, h); }
    const cx = this.ox + cell.col * this.tile + this.tile / 2;
    const cy = this.oy + cell.row * this.tile + this.tile / 2;
    const spr = this.add.image(cx, cy - this.tile * 0.6, p.fruit.image, fname)
      .setOrigin(0.5).setDepth(100 + cell.row * 10 + 4).setScale(this.tile / 16 * 0.8);
    // Cae con un rebote hasta el piso.
    this.tweens.add({ targets: spr, y: cy, duration: 320, ease: 'Bounce.Out' });
    this.pickups.push({ col: cell.col, row: cell.row, sprite: spr, fruitProp: s.prop });
    this.collectPickups();
  }

  // Si el gato está sobre una fruta, la recoge (suma al contador).
  collectPickups() {
    if (!this.pickups) return;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      if (pk.col === this.cat.col && pk.row === this.cat.row) {
        this.tweens.killTweensOf(pk.sprite); // evita tween sobre sprite destruido
        pk.sprite.destroy();
        this.pickups.splice(i, 1);
        this.fruitCount = (this.fruitCount || 0) + 1;
        if (this.scoreText) this.scoreText.setText('x' + this.fruitCount);
        // Acumula por tipo de fruta en el inventario.
        const fp = pk.fruitProp;
        if (fp) {
          this.fruitCounts[fp] = (this.fruitCounts[fp] || 0) + 1;
          if (this.invFruitTexts && this.invFruitTexts[fp]) this.invFruitTexts[fp].setText('' + this.fruitCounts[fp]);
        }
      }
    }
  }

  drawHud() {
    this.add.text(this.scale.width / 2, 24, '▶ ' + this.level.name, {
      fontFamily: 'monospace', fontSize: '18px', color: '#ffffff'
    }).setOrigin(0.5, 0).setDepth(2000);
    this.add.text(this.scale.width / 2, this.scale.height - 26, 'Flechas: mover · Z: hacha 🪓 · X: pico ⛏ · G: grid', {
      fontFamily: 'monospace', fontSize: '13px', color: '#9fb4c2'
    }).setOrigin(0.5, 0).setDepth(2000);
  }

  // Score: panel de UI Sprout + ícono del personaje + manzana + contador (fuente
  // pixel). Superpuesto DENTRO del mapa (anclado a la esquina del tablero).
  drawScore() {
    const s = 1.7; // tamaño fijo del marcador (compacto)
    const ox = this.ox + 6, oy = this.oy + 6, W = 96 * s, H = 32 * s;
    const tex = this.textures.get('uiBasic');
    if (tex && !tex.has('scorePanel')) tex.add('scorePanel', 0, 160, 176, 96, 32);
    if (tex && tex.has('scorePanel')) {
      this.add.image(ox, oy, 'uiBasic', 'scorePanel').setOrigin(0, 0).setScale(s).setDepth(2000);
    }
    // Ícono del personaje: emoji carita (fila 5, col 3 → 0-based row 4, col 2) de la hoja 32×32.
    const emojiRect = [64, 128, 32, 32];
    const fEmoji = ensureImageRect(this, 'uiEmojis', emojiRect, 'scoreCatFace');
    if (fEmoji) {
      this.add.image(ox + 22 * s, oy + H / 2 + 3, fEmoji.key, fEmoji.frame)
        .setOrigin(0.5).setScale(H / 32 * 0.8).setDepth(2001);
    }
    // Manzana recogida.
    const ap = getProp('manzano');
    if (ap && ap.fruit) {
      const ft = this.textures.get(ap.fruit.image);
      if (ft && !ft.has('scoreApple')) { const [x, y, w, h] = ap.fruit.rect; ft.add('scoreApple', 0, x, y, w, h); }
      if (ft && ft.has('scoreApple')) {
        this.add.image(ox + 50 * s, oy + H / 2, ap.fruit.image, 'scoreApple').setOrigin(0.5).setScale(s).setDepth(2001);
      }
    }
    this.scoreText = this.add.text(ox + 62 * s, oy + H / 2, 'x' + (this.fruitCount || 0), {
      fontFamily: 'PixelSprout, monospace', fontSize: Math.round(15 * s) + 'px', color: '#4a3526'
    }).setOrigin(0, 0.5).setDepth(2001);
  }

  // Barra de inventario en la parte inferior del mapa.
  // Muestra inventory_example_with_slots_2.png completa (corazones + slots) y
  // los íconos de hacha/pico en los slots 0 y 1.
  drawInventory() {
    const invScale = Math.min(1.5, this.tile / 30);
    const invW = 304 * invScale;
    const invH = 96 * invScale;
    const invX = this.ox + (this.cols * this.tile - invW) / 2;
    const invY = this.oy + this.rows * this.tile - invH + 4;

    // Fondo: barra de inventario completa (los corazones llenos ya vienen en la
    // imagen — una sola versión, sin superponer).
    this.add.image(invX, invY, 'invSlots').setOrigin(0, 0).setScale(invScale).setDepth(2000);

    // Íconos de hacha y pico (del Emoji_Spritesheet_Free.png).
    // Fila 17, col 1 (1-based) = row 16, col 0 (0-based) → x=0, y=512, w=32, h=32.
    // Fila 17, col 2 (1-based) = row 16, col 1 (0-based) → x=32, y=512, w=32, h=32.
    const axeRect = [0, 512, 32, 32];
    const pickRect = [32, 512, 32, 32];
    const axeFrame = ensureImageRect(this, 'uiEmojis', axeRect, 'invAxe');
    const pickFrame = ensureImageRect(this, 'uiEmojis', pickRect, 'invPick');

    // Slots: 6 slots de 38x38 en la barra. Posiciones exactas detectadas en la imagen 304x96.
    const slotPositions = [
      { x: 12, y: 32 }, { x: 60, y: 32 }, { x: 108, y: 32 },
      { x: 156, y: 32 }, { x: 204, y: 32 }, { x: 252, y: 32 }
    ];

    // Hacha en el slot 0, pico en el slot 1.
    // Los slots de inventory_example_with_slots_2.png ya son los recuadros con 4 costados.
    // Los íconos se centran dentro del área interior (32x32) y se suben 1px para no tocar el borde inferior.
    const iconScale = invScale * 0.9;
    const slotW = 38, slotH = 38;
    const slotCX = slotW / 2;
    const slotCY = slotH / 2;

    // Slot 0: hacha
    const axeSlotX = invX + slotPositions[0].x * invScale;
    const axeSlotY = invY + slotPositions[0].y * invScale;
    if (axeFrame) {
      this.axeIcon = this.add.image(axeSlotX + slotCX * invScale, axeSlotY + slotCY * invScale - 1, axeFrame.key, axeFrame.frame)
        .setOrigin(0.5).setScale(iconScale).setDepth(2002).setVisible(true);
    }

    // Slot 1: pico
    const pickSlotX = invX + slotPositions[1].x * invScale;
    const pickSlotY = invY + slotPositions[1].y * invScale;
    if (pickFrame) {
      this.pickIcon = this.add.image(pickSlotX + slotCX * invScale, pickSlotY + slotCY * invScale - 1, pickFrame.key, pickFrame.frame)
        .setOrigin(0.5).setScale(iconScale).setDepth(2002).setVisible(true);
    }

    // Frutas en slots 2, 3, 4 (manzana / naranja / durazno) con su contador.
    this.invFruitTexts = {};
    const fruitDefs = [{ slot: 2, prop: 'manzano' }, { slot: 3, prop: 'naranjo' }, { slot: 4, prop: 'duraznero' }];
    for (const fd of fruitDefs) {
      const pr = getProp(fd.prop);
      if (!pr || !pr.fruit) continue;
      const ft = this.textures.get(pr.fruit.image);
      const fname = 'inv_' + fd.prop;
      if (ft && !ft.has(fname)) { const [x, y, w, h] = pr.fruit.rect; ft.add(fname, 0, x, y, w, h); }
      const cx = invX + (slotPositions[fd.slot].x + slotCX) * invScale;
      const cy = invY + (slotPositions[fd.slot].y + slotCY) * invScale - 1;
      this.add.image(cx, cy, pr.fruit.image, fname).setOrigin(0.5).setScale(iconScale).setDepth(2002);
      const t = this.add.text(invX + (slotPositions[fd.slot].x + slotW - 4) * invScale, invY + (slotPositions[fd.slot].y + slotH - 3) * invScale,
        '' + (this.fruitCounts[fd.prop] || 0), {
        fontFamily: 'PixelSprout, monospace', fontSize: Math.max(9, Math.round(10 * invScale)) + 'px', color: '#5a3a1a'
      }).setOrigin(1, 1).setDepth(2003);
      this.invFruitTexts[fd.prop] = t;
    }

    // Marco amarillo que resalta la herramienta activa (slot 0 hacha / 1 pico).
    this.invSlotScreen = slotPositions.map((sp) => ({
      x: invX + sp.x * invScale, y: invY + sp.y * invScale, w: slotW * invScale, h: slotH * invScale
    }));
    this.invHighlight = this.add.graphics().setDepth(2004);
    this.updateToolHighlight();
  }

  // Resalta con marco amarillo el slot de la herramienta activa.
  updateToolHighlight() {
    if (!this.invHighlight || !this.invSlotScreen) return;
    this.invHighlight.clear();
    const i = this.activeTool === 'pick' ? 1 : (this.activeTool === 'axe' ? 0 : -1);
    if (i < 0) return;
    const s = this.invSlotScreen[i];
    this.invHighlight.lineStyle(Math.max(2, Math.round(2 * (this.tile / 30))), 0xffd23f, 1)
      .strokeRect(s.x, s.y, s.w, s.h);
  }

  // Activa visualmente el slot de una herramienta (axe / pick) con un borde amarillo.
  activateSlot(tool) {
    this.activeTool = tool;
    if (this.axeIcon) this.axeIcon.setAlpha(tool === 'axe' ? 1.0 : 0.6);
    if (this.pickIcon) this.pickIcon.setAlpha(tool === 'pick' ? 1.0 : 0.6);
    this.updateToolHighlight();
  }

  update() {
    if (this.isActing || this.isMoving) return; // ocupado: no acepta acción ni movimiento
    if (Phaser.Input.Keyboard.JustDown(this.keyAxe)) {
      this.useTool('axe');
      this.activateSlot('axe');
      return;
    }
    if (Phaser.Input.Keyboard.JustDown(this.keyPick)) {
      this.useTool('pick');
      this.activateSlot('pick');
      return;
    }
    let dir = null;
    if (Phaser.Input.Keyboard.JustDown(this.cursors.left)) dir = 'left';
    else if (Phaser.Input.Keyboard.JustDown(this.cursors.right)) dir = 'right';
    else if (Phaser.Input.Keyboard.JustDown(this.cursors.up)) dir = 'up';
    else if (Phaser.Input.Keyboard.JustDown(this.cursors.down)) dir = 'down';
    if (dir) this.step(dir);
  }

  step(dir) {
    const d = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[dir];
    this.cat.facing = dir;
    const tc = this.cat.col + d[0];
    const tr = this.cat.row + d[1];
    // No sale del mapa, no atraviesa sólidos, y (si hay capa de camino) solo pisa
    // celdas del camino.
    if (!this.inBounds(tc, tr) || (this.solid && this.solid[tr][tc]) ||
        (this.walkRestricted && !this.walkMask[tr][tc])) { this.faceIdle(dir); return; }

    // Comprometemos la posición lógica al instante para actualizar el orden de
    // profundidad y la transparencia mientras el sprite se desplaza.
    this.cat.col = tc; this.cat.row = tr;
    this.sprite.setDepth(this.catDepth());
    this.updateObjectAlpha();
    this.collectPickups();

    this.isMoving = true;
    this.sprite.anims.play('pwalk-' + dir, true);
    const p = this.cellCenter(tc, tr);
    this.tweens.add({
      targets: this.sprite, x: p.x, y: p.y, duration: 220, ease: 'Linear',
      onComplete: () => {
        this.isMoving = false;
        this.faceIdle(dir);
      }
    });
  }
}

window.PlayScene = PlayScene;
