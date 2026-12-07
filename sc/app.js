// Base map plus overlays. Every overlay comes from config/layers.json; nothing layer-specific lives here.
// Pattern from the MapLibre examples: "Display a map", "Add a GeoJSON polygon", "Show and hide layers".
// Entry keys: id, title, file, type, paint, visible; optional toggle:false (no checkbox), popup:{property:label},
// source + source_layer (instead of file: draw from that vector source of the base map style, e.g. "openmaptiles"; an
// entry whose source the style lacks is skipped with a console warning), also (a list of entry ids: the entry's checkbox
// switches those layers too),
// filter (a MapLibre filter expression), layout (MapLibre layout properties), minzoom,
// popup_values ({property: {value: words}}: a popup says the words for that value, e.g. {"cd": {"0": "At-large seat"}}),
// popup_after ({property: words}: words added after that property's line in the popup),
// directions (true: the popup ends with a Directions link to the dot's own point; none when links.json "directions" is empty),
// card (a name: a tap on the layer fires 'layer-card' instead of a popup),
// no_key (true: background shading that needs no key row, such as the fade outside the state),
// legend (a list of items drawn under the entry's checkbox: {color, label, ring?, hollow?, radius?, stroke?} (radius and
// stroke as the layer's circle-radius and circle-stroke-width draw it), {color, area: true, label} (a shaded area),
// {line, width?, dash?, cap?, casing?, label} (dash: the layer's line-dasharray, [dash, gap] in line widths; cap: its
// line-cap; casing: {color, width}, the edge line under it, drawn as a box-shadow of width px),
// {size_note}, or {ramp: [colors], ticks: [labels between them], note?}; any item may name other entries it stands
// for in layers: [ids]),
// variants (a list of {label, paint, legend?}: radio buttons under the checkbox that swap the paint and legend),
// map_key (true: the legend is also shown on the map itself while the layer is visible; key_title names it there).
// Events on document: 'map-ready' {layers}; 'layer-card' {card, properties, lngLat};
// 'map-tap' {lngLat, point} (cancelable: a listener that calls preventDefault() stops the popup); it fires only when no
// card or popup dot or label is under the tap or, on a phone, within a fingertip of it (window.scHitAt).
function fail() { document.getElementById('error').hidden = false; }

function legendFor(items) {
  const box = document.createElement('div');
  box.className = 'legend';
  // a key row that cannot be drawn is left out; it must never stop the map's layers from being added
  items.forEach(item => { try { legendRow(box, item); } catch (e) { console.warn('key row skipped', e); } });
  return box;
}

