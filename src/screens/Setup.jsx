import { useState } from "preact/hooks";
import { useApp } from "../app-context.js";
import { api } from "../lib/api.js";
import { session } from "../lib/session.js";
import { normalizeServerUrl } from "../lib/server-url.js";

export function Setup() {
  const app = useApp();
  const [value, setValue] = useState(session.server ? session.server.replace(/^http:\/\//, "") : "");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const normalized = normalizeServerUrl(value);

  async function connect(e) {
    if (e) e.preventDefault();
    if (busy) return;
    if (!normalized) {
      setError("Digite o endereço do servidor, por exemplo 192.168.1.50:31415");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const first = await api.isFirstStartUp(normalized);
      if (first !== true && first !== false) {
        setError("Este endereço respondeu, mas não parece ser um servidor VIDYA.");
      } else if (first === true) {
        setError("O servidor ainda não terminou a configuração inicial. Conclua pelo navegador do computador e tente de novo.");
      } else {
        if (session.server !== normalized) session.clearLogin();
        session.setServer(normalized);
        app.reset("Login");
        return;
      }
    } catch (err) {
      setError("Não foi possível conectar a " + normalized + ". Confira o IP, a porta e se a TV está na mesma rede.");
    }
    setBusy(false);
  }

  return (
    <div class="form-screen">
      <h1 class="brand">VIDYA</h1>
      <h2>Conectar ao servidor</h2>
      <form onSubmit={connect} class="form">
        <label for="server">Endereço do servidor (IP e porta)</label>
        <input
          id="server"
          class="focusable input"
          data-autofocus
          type="text"
          inputMode="url"
          autocomplete="off"
          spellcheck={false}
          placeholder="192.168.1.50:31415"
          value={value}
          onInput={(e) => setValue(e.currentTarget.value)}
        />
        <p class="hint">{normalized ? "Vai conectar em " + normalized : "Porta padrão: 31415"}</p>
        {error ? (
          <p class="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" class="focusable btn btn-primary" disabled={busy}>
          {busy ? "Conectando…" : "Conectar"}
        </button>
      </form>
    </div>
  );
}
