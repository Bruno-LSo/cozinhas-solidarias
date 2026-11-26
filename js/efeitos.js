// Arte viva da tela de entrada: os municípios com cozinhas da chamada desenhados como uma rede de abastecimento.
// Cada ponto é um município (coordenada do IBGE); polos ligam os vizinhos e pulsos verdes percorrem as linhas.
// montarRede() devolve a função que desmonta tudo (rAF, observadores e eventos).
import { PONTOS } from "./pontos.js";

export function montarRede(canvas) {
  const ctx = canvas.getContext("2d");
  const reduzido = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let w = 0, h = 0, dpr = 1, nos = [], linhas = [], pulsos = [], raf = 0, visivel = true, t0 = performance.now();

  function projetar() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    w = r.width; h = r.height;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Brasil: longitude -74 a -34, latitude 5,5 a -34; mapa encaixado à esquerda no desktop e centralizado no celular
    const larguraMapa = w > 860 ? w * 0.58 : w;
    const esc = Math.min(larguraMapa / 42, h / 41.5) * 0.92;
    const ox = w > 860 ? w * 0.06 : (w - 40 * esc) / 2, oy = (h - 39.5 * esc) / 2;
    nos = PONTOS.map(([lat, lon, n], i) => ({ x: ox + (lon + 74) * esc, y: oy + (5.5 - lat) * esc, n, fase: (i * 0.618) % 1 }));
    linhas = [];
    const polos = nos.filter((p) => p.n >= 3);
    for (const p of nos) {
      let melhor = null, d = Infinity;
      for (const q of polos) { if (q === p) continue; const dd = (q.x - p.x) ** 2 + (q.y - p.y) ** 2; if (dd < d) { d = dd; melhor = q; } }
      if (melhor && Math.sqrt(d) < esc * 9) linhas.push([p, melhor]);
    }
    pulsos = linhas.filter((_, i) => i % 3 === 0).map((l, i) => ({ l, t: (i * 0.37) % 1, v: 0.12 + (i % 5) * 0.03 }));
  }

  function desenhar(agora) {
    const s = (agora - t0) / 1000;
    ctx.clearRect(0, 0, w, h);
    ctx.lineWidth = 1;
    for (const [a, b] of linhas) {
      ctx.strokeStyle = "rgba(120, 150, 255, 0.16)";
      ctx.beginPath(); ctx.moveTo(a.x, a.y);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - Math.hypot(b.x - a.x, b.y - a.y) * 0.18;
      ctx.quadraticCurveTo(mx, my, b.x, b.y); ctx.stroke();
    }
    for (const p of pulsos) {
      if (!reduzido) p.t = (p.t + p.v / 60) % 1;
      const [a, b] = p.l, t = p.t;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - Math.hypot(b.x - a.x, b.y - a.y) * 0.18;
      const x = (1 - t) ** 2 * a.x + 2 * (1 - t) * t * mx + t * t * b.x;
      const y = (1 - t) ** 2 * a.y + 2 * (1 - t) * t * my + t * t * b.y;
      const g = ctx.createRadialGradient(x, y, 0, x, y, 7);
      g.addColorStop(0, "rgba(68, 229, 0, 0.95)"); g.addColorStop(1, "rgba(68, 229, 0, 0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill();
    }
    for (const p of nos) {
      const r = 1.6 + Math.sqrt(p.n) * 1.5;
      const brilho = reduzido ? 0.5 : 0.35 + 0.35 * Math.sin(s * 1.6 + p.fase * 6.28);
      ctx.fillStyle = `rgba(68, 229, 0, ${0.10 * brilho})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = p.n >= 3 ? "#44e500" : "rgba(220, 230, 255, 0.85)";
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    }
    if (!reduzido && visivel) raf = requestAnimationFrame(desenhar);
  }

  const aoRedimensionar = () => { projetar(); if (reduzido) desenhar(performance.now()); };
  const io = new IntersectionObserver(([e]) => { visivel = e.isIntersecting && !document.hidden; cancelAnimationFrame(raf); if (visivel) raf = requestAnimationFrame(desenhar); });
  const aoMudarAba = () => { visivel = !document.hidden; cancelAnimationFrame(raf); if (visivel && !reduzido) raf = requestAnimationFrame(desenhar); };
  projetar();
  raf = requestAnimationFrame(desenhar);
  io.observe(canvas);
  window.addEventListener("resize", aoRedimensionar);
  document.addEventListener("visibilitychange", aoMudarAba);
  return () => { cancelAnimationFrame(raf); io.disconnect(); window.removeEventListener("resize", aoRedimensionar); document.removeEventListener("visibilitychange", aoMudarAba); };
}
