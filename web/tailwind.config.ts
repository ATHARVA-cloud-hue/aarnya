import type { Config } from 'tailwindcss';

/**
 * Aarnya design system -- build brief section 7.
 *
 * A light operations-room theme: warm beige surfaces, forest-green accents,
 * wildlife-aligned and government-serious. Flat surfaces only. No gradients,
 * no drop shadows, no glassmorphism. Saturated colour is reserved for tier
 * status.
 *
 * Several accent values are a few points darker than a naive light-theme
 * swap would give. Yellow and orange in particular cannot keep their dark
 * theme brightness on a cream panel and stay readable -- every token below
 * that is ever rendered as text clears WCAG AA (4.5:1) against `panel`, and
 * `dim` holds the 3.5:1 it had in the dark theme.
 */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#EDE6D6', // warm beige canvas
        'bg-2': '#E4DAC6', // top bar and secondary surfaces
        panel: '#F7F2E8', // cream panel surface
        'panel-2': '#F0E9D9',
        'panel-3': '#E8DFCC',
        line: '#D6C9AF', // soft tan border
        'line-2': '#C2B088',
        text: '#273528', // deep forest green, near-black
        muted: '#5A6A54', // muted olive
        dim: '#717C67', // dim sage, tuned to hold 3.5:1 on the beige canvas
        forest: '#2B7449', // primary accent
        amber: '#905A19', // secondary accent
        gold: '#C59A2B', // declared but unused in components
        // Traffic-light semantics. Darkened so each stays legible as text on
        // a cream panel, and pushed apart in hue because a naive darkening
        // drops yellow and orange into the same brown and makes Watch and
        // Elevated indistinguishable on the map. Order and meaning unchanged.
        tier: {
          green: '#1F7A46',
          yellow: '#8A6A05',
          orange: '#B4511A',
          red: '#BE2F23',
        },
      },
      fontFamily: {
        // Inter for UI, JetBrains Mono for every number, ID and coordinate.
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'Menlo', 'monospace'],
      },
      fontSize: {
        // This is a dense data product: base 13.5-14px.
        '2xs': ['10px', { lineHeight: '13px', letterSpacing: '0.04em' }],
        xs: ['11px', { lineHeight: '15px' }],
        sm: ['12px', { lineHeight: '16px' }],
        base: ['13.5px', { lineHeight: '19px' }],
        md: ['14px', { lineHeight: '20px' }],
        lg: ['16px', { lineHeight: '22px' }],
        xl: ['19px', { lineHeight: '25px' }],
        '2xl': ['23px', { lineHeight: '29px' }],
        '3xl': ['28px', { lineHeight: '34px' }],
      },
      fontWeight: {
        // Headings 500-700 only.
        normal: '400',
        medium: '500',
        semibold: '600',
        bold: '700',
      },
      borderRadius: {
        none: '0',
        sm: '2px',
        DEFAULT: '3px',
        md: '4px',
        lg: '6px',
      },
      spacing: {
        // Tight external gaps (12-14px), generous internal padding (12-16px).
        gap: '12px',
        'gap-lg': '14px',
      },
      transitionDuration: {
        // Restrained transitions only.
        DEFAULT: '120ms',
      },
    },
  },
  plugins: [],
} satisfies Config;
