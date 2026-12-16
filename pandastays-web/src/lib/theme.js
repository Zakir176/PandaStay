import { ref } from 'vue'

export const ACCENT_THEMES = [
  {
    name: 'Forest',
    description: 'Emerald Pine & Foliage',
    category: 'Nature',
    color: '#144D2F',
    vars: {
      '--color-primary': '#144D2F',
      '--color-primary-hover': '#0F3D24',
      '--color-primary-accent': '#34A864',
      '--color-primary-container': '#E6F3EB',
      '--color-on-primary': '#FFFFFF',
      '--color-on-primary-container': '#082515',
      '--color-hero-dark': '#0B2416',
      '--color-hero-topo': '#183C28',
      '--color-background': '#F4F6F4',
      '--color-surface': '#FFFFFF',
      '--color-surface-dim': '#EDF1ED',
      '--color-surface-container': '#F4F6F4',
      '--color-surface-container-low': '#F8FAF8',
      '--color-surface-container-lowest': '#FFFFFF',
      '--color-surface-container-high': '#E6ECE6',
      '--color-border-card': '#E2E7E2',
      '--color-outline': '#D0D8D0',
      '--color-outline-variant': '#E2E7E2',
      '--color-on-surface': '#0C1A12',
      '--color-on-surface-variant': '#5C6A61',
      '--color-on-surface-muted': '#9AA79F',
      '--radius-card': '1rem',
      '--radius-button': '9999px'
    }
  },
  {
    name: 'Ocean',
    description: 'Deep Sapphire & Marine Blue',
    category: 'Corporate',
    color: '#1D3BB2',
    vars: {
      '--color-primary': '#1D3BB2',
      '--color-primary-hover': '#162E8E',
      '--color-primary-accent': '#3B82F6',
      '--color-primary-container': '#EAF0FF',
      '--color-on-primary': '#FFFFFF',
      '--color-on-primary-container': '#0A1B59',
      '--color-hero-dark': '#0B1938',
      '--color-hero-topo': '#152A56',
      '--color-background': '#F3F6FA',
      '--color-surface': '#FFFFFF',
      '--color-surface-dim': '#E9EEF6'
    }
  },
  {
    name: 'Plum',
    description: 'Royal Amethyst & Violet',
    category: 'Creative',
    color: '#5A246B',
    vars: {
      '--color-primary': '#5A246B',
      '--color-primary-hover': '#461B54',
      '--color-primary-accent': '#A855F7',
      '--color-primary-container': '#F8EEFB',
      '--color-on-primary': '#FFFFFF',
      '--color-on-primary-container': '#300D3B',
      '--color-hero-dark': '#240B2D',
      '--color-hero-topo': '#3D1B48',
      '--color-background': '#F8F4F9',
      '--color-surface': '#FFFFFF',
      '--color-surface-dim': '#F1E9F3'
    }
  },
  {
    name: 'Ember',
    description: 'Warm Terracotta & African Sunset',
    category: 'Warm',
    color: '#A83820',
    vars: {
      '--color-primary': '#A83820',
      '--color-primary-hover': '#852915',
      '--color-primary-accent': '#F97316',
      '--color-primary-container': '#FEF0EC',
      '--color-on-primary': '#FFFFFF',
      '--color-on-primary-container': '#52160A',
      '--color-hero-dark': '#2E0F08',
      '--color-hero-topo': '#4E1E14',
      '--color-background': '#FAF5F3',
      '--color-surface': '#FFFFFF',
      '--color-surface-dim': '#F4EAE6'
    }
  },
  {
    name: 'Teal',
    description: 'Nordic Lagoon & Cyan',
    category: 'Modern',
    color: '#0D6E6E',
    vars: {
      '--color-primary': '#0D6E6E',
      '--color-primary-hover': '#084F4F',
      '--color-primary-accent': '#14B8A6',
      '--color-primary-container': '#E6F7F6',
      '--color-on-primary': '#FFFFFF',
      '--color-on-primary-container': '#052A2A',
      '--color-hero-dark': '#062525',
      '--color-hero-topo': '#103E3E',
      '--color-background': '#F2F7F7',
      '--color-surface': '#FFFFFF',
      '--color-surface-dim': '#E8F1F1'
    }
  },
  {
    name: 'Ruby',
    description: 'Crimson Velvet & Port Wine',
    category: 'Luxury',
    color: '#9F1239',
    vars: {
      '--color-primary': '#9F1239',
      '--color-primary-hover': '#7E0B2B',
      '--color-primary-accent': '#F43F5E',
      '--color-primary-container': '#FFE8EE',
      '--color-on-primary': '#FFFFFF',
      '--color-on-primary-container': '#470517',
      '--color-hero-dark': '#2E0610',
      '--color-hero-topo': '#4D1220',
      '--color-background': '#FAF3F5',
      '--color-surface': '#FFFFFF',
      '--color-surface-dim': '#F4E9EC'
    }
  },
  {
    name: 'Copper',
    description: 'Zambian Mineral & Amber Gold',
    category: 'Warm',
    color: '#B45309',
    vars: {
      '--color-primary': '#B45309',
      '--color-primary-hover': '#8F3F05',
      '--color-primary-accent': '#F59E0B',
      '--color-primary-container': '#FEF3E2',
      '--color-on-primary': '#FFFFFF',
      '--color-on-primary-container': '#4A2002',
      '--color-hero-dark': '#2C1302',
      '--color-hero-topo': '#4D2409',
      '--color-background': '#FAF6F2',
      '--color-surface': '#FFFFFF',
      '--color-surface-dim': '#F3ECE3'
    }
  },
  {
    name: 'Indigo',
    description: 'Cyber Cobalt & Electric Indigo',
    category: 'Modern',
    color: '#4338CA',
    vars: {
      '--color-primary': '#4338CA',
      '--color-primary-hover': '#3329A3',
      '--color-primary-accent': '#6366F1',
      '--color-primary-container': '#ECEAFC',
      '--color-on-primary': '#FFFFFF',
      '--color-on-primary-container': '#18125C',
      '--color-hero-dark': '#131139',
      '--color-hero-topo': '#252163',
      '--color-background': '#F5F5FC',
      '--color-surface': '#FFFFFF',
      '--color-surface-dim': '#EAE9F7'
    }
  },
  {
    name: 'Sage',
    description: 'Earthy Olive & Botanical Herb',
    category: 'Nature',
    color: '#3F5E36',
    vars: {
      '--color-primary': '#3F5E36',
      '--color-primary-hover': '#2E4727',
      '--color-primary-accent': '#84CC16',
      '--color-primary-container': '#EBF2E8',
      '--color-on-primary': '#FFFFFF',
      '--color-on-primary-container': '#192915',
      '--color-hero-dark': '#192816',
      '--color-hero-topo': '#2C4227',
      '--color-background': '#F5F7F4',
      '--color-surface': '#FFFFFF',
      '--color-surface-dim': '#EBEFE9'
    }
  },
  {
    name: 'Slate',
    description: 'Minimalist Scandinavian Charcoal',
    category: 'Corporate',
    color: '#334155',
    vars: {
      '--color-primary': '#334155',
      '--color-primary-hover': '#242F3E',
      '--color-primary-accent': '#64748B',
      '--color-primary-container': '#E9ECF0',
      '--color-on-primary': '#FFFFFF',
      '--color-on-primary-container': '#161C24',
      '--color-hero-dark': '#0F172A',
      '--color-hero-topo': '#1E293B',
      '--color-background': '#F8FAFC',
      '--color-surface': '#FFFFFF',
      '--color-surface-dim': '#EDF2F7'
    }
  }
]

