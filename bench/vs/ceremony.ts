/**
 * Code size of the same apps written idiomatically in sigil and effect/ui
 * (bench/vs/counter.*.ts, todo.*.ts, granularity.*.ts), all formatted by the
 * repo's prettier. Lines are non-blank lines outside comments; tokens are
 * identifiers, literals, operators and punctuation, comments excluded.
 *
 * Usage: node bench/vs/ceremony.ts
 */
const { readFileSync } = process.getBuiltinModule("node:fs")

const pairs = [
  ["counter", "counter"],
  ["list + form", "todo"],
] as const

const measure = (file: string) => {
  const source = readFileSync(new URL(file, import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1")
  const lines = source.split("\n").filter((line) => line.trim() !== "").length
  const tokens =
    source.match(
      /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|[A-Za-z_$][\w$]*|\d[\d_.]*|=>|\.\.\.|[!=]==?|&&|\|\||\?\?|\S/g,
    )?.length ?? 0
  const imports = source.match(/^import /gm)?.length ?? 0
  return { lines, tokens, imports, chars: source.replace(/\s/g, "").length }
}

const lines = [
  "| app | framework | lines | tokens | non-space chars | import lines |",
  "|---|---|---:|---:|---:|---:|",
]
for (const [name, file] of pairs) {
  for (const fw of ["sigil", "effectui"]) {
    const m = measure(`./${file}.${fw}.ts`)
    lines.push(
      `| ${name} | ${fw === "effectui" ? "effect/ui" : fw} | ${m.lines} | ${m.tokens} | ${m.chars} | ${m.imports} |`,
    )
  }
}
process.stdout.write(lines.join("\n") + "\n")
