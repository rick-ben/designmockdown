# DesignMockdown for VS Code

Syntax highlighting and snippets for `.dm` files. No language server, no runtime dependency — this
extension only teaches the editor how to colour the text.

## Try it

```bash
cd editors/vscode
code --extensionDevelopmentPath="$PWD"   # or press F5 in VS Code with this folder open
```

Open `examples/login.dm` from the repository root: keywords, component names, attribute keys and
enum values are coloured, and typing `@` gives you the component snippets.

## What is covered

| Piece | Scope |
| --- | --- |
| front matter (`---` … `---`) | `meta.frontmatter` |
| `@page` / `@section` | `keyword.control` + `entity.name.section` |
| `@define` / `@state` / `@anim` / `@if` / `@for` / `@theme` | `keyword.control.directive` |
| `@button` and the other 56 components | `entity.name.tag` |
| `{p=16, primary}` | attribute keys, operators, flags, enum values |
| tables, dividers, annotations, inline `**bold**` / `*italic*` / `` `code` `` | table / separator / comment / markup |

Snippets include every construct that has non-obvious syntax (`@define` with `{{placeholder}}`,
`@state`, `@anim`, hidden tables, front matter), because those are the ones people misremember.

## Not here

- Diagnostics and completion: `designmockdown check --json` and `designmockdown schema` already carry the data;
  a language server on top of them is a separate (optional) piece of work.
- Formatting: run `designmockdown fmt <file>` (or wire it to `editor.formatOnSave` with a task).

## Publishing

```bash
npm i -g @vscode/vsce
vsce package        # produces designmockdown-0.2.0.vsix
```