const STORAGE_THEME_KEY = 'pandastays_accent_theme'
const STORAGE_CUSTOM_KEY = 'pandastays_custom_theme_color'
const STORAGE_STUDIO_RECIPE_KEY = 'pandastays_studio_recipe_v1'

const BASE_LIGHT_SURFACE_VARS = {
  '--color-on-primary': '#FFFFFF',
  '--color-surface': '#FFFFFF',
  '--color-surface-container': '#F4F6F4',
  '--color-surface-container-low': '#F8FAF8',
  '--color-surface-container-lowest': '#FFFFFF',
  '--color-surface-container-high': '#E6ECE6',
  '--color-border-card': '#E2E7E2',
  '--color-outline': '#D0D8D0',
  '--color-outline-variant': '#E2E7E2',
  '--color-on-surface': '#0C1A12',
  '--color-on-surface-variant': '#5C6A61',
  '--color-on-surface-muted': '#9AA79F',
  '--radius-card': '1rem',
  '--radius-button': '9999px'
}

export const DEFAULT_STUDIO_RECIPE = {
  presetId: 'forest',
  primary: '#144D2F',
  buttonText: '#FFFFFF',
  accent: '#34A864',
  background: '#F4F6F4',
  surface: '#FFFFFF',
  heroDark: '#0B2416',
  text: '#0C1A12',
  cardRadius: '1rem',
  buttonRadius: '9999px',
  heroTexture: 'topo',
  darkMode: false
}

