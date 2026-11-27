# DesignMockdown

**English** · [简体中文](README.zh-CN.md)

> Write UI design mockups as plain text; render them to SVG / HTML / DOM / React.
> As simple as Markdown, as precise as a design tool.

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/rick-ben/designmockdown/blob/main/LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D22.18-brightgreen)](https://github.com/rick-ben/designmockdown/blob/main/package.json)

<p align="center">
  <img src="https://raw.githubusercontent.com/rick-ben/designmockdown/main/docs/screenshots/shop.png" width="300" alt="Coffee shop home">
</p>

<p align="center"><sub>That screenshot came out of 72 lines of text — no hand-written SVG, no exported design-tool board.</sub></p>

```designmockdown
@page Sign in

@section Brand
@box {p=64 24 32, align=center, gap=12}
  @avatar {w=64, h=64, bg=brand}
  @text Welcome back {size=xl, weight=700}
  @text Sign in to continue to the design workbench {size=sm, color=text2}

@section Form
@box {gap=16}
  @input Phone number {ph=Enter your phone number, icon=phone}
    @button Send code {slot=append, size=sm, variant=secondary}
  @input Code {ph=6 digits, icon=lock}
  @row {justify=between}
    @checkbox Remember me {checked}
    @text Forgot password? {size=sm, color=brand}
  @button Sign in {h=48, size=lg, w=full, disabled}

> The submit button stays disabled until the form validates
```

## Why

Today a design mockup lives in Figma: drag some boxes, screenshot it into a chat, review it out loud, lose the previous version.
DesignMockdown turns the mockup into **plain text** — it diffs, it reviews, it commits, and an LLM can write it directly.

| | |
| --- | --- |
| **Simple** | One component per line, nesting by indentation, no CSS to learn |
| **Fast** | Zero runtime JS dependencies (two static assets: an icon set and an editor), runs on plain Node, renders a thousand-line document in milliseconds |
| **Deterministic** | Same input, same output — no randomness, no hidden magic |

## Quick start

```bash
npx designmockdown playground         # opens in the browser with built-in examples, writes nothing
npx designmockdown preview my.dm      # edit the file, the page refreshes
npx designmockdown workbench my.dm    # drag, resize, inspect spacing on a canvas
```

Use `npx designmockdown` for one-off calls; after `npm i -D designmockdown` the shorter `dmd` works too.
To run from source: `npm install && npm run app:build && node src/cli.ts preview examples/login.dm`.
Full walkthrough in [docs/getting-started.md](docs/getting-started.md).

## What it does

- **Write mockups**: a line is a component, indentation is structure, plus slots, callouts and tables → [language.md](docs/language.md)
- **Place things**: `@row` / `@col` / `@grid` + relative `pin` anchoring + token themes → [layout.md](docs/layout.md)
- **Bind data**: `{interpolation}`, expressions, `@if` / `@for`, `@state`, `@anim` → [data.md](docs/data.md)
- **Multi-page prototypes**: several pages per file, wired with `onclick=goto:page-name` and drawn as connections on the canvas → [language.md](docs/language.md)
- **Canvas editing**: drag, resize and round corners in the workbench, measure gaps, review together → [workbench.md](docs/workbench.md)
- **Four outputs**: SVG (pixel-exact) / HTML / semantic DOM / React components, plus PNG / PDF → [export.md](docs/export.md)
- **Extensible**: compose existing components with `@define`, register new ones from a TS plugin (validation, layout and all three backends) → [plugins.md](docs/plugins.md)
- **Agent-ready**: `skills/designmockdown/` is a ready-to-install skill (NearWork first), the component contract is also available as `node src/cli.ts schema`, and every example runs → [skills/designmockdown/SKILL.md](skills/designmockdown/SKILL.md)

> The tutorial set under `docs/` is currently written in Chinese; the generated reference tables
> ([docs/reference.md](docs/reference.md)) are the language-agnostic part.

## Examples

All nine examples are embedded in the playground (`node src/cli.ts playground`), so it runs from any directory.
Every image below was rendered by `npm run shots` with this language — change a line of source and the picture follows.

| | | |
|:--:|:--:|:--:|
| <img src="https://raw.githubusercontent.com/rick-ben/designmockdown/main/docs/screenshots/login.png" width="220" alt="Sign in"> | <img src="https://raw.githubusercontent.com/rick-ben/designmockdown/main/docs/screenshots/shop.png" width="220" alt="Shop home"> | <img src="https://raw.githubusercontent.com/rick-ben/designmockdown/main/docs/screenshots/detail.png" width="220" alt="Product detail"> |
| **Sign in · phone**<br>`@input` append slot, centered brand block | **Shop home · phone**<br>two-column `@grid` cards, `@stack` + `pin` badge | **Product detail · phone**<br>`pin=bottom` action bar, `@stepper` |
| <img src="https://raw.githubusercontent.com/rick-ben/designmockdown/main/docs/screenshots/dashboard.png" width="220" alt="Dashboard"> | <img src="https://raw.githubusercontent.com/rick-ben/designmockdown/main/docs/screenshots/settings.png" width="220" alt="Settings"> | <img src="https://raw.githubusercontent.com/rick-ben/designmockdown/main/docs/screenshots/form.png" width="220" alt="Form"> |
| **Dashboard · desktop**<br>`@sidebar` split, `@stat`, chart + table | **Settings · phone**<br>`@list` cards, `@switch` states | **Form · tablet**<br>560 centered card, `@segmented` |
| <img src="https://raw.githubusercontent.com/rick-ben/designmockdown/main/docs/screenshots/schedule.png" width="220" alt="Schedule"> | <img src="https://raw.githubusercontent.com/rick-ben/designmockdown/main/docs/screenshots/states.png" width="220" alt="States and feedback"> | <img src="https://raw.githubusercontent.com/rick-ben/designmockdown/main/docs/screenshots/flow.png" width="220" alt="Multi-page flow"> |
| **Schedule · phone**<br>full-month `@calendar`, `@timeline` | **States · desktop**<br>skeletons / empty states / toast | **Multi-page prototype**<br>three pages wired with `goto:` |

## Docs

| Start here | What is inside |
| --- | --- |
| [docs/README.md](docs/README.md) | **Tutorial index**: read in order and you go from zero to a real prototype |
| [docs/reference.md](docs/reference.md) | Language reference: every attribute, scale, canvas, token and component (generated from code) |
| [docs/syntax.md](docs/syntax.md) | Grammar and semantics, error table, coordinate conventions |
| [docs/cheatsheet.md](docs/cheatsheet.md) | One-page cheat sheet |
| [docs/cli.md](docs/cli.md) | Commands and exit codes |
| [skills/designmockdown/](skills/designmockdown/) | The skill for an LLM / agent: installs into NearWork or any agent that reads `skills/` |

## Editor

`editors/vscode/` is a working VS Code extension (TextMate grammar + 22 snippets + a tiny LSP client).

```bash
code --extensionDevelopmentPath=./editors/vscode
```

The language server is a plain command (`designmockdown lsp`, JSON-RPC 2.0 over stdio), so Neovim / Zed / Emacs get the same treatment.

## Development

```bash
npm run typecheck              # type-check (canvas frontend included)
node --test test/*.test.ts     # tests
npm run app:build              # build the canvas frontend
npm run shots                  # regenerate the example screenshots
```

Every byte of rendered output is pinned by `golden/hashes.json`: if a refactor "accidentally" moves the layout, the test names the page and both hashes.

Conventions and architecture live in [AGENTS.md](https://github.com/rick-ben/designmockdown/blob/main/AGENTS.md), the hard-won lessons in [PITFALLS.md](https://github.com/rick-ben/designmockdown/blob/main/PITFALLS.md), how to contribute in [CONTRIBUTING.md](https://github.com/rick-ben/designmockdown/blob/main/CONTRIBUTING.md).

## Status

Everything above is implemented and tested: multi-page prototypes, data binding, three rendering backends, the design workbench, live collaboration and component plugins.
The layered roadmap behind it, and the reasoning for the key decisions, is in [docs/roadmap.md](docs/roadmap.md).

## License

[MIT](https://github.com/rick-ben/designmockdown/blob/main/LICENSE) © 2026 NearWork
