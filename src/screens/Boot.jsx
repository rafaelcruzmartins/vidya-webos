import { useEffect, useState } from "preact/hooks";
import { useApp } from "../app-context.js";
import { api } from "../lib/api.js";
import { session } from "../lib/session.js";
import { Loading, ErrorBox } from "../components/Status.jsx";
import { focusFirst } from "../lib/spatial.js";

// Decide a primeira tela: configuração, login ou início (validando o token salvo).
export function Boot() {
  const app = useApp();
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(
    function () {
      if (!session.server) return app.reset("Setup");
      if (!session.token) return app.reset("Login");
      setError(null);
      api.user().then(
        function (user) {
          session.setLogin(session.token, user);
          app.reset("Home");
        },
        function (e) {
          if (e.status === 401) return; // o App já mandou para o login
          setError(e.message);
        },
      );
    },
    [attempt],
  );

  useEffect(
    function () {
      if (error) focusFirst();
    },
    [error],
  );

  if (!error) return <Loading text="Conectando ao servidor…" />;
  return (
    <ErrorBox title="Servidor indisponível" message={error + ". Verifique se o servidor VIDYA está ligado e na mesma rede."}>
      <button class="focusable btn" data-autofocus onClick={() => setAttempt(attempt + 1)}>
        Tentar de novo
      </button>
      <button class="focusable btn" onClick={() => app.reset("Setup")}>
        Trocar servidor
      </button>
    </ErrorBox>
  );
}