export const STUDIO_PRESETS = [
  {
    id: 'forest',
    name: 'PandaStays Forest',
    tag: 'Signature Default',
    recipe: { ...DEFAULT_STUDIO_RECIPE }
  },
  {
    id: 'obsidian-gold',
    name: 'Obsidian & Gold',
    tag: 'Luxury Dark',
    recipe: {
      presetId: 'obsidian-gold',
      primary: '#D97706',
      buttonText: '#09090B',
      accent: '#FBBF24',
      background: '#0B0E11',
      surface: '#141920',
      heroDark: '#1C222B',
      text: '#F4F7FA',
      cardRadius: '1rem',
      buttonRadius: '9999px',
      heroTexture: 'topo',
      darkMode: true
    }
  },
  {
    id: 'midnight-emerald',
    name: 'Midnight Emerald',
    tag: 'Dark Mode',
    recipe: {
      presetId: 'midnight-emerald',
      primary: '#10B981',
      buttonText: '#041C14',
      accent: '#34D399',
      background: '#08120E',
      surface: '#0F1E18',
      heroDark: '#163026',
      text: '#ECFAF4',
      cardRadius: '1.25rem',
      buttonRadius: '9999px',
      heroTexture: 'hatch',
      darkMode: true
    }
  },
  {
    id: 'royal-sapphire',
    name: 'Royal Sapphire',
    tag: 'Executive Blue',
    recipe: {
      presetId: 'royal-sapphire',
      primary: '#1D4ED8',
      buttonText: '#FFFFFF',
      accent: '#38BDF8',
      background: '#F0F5FC',
      surface: '#FFFFFF',
      heroDark: '#0B1938',
      text: '#0F172A',
      cardRadius: '1rem',
      buttonRadius: '0.75rem',
      heroTexture: 'topo',
      darkMode: false
    }
  },
  {
    id: 'copperbelt-clay',
    name: 'Copperbelt Clay',
    tag: 'Warm Heritage',
    recipe: {
      presetId: 'copperbelt-clay',
      primary: '#B45309',
      buttonText: '#FFFFFF',
      accent: '#F59E0B',
      background: '#FBF6F0',
      surface: '#FFFFFF',
      heroDark: '#2C1302',
      text: '#1F130A',
      cardRadius: '1.25rem',
      buttonRadius: '9999px',
      heroTexture: 'hatch',
      darkMode: false
    }
  },
  {
    id: 'lusaka-terracotta',
    name: 'Lusaka Sunset',
    tag: 'Bold Warmth',
    recipe: {
      presetId: 'lusaka-terracotta',
      primary: '#B91C1C',
      buttonText: '#FFFFFF',
      accent: '#FB7185',
      background: '#FCF4F4',
      surface: '#FFFFFF',
      heroDark: '#2D0A0E',
      text: '#1C0D10',
      cardRadius: '0.75rem',
      buttonRadius: '0.5rem',
      heroTexture: 'clean',
      darkMode: false
    }
  },
  {
    id: 'nordic-teal',
    name: 'Nordic Teal',
    tag: 'Crisp Modern',
    recipe: {
      presetId: 'nordic-teal',
      primary: '#0F766E',
      buttonText: '#FFFFFF',
      accent: '#2DD4BF',
      background: '#F0F8F7',
      surface: '#FFFFFF',
      heroDark: '#062826',
      text: '#0B2220',
      cardRadius: '1rem',
      buttonRadius: '9999px',
      heroTexture: 'topo',
      darkMode: false
    }
  },
  {
    id: 'velvet-plum',
    name: 'Velvet Plum',
    tag: 'Boutique Studio',
    recipe: {
      presetId: 'velvet-plum',
      primary: '#6D28D9',
      buttonText: '#FFFFFF',
      accent: '#C084FC',
      background: '#F7F4FC',
      surface: '#FFFFFF',
      heroDark: '#1E1038',
      text: '#181026',
      cardRadius: '1.25rem',
      buttonRadius: '0.75rem',
      heroTexture: 'topo',
      darkMode: false
    }
  }
]

