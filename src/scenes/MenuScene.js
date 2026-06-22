// MenuScene: pantalla principal. Look portado del repo de referencia (tema
// oscuro, título ámbar con contorno, botones planos cian). Lista los niveles
// jugables y da acceso al editor.
class MenuScene extends Phaser.Scene {
  constructor() {
    super('MenuScene');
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

    this.add.text(width / 2, height * 0.16, 'GATITO CODE', {
      fontFamily: PIXEL_FONT, fontSize: '52px', color: THEME.accentWarm,
      stroke: '#000000', strokeThickness: 6
    }).setOrigin(0.5).setResolution(2);
    this.add.text(width / 2, height * 0.16 + 46, 'aprendé a programar guiando al gatito', {
      fontFamily: PIXEL_FONT, fontSize: '14px', color: THEME.accent
    }).setOrigin(0.5).setResolution(2);

    // Gatito animado caminando.
    const cat = this.add.sprite(width / 2, height * 0.34, 'premium').setScale(2.4);
    cat.play('pwalk-right');
    this.tweens.add({
      targets: cat, x: width / 2 + 110, duration: 2600, yoyo: true, repeat: -1,
      onYoyo: () => cat.play('pwalk-left'),
      onRepeat: () => cat.play('pwalk-right')
    });

    // Botones de nivel + acceso al editor.
    const levels = this.registry_.levels;
    let y = height * 0.5;
    levels.forEach((lv) => {
      pixelButton(this, width / 2, y, '▶  ' + lv.name, () => this.playLevel(lv), { variant: 'accent' });
      y += 66;
    });
    pixelButton(this, width / 2, y + 14, '✎  Editor de niveles',
      () => this.scene.start('EditorMenuScene'), { variant: 'normal' });

    this.add.text(width / 2, height - 24, '↑ / ↓ + Enter  ·  o clic', {
      fontFamily: PIXEL_FONT, fontSize: '12px', color: THEME.textMute
    }).setOrigin(0.5).setResolution(2);
  }

  async playLevel(lv) {
    try {
      window.PROJECT = await loadProject(lv.file);
    } catch (e) {
      alert('No se pudo cargar el nivel: ' + e.message);
      return;
    }
    this.scene.start('PlayScene', { returnTo: 'MenuScene' });
  }
}

window.MenuScene = MenuScene;
