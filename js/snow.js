export function initSnow(count = 18) {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return;
  }
  const layer = document.createElement('div');
  layer.className = 'snow-layer';
  layer.setAttribute('aria-hidden', 'true');

  const glyphs = ['❄', '❅', '✦', '•'];
  for (let i = 0; i < count; i += 1) {
    const flake = document.createElement('span');
    flake.className = 'snowflake';
    flake.textContent = glyphs[i % glyphs.length];
    flake.style.left = `${(i * 5.7 + Math.random() * 4) % 100}vw`;
    flake.style.fontSize = `${10 + (i % 4) * 4}px`;
    flake.style.animationDuration = `${8 + (i % 7) * 2.2}s`;
    flake.style.animationDelay = `${-(i * 1.3)}s`;
    layer.appendChild(flake);
  }
  document.body.prepend(layer);
}
