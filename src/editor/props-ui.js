// Panel izquierdo del editor: explorador de props por sección (acordeón).
// Al elegir un prop, si es una "hoja" (sheet) se despliegan TODAS sus versiones
// (frames no vacíos) para elegir cuál colocar. Si es un objeto de un solo frame,
// se muestra esa única versión. Todo vive dentro de un cuerpo plegable con scroll.
(function () {
  let built = false;
  let open = true;
  let curProp = null, curFrame = 0;
  const framesCache = {};
  let bodyEl, toggleEl, previewBox, previewName, previewSize, framesEl, previewLabel;

  function el(tag, props, children) {
    const n = document.createElement(tag);
    Object.assign(n, props || {});
    (children || []).forEach((c) => n.appendChild(c));
    return n;
  }
  function api(method, arg) {
    if (window.GatitoEditor && window.GatitoEditor[method]) return window.GatitoEditor[method](arg);
  }

  // Recorte pixelado de un rect [x,y,w,h] de una imagen, escalado para entrar en
  // `box` sin desbordar (usa una <img> escalada dentro de una caja con overflow).
  function cropFromRect(image, rect, box) {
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

  // Rect del primer frame (sin necesitar dimensiones de la imagen).
  function frame0Rect(prop) {
    if (prop.frames) return prop.frames[0];
    if (prop.anim) {
      const r = prop.anim.rect;
      return [r ? r[0] : 0, r ? r[1] : 0, prop.anim.frame[0], prop.anim.frame[1]];
    }
    if (prop.sheet) {
      const r = prop.sheet.rect;
      return [r ? r[0] : 0, r ? r[1] : 0, prop.sheet.frame[0], prop.sheet.frame[1]];
    }
    return prop.rect;
  }

  // Lista de versiones {index, rect} del prop.
  //   - frames explícitos: vienen del catálogo (tamaño variable).
  //   - hoja uniforme: se analiza la imagen con canvas, descartando frames vacíos.
  //   - rect simple: una sola versión.
  function framesOf(prop, cb) {
    if (framesCache[prop.id]) return cb(framesCache[prop.id]);
    if (prop.frames) {
      const out = prop.frames.map((r, i) => ({ index: i, rect: r }));
      framesCache[prop.id] = out; return cb(out);
    }
    if (prop.anim) {                       // animado: una sola "versión"
      const out = [{ index: 0, rect: frame0Rect(prop) }];
      framesCache[prop.id] = out; return cb(out);
    }
    if (!prop.sheet) {
      const out = [{ index: 0, rect: prop.rect }];
      framesCache[prop.id] = out; return cb(out);
    }
    const img = new Image();
    const run = () => {
      const W = img.naturalWidth, H = img.naturalHeight;
      const [fw, fh] = prop.sheet.frame;
      const r = prop.sheet.rect;
      const ox = r ? r[0] : 0, oy = r ? r[1] : 0;
      const rw = r ? r[2] : W, rh = r ? r[3] : H;
      const cols = Math.max(1, Math.floor(rw / fw));
      const rows = Math.max(1, Math.floor(rh / fh));
      const cv = el('canvas'); cv.width = W; cv.height = H;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      const out = [];
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const x = ox + col * fw, y = oy + row * fh;
          const data = ctx.getImageData(x, y, fw, fh).data;
          let solid = false;
          for (let i = 3; i < data.length; i += 4) { if (data[i] > 16) { solid = true; break; } }
          if (solid) out.push({ index: row * cols + col, rect: [x, y, fw, fh] });
        }
      }
      framesCache[prop.id] = out.length ? out : [{ index: 0, rect: frame0Rect(prop) }];
      cb(framesCache[prop.id]);
    };
    img.onload = run;
    img.src = prop.image;
    if (img.complete && img.naturalWidth) run();
  }

  function build() {
    if (built) return;
    built = true;
    const panel = document.getElementById('props-panel');
    panel.innerHTML = '';

    toggleEl = el('button', { className: 'pp-toggle' + (open ? ' open' : '') }, [
      el('span', { className: 'pp-brand-ico', textContent: '🌿' }),
      el('div', { className: 'pp-toggle-txt' }, [
        el('div', { className: 'pp-brand-title', textContent: 'Props' }),
        el('div', { className: 'pp-brand-sub', textContent: 'Sprout Lands · clic para colocar' })
      ]),
      el('span', { className: 'pp-toggle-chevron', textContent: '▾' })
    ]);
    toggleEl.onclick = () => setOpen(!open);
    panel.appendChild(toggleEl);

    bodyEl = el('div', { className: 'pp-body' });
    const cat = window.propsCatalog();
    const list = el('div', { className: 'pp-list' });

    // Categorías panel:"right" van al panel derecho; las `hidden` no se muestran
    // todavía (están "armadas" en el catálogo pero ocultas en el editor).
    const cats = cat.categories.filter((c) => c.panel !== 'right' && !c.hidden);
    cats.forEach((section, si) => {
      const secOpen = si === 0;
      const head = el('button', { className: 'pp-section' + (secOpen ? ' open' : '') }, [
        el('span', { className: 'pp-sec-ico', textContent: section.icon || '•' }),
        el('span', { className: 'pp-sec-name', textContent: section.name }),
        el('span', { className: 'pp-sec-count', textContent: String(section.props.length) }),
        el('span', { className: 'pp-sec-chevron', textContent: '▾' })
      ]);
      const grid = el('div', { className: 'pp-grid' });
      if (!secOpen) grid.style.display = 'none';

      section.props.forEach((p) => {
        const card = el('button', { className: 'pp-card', title: p.name });
        card.dataset.pid = p.id;
        card.append(
          el('div', { className: 'pp-thumb' }, [cropFromRect(p.image, frame0Rect(p), 40)]),
          el('div', { className: 'pp-name', textContent: p.name })
        );
        card.onclick = () => selectProp(p, card);
        grid.appendChild(card);
      });

      head.onclick = () => {
        const isOpen = grid.style.display !== 'none';
        grid.style.display = isOpen ? 'none' : 'grid';
        head.classList.toggle('open', !isOpen);
      };
      list.append(head, grid);
    });
    bodyEl.appendChild(list);

    // Previsualización + versiones del prop activo.
    const pv = el('div', { className: 'pp-preview' });
    previewLabel = el('div', { className: 'pp-preview-label', textContent: 'Previsualización' });
    previewBox = el('div', { className: 'pp-preview-box' });
    previewName = el('div', { className: 'pp-preview-name', textContent: 'Elegí un prop' });
    previewSize = el('div', { className: 'pp-preview-size', textContent: '' });
    framesEl = el('div', { className: 'pp-frames' });
    pv.append(previewLabel, previewBox, previewName, previewSize, framesEl);
    bodyEl.appendChild(pv);

    panel.appendChild(bodyEl);
    setOpen(open);
  }

  function setOpen(v) {
    open = v;
    if (bodyEl) bodyEl.style.display = v ? 'flex' : 'none';
    if (toggleEl) toggleEl.classList.toggle('open', v);
  }

  function selectProp(prop, card) {
    curProp = prop;
    if (window.clearSpawnHighlight) window.clearSpawnHighlight();
    if (window.clearTierraSelection) window.clearTierraSelection(); // soltar selección del panel derecho
    document.querySelectorAll('#props-panel .pp-card.active').forEach((c) => c.classList.remove('active'));
    if (card) card.classList.add('active');

    previewName.textContent = prop.name;
    framesEl.innerHTML = '';

    framesOf(prop, (frames) => {
      if (curProp !== prop) return; // cambió la selección mientras analizaba
      previewLabel.textContent = frames.length > 1
        ? 'Versiones (' + frames.length + ')' : 'Previsualización';

      // Selección por defecto: primer frame.
      pickFrame(prop, frames[0].index, frames[0].rect);

      if (frames.length > 1) {
        frames.forEach((f) => {
          const t = el('button', { className: 'pp-frame', title: '#' + f.index });
          t.dataset.fidx = f.index;
          t.appendChild(cropFromRect(prop.image, f.rect, 30));
          t.onclick = () => {
            pickFrame(prop, f.index, f.rect);
            document.querySelectorAll('#props-panel .pp-frame.active').forEach((x) => x.classList.remove('active'));
            t.classList.add('active');
          };
          framesEl.appendChild(t);
        });
        framesEl.firstChild.classList.add('active');
      }
    });
  }

  // Fija el frame elegido: actualiza la previsual grande, el tamaño y avisa al editor.
  function pickFrame(prop, index, rect) {
    curFrame = index;
    previewBox.innerHTML = '';
    previewBox.appendChild(cropFromRect(prop.image, rect, 88));
    const t = (window.propsCatalog().tileSize) || 16;
    const w = Math.max(1, Math.ceil(rect[2] / t)), h = Math.max(1, Math.ceil(rect[3] / t));
    previewSize.textContent = w + '×' + h + ' celdas';
    api('setProp', prop.id);
    api('setFrame', index);
  }

  function reset() { built = false; curProp = null; curFrame = 0; }

  // Permite que el panel derecho suelte el resaltado de un prop del panel izquierdo.
  window.clearPropsSelection = () => {
    document.querySelectorAll('#props-panel .pp-card.active').forEach((c) => c.classList.remove('active'));
  };

  window.buildPropsPanel = build;
  window.resetPropsPanel = reset;
})();
