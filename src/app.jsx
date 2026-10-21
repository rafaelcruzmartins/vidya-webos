import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { AppContext, ScreenContext } from "./app-context.js";
import { keyFromEvent, KEY, isTextInput } from "./lib/keys.js";
import { moveFocus, focusFirst, focusInScope, focusEl } from "./lib/spatial.js";
import { onUnauthorized } from "./lib/api.js";
import { Boot } from "./screens/Boot.jsx";
import { Setup } from "./screens/Setup.jsx";
import { Login } from "./screens/Login.jsx";
import { Home } from "./screens/Home.jsx";
import { Search } from "./screens/Search.jsx";
import { Course } from "./screens/Course.jsx";
import { Player } from "./screens/Player.jsx";
import { Settings } from "./screens/Settings.jsx";
import { Dialog } from "./components/Dialog.jsx";

const SCREENS = { Boot, Setup, Login, Home, Search, Course, Player, Settings };

let nextId = 1;
const entry = (name, params) => ({ id: nextId++, name: name, params: params || {} });

export function App() {
  const [stack, setStack] = useState(() => [entry("Boot")]);
  const [toast, setToast] = useState(null);
  const [askExit, setAskExit] = useState(false);
  const stackRef = useRef(stack);
  stackRef.current = stack;
  const keyHandlers = useRef([]);
  const lastFocus = useRef({}); // id da entrada -> elemento focado ao sair dela
  const toastTimer = useRef(null);

  const app = useMemo(function () {
    function remember() {
      const s = stackRef.current;
      const top = s[s.length - 1];
      if (top && document.activeElement && document.activeElement !== document.body) {
        lastFocus.current[top.id] = document.activeElement;
      }
    }
    return {
      push(name, params) {
        remember();
        setStack((s) => s.concat([entry(name, params)]));
      },
      replace(name, params) {
        setStack((s) => s.slice(0, -1).concat([entry(name, params)]));
      },
      reset(name, params) {
        lastFocus.current = {};
        setStack([entry(name, params)]);
      },
      pop() {
        setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
      },
      // Volta até a tela `name` (a mais recente com esse nome).
      popTo(name) {
        setStack((s) => {
          for (let i = s.length - 1; i >= 0; i--) if (s[i].name === name) return s.slice(0, i + 1);
          return s;
        });
      },
      toast(message, ms) {
        clearTimeout(toastTimer.current);
        setToast(message);
        toastTimer.current = setTimeout(() => setToast(null), ms || 3500);
      },
      registerKeys(screenIndex, priority, fn) {
        const h = { screenIndex: screenIndex, priority: priority, fn: fn, order: nextId++ };
        keyHandlers.current.push(h);
        return function () {
          keyHandlers.current = keyHandlers.current.filter((x) => x !== h);
        };
      },
      exit() {
        const w = window;
        if (w.webOS && typeof w.webOS.platformBack === "function") w.webOS.platformBack();
        else if (w.PalmSystem && typeof w.PalmSystem.platformBack === "function") w.PalmSystem.platformBack();
        else window.close();
      },
    };
  }, []);

  // Token expirado/inválido em qualquer chamada: volta ao login.
  useEffect(
    function () {
      onUnauthorized(function () {
        app.reset("Login", { message: "Sua sessão expirou. Entre novamente." });
      });
    },
    [app],
  );

  // Ao mudar a tela do topo, devolve o foco para onde estava (ou o primeiro).
  const topId = stack[stack.length - 1].id;
  useEffect(
    function () {
      const saved = lastFocus.current[topId];
      if (saved && document.body.contains(saved) && focusEl(saved)) return;
      // telas que carregam dados focam por conta própria quando ficam prontas
      if (!focusInScope()) focusFirst();
    },
    [topId],
  );

  useEffect(
    function () {
      function onKeyDown(e) {
        const target = document.activeElement;
        const key = keyFromEvent(e, target);
        if (!key) return;
        const top = stackRef.current.length - 1;
        const handlers = keyHandlers.current
          .filter((h) => h.screenIndex === top)
          .sort((a, b) => b.priority - a.priority || b.order - a.order);
        for (let i = 0; i < handlers.length; i++) {
          if (handlers[i].fn(key, e) === true) {
            e.preventDefault();
            return;
          }
        }
        if (key === KEY.LEFT || key === KEY.RIGHT) {
          // dentro de um campo de texto, ←/→ movem o cursor até a borda
          if (isTextInput(target)) {
            const v = target.value || "";
            if (key === KEY.LEFT && target.selectionStart > 0) return;
            if (key === KEY.RIGHT && target.selectionEnd < v.length) return;
          }
          e.preventDefault();
          moveFocus(key);
        } else if (key === KEY.UP || key === KEY.DOWN) {
          e.preventDefault();
          moveFocus(key);
        } else if (key === KEY.OK) {
          // Em campo de texto o Enter segue o comportamento nativo (envia o
          // formulário / abre o teclado virtual).
          if (isTextInput(target)) return;
          e.preventDefault();
          if (target && target !== document.body && focusInScope()) target.click();
          else focusFirst();
        } else if (key === KEY.BACK) {
          e.preventDefault();
          if (stackRef.current.length > 1) app.pop();
          else setAskExit(true); // Voltar na tela raiz: confirmar saída
        }
      }
      // Magic Remote: o ponteiro sobre um item move o foco para ele.
      function onMouseOver(e) {
        const el = e.target && e.target.closest ? e.target.closest(".focusable") : null;
        if (el && el !== document.activeElement && !el.disabled) el.focus({ preventScroll: true });
      }
      document.addEventListener("keydown", onKeyDown);
      document.addEventListener("mouseover", onMouseOver);
      return function () {
        document.removeEventListener("keydown", onKeyDown);
        document.removeEventListener("mouseover", onMouseOver);
      };
    },
    [app],
  );

  return (
    <AppContext.Provider value={app}>
      <div class="app">
        {stack.map(function (s, i) {
          const Screen = SCREENS[s.name];
          const active = i === stack.length - 1;
          return (
            <ScreenContext.Provider key={s.id} value={{ index: i, active: active }}>
              <div
                class={"screen screen-" + s.name.toLowerCase() + (active ? " active" : "")}
                data-focus-scope="screen"
                data-screen={s.name}
              >
                <Screen params={s.params} active={active} />
                {askExit && active && stack.length === 1 ? (
                  <Dialog title="Sair do VIDYA?" onBack={() => setAskExit(false)} testid="exit-dialog">
                    <div class="row">
                      <button class="focusable btn" data-autofocus onClick={() => setAskExit(false)}>
                        Continuar aqui
                      </button>
                      <button
                        class="focusable btn btn-primary"
                        onClick={() => {
                          setAskExit(false);
                          app.exit();
                        }}
                      >
                        Sair
                      </button>
                    </div>
                  </Dialog>
                ) : null}
              </div>
            </ScreenContext.Provider>
          );
        })}
        {toast ? (
          <div class="toast" role="status">
            {toast}
          </div>
        ) : null}
      </div>
    </AppContext.Provider>
  );
}