// Helper functions to parse hex to RGB / HSL and format back to hex
function normalizeHex(hex, fallback = '#144D2F') {
  const clean = String(hex || '').trim()
  if (/^#[0-9A-Fa-f]{6}$/.test(clean)) return clean.toUpperCase()
  if (/^#[0-9A-Fa-f]{3}$/.test(clean)) {
    const [, r, g, b] = clean
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase()
  }
  return fallback
}

function hexToRgb(hex) {
  const h = normalizeHex(hex).replace('#', '')
  return {
    r: parseInt(h.substring(0, 2), 16),
    g: parseInt(h.substring(2, 4), 16),
    b: parseInt(h.substring(4, 6), 16)
  }
}

function hexToHsl(hex) {
  const { r: r255, g: g255, b: b255 } = hexToRgb(hex)
  const r = r255 / 255
  const g = g255 / 255
  const b = b255 / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  let h = 0
  let s = 0
  const l = (max + min) / 2
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break
      case g: h = (b - r) / d + 2; break
      case b: h = (r - g) / d + 4; break
    }
    h /= 6
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) }
}

function hslToHex(h, s, l) {
  const clampedS = Math.max(0, Math.min(100, s)) / 100
  const clampedL = Math.max(0, Math.min(100, l)) / 100
  const hue = ((h % 360) + 360) % 360
  const k = n => (n + hue / 30) % 12
  const a = clampedS * Math.min(clampedL, 1 - clampedL)
  const f = n => clampedL - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  const toHex = x => Math.round(x * 255).toString(16).padStart(2, '0')
  return `#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`.toUpperCase()
}

function relativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex)
  const toLinear = (c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
}

export function getContrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA)
  const l2 = relativeLuminance(hexB)
  const bright = Math.max(l1, l2)
  const dark = Math.min(l1, l2)
  return Number(((bright + 0.05) / (dark + 0.05)).toFixed(2))
}

export function buildStudioThemeVars(rawRecipe = {}) {
  const recipe = { ...DEFAULT_STUDIO_RECIPE, ...rawRecipe }
  const primary = normalizeHex(recipe.primary, '#144D2F')
  const buttonText = normalizeHex(recipe.buttonText, '#FFFFFF')
  const accent = normalizeHex(recipe.accent, '#34A864')
  const background = normalizeHex(recipe.background, '#F4F6F4')
  const surface = normalizeHex(recipe.surface, '#FFFFFF')
  const heroDark = normalizeHex(recipe.heroDark, '#0B2416')
  const text = normalizeHex(recipe.text, '#0C1A12')

  const pHsl = hexToHsl(primary)
  const bgHsl = hexToHsl(background)
  const surfHsl = hexToHsl(surface)
  const heroHsl = hexToHsl(heroDark)
  const textHsl = hexToHsl(text)

  const isDark = Boolean(recipe.darkMode) || bgHsl.l < 35

  const primaryHover = hslToHex(
    pHsl.h,
    Math.min(pHsl.s + 5, 100),
    isDark ? Math.min(pHsl.l + 8, 72) : Math.max(pHsl.l - 8, 12)
  )
  const primaryContainer = isDark
    ? hslToHex(pHsl.h, Math.min(pHsl.s, 45), 18)
    : hslToHex(pHsl.h, Math.min(pHsl.s, 42), 93)
  const onPrimaryContainer = isDark
    ? hslToHex(pHsl.h, Math.min(pHsl.s + 10, 90), 82)
    : hslToHex(pHsl.h, Math.min(pHsl.s, 70), 14)

  const surfaceDim = isDark
    ? hslToHex(surfHsl.h, Math.min(surfHsl.s, 22), Math.min(surfHsl.l + 5, 22))
    : hslToHex(bgHsl.h, Math.min(bgHsl.s, 22), Math.max(bgHsl.l - 4, 86))

  const surfaceContainerLow = isDark
    ? hslToHex(surfHsl.h, Math.min(surfHsl.s, 20), Math.min(surfHsl.l + 3, 20))
    : hslToHex(bgHsl.h, Math.min(bgHsl.s, 18), Math.min(bgHsl.l + 2, 98))

  const surfaceContainerHigh = isDark
    ? hslToHex(surfHsl.h, Math.min(surfHsl.s, 24), Math.min(surfHsl.l + 8, 26))
    : hslToHex(bgHsl.h, Math.min(bgHsl.s, 22), Math.max(bgHsl.l - 7, 82))

  const borderCard = isDark
    ? hslToHex(surfHsl.h, Math.min(surfHsl.s, 22), Math.min(surfHsl.l + 11, 30))
    : hslToHex(bgHsl.h, Math.min(bgHsl.s, 20), Math.max(bgHsl.l - 8, 78))

  const outline = isDark
    ? hslToHex(surfHsl.h, Math.min(surfHsl.s, 24), Math.min(surfHsl.l + 18, 38))
    : hslToHex(bgHsl.h, Math.min(bgHsl.s, 22), Math.max(bgHsl.l - 14, 70))

  const textVariant = isDark
    ? hslToHex(textHsl.h, Math.min(textHsl.s, 18), 72)
    : hslToHex(textHsl.h, Math.min(textHsl.s, 18), 40)

  const textMuted = isDark
    ? hslToHex(textHsl.h, Math.min(textHsl.s, 15), 54)
    : hslToHex(textHsl.h, Math.min(textHsl.s, 15), 58)

  const heroTopo = hslToHex(heroHsl.h, Math.min(heroHsl.s, 52), Math.min(heroHsl.l + 10, 32))

  return {
    '--color-primary': primary,
    '--color-primary-hover': primaryHover,
    '--color-primary-accent': accent,
    '--color-primary-container': primaryContainer,
    '--color-on-primary': buttonText,
    '--color-on-primary-container': onPrimaryContainer,
    '--color-hero-dark': heroDark,
    '--color-hero-topo': heroTopo,
    '--color-background': background,
    '--color-surface': surface,
    '--color-surface-dim': surfaceDim,
    '--color-surface-container': surfaceDim,
    '--color-surface-container-low': surfaceContainerLow,
    '--color-surface-container-lowest': surface,
    '--color-surface-container-high': surfaceContainerHigh,
    '--color-border-card': borderCard,
    '--color-outline': outline,
    '--color-outline-variant': borderCard,
    '--color-on-surface': text,
    '--color-on-surface-variant': textVariant,
    '--color-on-surface-muted': textMuted,
    '--radius-card': recipe.cardRadius || '1rem',
    '--radius-button': recipe.buttonRadius || '9999px'
  }
}

