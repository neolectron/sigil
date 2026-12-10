/** @jsxImportSource @solidjs/web */
import { render } from "@solidjs/web"
import { createSignal } from "solid-js"

const [count, setCount] = createSignal(0)

render(
  () => (
    <button onClick={() => setCount((n) => n + 1)}>clicked {count()}</button>
  ),
  document.getElementById("app")!,
)
