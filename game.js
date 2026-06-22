// Punto de entrada: una sola app Phaser con navegacion por escenas.
// Scale.RESIZE para que el lienzo se adapte al contenedor #game (incluso
// cuando el panel del editor lo achica).
const game = new Phaser.Game({
  type: Phaser.WEBGL,
  parent: 'game',
  backgroundColor: '#0d1015',
  pixelArt: true,
  scale: {
    mode: Phaser.Scale.RESIZE,
    width: '100%',
    height: '100%'
  },
  scene: [BootScene, MenuScene, EditorMenuScene, EditorScene, PlayScene]
});