export function encodeStudioRecipe(recipe) {
  const clean = {
    p: normalizeHex(recipe.primary),
    bt: normalizeHex(recipe.buttonText, '#FFFFFF'),
    a: normalizeHex(recipe.accent),
    bg: normalizeHex(recipe.background),
    s: normalizeHex(recipe.surface),
    h: normalizeHex(recipe.heroDark),
    t: normalizeHex(recipe.text),
    cr: recipe.cardRadius || '1rem',
    br: recipe.buttonRadius || '9999px',
    ht: recipe.heroTexture || 'topo',
    d: recipe.darkMode ? 1 : 0
  }
  const json = JSON.stringify(clean)
  if (typeof btoa === 'function') {
    return btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  }
  return Buffer.from(json, 'utf8').toString('base64url')
}

export function decodeStudioRecipe(encoded) {
  if (!encoded || typeof encoded !== 'string') return null
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4)
    const json = typeof atob === 'function' ? atob(padded) : Buffer.from(padded, 'base64').toString('utf8')
    const data = JSON.parse(json)
    return {
      ...DEFAULT_STUDIO_RECIPE,
      presetId: 'custom',
      primary: normalizeHex(data.p, DEFAULT_STUDIO_RECIPE.primary),
      buttonText: normalizeHex(data.bt, DEFAULT_STUDIO_RECIPE.buttonText),
      accent: normalizeHex(data.a, DEFAULT_STUDIO_RECIPE.accent),
      background: normalizeHex(data.bg, DEFAULT_STUDIO_RECIPE.background),
      surface: normalizeHex(data.s, DEFAULT_STUDIO_RECIPE.surface),
      heroDark: normalizeHex(data.h, DEFAULT_STUDIO_RECIPE.heroDark),
      text: normalizeHex(data.t, DEFAULT_STUDIO_RECIPE.text),
      cardRadius: typeof data.cr === 'string' ? data.cr : DEFAULT_STUDIO_RECIPE.cardRadius,
      buttonRadius: typeof data.br === 'string' ? data.br : DEFAULT_STUDIO_RECIPE.buttonRadius,
      heroTexture: ['topo', 'hatch', 'clean'].includes(data.ht) ? data.ht : 'topo',
      darkMode: Boolean(data.d)
    }
  } catch {
    return null
  }
}

