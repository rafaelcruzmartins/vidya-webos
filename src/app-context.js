import { createContext } from "preact";
import { useContext, useLayoutEffect, useRef } from "preact/hooks";

export const AppContext = createContext(null);
export const ScreenContext = createContext({ index: 0, active: true });

export function useApp() {
  return useContext(AppContext);
}

export function useScreen() {
  return useContext(ScreenContext);
}

// Registra um tratador de teclas para a tela atual. O tratador recebe a
// tecla lógica (lib/keys.js) e o evento; devolver true consome a tecla.
// Prioridade maior roda antes (diálogos usam 10).
export function useKeys(handler, priority) {
  const app = useApp();
  const screen = useScreen();
  const ref = useRef(handler);
  ref.current = handler;
  // useLayoutEffect: registra já no commit, sem esperar o próximo quadro,
  // para não perder uma tecla apertada logo depois de abrir um diálogo.
  useLayoutEffect(
    function () {
      return app.registerKeys(screen.index, priority || 0, function (key, e) {
        return ref.current(key, e);
      });
    },
    [app, screen.index, priority],
  );
}
