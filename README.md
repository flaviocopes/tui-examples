# tui-examples

Eight TypeScript terminal apps built with Vercel Labs' [tui](https://github.com/vercel-labs/tui) and compiled to standalone ~1.5 MB native binaries with [scriptc](https://scriptc.dev), generated from the prompts in [How to build native TypeScript terminal apps with tui](https://flaviocopes.com/tui/).

## Run on Node 24+

```bash
npm install
node apps/telemetry.ts
```

Or run the live Git workbench against any local Git repository:

```bash
node apps/gitdeck-live.ts /path/to/your/repo
```

## Compile to native binaries

You need `clang` and a linker (included in Xcode Command Line Tools on macOS). On npm 11, approve `scriptc`'s postinstall script once so it can download its native compiler binary:

```bash
npm install-scripts approve scriptc
npm rebuild scriptc --ignore-scripts=false
npx scriptc build apps/beatbox.ts --strip -o bin/beatbox
./bin/beatbox
```

To compile every example into `bin/`:

```bash
npm run build:all
```

## Examples

| File | Description | Stripped binary (Apple M4 Pro) |
| --- | --- | --- |
| `apps/vague-monitor.ts` | Default-theme server monitor from a vague one-line prompt (the "before" baseline) | 1.35 MB |
| `apps/telemetry.ts` | Pure-black edge observability dashboard with block KPI numerals, half-block gradient area chart, and interactive cursor tooltip | 1.30 MB |
| `apps/assistant.ts` | Obsidian AI coding assistant with Markdown rendering, tool-call pills, right session rail, and `Textarea` composer | 1.59 MB |
| `apps/gitdeck.ts` | GitHub Dark Git diff and staging workbench with dual-gutter unified diffs and tinted add/remove row fills | 1.55 MB |
| `apps/gitdeck-live.ts` | Follow-up prompt wiring `gitdeck` to real `git status`, `git diff`, `git add`, `git restore --staged`, and `git commit` | 1.59 MB |
| `apps/traceview.ts` | Midnight navy distributed request trace waterfall with coral N+1 bottlenecks and bottom SQL span inspector | 1.28 MB |
| `apps/sqllab.ts` | Catppuccin Mocha PostgreSQL explorer with schema inspector, results table, and dimmed-scrim Command Palette (`/` or `Ctrl+K`) | 1.69 MB |
| `apps/beatbox.ts` | 30 fps 32-band half-block FFT audio spectrum analyzer, dual-trace oscilloscope, stereo VU bay, and 16-step drum sequencer | 1.32 MB |

Every prompt used to produce these apps is in the companion post at [flaviocopes.com/tui/](https://flaviocopes.com/tui/).
