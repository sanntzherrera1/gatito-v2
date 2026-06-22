// Panel del editor en Vanilla JS (sin frameworks). Desktop / mouse.
// Flujo: activás "Autotile" con un boton y elegís el tileset -> pinta con
// bitmasking. Con Autotile apagado, elegís un tile de la paleta y lo colocás.
(function () {
  const PALETTE_SCALE = 2;
  let built = false;
  let autotile = false;
  let activeTilesetId = null;
  let toggleBtn, tilesetButtons, statusEl, paletteSel;
  let refreshLayers = () => {};   // se setea en build(); refresca la lista de capas
  let spawnBtnRef = null;         // botón de spawn (para quitar su resaltado)

  function el(tag, props, children) {
    const n = document.createElement(tag);
    Object.assign(n, props || {});
    (children || []).forEach((c) => n.appendChild(c));
    return n;
  }
  function api(method, arg) {
    if (window.GatitoEditor && window.GatitoEditor[method]) return window.GatitoEditor[method](arg);
  }
  function highlight(container, btn) {
    if (!container) return;
    [...container.children].forEach((b) => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
  }
  function section(title) { return el('div', { className: 'sec-title', textContent: title }); }

  function build() {
    if (built) return;
    built = true;
    const project = window.PROJECT;
    const panel = document.getElementById('panel');
    panel.innerHTML = '';

    panel.appendChild(el('div', { className: 'brand' }, [
      el('span', { className: 'brand-ico', textContent: '🐱' }),
      el('div', {}, [
        el('div', { className: 'brand-title', textContent: 'Editor de niveles' }),
        el('div', { className: 'brand-sub', textContent: project.level.name + ' · ' + project.level.cols + '×' + project.level.rows })
      ])
    ]));

    // --- Capas de tiles (apiladas) ---
    panel.appendChild(section('Capas'));
    const layersBox = el('div', { className: 'group' });
    panel.appendChild(layersBox);
    const addLayer = el('button', { className: 'btn', textContent: '➕ Agregar capa' });
    addLayer.onclick = () => { api('addLayer'); renderLayers(); };
    panel.appendChild(addLayer);

    function renderLayers() {
      layersBox.innerHTML = '';
      const info = api('getLayers') || { layers: [], active: 0 };
      // De arriba (última, al frente) hacia abajo (primera, el piso).
      for (let i = info.layers.length - 1; i >= 0; i--) {
        const L = info.layers[i];
        const row = el('div', { className: 'group row' });
        const sel = el('button', { className: 'btn layer-btn' + (i === info.active ? ' active' : '') });
        const tname = L.tilesetName || '(vacía)';
        sel.append(
          el('span', { className: 'layer-name', textContent: (i === 0 ? '▦ ' : '▤ ') + L.name + (L.walkable ? ' 🚶' : '') }),
          el('span', { className: 'layer-ts', textContent: L.walkable ? 'camino · ' + tname : tname })
        );
        sel.style.flex = '1';
        sel.onclick = () => {
          const tsid = api('setActiveLayer', i);
          renderLayers();
          if (tsid) selectTileset(tsid, brushBtn, tools); // la paleta sigue a la capa
        };
        row.appendChild(sel);
        // Toggle "camino": el personaje solo puede pisar donde esta capa tiene tile.
        const walk = el('button', { className: 'btn' + (L.walkable ? ' active' : ''), textContent: '🚶', title: 'Capa de camino (el personaje solo pasa por acá)' });
        walk.style.flex = '0 0 auto';
        walk.onclick = () => { api('toggleWalkable', i); renderLayers(); };
        row.appendChild(walk);
        if (info.layers.length > 1) {
          const del = el('button', { className: 'btn', textContent: '🗑' });
          del.style.flex = '0 0 auto';
          del.onclick = () => { if (confirm('¿Eliminar la capa "' + L.name + '"?')) { api('removeLayer', i); renderLayers(); } };
          row.appendChild(del);
        }
        layersBox.appendChild(row);
      }
    }
    renderLayers();
    refreshLayers = renderLayers;
    window.refreshEditorLayers = renderLayers;

    // --- Herramientas ---
    panel.appendChild(section('Herramienta'));
    const tools = el('div', { className: 'group row' });
    const brushBtn = el('button', { className: 'btn active', textContent: '🖌 Pincel' });
    const eraseBtn = el('button', { className: 'btn', textContent: '🧽 Borrador' });
    brushBtn.onclick = () => { api('setTool', 'brush'); highlight(tools, brushBtn); spawnBtn.classList.remove('active'); };
    eraseBtn.onclick = () => { api('setTool', 'eraser'); highlight(tools, eraseBtn); spawnBtn.classList.remove('active'); };
    tools.append(brushBtn, eraseBtn);
    panel.appendChild(tools);

    // --- Inicio del gatito (spawn) ---
    panel.appendChild(section('Inicio (spawn)'));
    const spawnBtn = el('button', { className: 'btn', textContent: '📍 Elegir casilla de inicio' });
    spawnBtn.onclick = () => {
      api('setTool', 'spawn');
      highlight(tools, null);
      spawnBtn.classList.add('active');
    };
    panel.appendChild(spawnBtn);
    spawnBtnRef = spawnBtn;

    // --- Autotile (toggle) ---
    panel.appendChild(section('Autotile'));
    toggleBtn = el('button', { className: 'toggle', textContent: 'Autotile: OFF' });
    toggleBtn.onclick = () => setAutotile(!autotile, brushBtn, tools);
    panel.appendChild(toggleBtn);
    statusEl = el('div', { className: 'status' });
    panel.appendChild(statusEl);

    // --- Tilesets ---
    // Los tilesets con el mismo `group` se colapsan en un desplegable (ej.
    // "Tierra arada" -> Original / v3 gruesa) para no alargar la lista.
    panel.appendChild(section('Tilesets'));
    tilesetButtons = el('div', { className: 'group' });

    const makeTsBtn = (ts, label) => {
      const can = !!(ts.def.autotile);
      const btn = el('button', { className: 'btn ts-btn' });
      btn.append(
        el('span', { textContent: label || ts.def.name }),
        el('span', { className: 'badge', textContent: can ? 'auto' : 'tiles', title: can ? 'Soporta autotile' : 'Solo tiles sueltos' })
      );
      btn.dataset.tsid = ts.id;
      btn.onclick = () => selectTileset(ts.id, brushBtn, tools);
      return btn;
    };

    const groups = {}, order = [];
    project.tilesets.forEach((ts) => {
      const g = ts.def.group;
      if (g) { if (!groups[g]) { groups[g] = []; order.push({ group: g }); } groups[g].push(ts); }
      else order.push({ ts });
    });
    order.forEach((item) => {
      if (item.ts) { tilesetButtons.appendChild(makeTsBtn(item.ts)); return; }
      const list = groups[item.group];
      const head = el('button', { className: 'btn ts-group' });
      head.append(
        el('span', { textContent: item.group }),
        el('span', { className: 'ts-chevron', textContent: '▾' })
      );
      const sub = el('div', { className: 'group ts-sub' });
      sub.style.display = 'none';
      list.forEach((ts) => sub.appendChild(makeTsBtn(ts, ts.def.variant || ts.def.name)));
      head.onclick = () => {
        const open = sub.style.display !== 'none';
        sub.style.display = open ? 'none' : 'flex';
        head.classList.toggle('open', !open);
      };
      tilesetButtons.append(head, sub);
    });
    panel.appendChild(tilesetButtons);

    // --- Paleta ---
    panel.appendChild(section('Tiles del tileset'));
    panel.appendChild(el('div', { id: 'palette', className: 'palette' }));

    // --- Categorías de props "de piso" (panel:"right"), ej. Tierra arada ---
    buildRightProps(panel);

    // --- Mapa ---
    panel.appendChild(section('Mapa'));
    const actions = el('div', { className: 'group' });
    const clearBtn = el('button', { className: 'btn', textContent: '🗑 Limpiar' });
    clearBtn.onclick = () => { if (confirm('¿Vaciar la capa?')) api('clear'); };
    const saveBtn = el('button', { className: 'btn', textContent: '💾 Guardar nivel' });
    saveBtn.onclick = saveLevel;
    const importBtn = el('button', { className: 'btn', textContent: '📂 Importar nivel' });
    const fileInput = el('input', { type: 'file', accept: '.json', style: 'display:none' });
    fileInput.onchange = importLevel;
    importBtn.onclick = () => fileInput.click();
    actions.append(clearBtn, saveBtn, importBtn, fileInput);
    panel.appendChild(actions);

    // Inicializa la paleta con el tileset de la capa activa (no lo pisa).
    const info0 = api('getLayers') || { layers: [], active: 0 };
    const initTs = (info0.layers[info0.active] && info0.layers[info0.active].tileset) || project.tilesets[0].id;
    selectTileset(initTs, brushBtn, tools);
    updateStatus();
  }

  // Recorte pixelado de un rect [x,y,w,h] de una imagen, escalado para entrar en `box`.
  function cropImg(image, rect, box) {
    const [x, y, w, h] = rect;
    const S = box / Math.max(w, h);
    const wrap = el('div', { className: 'pp-crop' });
    wrap.style.width = w * S + 'px';
    wrap.style.height = h * S + 'px';
    const img = document.createElement('img');
    img.src = image; img.draggable = false;
    img.style.position = 'absolute';
    img.style.transformOrigin = 'top left';
    img.style.transform = `scale(${S})`;
    img.style.left = -x * S + 'px';
    img.style.top = -y * S + 'px';
    img.style.imageRendering = 'pixelated';
    wrap.appendChild(img);
    return wrap;
  }

  // Construye, dentro del panel derecho, las categorías de props marcadas
  // panel:"right" (piso: tierra arada). Cada variante coloca ese prop+frame.
  function buildRightProps(panel) {
    const cats = window.propsCatalog().categories.filter((c) => c.panel === 'right');
    cats.forEach((c) => {
      panel.appendChild(section((c.icon ? c.icon + ' ' : '') + c.name));
      const grid = el('div', { className: 'pp-grid tierra-grid' });
      c.props.forEach((p) => {
        const rects = p.frames || [p.rect];
        rects.forEach((rect, fi) => {
          const cell = el('button', { className: 'pp-card', title: p.name });
          cell.appendChild(el('div', { className: 'pp-thumb' }, [cropImg(p.image, rect, 40)]));
          cell.onclick = () => {
            api('setProp', p.id); api('setFrame', fi);
            highlight(grid, cell);
            if (spawnBtnRef) spawnBtnRef.classList.remove('active');
            if (window.clearPropsSelection) window.clearPropsSelection();
          };
          grid.appendChild(cell);
        });
      });
      panel.appendChild(grid);
    });
  }

  // Suelta el resaltado de las celdas del panel derecho (lo llama el panel izquierdo).
  window.clearTierraSelection = () => {
    document.querySelectorAll('.tierra-grid .pp-card.active').forEach((c) => c.classList.remove('active'));
  };

  function setAutotile(on, brushBtn, tools) {
    autotile = on;
    api('setAutotile', on);
    toggleBtn.textContent = 'Autotile: ' + (on ? 'ON' : 'OFF');
    toggleBtn.classList.toggle('on', on);
    if (on) { api('setTool', 'brush'); highlight(tools, brushBtn); }
    updateStatus();
  }

  // Resalta el tileset activo entre todos los botones (incl. los de un grupo) y
  // abre el desplegable que lo contiene.
  function highlightTileset(id) {
    tilesetButtons.querySelectorAll('[data-tsid]').forEach((b) => b.classList.toggle('active', b.dataset.tsid === id));
    const active = tilesetButtons.querySelector(`[data-tsid="${id}"]`);
    const sub = active && active.closest('.ts-sub');
    if (sub) { sub.style.display = 'flex'; if (sub.previousSibling) sub.previousSibling.classList.add('open'); }
  }

  function selectTileset(id, brushBtn, tools) {
    activeTilesetId = id;
    if (spawnBtnRef) spawnBtnRef.classList.remove('active');
    if (window.clearTierraSelection) window.clearTierraSelection();
    api('setTileset', id);
    highlightTileset(id);
    buildPalette(window.PROJECT.tilesets.find((t) => t.id === id));
    if (autotile && brushBtn) { api('setTool', 'brush'); highlight(tools, brushBtn); }
    refreshLayers();   // la capa activa quedó asociada a este terreno: actualizar etiqueta
    updateStatus();
  }

  function updateStatus() {
    if (!statusEl) return;
    const ts = window.PROJECT.tilesets.find((t) => t.id === activeTilesetId);
    const can = ts && !!ts.def.autotile;
    if (autotile && can) statusEl.textContent = '✔ Pintá: el motor calcula bordes y esquinas.';
    else if (autotile && !can) statusEl.textContent = '⚠ "' + (ts ? ts.def.name : '') + '" no tiene autotile: cae a tile suelto.';
    else statusEl.textContent = 'Apagado: colocás el tile elegido de la paleta.';
    statusEl.classList.toggle('warn', autotile && !can);
  }

  function buildPalette(ts) {
    const d = ts.def;
    const cell = d.tileWidth * PALETTE_SCALE;
    const wrap = document.getElementById('palette');
    wrap.innerHTML = '';
    const grid = el('div', { className: 'pgrid' });
    grid.style.width = d.columns * cell + 'px';
    grid.style.height = d.rows * cell + 'px';
    grid.style.backgroundImage = `url("${d.image}")`;
    grid.style.backgroundSize = `${d.columns * cell}px ${d.rows * cell}px`;
    grid.style.setProperty('--cell', cell + 'px');

    const sel = el('div', { className: 'pselect' });
    sel.style.width = cell + 'px';
    sel.style.height = cell + 'px';
    sel.style.display = 'none';
    grid.appendChild(sel);
    paletteSel = sel;

    grid.onclick = (e) => {
      const rect = grid.getBoundingClientRect();
      const col = Math.floor((e.clientX - rect.left) / cell);
      const row = Math.floor((e.clientY - rect.top) / cell);
      if (col < 0 || row < 0 || col >= d.columns || row >= d.rows) return;
      sel.style.left = col * cell + 'px';
      sel.style.top = row * cell + 'px';
      sel.style.display = 'block';
      if (spawnBtnRef) spawnBtnRef.classList.remove('active');
      if (window.clearTierraSelection) window.clearTierraSelection();
      api('setGid', ts.firstgid + row * d.columns + col);
      if (autotile) setAutotile(false); // elegir un tile = modo stamp
    };
    wrap.appendChild(grid);
  }

  function saveLevel() {
    const lvl = api('getLevel');
    if (lvl) download(`${lvl.name || 'nivel'}.level.json`, JSON.stringify(lvl, null, 2));
  }
  function importLevel(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try { api('loadLevelData', JSON.parse(reader.result)); }
      catch (err) { alert('Archivo de nivel invalido: ' + err.message); }
    };
    reader.readAsText(file);
    e.target.value = '';
  }
  function download(name, text) {
    const blob = new Blob([text], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name; a.click();
    URL.revokeObjectURL(a.href);
  }

  // Permite que el panel de props (otro módulo) apague el resaltado de spawn.
  window.clearSpawnHighlight = () => { if (spawnBtnRef) spawnBtnRef.classList.remove('active'); };

  window.buildEditorPanel = build;
})();
