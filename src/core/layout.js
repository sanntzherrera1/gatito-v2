// Calcula como ubicar un tablero de cols x rows dentro del espacio disponible:
// elige el tamaño de tile mas grande que entra (manteniendo celdas cuadradas) y
// centra el tablero. Lo usan Gym y Editor para ser responsive.
function fitBoard(availW, availH, cols, rows, pad) {
  pad = pad || 24;
  const tile = Math.max(
    8,
    Math.floor(Math.min((availW - pad * 2) / cols, (availH - pad * 2) / rows))
  );
  const boardW = tile * cols;
  const boardH = tile * rows;
  return {
    tile,
    boardW,
    boardH,
    offsetX: Math.floor((availW - boardW) / 2),
    offsetY: Math.floor((availH - boardH) / 2)
  };
}

window.fitBoard = fitBoard;
