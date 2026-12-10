import { vi } from "vitest"

const { appendFileSync } = process.getBuiltinModule("node:fs")

export interface Observed {
  readonly thrown: ReadonlyArray<string>
  readonly logged: ReadonlyArray<string>
}

/** Runs `fn` and collects what reached the developer: thrown errors and console warnings/errors. */
export const observe = async (fn: () => unknown): Promise<Observed> => {
  const thrown: Array<string> = []
  const logged: Array<string> = []
  const spies = (["log", "info", "warn", "error"] as const).map((level) =>
    vi.spyOn(console, level).mockImplementation((...args: Array<unknown>) => {
      logged.push(
        args.map((a) => (a instanceof Error ? a.message : String(a))).join(" "),
      )
    }),
  )
  const onError = (event: ErrorEvent) => thrown.push(String(event.message))
  window.addEventListener("error", onError)
  try {
    await fn()
  } catch (error) {
    thrown.push(error instanceof Error ? error.message : String(error))
  } finally {
    await new Promise((resolve) => setTimeout(resolve, 50))
    window.removeEventListener("error", onError)
    for (const spy of spies) spy.mockRestore()
  }
  return { thrown, logged }
}

/** Appends one probe result as a JSON line to $DX_RUNTIME_OUT (set by measure.ts). */
export const record = (
  stack: string,
  mistake: string,
  observed: Observed,
  extra: Record<string, unknown> = {},
): void => {
  const out = process.env["DX_RUNTIME_OUT"]
  if (out === undefined) return
  appendFileSync(
    out,
    JSON.stringify({ stack, mistake, ...observed, ...extra }) + "\n",
  )
}
