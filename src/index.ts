/**
 * DesignMockdown public API.
 *
 * Typical usage:
 *   import { parse, resolve, renderSvg } from 'designmockdown'
 *   const page = parse(source, 'login.dm')
 *   const { theme, canvas } = resolve(page)
 *   const svg = renderSvg(page, theme, canvas)
 */

export { parse, parseDocument } from './core/parser.ts'
export { resolve, type ResolveResult } from './core/resolver.ts'
export { renderSvg, type RenderOptions } from './render/svg.ts'
export { renderDomPage, type DomOptions } from './render/dom.ts'
export { emitReact, type ReactOptions } from './render/react.ts'
export { renderDocumentHtml, type DocumentPage } from './render/document-html.ts'
export { loadAsset, looksLikeAsset, clearAssetCache, type Asset } from './render/assets.ts'
export { layoutPage, layoutNode, resolveStyle } from './layout/engine.ts'
export type { LayoutBox, Style, EdgeInsets, Dim } from './layout/types.ts'
export { buildTheme, PRESET_THEMES, CANVAS_PRESETS, THEME_NAMES, type Theme } from './core/tokens.ts'
export { DesignMockdownError, type Pos } from './core/errors.ts'
export { CODES, formatDiagnostic, errorToDiagnostic, fromLegacyWarning, type Diagnostic, type Severity } from './core/diagnostics.ts'
export { collectStates } from './core/state.ts'
export { ANIMATIONS, animationNames, collectAnims, firstAnimation } from './core/anim.ts'
export { rasterize, findConverter, converterNames, NoConverterError, type RasterFormat } from './export/raster.ts'
export { createCollab, COLLAB_PATH, type CollabServer } from './collab/index.ts'
export {
  getComponent,
  hasComponent,
  componentNames,
  componentSummaries,
  componentGroups,
  registerComponent,
  registerComponents,
  unregisterComponent,
  resetComponents,
  withComponents,
  registryVersion,
  PLUGIN_API,
  type ComponentSummary,
  type ComponentPlugin,
} from './components/registry.ts'
export { loadPlugins, type LoadPluginsResult } from './components/plugin.ts'
export { loadConfig, findConfigFile, type ProjectConfig } from './components/config.ts'
export { iconSvg, hasIcon, iconCount, iconsDirInfo, type IconsDirInfo } from './components/icons.ts'
export type { ComponentDef, RenderContext, SemanticContext } from './components/types.ts'
export { formatSource, formatLine, formatAttrInner, isFormatted } from './core/format.ts'
export {
  pageToIr,
  boxToIr,
  documentToIr,
  type IrBox,
  type IrPage,
  type IrDocument,
  type IrStyle,
} from './output/ir.ts'
export {
  buildSchema,
  schemaExamples,
  schemaMarkdown,
  type DesignMockdownSchema,
  type SchemaComponent,
  type SchemaAttr,
} from './output/schema.ts'
export type {
  AnyNode,
  Attrs,
  AttrValue,
  ComponentNode,
  DocNode,
  DocumentNode,
  PageMeta,
  PageNode,
  RootNode,
  SectionNode,
} from './core/ast.ts'
