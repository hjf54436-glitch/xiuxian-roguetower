(function () {
  const G = window.Xianxia;
  const engine = new G.GameEngine();
  const renderer = new G.TextRenderer(engine);

  let last = performance.now();
  function loop(now) {
    const dt = (now - last) / 1000;
    last = now;
    engine.tick(dt);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // Expose handle for quick inspection in DevTools
  window.__GAME__ = engine;
  window.__RENDERER__ = renderer;
})();
