// Acumulador de tempo assistido, igual ao do player web do VIDYA
// (src/components/VideoPlayer/VideoPlayer.js): soma os deltas do
// timeupdate e, a cada INTERVAL segundos de reprodução real, pede um envio.
// Saltos (delta negativo ou maior que MAX_DELTA) zeram o acumulador sem contar.

export const INTERVAL = 5;
export const MAX_DELTA = 2;

export function createWatchAccumulator(opts) {
  const interval = (opts && opts.interval) || INTERVAL;
  const maxDelta = (opts && opts.maxDelta) || MAX_DELTA;
  let previous = null;
  let acc = 0;

  return {
    // Chame a cada timeupdate. Devolve quantos envios de `interval`
    // segundos fazer agora (0 quase sempre, 1 a cada `interval`).
    update(currentTime) {
      if (previous === null) {
        previous = currentTime;
        return 0;
      }
      const delta = currentTime - previous;
      previous = currentTime;
      if (delta < 0 || delta > maxDelta) {
        acc = 0;
        return 0;
      }
      acc += delta;
      if (acc >= interval) {
        acc -= interval;
        return 1;
      }
      return 0;
    },
    // Reposiciona sem contar (troca de aula, seek feito pelo app).
    reset(currentTime) {
      previous = currentTime === undefined ? null : currentTime;
      acc = 0;
    },
    // Segundos acumulados ainda não enviados (para o envio final ao sair).
    pending() {
      return acc;
    },
    drain() {
      const s = acc;
      acc = 0;
      return s;
    },
  };
}
