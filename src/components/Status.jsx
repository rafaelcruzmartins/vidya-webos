// Carregando / erro com ações.
export function Loading(props) {
  return (
    <div class="status">
      <div class="spinner" />
      <p>{props.text || "Carregando…"}</p>
    </div>
  );
}

export function ErrorBox(props) {
  return (
    <div class="status status-error" data-testid="error-box">
      <p class="status-title">{props.title || "Algo deu errado"}</p>
      {props.message ? <p>{props.message}</p> : null}
      <div class="row">{props.children}</div>
    </div>
  );
}
