// Loader modular: importa un archivo de nivel y, a partir de sus referencias,
// importa los archivos de tileset. Asi nada es monolitico: el nivel vive en un
// archivo y los tilesets en otros, y el editor los ensambla en un "proyecto".
// Lee un JSON evitando la cache del navegador (clave al re-editar archivos en
// disco: si no, el fetch devuelve la version vieja cacheada).
async function fetchFresh(path, errMsg) {
  const url = path + (path.includes('?') ? '&' : '?') + 'v=' + Date.now();
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(errMsg + ': ' + path);
  return r.json();
}

async function loadProject(levelPath) {
  const level = await fetchFresh(levelPath, 'No se pudo cargar el nivel');

  const tilesets = [];
  for (const ref of level.tilesets) {
    const def = await fetchFresh(ref.src, 'No se pudo cargar el tileset');
    tilesets.push({ id: ref.id, firstgid: ref.firstgid, src: ref.src, def });
  }

  // Terrenos de autotile: derivados de los tilesets que declaran `autotile`.
  // Asi el autotile se activa por tileset (boton Autotile + elegir tileset).
  const terrains = {};
  for (const ts of tilesets) {
    if (ts.def.autotile) {
      terrains[ts.id] = {
        tileset: ts.id,
        nineslice: ts.def.autotile.nineslice,
        single: ts.def.autotile.single
      };
    }
  }

  return { levelPath, level, tilesets, terrains };
}

window.loadProject = loadProject;
