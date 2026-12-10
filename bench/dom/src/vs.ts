export {}

// The page for bench/vs: `?app=counter|todo&fw=sigil|effectui|solid|react` loads that
// self-mounting app; `?app=granularity&fw=…&variant=…[&defer]` mounts a granularity page.
const params = new URLSearchParams(location.search)
const app = params.get("app") ?? "counter"
const fw = params.get("fw") ?? "sigil"
const container = document.getElementById("app")!

const apps: Record<string, () => Promise<unknown>> = {
  "counter-sigil": () => import("../../vs/counter.sigil.ts"),
  "counter-effectui": () => import("../../vs/counter.effectui.ts"),
  "todo-sigil": () => import("../../vs/todo.sigil.ts"),
  "todo-effectui": () => import("../../vs/todo.effectui.ts"),
  "counter-solid": () => import("../../vs/counter.solid.tsx"),
  "todo-solid": () => import("../../vs/todo.solid.tsx"),
  "counter-react": () => import("../../vs/counter.react.ts"),
  "todo-react": () => import("../../vs/todo.react.ts"),
}
const pages: Record<
  string,
  () => Promise<{
    readonly runs: Record<string, number>
    readonly mount: (container: HTMLElement, variant: string) => unknown
  }>
> = {
  sigil: () => import("../../vs/granularity.sigil.ts"),
  effectui: () => import("../../vs/granularity.effectui.ts"),
  solid: () => import("../../vs/granularity.solid.tsx"),
  react: () => import("../../vs/granularity.react.ts"),
}

if (app === "granularity") {
  const page = await pages[fw]!()
  const mount = () => page.mount(container, params.get("variant") ?? "nested")
  // `&defer` leaves mounting to the driver, which measures the heap around it.
  if (!params.has("defer")) await mount()
  ;(window as unknown as { vs: unknown }).vs = { runs: page.runs, mount }
} else {
  await apps[`${app}-${fw}`]!()
  ;(window as unknown as { vs: unknown }).vs = { runs: {} }
}
