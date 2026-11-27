/**
 * Project config for this repository.
 *
 * It exists so the plugin surface is exercised by the repo's own commands: `check examples`,
 * `preview`, `export`, `workbench` and `npm test` all load the example plugin from here. A config
 * that is never used is a config that silently rots.
 *
 * Lookup walks up from the working directory and stops at the repository root (`.git`), so this file
 * applies to everything below it and to nothing outside it. `--no-config` skips it.
 */
export default {
  components: ['./examples/plugins/rating/index.ts'],
}
