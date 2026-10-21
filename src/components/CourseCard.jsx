import { useState } from "preact/hooks";
import { urls } from "../lib/api.js";

// Cartão de curso: capa (de /assets, pública) ou, sem capa, o nome em destaque.
export function CourseCard(props) {
  const [broken, setBroken] = useState(false);
  const src = !broken && urls.asset(props.photo);
  return (
    <button
      class={"focusable card" + (props.wide ? " card-wide" : "")}
      onClick={props.onSelect}
      data-testid={props.testid}
      data-autofocus={props.autofocus ? "" : undefined}
      data-scroll="center"
    >
      <div class="card-image">
        {src ? (
          <img src={src} alt="" onError={() => setBroken(true)} />
        ) : (
          <div class="card-placeholder">
            <span>{props.title}</span>
          </div>
        )}
        {props.progress > 0 ? (
          <div class="card-progress">
            <div style={{ width: Math.round(props.progress * 100) + "%" }} />
          </div>
        ) : null}
      </div>
      <div class="card-title">{props.title}</div>
      {props.subtitle ? <div class="card-subtitle">{props.subtitle}</div> : null}
    </button>
  );
}
