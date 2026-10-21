// Teclas do controle webOS (e equivalentes no teclado do PC).

export const KEY = {
  LEFT: "left",
  UP: "up",
  RIGHT: "right",
  DOWN: "down",
  OK: "ok",
  BACK: "back",
  PLAY: "play",
  PAUSE: "pause",
  PLAY_PAUSE: "playpause",
  STOP: "stop",
  FF: "ff",
  REW: "rew",
  RED: "red",
  GREEN: "green",
  YELLOW: "yellow",
  BLUE: "blue",
};

const BY_CODE = {
  37: KEY.LEFT,
  38: KEY.UP,
  39: KEY.RIGHT,
  40: KEY.DOWN,
  13: KEY.OK,
  461: KEY.BACK,
  415: KEY.PLAY,
  19: KEY.PAUSE,
  413: KEY.STOP,
  417: KEY.FF,
  412: KEY.REW,
  403: KEY.RED,
  404: KEY.GREEN,
  405: KEY.YELLOW,
  406: KEY.BLUE,
  27: KEY.BACK, // Escape (PC)
  179: KEY.PLAY_PAUSE, // MediaPlayPause (teclado multimídia)
};

const isTextInput = (el) =>
  !!el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && el.type !== "button" && el.type !== "checkbox"));

// Converte um KeyboardEvent na tecla lógica, ou null.
// Backspace e espaço só valem como Voltar/Play fora de campos de texto,
// senão ninguém consegue apagar ou digitar espaço.
export function keyFromEvent(e, target) {
  const code = e.keyCode || e.which;
  if (BY_CODE[code]) return BY_CODE[code];
  if (!isTextInput(target)) {
    if (code === 8) return KEY.BACK;
    if (code === 32) return KEY.PLAY_PAUSE;
  }
  return null;
}

export { isTextInput };
