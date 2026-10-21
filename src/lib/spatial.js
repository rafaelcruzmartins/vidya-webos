// Navegação espacial própria: a seta escolhe, entre os elementos .focusable
// visíveis do escopo ativo, o mais próximo naquela direção.
//
// Escopo ativo = o último [data-focus-scope="modal"] visível; se não houver,
// a tela ativa ([data-focus-scope="screen"].active).

const SELECTOR = ".focusable:not([disabled])";

function visible(el) {
  return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
}

export function activeScope() {
  const modals = document.querySelectorAll('[data-focus-scope="modal"]');
  for (let i = modals.length - 1; i >= 0; i--) if (visible(modals[i])) return modals[i];
  return document.querySelector('[data-focus-scope="screen"].active') || document.body;
}

export function focusables(scope) {
  const list = (scope || activeScope()).querySelectorAll(SELECTOR);
  const out = [];
  for (let i = 0; i < list.length; i++) if (visible(list[i])) out.push(list[i]);
  return out;
}

export function focusEl(el) {
  if (!el) return false;
  el.focus({ preventScroll: true });
  const block = el.getAttribute("data-scroll") || "nearest";
  el.scrollIntoView({ block: block, inline: "nearest" });
  return document.activeElement === el;
}

// Foca o elemento marcado com data-autofocus, ou o primeiro do escopo.
export function focusFirst(scope) {
  const s = scope || activeScope();
  const list = focusables(s);
  for (let i = 0; i < list.length; i++) {
    if (list[i].hasAttribute("data-autofocus")) return focusEl(list[i]);
  }
  return focusEl(list[0]);
}

// O foco atual está dentro do escopo ativo?
export function focusInScope() {
  const a = document.activeElement;
  if (!a || a === document.body) return false;
  return activeScope().contains(a) && a.matches(SELECTOR) && visible(a);
}

function overlap(a1, a2, b1, b2) {
  // distância entre os intervalos [a1,a2] e [b1,b2]; 0 se se sobrepõem
  if (a2 < b1) return b1 - a2;
  if (b2 < a1) return a1 - b2;
  return 0;
}

export function moveFocus(dir) {
  const scope = activeScope();
  const current = document.activeElement;
  if (!focusInScope()) return focusFirst(scope);
  const r = current.getBoundingClientRect();
  const list = focusables(scope);
  let best = null;
  let bestScore = Infinity;
  const EPS = 2;
  for (let i = 0; i < list.length; i++) {
    const el = list[i];
    if (el === current) continue;
    const c = el.getBoundingClientRect();
    let primary;
    let secondary;
    if (dir === "right") {
      if (c.left < r.right - EPS && !(c.left > r.left + EPS && c.right > r.right)) continue;
      primary = Math.max(0, c.left - r.right);
      secondary = overlap(r.top, r.bottom, c.top, c.bottom);
    } else if (dir === "left") {
      if (c.right > r.left + EPS && !(c.right < r.right - EPS && c.left < r.left)) continue;
      primary = Math.max(0, r.left - c.right);
      secondary = overlap(r.top, r.bottom, c.top, c.bottom);
    } else if (dir === "down") {
      if (c.top < r.bottom - EPS && !(c.top > r.top + EPS && c.bottom > r.bottom)) continue;
      primary = Math.max(0, c.top - r.bottom);
      secondary = overlap(r.left, r.right, c.left, c.right);
    } else {
      if (c.bottom > r.top + EPS && !(c.bottom < r.bottom - EPS && c.top < r.top)) continue;
      primary = Math.max(0, r.top - c.bottom);
      secondary = overlap(r.left, r.right, c.left, c.right);
    }
    // Alinhamento pesa mais que distância: numa grade, ↓ vai para o cartão
    // de baixo, não para o vizinho diagonal mais próximo.
    let score = primary + secondary * 3;
    if (secondary === 0) score -= 100000;
    // desempate: mais à esquerda / mais acima
    score += (dir === "up" || dir === "down" ? Math.abs(c.left - r.left) : Math.abs(c.top - r.top)) * 0.001;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  if (best) return focusEl(best);
  return false;
}
