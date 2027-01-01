import { createVuetify } from 'vuetify'
import { aliases, mdi } from 'vuetify/iconsets/mdi-svg'
import 'vuetify/styles'

const THEME_KEY = 'theme'
export type ThemeChoice = 'system' | 'light' | 'dark'

export function savedTheme(): ThemeChoice {
  const value = localStorage.getItem(THEME_KEY)
  return value === 'light' || value === 'dark' ? value : 'system'
}

export function saveTheme(choice: ThemeChoice): void {
  localStorage.setItem(THEME_KEY, choice)
}

/**
 * Indigo for the app itself, marigold only for adding an expense, red for owing and green
 * for being owed. "hero" is the dark panel with the main number, in both themes.
 */
const light = {
  background: '#F3F4FB',
  surface: '#FFFFFF',
  'on-background': '#151A3B',
  'on-surface': '#151A3B',
  muted: '#575D7E',
  soft: '#E9EBF7',
  primary: '#2B3BD1',
  'on-primary': '#FFFFFF',
  accent: '#FFB31F',
  'on-accent': '#2A1B00',
  hero: '#1B2168',
  'on-hero': '#FFFFFF',
  'hero-muted': '#C5CBFA',
  error: '#BC3014',
  success: '#0A7547',
  warning: '#855000',
  info: '#2B3BD1',
  chart: '#4457E8',
}
const dark: typeof light = {
  background: '#0C0F22',
  surface: '#171B35',
  'on-background': '#ECEEFF',
  'on-surface': '#ECEEFF',
  muted: '#A6ACCF',
  soft: '#232849',
  primary: '#AEB8FF',
  'on-primary': '#10164A',
  accent: '#FFBE3D',
  'on-accent': '#2A1B00',
  hero: '#262E7D',
  'on-hero': '#FFFFFF',
  'hero-muted': '#C5CBFA',
  error: '#FF9F88',
  success: '#6EDCA3',
  warning: '#FFC766',
  info: '#AEB8FF',
  chart: '#7C8CFF',
}
/** The colour around the page: the address bar and the status bar of a phone. */
export const PAGE_COLORS = { light: light.background, dark: dark.background }

export const vuetify = createVuetify({
  icons: { defaultSet: 'mdi', aliases, sets: { mdi } },
  // Below this width the navigation is at the bottom.
  display: { mobileBreakpoint: 'md' },
  theme: {
    defaultTheme: savedTheme(),
    themes: {
      // Vuetify's 0.6 leaves field labels just below WCAG AA contrast.
      light: { colors: light, variables: { 'medium-emphasis-opacity': 0.72 } },
      dark: { dark: true, colors: dark, variables: { 'medium-emphasis-opacity': 0.75 } },
    },
  },
  defaults: {
    VTextField: { variant: 'outlined' },
    VSelect: { variant: 'outlined', menuProps: { class: 'select-menu' } },
    VCard: { rounded: 'xl', elevation: 0 },
    VBtn: { rounded: 'pill', elevation: 0, class: 'text-none' },
    VAlert: { rounded: 'lg', variant: 'tonal' },
    VSwitch: { inset: true, color: 'primary' },
    VProgressLinear: { rounded: true },
  },
})
