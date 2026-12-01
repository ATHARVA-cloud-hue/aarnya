import type { Config } from 'tailwindcss';

/**
 * NETRA design system -- build brief section 7.
 *
 * A dark operations-room theme: wildlife-aligned, government-serious. Flat
 * surfaces only. No gradients, no drop shadows, no glassmorphism. Saturated
 * colour is reserved for tier status.
 */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#0B1410', // deep forest black
        'bg-2': '#101C15',
        panel: '#13211A',
        'panel-2': '#182A1F',
        'panel-3': '#1E3327',
        line: '#24402E',
        'line-2': '#2F5239',
        text: '#E9F0EA', // bone
        muted: '#8CA394',
        dim: '#62796B',
        forest: '#4FA37A', // primary accent
        amber: '#D08A3C', // secondary accent
        gold: '#E0B050',
        tier: {
          green: '#3FA55F',
          yellow: '#E3BC4A',
          orange: '#E08A3C',
          red: '#D6473C',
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
