import { useState } from "preact/hooks";
import { useApp } from "../app-context.js";
import { api } from "../lib/api.js";
import { session } from "../lib/session.js";
import { focusEl } from "../lib/spatial.js";

export function Login(props) {
  const app = useApp();
  const [username, setUsername] = useState((session.user && session.user.username) || "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const message = props.params && props.params.message;

  async function submit(e) {
    if (e) e.preventDefault();
    if (busy) return;
    // Senha vazia é válida desde o VIDYA 1.5.0.
    if (!username.trim()) {
      setError("Preencha o usuário.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.login(username.trim(), password);
      session.setLogin(res.token, res.user);
      app.reset("Home");
      return;
    } catch (err) {
      setError(err.status === 401 ? "Usuário ou senha inválidos." : err.message);
    }
    setBusy(false);
  }

  return (
    <div class="form-screen">
      <h1 class="brand">VIDYA</h1>
      <h2>Entrar</h2>
      <p class="hint">Servidor: {session.server}</p>
      {message ? <p class="form-info">{message}</p> : null}
      <form onSubmit={submit} class="form">
        <label for="username">Usuário</label>
        <input
          id="username"
          class="focusable input"
          data-autofocus
          type="text"
          autocomplete="username"
          autocapitalize="off"
          spellcheck={false}
          value={username}
          onInput={(e) => setUsername(e.currentTarget.value)}
          onKeyDown={(e) => {
            // Enter do teclado virtual no usuário: vai para a senha em vez de enviar
            if (e.keyCode === 13) {
              e.preventDefault();
              focusEl(document.getElementById("password"));
            }
          }}
        />
        <label for="password">Senha</label>
        <input
          id="password"
          class="focusable input"
          type="password"
          autocomplete="current-password"
          value={password}
          onInput={(e) => setPassword(e.currentTarget.value)}
        />
        {error ? (
          <p class="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <div class="row">
          <button type="submit" class="focusable btn btn-primary" disabled={busy}>
            {busy ? "Entrando…" : "Entrar"}
          </button>
          <button type="button" class="focusable btn" onClick={() => app.reset("Setup")}>
            Trocar servidor
          </button>
        </div>
      </form>
    </div>
  );
}
