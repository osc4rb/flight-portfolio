/* prefetch: warms the browser cache for the 3D world once the visitor shows intent to enter it. */
(function () {
  let done = false;
  const CDN = 'https://cdn.jsdelivr.net/';
  const T = CDN + 'npm/three@0.187.0/';
  const KR = CDN + 'gh/KenneyNL/Starter-Kit-Racing@2f2e5f2646dda89cb21d4e8539bab60c6e955dc8/models/';
  const KP = CDN + 'gh/KenneyNL/Starter-Kit-3D-Platformer@3fa8a04b1c01ab23db43123d4ce814a34c3fc7f0/models/';
  const MODULES = [
    T + 'build/three.webgpu.js',
    T + 'build/three.core.js',
    T + 'build/three.tsl.js',
    CDN + 'npm/@dimforge/rapier3d-compat@0.19.3/rapier.mjs',
    CDN + 'npm/gsap@3.15.1/+esm',
    CDN + 'npm/camera-controls@3.1.2/+esm',
    'world/engine/Game.js',
    'world/engine/Rendering.js',
    'world/engine/View.js',
    'world/engine/Physics/Physics.js',
    'world/engine/Player.js',
    'world/game/Stage.js'
  ];
  const FILES = [
    'world/index.html',
    'world/world.css?v=c4',
    'world/explore.css',
    'world/portal.css?v=c4',
    'world/models/jet.glb',
    'world/models/truck.glb',
    'world/models/desk.glb',
    'world/models/starthangar.glb',
    'world/textures/grass.jpg',
    'world/textures/sand.jpg',
    'world/textures/rock.jpg',
    'world/textures/asphalt.jpg',
    KR + 'vehicle-truck-red.glb',
    KR + 'Textures/colormap.png',
    KP + 'character.glb',
    KP + 'Textures/colormap.png'
  ];
  const add = (rel, href, extra) => {
    const l = document.createElement('link');
    l.rel = rel; l.href = href;
    if (extra) Object.keys(extra).forEach(k => l.setAttribute(k, extra[k]));
    document.head.appendChild(l);
  };
  const ok = () => !(navigator.connection && navigator.connection.saveData);
  let warm = false;
  const stage1 = () => {
    if (warm || !ok()) return;
    warm = true;
    add('preconnect', CDN, { crossorigin: '' });
    MODULES.forEach(u => add('modulepreload', u));
  };
  const run = () => {
    if (done || !ok()) return;
    done = true;
    stage1();
    FILES.forEach(u => add('prefetch', u));
  };
  const watch = el => {
    el.addEventListener('pointerenter', run, { once: true });
    el.addEventListener('focus', run, { once: true });
    el.addEventListener('touchstart', run, { once: true, passive: true });
  };
  const links = () => document.querySelectorAll('.door-world, a[href*="world/index.html"]');
  const bind = () => links().forEach(watch);
  bind();
  // doors and cards are rendered by other scripts; bind late arrivals by delegation as well
  const near = e => e.target && e.target.closest && e.target.closest('.door-world, a[href*="world/index.html"]');
  document.addEventListener('pointerover', e => { if (near(e)) run(); }, { passive: true });
  document.addEventListener('focusin', e => { if (near(e)) run(); });
  document.addEventListener('touchstart', e => { if (near(e)) run(); }, { passive: true });
  const c = navigator.connection;
  if (!c || (!c.saveData && (!c.effectiveType || c.effectiveType === '4g'))) {
    const idle = () => setTimeout(stage1, 3000);
    if (document.readyState === 'complete') idle(); else window.addEventListener('load', idle, { once: true });
  }
})();
