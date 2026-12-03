/**
 * Primitive Design Tokens - Raw Values
 * Layer 1: Primitives (raw values)
 * These are the raw, unopinionated values that form the foundation
 */

export const primitiveTokens = {
  // Color Primitives - Extended Palette
  color: {
    // Neutral Scale
    neutral: {
      0: '#FFFFFF',
      50: '#FAFAFA',
      100: '#F5F5F5',
      200: '#E5E5E5',
      300: '#D4D4D4',
      400: '#A3A3A3',
      500: '#737373',
      600: '#525252',
      700: '#404040',
      800: '#262626',
      900: '#171717',
      950: '#0A0A0A',
      1000: '#000000',
    },
    
    // Brand Colors - Modern Cyberpunk (Cyan + Violet only)
    brand: {
      cyan: {
        50: '#ECFEFF',
        100: '#CFFAFE',
        200: '#A5F3FC',
        300: '#67E8F9',
        400: '#22D3EE',
        500: '#06B6D4',
        600: '#0891B2',
        700: '#0E7490',
        800: '#155E75',
        900: '#164E63',
        950: '#083344',
      },
      violet: {
        50: '#F5F3FF',
        100: '#EDE9FE',
        200: '#DDD6FE',
        300: '#C4B5FD',
        400: '#A78BFA',
        500: '#8B5CF6',
        600: '#7C3AED',
        700: '#6D28D9',
        800: '#5B21B6',
        900: '#4C1D95',
        950: '#2E1065',
      },
      // Status Colors
      green: {
        50: '#F0FDF4',
        400: '#4ADE80',
        500: '#22C55E',
        800: '#166534',
        950: '#052E16',
      },
      amber: {
        50: '#FFFBEB',
        400: '#FBBF24',
        500: '#F59E0B',
        800: '#92400E',
        950: '#451A03',
      },
      rose: {
        50: '#FFF1F2',
        400: '#FB7185',
        500: '#F43F5E',
        800: '#9F1239',
        950: '#4C0519',
      },
    },
    
    // Surface Colors
    surface: {
      white: '#FFFFFF',
      black: '#000000',
      transparent: 'transparent',
    },
  },
  
  // Typography Primitives
  typography: {
    fontFamilies: {
      sans: ['Geist', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
      mono: ['Geist Mono', 'JetBrains Mono', 'Fira Code', 'monospace'],
      pixel: ['"Press Start 2P"', '"Pixelify Sans"', 'monospace'],
      display: ['Geist', 'Inter', 'system-ui', 'sans-serif'],
    },
    fontSizes: {
      // Fluid type scale (clamp-based)
      '2xs': 'clamp(0.625rem, 0.6rem + 0.125vw, 0.6875rem)',   // 10-11px
      xs: 'clamp(0.75rem, 0.7rem + 0.25vw, 0.875rem)',           // 12-14px
      sm: 'clamp(0.875rem, 0.825rem + 0.25vw, 1rem)',            // 14-16px
      base: 'clamp(1rem, 0.925rem + 0.375vw, 1.125rem)',         // 16-18px
      lg: 'clamp(1.125rem, 1.025rem + 0.5vw, 1.25rem)',          // 18-20px
      xl: 'clamp(1.25rem, 1.125rem + 0.625vw, 1.5rem)',          // 20-24px
      '2xl': 'clamp(1.5rem, 1.325rem + 0.875vw, 1.875rem)',      // 24-30px
      '3xl': 'clamp(1.875rem, 1.625rem + 1.25vw, 2.5rem)',       // 30-40px
      '4xl': 'clamp(2.25rem, 1.875rem + 1.875vw, 3.5rem)',       // 36-56px
      '5xl': 'clamp(3rem, 2.5rem + 2.5vw, 5rem)',                // 48-80px
    },
    fontWeights: {
      thin: 100,
      extralight: 200,
      light: 300,
      normal: 400,
      medium: 500,
      semibold: 600,
      bold: 700,
      extrabold: 800,
      black: 900,
    },
    lineHeights: {
      none: 1,
      tight: 1.1,
      snug: 1.375,
      normal: 1.5,
      relaxed: 1.625,
      loose: 2,
    },
    letterSpacings: {
      tighter: '-0.05em',
      tight: '-0.025em',
      normal: '0',
      wide: '0.025em',
      wider: '0.05em',
      widest: '0.1em',
    },
  },
  
  // Spacing Primitives - 4px base scale
  spacing: {
    0: '0',
    0.5: '0.125rem',  // 2px
    1: '0.25rem',     // 4px
    1.5: '0.375rem',  // 6px
    2: '0.5rem',      // 8px
    2.5: '0.625rem',  // 10px
    3: '0.75rem',     // 12px
    3.5: '0.875rem',  // 14px
    4: '1rem',        // 16px
    5: '1.25rem',     // 20px
    6: '1.5rem',      // 24px
    7: '1.75rem',     // 28px
    8: '2rem',        // 32px
    9: '2.25rem',     // 36px
    10: '2.5rem',     // 40px
    11: '2.75rem',    // 44px
    12: '3rem',       // 48px
    14: '3.5rem',     // 56px
    16: '4rem',       // 64px
    20: '5rem',       // 80px
    24: '6rem',       // 96px
    28: '7rem',       // 112px
    32: '8rem',       // 128px
    36: '9rem',       // 144px
    40: '10rem',      // 160px
    44: '11rem',      // 176px
    48: '12rem',      // 192px
    52: '13rem',      // 208px
    56: '14rem',      // 224px
    60: '15rem',      // 240px
    64: '16rem',      // 256px
    72: '18rem',      // 288px
    80: '20rem',      // 320px
    96: '24rem',      // 384px
  },
  
  // Border Radius Primitives
  borderRadius: {
    none: '0',
    sm: '0.125rem',   // 2px
    DEFAULT: '0.25rem', // 4px
    md: '0.375rem',   // 6px
    lg: '0.5rem',     // 8px
    xl: '0.75rem',    // 12px
    '2xl': '1rem',    // 16px
    '3xl': '1.5rem',  // 24px
    full: '9999px',
  },
  
  // Shadow Primitives
  shadow: {
    none: 'none',
    xs: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
    sm: '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)',
    DEFAULT: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
    md: '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)',
    lg: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)',
    xl: '0 25px 50px -12px rgb(0 0 0 / 0.25)',
    '2xl': '0 50px 100px -20px rgb(0 0 0 / 0.25)',
    inner: 'inset 0 2px 4px 0 rgb(0 0 0 / 0.05)',
    // Glow shadows for neon theme
    glow: {
      cyan: '0 0 20px rgb(6 182 212 / 0.4), 0 0 40px rgb(6 182 212 / 0.2)',
      green: '0 0 20px rgb(34 197 94 / 0.4), 0 0 40px rgb(34 197 94 / 0.2)',
      amber: '0 0 20px rgb(245 158 11 / 0.4), 0 0 40px rgb(245 158 11 / 0.2)',
      rose: '0 0 20px rgb(244 63 94 / 0.4), 0 0 40px rgb(244 63 94 / 0.2)',
      violet: '0 0 20px rgb(139 92 246 / 0.4), 0 0 40px rgb(139 92 246 / 0.2)',
    },
  },
  
  // Animation Primitives
  animation: {
    duration: {
      instant: '0ms',
      fastest: '50ms',
      faster: '100ms',
      fast: '150ms',
      normal: '200ms',
      slow: '300ms',
      slower: '500ms',
      slowest: '700ms',
    },
    easing: {
      linear: 'linear',
      in: 'cubic-bezier(0.4, 0, 1, 1)',
      out: 'cubic-bezier(0, 0, 0.2, 1)',
      inOut: 'cubic-bezier(0.4, 0, 0.2, 1)',
      // Spring-like easings
      spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
      bounce: 'cubic-bezier(0.68, -0.55, 0.265, 1.55)',
    },
  },
  
  // Z-Index Primitives
  zIndex: {
    hide: -1,
    base: 0,
    dropdown: 100,
    sticky: 200,
    fixed: 300,
    modalBackdrop: 400,
    modal: 500,
    popover: 600,
    tooltip: 700,
    toast: 800,
    max: 9999,
  },
  
  // Breakpoint Primitives
  breakpoint: {
    sm: '640px',
    md: '768px',
    lg: '1024px',
    xl: '1280px',
    '2xl': '1536px',
  },
  
  // Container Primitives
  container: {
    sm: '640px',
    md: '768px',
    lg: '1024px',
    xl: '1280px',
    '2xl': '1400px',
    full: '100%',
  },
  
  // Transition Primitives
  transition: {
    all: 'all',
    colors: 'color, background-color, border-color, text-decoration-color, fill, stroke',
    opacity: 'opacity',
    shadow: 'box-shadow',
    transform: 'transform',
    filter: 'filter',
    none: 'none',
  },
} as const;

export type PrimitiveTokens = typeof primitiveTokens;