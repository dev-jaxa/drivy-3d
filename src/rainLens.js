// Ultra-Lightweight Camera-Lens Raindrop Overlay
// Pre-renders a single glossy drop sprite ONCE at startup (zero per-frame gradient allocations),
// renders at 30 Hz and sleeps at 0% CPU whenever rainOpacity <= 0.03!

export function createRainLensOverlay(canvas) {
  const ctx = canvas.getContext('2d', { alpha: true });
  let w = 0;
  let h = 0;

  // Pre-rendered glossy droplet sprite (allocated once!)
  const sprite = document.createElement('canvas');
  sprite.width = 32;
  sprite.height = 44;
  const sctx = sprite.getContext('2d');
  const g = sctx.createRadialGradient(12, 16, 2, 16, 22, 15);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
  g.addColorStop(0.5, 'rgba(175, 208, 245, 0.28)');
  g.addColorStop(1, 'rgba(130, 170, 220, 0)');
  sctx.fillStyle = g;
  sctx.beginPath();
  sctx.ellipse(16, 22, 12, 17, 0, 0, Math.PI * 2);
  sctx.fill();

  function resize() {
    w = Math.max(320, Math.floor(window.innerWidth * 0.4));
    h = Math.max(240, Math.floor(window.innerHeight * 0.4));
    canvas.width = w;
    canvas.height = h;
  }
  resize();
  window.addEventListener('resize', resize);

  const DROP_COUNT = 34;
  const drops = [];
  for (let i = 0; i < DROP_COUNT; i++) {
    drops.push({
      x: Math.random(),
      y: Math.random(),
      r: 2.0 + Math.random() * 4.2,
      vy: 0.04 + Math.random() * 0.16,
      vx: (Math.random() - 0.5) * 0.015,
      wobble: Math.random() * Math.PI * 2,
      streak: Math.random() > 0.5,
      alpha: 0.28 + Math.random() * 0.42,
    });
  }

  let active = false;
  let accumDt = 0;

  function update(dt, rainOpacity, time) {
    if (rainOpacity <= 0.03) {
      if (active) {
        ctx.clearRect(0, 0, w, h);
        canvas.style.opacity = '0';
        active = false;
      }
      return;
    }

    active = true;
    accumDt += dt;
    // Update at 30 Hz — silky smooth rain glass at half the compositor cost
    if (accumDt < 0.033) return;
    const step = accumDt;
    accumDt = 0;

    canvas.style.opacity = String(Math.min(1, rainOpacity * 0.9));
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(205, 228, 255, 0.16)';
    ctx.lineCap = 'round';

    for (let i = 0; i < DROP_COUNT; i++) {
      const d = drops[i];
      const slide = d.streak
        ? d.vy * (0.65 + 0.5 * Math.sin(time * 2.0 + d.wobble))
        : d.vy * 0.18;
      d.y += slide * step;
      d.x += (d.vx + Math.sin(time * 3.0 + d.wobble) * 0.004) * step;

      if (d.y > 1.05) {
        d.y = -0.05;
        d.x = Math.random();
      }
      if (d.x < -0.05) d.x = 1.05;
      if (d.x > 1.05) d.x = -0.05;

      const px = d.x * w;
      const py = d.y * h;
      const rad = d.r;

      if (d.streak) {
        ctx.lineWidth = rad * 0.55;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - d.vx * 18, py - rad * 6.5);
        ctx.stroke();
      }

      ctx.globalAlpha = d.alpha;
      ctx.drawImage(sprite, px - rad, py - rad * 1.35, rad * 2, rad * 2.7);
    }
    ctx.globalAlpha = 1;
  }

  return { update };
}
