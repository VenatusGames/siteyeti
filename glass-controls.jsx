import { createElement } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { GlassLayer } from './vendor/liquid-glass/glass-layer';

const root = createRoot(document.createElement('div'));
const ids = new WeakMap();
let nextId = 0;
function mountControls() {
  const surfaces = document.querySelectorAll('.button, nav.glass, .replay, .circle.glass, .tile.glass');
  root.render(Array.from(surfaces, host => {
    host.dataset.glassHost = '';
    if (!ids.has(host)) ids.set(host, ++nextId);
    const blue = host.matches('.primary, .ice');
    return createPortal(createElement(GlassLayer, {
      material: blue ? 'tinted' : 'clear',
      tint: .15,
      blur: 2,
      swell: host.matches('button, a'),
      pull: host.matches('.button'),
    }), host, ids.get(host));
  }));
}
mountControls();
// The dialog's form or service summary is replaced synchronously by studio.js.
document.addEventListener('studio-panel-render', mountControls);
