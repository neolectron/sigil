import type { Bench } from "./data.ts"
import { react } from "./react.ts"
import { sigil } from "./sigil.ts"
import { vanilla } from "./vanilla.ts"

const implementations: Record<string, (tbody: HTMLElement) => Bench> = {
  vanilla,
  sigil,
  react,
}
const name = new URLSearchParams(location.search).get("impl") ?? "sigil"
;(window as unknown as { bench: Bench }).bench = implementations[name]!(
  document.getElementById("tbody")!,
)
