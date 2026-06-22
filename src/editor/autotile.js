// Motor de autotiling por bitmasking para el pincel de terreno del editor.
// Opera sobre una grilla PLANA de ids de terreno (terrainGrid[r*cols+c]) y, para
// una celda, devuelve el tile LOCAL {col,row} dentro del tileset del terreno,
// segun que vecinos comparten el mismo terreno.
//
// Estrategia: nine-slice 3x3 (bordes + esquinas externas). `nineslice.col/row`
// apunta al TL del bloque 3x3 dentro del tileset:
//   (col,row)=TL  (col+1,row)=arriba   (col+2,row)=TR
//   (col,row+1)=izq (col+1,row+1)=centro (col+2,row+1)=der
//   (col,row+2)=BL  (col+1,row+2)=abajo  (col+2,row+2)=BR
class Autotiler {
  constructor(terrains) {
    this.terrains = terrains; // { id: { tileset, nineslice, single } }
  }

  // ¿La celda (c,r) tiene el mismo terreno `id`? Fuera de los limites del mapa
  // cuenta como DISTINTO, para que el borde del mapa dibuje el tile de borde
  // (respeta el limite en vez de seguir de largo).
  same(grid, c, r, id, cols, rows) {
    if (c < 0 || r < 0 || c >= cols || r >= rows) return false;
    return grid[r * cols + c] === id;
  }

  // Tile local {col,row} para la celda (c,r) del terreno `id`.
  tileFor(grid, c, r, id, cols, rows) {
    const t = this.terrains[id];
    const N = this.same(grid, c, r - 1, id, cols, rows);
    const E = this.same(grid, c + 1, r, id, cols, rows);
    const S = this.same(grid, c, r + 1, id, cols, rows);
    const W = this.same(grid, c - 1, r, id, cols, rows);

    if (!N && !E && !S && !W && t.single) {
      return { col: t.single.col, row: t.single.row };
    }
    const ns = t.nineslice;
    const cx = !W && E ? 0 : W && E ? 1 : W && !E ? 2 : 1;
    const cy = !N && S ? 0 : N && S ? 1 : N && !S ? 2 : 1;
    return { col: ns.col + cx, row: ns.row + cy };
  }
}

window.Autotiler = Autotiler;
