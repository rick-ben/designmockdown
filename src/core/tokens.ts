/**
 * DesignMockdown design tokens and themes.
 *
 * Tokens carry the design system: swapping a whole token set swaps the whole visual style.
 * This is the styling-side answer to "visuals are not bound to any existing component library".
 */

export interface Theme {
  name: string
  tokens: Record<string, string>
}

const LIGHT: Record<string, string> = {
  // Colors
  brand: '#4F6EF7',
  'brand-strong': '#3B56D9',
  'brand-soft': '#EBEFFE',
  bg: '#FFFFFF',
  surface: '#F7F8FC',
  'surface-2': '#EEF1F8',
  text: '#1A1D29',
  text2: '#5F6672',
  text3: '#86868B',
  placeholder: '#AEB4BE',
  border: '#E5E7EB',
  'border-2': '#D1D5DB',
  success: '#10B981',
  'success-soft': '#E7F8F1',
  warning: '#F59E0B',
  'warning-soft': '#FEF4E6',
  danger: '#EF4444',
  'danger-soft': '#FDECEC',
  info: '#3B82F6',
  white: '#FFFFFF',
  black: '#000000',

  // Radii
  radius: '8',
  'radius-sm': '6',
  'radius-lg': '12',
  'radius-full': '9999',

  // Font sizes
  font: '14',
  'font-sm': '12',
  'font-lg': '16',
  'font-xl': '20',
  'font-xxl': '28',

  // Spacing
  gap: '16',
  'gap-sm': '8',
  'gap-lg': '24',

  // Shadows
  shadow: '0 1px 3px rgba(16,24,40,.08)',
  'shadow-sm': '0 1px 2px rgba(16,24,40,.06)',
  'shadow-lg': '0 8px 24px rgba(16,24,40,.12)',
}

const DARK: Record<string, string> = {
  brand: '#6E8BFF',
  'brand-strong': '#8AA3FF',
  'brand-soft': '#1E2740',
  bg: '#0F1117',
  surface: '#171A23',
  'surface-2': '#1F2430',
  text: '#F3F4F6',
  text2: '#A8AEB8',
  text3: '#8B93A1',
  placeholder: '#5C6470',
  border: '#2A2F3A',
  'border-2': '#3A4150',
  success: '#34D399',
  'success-soft': '#12271F',
  warning: '#FBBF24',
  'warning-soft': '#2A2113',
  danger: '#F87171',
  'danger-soft': '#2A1717',
  info: '#60A5FA',
  white: '#FFFFFF',
  black: '#000000',

  radius: '8',
  'radius-sm': '6',
  'radius-lg': '12',
  'radius-full': '9999',

  font: '14',
  'font-sm': '12',
  'font-lg': '16',
  'font-xl': '20',
  'font-xxl': '28',

  gap: '16',
  'gap-sm': '8',
  'gap-lg': '24',

  shadow: '0 1px 3px rgba(0,0,0,.4)',
  'shadow-sm': '0 1px 2px rgba(0,0,0,.3)',
  'shadow-lg': '0 8px 24px rgba(0,0,0,.5)',
}

export const PRESET_THEMES: Record<string, Record<string, string>> = {
  default: LIGHT,
  light: LIGHT,
  dark: DARK,
}

export const THEME_NAMES = Object.keys(PRESET_THEMES)

/** Canvas presets */
export const CANVAS_PRESETS: Record<string, { width: number; height: number }> = {
  phone: { width: 375, height: 812 },
  'phone-lg': { width: 414, height: 896 },
  tablet: { width: 768, height: 1024 },
  desktop: { width: 1440, height: 900 },
  laptop: { width: 1280, height: 800 },
  web: { width: 1200, height: 800 },
  wide: { width: 1920, height: 1080 },
  watch: { width: 184, height: 224 },
}

/** Font-size keyword scale */
export const FONT_SIZE_SCALE: Record<string, number> = {
  xs: 11,
  sm: 12,
  // md and base are both the body size and must stay equal; they were once 13/14,
  // which put two body sizes on one page and blurred the hierarchy
  md: 14,
  base: 14,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
}

/** Font-weight keywords */
export const FONT_WEIGHT_SCALE: Record<string, number> = {
  light: 300,
  normal: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
}

/** Radius keywords */
export const RADIUS_SCALE: Record<string, string> = {
  none: '0',
  sm: 'radius-sm',
  md: 'radius',
  lg: 'radius-lg',
  full: 'radius-full',
}

/** Shadow keywords */
export const SHADOW_SCALE: Record<string, string> = {
  none: 'none',
  sm: 'shadow-sm',
  md: 'shadow',
  lg: 'shadow-lg',
}

/** Spacing keywords (8pt system) */
export const SPACE_SCALE: Record<string, number> = {
  none: 0,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
  huge: 64,
}

/** Attribute aliases: short names to type, long names to read */
export const ATTR_ALIASES: Record<string, string> = {
  width: 'w',
  height: 'h',
  background: 'bg',
  color: 'color',
  placeholder: 'ph',
  padding: 'p',
  margin: 'm',
  'letter-spacing': 'ls',
  'line-height': 'line',
  'font-size': 'size',
  'font-weight': 'weight',
  'text-align': 'align',
  'border-radius': 'rounded',
  'border-color': 'border',
  'border-width': 'bw',
  opacity: 'op',
  direction: 'dir',
  'flex-grow': 'flex',
  'align-items': 'align',
  'justify-content': 'justify',
  'flex-wrap': 'wrap',
  'z-index': 'z',
  src: 'src',
  href: 'href',
}

/** Normalize a user-written attribute name to its canonical short form */
export function normalizeAttrName(name: string): string {
  return ATTR_ALIASES[name] ?? name
}

/** Merge overrides into the final theme */
export function buildTheme(name: string | undefined, overrides: Record<string, string>): Theme {
  const key = name && PRESET_THEMES[name] ? name : 'default'
  return {
    name: key,
    tokens: { ...PRESET_THEMES[key], ...overrides },
  }
}

/** Token lookup: returns the token value on a hit, undefined on a miss */
export function lookupToken(theme: Theme, value: string): string | undefined {
  if (Object.prototype.hasOwnProperty.call(theme.tokens, value)) return theme.tokens[value]
  return undefined
}
