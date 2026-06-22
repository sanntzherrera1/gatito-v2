// Widgets de UI compartidos. Estética portada del repo de referencia
// (sanntzherrera1/Gatito-Code): tema oscuro, acentos cian/ámbar, paneles planos
// con borde fino y selección azul. Solo look; la jugabilidad sigue igual.

// Paleta del tema oscuro de referencia (números para Phaser).
const THEME = {
  bgDeep:      0x090c10,
  bgBase:      0x12161d,
  bgRaised:    0x141922,
  bgSurface:   0x1b2230,
  frame:       0x1a2130,
  borderDim:   0x23304a,
  borderBright:0x2e3a55,
  sel:         0x3b5488,
  selBorder:   0x5a7ac0,
  accentNum:   0x88eeff,
  amber:       0xfbbf24,
  // versiones string para texto
  accent:      '#88eeff',
  accentWarm:  '#ffee88',
  textDim:     '#8895a7',
  textMute:    '#5566aa',
  white:       '#ffffff',
  greenFill:   0x1a3318,
  greenBorder: 0x2e6032,
  greenText:   '#8fdf8f'
};
window.THEME = THEME;
const FONT = 'PixelSprout, ui-monospace, monospace';
window.PIXEL_FONT = FONT;

// Fondo oscuro de menú: base + marcos concéntricos tenues + viñeta sutil.
function drawScenery(scene) {
  const { width, height } = scene.scale;
  const g = scene.add.graphics().setDepth(-100);

  g.fillStyle(THEME.bgBase, 1);
  g.fillRect(0, 0, width, height);

  // Marcos concéntricos (como el menú del repo).
  const cx = width / 2, cy = height / 2;
  for (let i = 0; i < 7; i++) {
    g.fillStyle(THEME.frame, 0.10);
    const w = width - i * Math.max(40, width * 0.05);
    const h = height - i * Math.max(28, height * 0.045);
    if (w <= 0 || h <= 0) break;
    g.fillRect(cx - w / 2, cy - h / 2, w, h);
  }

  // Viñeta radial suave.
  const v = scene.add.graphics().setDepth(-99);
  v.fillStyle(THEME.bgDeep, 0.55);
  v.fillRect(0, 0, width, 4);
  v.fillRect(0, height - 4, width, 4);
  v.fillRect(0, 0, 4, height);
  v.fillRect(width - 4, 0, 4, height);
  return g;
}

// Botón in-canvas plano (estilo repo): relleno oscuro, borde fino, texto cian.
// Firma compatible: (scene, x, y, label, onClick, opts).
// opts: width, height, fontSize, variant ('normal'|'accent'|'warm').
function pixelButton(scene, x, y, label, onClick, opts) {
  opts = opts || {};
  const w = opts.width || 280;
  const h = opts.height || 52;
  const variant = opts.variant || 'normal';

  const skin = {
    normal: { fill: THEME.bgSurface,  border: THEME.borderBright, text: THEME.accent },
    accent: { fill: THEME.greenFill,  border: THEME.greenBorder,  text: THEME.greenText },
    warm:   { fill: 0x27323f,         border: 0x6b5a20,           text: THEME.accentWarm }
  }[variant];

  const c = scene.add.container(x, y);

  const bg = scene.add.rectangle(0, 0, w, h, skin.fill)
    .setStrokeStyle(2, skin.border);
  const txt = scene.add.text(0, 0, label, {
    fontFamily: FONT, fontSize: opts.fontSize || '20px', color: skin.text
  }).setOrigin(0.5).setResolution(2);

  const hit = scene.add.rectangle(0, 0, w, h, 0xffffff, 0)
    .setInteractive({ useHandCursor: true });

  c.add([bg, txt, hit]);

  const setHover = (on) => {
    bg.setFillStyle(on ? THEME.sel : skin.fill);
    bg.setStrokeStyle(2, on ? THEME.selBorder : skin.border);
    txt.setColor(on ? THEME.white : skin.text);
  };
  hit.on('pointerover', () => setHover(true));
  hit.on('pointerout',  () => setHover(false));
  hit.on('pointerdown', () => { c.y = y + 1; });
  hit.on('pointerup',   () => { c.y = y; onClick(); });
  return c;
}

// Compat: el código viejo llamaba makeButton/makeBackButton.
function makeButton(scene, x, y, label, onClick, opts) {
  opts = opts || {};
  return pixelButton(scene, x, y, label, onClick, opts);
}
function makeBackButton(scene) {
  return pixelButton(scene, 90, 34, '← Menú', () => scene.scene.start('MenuScene'), {
    width: 140, height: 38, fontSize: '16px'
  }).setDepth(100);
}

// Stub mantenido por compatibilidad (ya no se dibuja cartel de madera).
function woodSign() { /* noop en el tema oscuro */ }

window.drawScenery = drawScenery;
window.pixelButton = pixelButton;
window.woodSign = woodSign;
window.makeButton = makeButton;
window.makeBackButton = makeBackButton;