function legendRow(box, item) {
    const row = document.createElement('div');
    if (item.size_note) {
      row.className = 'legend-note';
      row.textContent = item.size_note;
    } else if (item.ramp) {
      row.className = 'legend-ramp';
      const bar = document.createElement('div');
      bar.className = 'ramp-bar';
      item.ramp.forEach(c => {
        const s = document.createElement('span');
        s.style.background = c;
        bar.appendChild(s);
      });
      const ticks = document.createElement('div');
      ticks.className = 'ramp-ticks';
      (item.ticks || []).forEach((t, i) => {
        const s = document.createElement('span');
        s.textContent = t;
        s.style.left = ((i + 1) / item.ramp.length * 100) + '%';
        ticks.appendChild(s);
      });
      row.append(bar, ticks);
      if (item.note) {
        const n = document.createElement('div');
        n.className = 'legend-note';
        n.textContent = item.note;
        if (item.note_link) {
          // opens the side menu at "Sources and method", where the drive times are explained
          const a = document.createElement('button');
          a.type = 'button';
          a.className = 'legend-link';
          a.textContent = item.note_link;
          a.addEventListener('click', () => {
            const box = document.getElementById('sources-box');
            if (window.HMpage && window.HMpage.setMenu) window.HMpage.setMenu(true);
            if (box) { box.open = true; box.scrollIntoView({ block: 'start' }); box.querySelector('summary').focus(); }
          });
          n.append(' ', a);
        }
        row.appendChild(n);
      }
    } else {
      // a dot or a line: its mark in a fixed column, centered on the first line of its label, the label beside it
      row.className = 'key-row';
      const icon = document.createElement('span');
      icon.className = 'key-icon';
      const sw = document.createElement('span');
      if (item.line) {
        sw.className = 'line-swatch';
        sw.style.borderTopWidth = (item.width || 2) + 'px';
        sw.style.borderTopColor = item.line;
        // a white edge under the line, as the map draws it: the layer's casing line shows (width px) each side of the core
        if (item.casing && item.casing.color && item.casing.width > 0) {
          sw.style.boxShadow = '0 0 0 ' + item.casing.width + 'px ' + item.casing.color;
        }
        if (item.dash) {
          // drawn as MapLibre draws line-dasharray: dash and gap in multiples of the line's width; a round cap (the
          // layer's line-cap, given as cap) adds half a width to each end of a dash, taking it from the gap
          // a dash that is not a [dash, gap] pair (an older config) falls back to the route layer's pattern
          // so does a pair whose dash or gap is not a positive number, which would draw nothing or never end
          const ok = Array.isArray(item.dash) && item.dash.length === 2 && item.dash.every(n => Number.isFinite(n) && n > 0);
          const [on, off] = ok ? item.dash : [2, 1.5];
          const w = Number.isFinite(item.width) && item.width > 0 ? item.width : 2, cap = item.cap === 'round' ? w : 0;
          const d = on * w + cap, period = (on + off) * w;
          // one span per dash, so a round cap rounds both ends of every dash, as the map draws it
          sw.style.borderTop = 'none';
          sw.style.height = w + 'px';
          sw.style.display = 'flex';
          sw.style.overflow = 'hidden';
          for (let x = 0; x < 16; x += period) {
            const dash = document.createElement('span');
            dash.className = 'line-dash';
            dash.style.cssText = 'flex:none;width:' + d + 'px;height:' + w + 'px;margin-right:' + (period - d) +
              'px;background:' + item.line + (cap ? ';border-radius:' + w / 2 + 'px' : '');
            sw.appendChild(dash);
          }
        }
      } else if (item.area) {
        // a shaded area: a small square of its color, not a dot
        sw.className = 'area-swatch';
        sw.style.background = item.color;
      } else {
        // drawn as MapLibre draws the dot: the stroke sits outside the radius, so the dot is 2 x (radius + stroke) across
        sw.className = 'swatch';
        const r = item.radius != null ? item.radius : 4.5, w = item.stroke != null ? item.stroke : 2;
        sw.style.width = sw.style.height = (2 * (r + w)) + 'px';
        sw.style.borderWidth = w + 'px';
        sw.style.background = item.hollow ? 'transparent' : item.color;
        sw.style.borderColor = item.hollow ? item.color : (item.ring || item.color);
        // a white ring would vanish on the key's white: a hairline keeps the dot's whole size readable
        if (/^#f{3}(f{3})?$/i.test(item.ring || '')) sw.classList.add('light-ring');
        sw.dataset.radius = r;
        sw.dataset.stroke = w;
      }
      icon.appendChild(sw);
      const label = document.createElement('span');
      label.className = 'key-label';
      label.textContent = item.label;
      row.append(icon, label);
    }
    // a key line can stand for other entries drawn on the map (their ids in "layers")
    if (item.layers) row.dataset.for = item.layers.join(' ');
    box.appendChild(row);
}

Promise.all([
  // no-cache: the browser checks with the server each load, so a saved old config never meets a newer app.js
  fetch('config/map.json', { cache: 'no-cache' }).then(r => r.json()),
  fetch('config/layers.json', { cache: 'no-cache' }).then(r => r.json())
]).then(([cfg, layers]) => {
  const map = new maplibregl.Map({
    container: 'map',
    style: cfg.style_url,
    center: cfg.center,
    zoom: cfg.zoom,
    minZoom: cfg.min_zoom,
    maxZoom: cfg.max_zoom,
    maxBounds: cfg.max_bounds,
    // the base map's own credits come from its style; this adds the road and routing credit (config/map.json)
    attributionControl: cfg.attribution ? { customAttribution: cfg.attribution } : true,
    // only the test probe sets window.HM_TEST (before the page loads); 300 is MapLibre's own default, so visitors see no change
    fadeDuration: window.HM_TEST && window.HM_TEST.fadeDuration != null ? window.HM_TEST.fadeDuration : 300
  });
  map.addControl(new maplibregl.NavigationControl(), 'top-right');
  map.on('error', () => { if (!map.isStyleLoaded()) fail(); });

  const toggles = document.getElementById('toggles');
  const mapKey = document.getElementById('map-key');
  const keyBody = document.getElementById('key-body');
  const keyBtn = document.getElementById('key-btn');
  // The key is one box on the map. On a phone it starts as a small button (the map keeps the screen) and opens on a
  // tap; a tap on the map closes it again. On a wide screen it starts open.
  const setKey = (open) => {
    mapKey.dataset.open = String(open);
    keyBtn.setAttribute('aria-expanded', String(open));
    document.getElementById('key-btn-text').textContent = open ? 'Hide key' : 'Map key';
  };
  keyBtn.addEventListener('click', () => setKey(mapKey.dataset.open !== 'true'));
  // the same 768 px line as map.css: crossing it (a turned tablet, a narrowed window) resets the key to that side's start
  const wide = window.matchMedia('(min-width: 768px)');
  setKey(wide.matches);
  wide.addEventListener('change', (e) => setKey(e.matches));
  window.scSetKey = setKey;

  map.on('load', () => {
    layers.forEach(l => {
      // one source per file, shared by every entry that reads it
      // the built site stamps v (the file's content hash), so a saved older copy of the data is never drawn
      // an entry with "source" draws from that source of the loaded base map style (and its "source_layer"), no file
      if (l.source) {
        if (!map.getSource(l.source)) { console.warn('layer skipped: the base map has no source ' + l.source, l.id); return; }
      } else if (!map.getSource(l.file)) map.addSource(l.file, { type: 'geojson', data: l.v ? l.file + '?v=' + l.v : l.file });
      const spec = {
        id: l.id, type: l.type, source: l.source || l.file, paint: l.paint,
        layout: Object.assign({}, l.layout || {}, { visibility: l.visible ? 'visible' : 'none' })
      };
      if (l.source && l.source_layer) spec['source-layer'] = l.source_layer;
      if (l.filter) spec.filter = l.filter;
      if (l.minzoom != null) spec.minzoom = l.minzoom;
      map.addLayer(spec);
      if (l.toggle === false) return;

      // the on-map key, shown while the layer is visible
      let keyBox = null;
      if (l.map_key && mapKey && l.legend) {
        keyBox = document.createElement('div');
        keyBox.className = 'key-section';
        keyBox.dataset.layer = l.id;
        const h = document.createElement('div');
        h.className = 'key-title';
        h.textContent = l.key_title || l.title;
        keyBox.append(h, legendFor(l.legend));
        keyBox.hidden = !l.visible;
        keyBody.appendChild(keyBox);
        mapKey.hidden = false;
        // the closed key button shows a sliver of the first color ramp, so it reads as "the colors" at a glance
        const ramp = l.legend.find(i => i && Array.isArray(i.ramp));
        const chip = mapKey.querySelector('.key-chip-ramp');
        if (ramp && !chip.style.background) chip.style.background = 'linear-gradient(90deg, ' + ramp.ramp.join(', ') + ')';
      }
      const label = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = !!l.visible;
      box.addEventListener('change', () => {
        map.setLayoutProperty(l.id, 'visibility', box.checked ? 'visible' : 'none');
        // "also": other entries this one box switches (an edge line, the labels); one that was skipped is left alone
        (l.also || []).forEach(id => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', box.checked ? 'visible' : 'none'); });
        if (keyBox) keyBox.hidden = !box.checked;
      });
      label.append(box, ' ' + l.title);
      toggles.appendChild(label);
      // one key only: a layer keyed on the map has no second copy of its legend in the layers list
      let legendBox = l.legend && !keyBox ? legendFor(l.legend) : null;

      // variants: one radio per paint; the legend follows the pick
      if (l.variants) {
        const group = document.createElement('div');
        group.className = 'variants';
        group.setAttribute('role', 'radiogroup');
        group.setAttribute('aria-label', l.title);
        l.variants.forEach((v, i) => {
          const r = document.createElement('label');
          r.className = 'variant';
          const input = document.createElement('input');
          input.type = 'radio';
          input.name = 'variant-' + l.id;
          input.value = String(i);
          input.checked = i === 0;
          input.addEventListener('change', () => {
            Object.entries(v.paint || l.paint).forEach(([k, val]) => map.setPaintProperty(l.id, k, val));
            const items = v.legend || l.legend;
            if (items && legendBox) { const n = legendFor(items); legendBox.replaceWith(n); legendBox = n; }
            if (items && keyBox) {
              keyBox.querySelector('.legend').replaceWith(legendFor(items));
              keyBox.querySelector('.key-title').textContent = v.key_title || l.key_title || l.title;
            }
            map.fire('variant', { layer: l.id, index: i });
          });
          r.append(input, ' ' + v.label);
          group.appendChild(r);
        });
        toggles.appendChild(group);
      }
      if (legendBox) toggles.appendChild(legendBox);
    });

    // A fingertip is wider than a dot: on a phone (or a screen whose main pointer is a finger) a tap within 22 px of a
    // dot's center counts as a tap on that dot (a 44 px circle, WCAG 2.5.5's size); a mouse keeps the exact pixel.
    // window.scTapReach overrides it.
    const tapReach = () => window.scTapReach != null ? window.scTapReach
      : (innerWidth < 768 || matchMedia('(pointer: coarse)').matches ? 22 : 0);
    // the feature a tap at point means among the layers ids: the one drawn under the exact pixel, else the dot whose
    // center is nearest within reach; null when none
    const hitAt = (point, ids) => {
      if (!ids.length) return null;
      const exact = map.queryRenderedFeatures(point, { layers: ids })[0];
      if (exact) return exact;
      const r = tapReach(), x = point.x, y = point.y;
      const circles = ids.filter(id => map.getLayer(id) && map.getLayer(id).type === 'circle');
      if (!(r > 0) || !circles.length) return null;
      const near = map.queryRenderedFeatures([[x - r, y - r], [x + r, y + r]], { layers: circles })
        .filter(f => f.geometry && f.geometry.type === 'Point');
      const i = window.HM.pickNearest(near.map((f, i) => {
        const p = map.project(f.geometry.coordinates);
        return { x: p.x, y: p.y, i };
      }), x, y, r);
      return i == null ? null : near[i];
    };
    window.scHitAt = hitAt;

    // A tap on a dot or label of a layer with a "card" key goes to whoever draws that card; a dot of a layer with a
    // "popup" key opens its own popup; otherwise map-tap, then one generic popup from the area layers under the tap.
    const cardLayers = layers.filter(l => l.card);
    const popupLayers = layers.filter(l => l.popup);
    const tappable = layers.filter(l => (l.card || l.popup) && (l.type === 'circle' || l.type === 'symbol'));
    map.on('click', e => {
      const shown = tappable.filter(l => map.getLayoutProperty(l.id, 'visibility') !== 'none').map(l => l.id);
      const hit = hitAt(e.point, shown);
      // on a phone, while the key is open: a tap on a dot closes the key and opens the dot's card; a tap on open map
      // only closes the key (as a map app closes an open panel first), with no lookup
      if (innerWidth < 768 && mapKey.dataset.open === 'true') {
        setKey(false);
        if (!hit) return;
      }
      if (hit) {
        const l = layers.find(c => c.id === hit.layer.id);
        if (l.card) {
          document.dispatchEvent(new CustomEvent('layer-card',
            { detail: { card: l.card, properties: hit.properties, lngLat: e.lngLat } }));
          return;
        }
        const box = document.createElement('div');
        const at = hit.geometry && hit.geometry.type === 'Point' ? hit.geometry.coordinates : e.lngLat;
        const url = l.directions && hit.geometry && hit.geometry.type === 'Point'
          ? HM.directionsLink({ lon: at[0], lat: at[1] }, (window.HMpage && window.HMpage.links) || {}) : '';
        const linkTo = (text) => {
          const a = document.createElement('a');
          a.className = 'action';
          a.textContent = text;
          a.href = url;
          a.target = '_blank';
          a.rel = 'noopener';
          return a;
        };
        let linked = false;
        Object.keys(l.popup).forEach((key) => {
          const d = document.createElement('div');
          const line = HM.popupLine(l, key, hit.properties);
          const value = key === 'address' && hit.properties ? String(hit.properties.address || '') : '';
          const i = url && value ? line.indexOf(value) : -1;
          if (i >= 0) {
            // the address itself links to directions to the dot's own point
            d.append(line.slice(0, i), linkTo(value), line.slice(i + value.length));
            linked = true;
          } else {
            d.textContent = line;
          }
          box.appendChild(d);
        });
        if (url && !linked) box.appendChild(linkTo('Directions'));
        new maplibregl.Popup().setLngLat(at).setHTML(box.innerHTML).addTo(map);
        return;
      }
      const tap = new CustomEvent('map-tap', { cancelable: true, detail: { lngLat: e.lngLat, point: e.point } });
      if (!document.dispatchEvent(tap)) return;
      const box = document.createElement('div');
      popupLayers.filter(l => !tappable.includes(l)).forEach(l => {
        const f = map.queryRenderedFeatures(e.point, { layers: [l.id] })[0];
        if (!f) return;
        Object.keys(l.popup).forEach((key) => {
          const d = document.createElement('div');
          d.textContent = HM.popupLine(l, key, f.properties);
          box.appendChild(d);
        });
      });
      if (box.children.length) new maplibregl.Popup().setLngLat(e.lngLat).setHTML(box.innerHTML).addTo(map);
    });

    window.scMap = map;
    document.dispatchEvent(new CustomEvent('map-ready', { detail: { layers } }));
  });
}).catch(fail);