export function generateCustomTheme(primaryHex) {
  const { h, s } = hexToHsl(primaryHex)
  return {
    name: 'Custom',
    description: 'Custom User-Generated Palette',
    category: 'Custom',
    color: primaryHex,
    vars: {
      ...BASE_LIGHT_SURFACE_VARS,
      '--color-primary': primaryHex,
      '--color-primary-hover': hslToHex(h, Math.min(s + 5, 100), 20),
      '--color-primary-accent': hslToHex(h, Math.min(s + 15, 100), 55),
      '--color-primary-container': hslToHex(h, Math.min(s, 40), 94),
      '--color-on-primary-container': hslToHex(h, Math.min(s, 70), 12),
      '--color-hero-dark': hslToHex(h, Math.min(s, 65), 10),
      '--color-hero-topo': hslToHex(h, Math.min(s, 50), 18),
      '--color-background': hslToHex(h, Math.min(s, 15), 97),
      '--color-surface-dim': hslToHex(h, Math.min(s, 18), 93)
    }
  }
}

const getInitialTheme = () => {
  try {
    const saved = localStorage.getItem(STORAGE_THEME_KEY)
    if (saved === 'Studio' || saved === 'Custom') return saved
    if (saved && ACCENT_THEMES.some(t => t.name === saved)) {
      return saved
    }
  } catch (e) {
    // Ignore storage errors
  }
  return 'Forest'
}

const getInitialCustomColor = () => {
  try {
    const saved = localStorage.getItem(STORAGE_CUSTOM_KEY)
    if (saved && /^#[0-9A-Fa-f]{6}$/.test(saved)) {
      return saved
    }
  } catch (e) {
    // Ignore storage errors
  }
  return '#2563EB'
}

export const getSavedStudioRecipe = () => {
  try {
    const raw = localStorage.getItem(STORAGE_STUDIO_RECIPE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed && parsed.primary) {
      return { ...DEFAULT_STUDIO_RECIPE, ...parsed }
    }
  } catch {}
  return null
}

export const currentAccent = ref(getInitialTheme())
export const customColor = ref(getInitialCustomColor())

const applyCssVars = (varsObj) => {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  for (const [key, value] of Object.entries(varsObj)) {
    root.style.setProperty(key, value)
  }
}

export const applyStudioRecipe = (recipe, options = {}) => {
  const persist = options?.persist === true
  const vars = buildStudioThemeVars(recipe)
  applyCssVars(vars)

  if (persist) {
    currentAccent.value = 'Studio'
    customColor.value = normalizeHex(recipe.primary)
    try {
      localStorage.setItem(STORAGE_THEME_KEY, 'Studio')
      localStorage.setItem(STORAGE_CUSTOM_KEY, customColor.value)
      localStorage.setItem(STORAGE_STUDIO_RECIPE_KEY, JSON.stringify({ ...DEFAULT_STUDIO_RECIPE, ...recipe }))
    } catch {}
  }

  return vars
}

export const applyTheme = (themeName, hexOverride = null, options = {}) => {
  const persist = options?.persist !== false

  if (themeName === 'Studio') {
    const savedRecipe = getSavedStudioRecipe() || DEFAULT_STUDIO_RECIPE
    applyStudioRecipe(savedRecipe, { persist })
    return
  }

  let theme
  if (themeName === 'Custom') {
    const hex = hexOverride || customColor.value
    if (persist) {
      customColor.value = hex
      try {
        localStorage.setItem(STORAGE_CUSTOM_KEY, hex)
      } catch (e) {}
    }
    theme = generateCustomTheme(hex)
  } else {
    const found = ACCENT_THEMES.find(t => t.name === themeName) || ACCENT_THEMES[0]
    theme = {
      ...found,
      vars: { ...BASE_LIGHT_SURFACE_VARS, ...found.vars }
    }
  }

  if (persist) {
    currentAccent.value = theme.name
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme.name)
    } catch (e) {}
  }

  applyCssVars(theme.vars)
}

export const restoreSavedTheme = () => {
  const saved = getInitialTheme()
  const savedHex = getInitialCustomColor()
  currentAccent.value = saved
  customColor.value = savedHex
  if (saved === 'Studio') {
    const recipe = getSavedStudioRecipe()
    if (recipe) {
      applyStudioRecipe(recipe, { persist: false })
      return
    }
  }
  applyTheme(saved, saved === 'Custom' ? savedHex : null, { persist: false })
}

export const initTheme = () => {
  restoreSavedTheme()
}
