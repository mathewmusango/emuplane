// The console's look, applied through Cloudscape's theme token API. Tokens are the supported
// surface: components read them, so the theme does not depend on hashed class names that change
// between Cloudscape versions. Mode-specific values follow the light/dark switch already in use.
//
// The accent stays Emuplane's orange; the neutrals are a blue-tinted grey so white surfaces read
// as cards rather than as one flat page, and the corners are softer than Cloudscape's defaults.

import { applyTheme } from '@cloudscape-design/components/theming'

const SANS =
  "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"

// Cloudscape's type scale, in px, so a text-size preference can scale every token it owns.
const FONT_TOKENS = {
  fontSizeBodyS: 12,
  fontSizeBodyM: 14,
  fontSizeExpandableHeading: 14,
  fontSizeHeadingXs: 14,
  fontSizeHeadingS: 16,
  fontSizeHeadingM: 18,
  fontSizeHeadingL: 20,
  fontSizeHeadingXl: 24,
  fontSizeDisplayL: 42,
  fontSizeDisplayXl: 64,
}

const scaledFonts = (scale) =>
  Object.fromEntries(
    Object.entries(FONT_TOKENS).map(([token, px]) => [token, `${(px * scale).toFixed(2)}px`]),
  )

const theme = (fontScale = 1) => ({
  theme: {
    tokens: {
      ...scaledFonts(fontScale),
      fontFamilyBase: SANS,
      fontFamilyHeading: SANS,

      // A modern console uses softly rounded controls, not pills everywhere.
      borderRadiusButton: '10px',
      borderRadiusInput: '10px',
      borderRadiusItem: '10px',
      borderRadiusTiles: '14px',
      borderRadiusAlert: '14px',
      borderRadiusContainer: '16px',
      borderRadiusDialog: '16px',
      borderRadiusBadge: '999px',

      // Surfaces: a cool page under white cards.
      colorBackgroundLayoutMain: { light: '#f4f7fc', dark: '#0a1220' },
      colorBackgroundContainerContent: { light: '#ffffff', dark: '#111c31' },
      colorBackgroundContainerHeader: { light: '#fbfdff', dark: '#152238' },
      colorBackgroundCard: { light: '#ffffff', dark: '#111c31' },
      colorBackgroundCellShaded: { light: '#f8faff', dark: '#0f1a2c' },
      colorBackgroundDropdownItemHover: { light: '#eef4ff', dark: '#1a2a47' },
      colorBackgroundItemSelected: { light: '#e9f0ff', dark: '#17233d' },
      colorBorderDividerDefault: { light: '#e3e9f4', dark: '#22314d' },

      // The brand accent, with dark ink on it so the orange stays legible.
      colorBackgroundButtonPrimaryDefault: { light: '#ff8a1f', dark: '#ff9d3f' },
      colorBackgroundButtonPrimaryHover: { light: '#ef700a', dark: '#ff8a1f' },
      colorBackgroundButtonPrimaryActive: { light: '#d65f05', dark: '#ef700a' },
      colorBackgroundButtonPrimaryDisabled: { light: '#f3d6bd', dark: '#4a3a2a' },
      colorTextButtonPrimaryDefault: { light: '#0b1b3f', dark: '#0b1b3f' },
      colorTextButtonPrimaryHover: { light: '#0b1b3f', dark: '#0b1b3f' },
      colorTextButtonPrimaryActive: { light: '#0b1b3f', dark: '#0b1b3f' },
      colorTextButtonPrimaryDisabled: { light: '#8b95a8', dark: '#8b95a8' },

      // Links and focus follow the console's indigo, brighter in the dark theme.
      colorTextLinkDefault: { light: '#1b4fd8', dark: '#7cc0ff' },
      colorTextLinkHover: { light: '#123aa8', dark: '#a6d4ff' },
      colorTextAccent: { light: '#1b4fd8', dark: '#7cc0ff' },
      colorBorderItemFocused: { light: '#1b4fd8', dark: '#7cc0ff' },
    },
  },
})

/** The console's type scale: Cloudscape's tokens and the root size our own rem rules read. */
export function applyFontScale(scale = 1) {
  applyTheme(theme(scale))
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.fontScale = String(scale)
    document.documentElement.style.setProperty('--emu-font-scale', String(scale))
  }
}

applyTheme(theme(1))
