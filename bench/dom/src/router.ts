// The two-route apps of bench/vs, one chunk each, picked by `window.fw`
// (router.html sets it from `?fw=` before resetting the URL to `/`).
const apps: Record<string, () => Promise<unknown>> = {
  sigil: () => import("../../vs/router.sigil.ts"),
  effectui: () => import("../../vs/router.effectui.ts"),
  react: () => import("../../vs/router.react.ts"),
  solid: () => import("../../vs/router.solid.tsx"),
}
await apps[(window as unknown as { fw: string }).fw]!()
export {}
