import { useLayoutEffect, useRef } from "preact/hooks";
import { useKeys } from "../app-context.js";
import { KEY } from "../lib/keys.js";
import { focusFirst, focusEl } from "../lib/spatial.js";

// Diálogo modal: prende o foco nos botões dele; Voltar chama onBack.
export function Dialog(props) {
  const ref = useRef(null);
  useLayoutEffect(function () {
    const previous = document.activeElement;
    focusFirst(ref.current);
    return function () {
      if (previous && document.body.contains(previous)) focusEl(previous);
    };
  }, []);
  useKeys(function (key) {
    if (key === KEY.BACK) {
      if (props.onBack) props.onBack();
      return true;
    }
    return false;
  }, 10);
  return (
    <div class={"dialog-backdrop " + (props.class || "")} data-focus-scope="modal" ref={ref} data-testid={props.testid}>
      <div class="dialog" role="dialog" aria-label={props.title}>
        {props.title ? <h2>{props.title}</h2> : null}
        {props.message ? <p class="dialog-message">{props.message}</p> : null}
        <div class="dialog-body">{props.children}</div>
      </div>
    </div>
  );
}
