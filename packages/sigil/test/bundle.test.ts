import { gzipSync } from "node:zlib"
import { sigil } from "@sigil/vite"
import { build, type Rolldown } from "vite"
import { it } from "@effect/vitest"
import { Effect } from "effect"
import { expect } from "vitest"

/** A signals-only app (signals, `h`, `renderUnsafe`) must not bundle Effect. */
it.live(
  "a signals-only counter ships without Effect",
  () =>
    Effect.gen(function* () {
      const entry = new URL(
        "../../../bench/vs/counter.sigil.ts",
        import.meta.url,
      )
      const result = (yield* Effect.promise(() =>
        build({
          configFile: false,
          logLevel: "silent",
          plugins: [sigil()],
          build: {
            write: false,
            minify: true,
            rolldownOptions: { input: entry.pathname },
          },
        }),
      )) as Rolldown.RolldownOutput
      const code = result.output
        .map((chunk) => ("code" in chunk ? chunk.code : ""))
        .join("")
      expect(code).not.toContain("~effect/Effect")
      expect(gzipSync(code).length).toBeLessThan(4096)
    }),
  30_000,
)
