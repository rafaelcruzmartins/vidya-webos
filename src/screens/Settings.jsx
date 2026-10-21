import { useApp } from "../app-context.js";
import { session } from "../lib/session.js";

export function Settings() {
  const app = useApp();
  const user = session.user;
  return (
    <div class="page">
      <header class="page-header">
        <h1>Configurações</h1>
      </header>
      <dl class="info">
        <dt>Servidor</dt>
        <dd data-testid="settings-server">{session.server}</dd>
        <dt>Usuário</dt>
        <dd>{user ? user.username : "—"}</dd>
        <dt>Versão do app</dt>
        <dd>{__APP_VERSION__}</dd>
      </dl>
      <div class="column">
        <button
          class="focusable btn"
          data-autofocus
          onClick={() => {
            session.clearLogin();
            app.reset("Setup");
          }}
        >
          Trocar servidor
        </button>
        <button
          class="focusable btn"
          onClick={() => {
            session.clearLogin();
            app.reset("Login", { message: "Você saiu. Entre novamente para continuar." });
          }}
        >
          Sair (apagar login desta TV)
        </button>
        <button class="focusable btn" onClick={() => app.pop()}>
          Voltar
        </button>
      </div>
    </div>
  );
}
