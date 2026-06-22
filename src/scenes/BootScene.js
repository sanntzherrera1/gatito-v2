// BootScene: carga los assets comunes (mundo del gym + sprite del gatito),
// crea las animaciones y pasa al menu principal.
class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  preload() {
    // Registro de niveles (lo leen el menu y el editor).
    this.load.json('levelRegistry', 'levels/levels.json');
    // Catálogo de props (lo usan el editor y el juego para colocar/renderizar).
    this.load.json('propsCatalog', 'props/props.catalog.json');
    // Hoja de UI (panel del score, etc.).
    this.load.image('uiBasic', 'assets/SproutLands-UI/Sprite sheets/Sprite sheet for Basic Pack.png');
    // Hoja de emojis (iconos para UI).
    this.load.image('uiEmojis', 'assets/SproutLands-UI/emojis-free/Emoji_Spritesheet_Free.png');
    // Barra de inventario con slots (parte inferior) y barra de corazones (parte superior).
    this.load.image('invSlots', 'assets/SproutLands-UI/emojis-free/emoji style ui/inventory_example_with_slots_2.png');
    // Barra de corazones vacíos (para reemplazar la parte superior de la barra de inventario).
    this.load.image('invHearts', 'assets/SproutLands-UI/emojis-free/emoji style ui/Inventory_Light_Herat_Spritesheet.png');
    // Barra de inventario vacía (fondo).
    this.load.image('invBar', 'assets/SproutLands-UI/emojis-free/emoji style ui/inventory_example.png');
    // Hoja de sprites del inventario (remarcadores/selectores de slots).
    this.load.image('uiInventory', 'assets/SproutLands-UI/emojis-free/emoji style ui/Inventory_Spritesheet.png');

    // Spritesheet del gatito: 192x192 = 4x4 frames de 48x48.
    // Filas: 0=abajo 1=arriba 2=izquierda 3=derecha.
    this.load.spritesheet(
      'cat',
      'assets/SproutLands-Sprites/Characters/Basic Charakter Spritesheet.png',
      { frameWidth: 48, frameHeight: 48 }
    );

    // Hoja de acciones del personaje básico: 96x576 = 2 cols x 12 filas de 48x48.
    // Filas 0-2 = PICO (abajo/arriba/costado). Frame lineal = fila*2 + col.
    this.load.spritesheet(
      'cat_actions',
      'assets/SproutLands-Sprites/Characters/Basic Charakter Actions.png',
      { frameWidth: 48, frameHeight: 48 }
    );
    // Personaje premium: 384x1152 = 8 cols x 24 filas de 48x48. Filas 12-15 =
    // HACHA (abajo/arriba/derecha/izquierda), 8 frames por fila.
    this.load.spritesheet(
      'premium',
      'assets/SproutLands-Sprites/Characters/Premium Charakter Spritesheet.png',
      { frameWidth: 48, frameHeight: 48 }
    );
  }

  create() {
    // El catálogo de props queda global para editor y juego.
    window.PROPS_CATALOG = this.cache.json.get('propsCatalog');
    // Anotamos la categoría en cada prop (se usa para colisiones/solidez).
    if (window.PROPS_CATALOG) {
      window.PROPS_CATALOG.categories.forEach((cat) => {
        cat.props.forEach((p) => { p.category = cat.id; });
      });
    }

    const dirs = [
      { key: 'walk-down', row: 0 },
      { key: 'walk-up', row: 1 },
      { key: 'walk-left', row: 2 },
      { key: 'walk-right', row: 3 }
    ];
    for (const d of dirs) {
      const start = d.row * 4;
      this.anims.create({
        key: d.key,
        frames: this.anims.generateFrameNumbers('cat', { start, end: start + 3 }),
        frameRate: 8,
        repeat: -1
      });
    }

    // ---- Personaje premium (usado para TODO el personaje) ----
    // Orden por bloque de 4 filas: abajo/arriba/izquierda/derecha (8 frames c/u).
    // Filas 0-3 = quieto, 4-7 = CAMINAR, 12-15 = pico (rocas), 16-19 = hacha.
    const pwalk = [
      { key: 'pwalk-down', start: 32, end: 39 },
      { key: 'pwalk-up', start: 40, end: 47 },
      { key: 'pwalk-left', start: 56, end: 63 },
      { key: 'pwalk-right', start: 48, end: 55 }
    ];
    for (const a of pwalk) {
      this.anims.create({
        key: a.key,
        frames: this.anims.generateFrameNumbers('premium', { start: a.start, end: a.end }),
        frameRate: 10, repeat: -1
      });
    }

    // PICO (rocas): filas 12-15. HACHA (árboles): filas 16-19.
    const tools = [
      { key: 'pick-down', start: 96, end: 103 },
      { key: 'pick-up', start: 104, end: 111 },
      { key: 'pick-left', start: 120, end: 127 },
      { key: 'pick-right', start: 112, end: 119 },
      { key: 'axe-down', start: 128, end: 135 },
      { key: 'axe-up', start: 136, end: 143 },
      { key: 'axe-left', start: 152, end: 159 },
      { key: 'axe-right', start: 144, end: 151 }
    ];
    for (const a of tools) {
      this.anims.create({
        key: a.key,
        frames: this.anims.generateFrameNumbers('premium', { start: a.start, end: a.end }),
        frameRate: 12, repeat: 0
      });
    }

    // Esperamos a que la fuente pixel esté lista antes de dibujar texto en el
    // canvas (si no, Phaser cachearía una fuente de respaldo).
    const go = () => this.scene.start('MenuScene');
    if (document.fonts && document.fonts.load) {
      document.fonts.load('20px "PixelSprout"').then(go).catch(go);
    } else {
      go();
    }
  }
}

window.BootScene = BootScene;
