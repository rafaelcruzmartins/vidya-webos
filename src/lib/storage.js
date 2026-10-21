// localStorage pode lançar exceção (modo privado, cota); nada aqui pode
// derrubar o app.
export function load(key) {
  try {
    return window.localStorage.getItem(key);
  } catch (e) {
    return null;
  }
}

export function save(key, value) {
  try {
    if (value === null || value === undefined) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch (e) {
    /* ignora */
  }
}
