// EditorMenuScene: elegí QUÉ nivel editar. Look oscuro del repo de referencia:
// tarjetas planas con borde fino, hover azul y selección ámbar.
class EditorMenuScene extends Phaser.Scene {
  constructor() {
    super('EditorMenuScene');
  }

  create() {
    this.registry_ = this.cache.json.get('levelRegistry');
    this.build();
    this.scale.on('resize', this.build, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.build, this));
  }

  build() {
    this.children.removeAll();
    const { width, height } = this.scale;

    drawScenery(this);

    this.add.text(width / 2, 78, 'EDITOR DE NIVELES', {
      fontFamily: PIXEL_FONT, fontSize: '32px', color: THEME.accentWarm,
      stroke: '#000000', strokeThickness: 5
    }).setOrigin(0.5).setResolution(2);
    this.add.text(width / 2, 114, 'elegí un nivel para editar', {
      fontFamily: PIXEL_FONT, fontSize: '14px', color: THEME.accent
    }).setOrigin(0.5).setResolution(2);

    const levels = this.registry_.levels;
    const cardW = 210, cardH = 150, gap = 30;
    const totalW = levels.length * cardW + (levels.length - 1) * gap;
    let x = width / 2 - totalW / 2 + cardW / 2;
    const y = height * 0.5;

    levels.forEach((lv) => {
      this.makeCard(x, y, cardW, cardH, lv);
      x += cardW + gap;
    });

    makeBackButton(this);
  }

  makeCard(x, y, w, h, lv) {
    const c = this.add.container(x, y).setInteractive(
      new Phaser.Geom.Rectangle(-w / 2, -h / 2, w, h), Phaser.Geom.Rectangle.Contains
    );

    const card = this.add.rectangle(0, 0, w, h, THEME.bgRaised)
      .setStrokeStyle(2, THEME.borderDim);
    // Ventana de "mapa" interior.
    const map = this.add.rectangle(0, -18, w - 34, h - 70, THEME.bgDeep)
      .setStrokeStyle(1, THEME.borderBright);
    const cat = this.add.sprite(-w / 2 + 36, -34, 'premium').setScale(1.2);
    cat.play('pwalk-right');
    const name = this.add.text(0, h / 2 - 24, lv.name, {
      fontFamily: PIXEL_FONT, fontSize: '20px', color: THEME.accent
    }).setOrigin(0.5).setResolution(2);
    const hint = this.add.text(0, h / 2 - 4, 'editar', {
      fontFamily: PIXEL_FONT, fontSize: '11px', color: THEME.textMute
    }).setOrigin(0.5).setResolution(2);

    c.add([card, map, cat, name, hint]);

    const setHover = (on) => {
      card.setStrokeStyle(2, on ? THEME.amber : THEME.borderDim);
      card.setFillStyle(on ? 0x1a2332 : THEME.bgRaised);
      name.setColor(on ? '#ffffff' : THEME.accent);
      this.input.setDefaultCursor(on ? 'pointer' : 'default');
    };
    c.on('pointerover', () => setHover(true));
    c.on('pointerout',  () => setHover(false));
    c.on('pointerdown', () => { c.y = y + 1; });
    c.on('pointerup',   () => { c.y = y; this.openEditor(lv); });
  }

  async openEditor(lv) {
    try {
      window.PROJECT = await loadProject(lv.file);
    } catch (e) {
      alert('No se pudo cargar el nivel: ' + e.message);
      return;
    }
    this.scene.start('EditorScene');
  }
}

window.EditorMenuScene = EditorMenuScene;
