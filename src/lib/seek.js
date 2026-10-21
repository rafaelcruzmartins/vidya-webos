// Segurar ←/→ acelera o seek: 10 s nas primeiras repetições, depois 20, 30 e 60 s.
export function seekStep(repeat) {
  if (repeat < 5) return 10;
  if (repeat < 10) return 20;
  if (repeat < 15) return 30;
  return 60;
}

// Novo alvo de seek, preso entre 0 e o fim (meio segundo antes, para não
// disparar "ended" sem querer).
export function clampSeek(base, delta, duration) {
  return Math.max(0, Math.min(Math.max(0, duration - 0.5), base + delta));
}
