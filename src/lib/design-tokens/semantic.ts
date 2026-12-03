/**
 * Semantic Design Tokens - Purpose Aliases
 * Layer 2: Semantic (purpose aliases)
 * These map primitives to meaningful design decisions
 */

import { primitiveTokens } from './primitives';

export const semanticTokens = {
  // Color Semantics
  color: {
    // Background
    background: {
      primary: primitiveTokens.color.neutral[950],      // Main dark background
      secondary: primitiveTokens.color.neutral[900],    // Cards, panels
      tertiary: primitiveTokens.color.neutral[800],     // Elevated surfaces
      inverse: primitiveTokens.color.neutral[50],       // Light mode primary
      accent: primitiveTokens.color.brand.cyan[950],    // Accent backgrounds
      hover: primitiveTokens.color.neutral[800],        // Hover states
      active: primitiveTokens.color.neutral[700],       // Active/pressed states
      disabled: primitiveTokens.color.neutral[800],     // Disabled backgrounds
    },

    // Foreground/Text
    foreground: {
      primary: primitiveTokens.color.neutral[50],       // Main text
      secondary: primitiveTokens.color.neutral[400],    // Secondary text
      tertiary: primitiveTokens.color.neutral[500],     // Muted text
      inverse: primitiveTokens.color.neutral[950],      // Text on light backgrounds
      accent: primitiveTokens.color.brand.cyan[400],    // Accent text
      muted: primitiveTokens.color.neutral[600],        // Very muted text
      disabled: primitiveTokens.color.neutral[600],     // Disabled text
    },

    // Border
    border: {
      primary: primitiveTokens.color.neutral[800],      // Main borders
      secondary: primitiveTokens.color.neutral[700],    // Subtle borders
      accent: primitiveTokens.color.brand.cyan[500],    // Accent borders
      focus: primitiveTokens.color.brand.cyan[400],     // Focus rings
      error: primitiveTokens.color.brand.rose[500],     // Error borders
      success: primitiveTokens.color.brand.green[500],  // Success borders
      warning: primitiveTokens.color.brand.amber[500],  // Warning borders
      disabled: primitiveTokens.color.neutral[800],     // Disabled borders
    },

    // Brand/Accent
    brand: {
      primary: primitiveTokens.color.brand.cyan[400],   // Primary brand color
      primaryHover: primitiveTokens.color.brand.cyan[300],
      primaryActive: primitiveTokens.color.brand.cyan[500],
      secondary: primitiveTokens.color.brand.violet[400],
      tertiary: primitiveTokens.color.brand.green[400],
    },

    // Status/Semantic Colors
    status: {
      success: {
        bg: primitiveTokens.color.brand.green[950],
        fg: primitiveTokens.color.brand.green[400],
        border: primitiveTokens.color.brand.green[500],
        glow: primitiveTokens.shadow.glow.green,
      },
      warning: {
        bg: primitiveTokens.color.brand.amber[950],
        fg: primitiveTokens.color.brand.amber[400],
        border: primitiveTokens.color.brand.amber[500],
        glow: primitiveTokens.shadow.glow.amber,
      },
      error: {
        bg: primitiveTokens.color.brand.rose[950],
        fg: primitiveTokens.color.brand.rose[400],
        border: primitiveTokens.color.brand.rose[500],
        glow: primitiveTokens.shadow.glow.rose,
      },
      info: {
        bg: primitiveTokens.color.brand.cyan[950],
        fg: primitiveTokens.color.brand.cyan[400],
        border: primitiveTokens.color.brand.cyan[500],
        glow: primitiveTokens.shadow.glow.cyan,
      },
      processing: {
        bg: primitiveTokens.color.brand.violet[950],
        fg: primitiveTokens.color.brand.violet[400],
        border: primitiveTokens.color.brand.violet[500],
        glow: primitiveTokens.shadow.glow.violet,
      },
    },

    // Panel-specific colors (for Khalifa, Nour, Office)
    panel: {
      khalifa: {
        bg: primitiveTokens.color.brand.cyan[950],
        border: primitiveTokens.color.brand.cyan[800],
        accent: primitiveTokens.color.brand.cyan[400],
        glow: primitiveTokens.shadow.glow.cyan,
      },
      nour: {
        bg: primitiveTokens.color.brand.violet[950],
        border: primitiveTokens.color.brand.violet[800],
        accent: primitiveTokens.color.brand.violet[400],
        glow: primitiveTokens.shadow.glow.violet,
      },
      office: {
        bg: primitiveTokens.color.brand.green[950],
        border: primitiveTokens.color.brand.green[800],
        accent: primitiveTokens.color.brand.green[400],
        glow: primitiveTokens.shadow.glow.green,
      },
      inbox: {
        bg: primitiveTokens.color.brand.amber[950],
        border: primitiveTokens.color.brand.amber[800],
        accent: primitiveTokens.color.brand.amber[400],
        glow: primitiveTokens.shadow.glow.amber,
      },
    },
  },

  // Typography Semantics
  typography: {
    fontFamily: {
      sans: primitiveTokens.typography.fontFamilies.sans,
      mono: primitiveTokens.typography.fontFamilies.mono,
      pixel: primitiveTokens.typography.fontFamilies.pixel,
      display: primitiveTokens.typography.fontFamilies.display,
    },
    fontSize: {
      // Display
      display: {
        xl: primitiveTokens.typography.fontSizes['5xl'],
        lg: primitiveTokens.typography.fontSizes['4xl'],
        md: primitiveTokens.typography.fontSizes['3xl'],
        sm: primitiveTokens.typography.fontSizes['2xl'],
      },
      // Heading
      heading: {
        h1: primitiveTokens.typography.fontSizes['4xl'],
        h2: primitiveTokens.typography.fontSizes['3xl'],
        h3: primitiveTokens.typography.fontSizes['2xl'],
        h4: primitiveTokens.typography.fontSizes.xl,
        h5: primitiveTokens.typography.fontSizes.lg,
        h6: primitiveTokens.typography.fontSizes.base,
      },
      // Body
      body: {
        lg: primitiveTokens.typography.fontSizes.lg,
        md: primitiveTokens.typography.fontSizes.base,
        sm: primitiveTokens.typography.fontSizes.sm,
        xs: primitiveTokens.typography.fontSizes.xs,
        '2xs': primitiveTokens.typography.fontSizes['2xs'],
      },
      // UI
      ui: {
        button: primitiveTokens.typography.fontSizes.sm,
        label: primitiveTokens.typography.fontSizes.xs,
        caption: primitiveTokens.typography.fontSizes['2xs'],
        overline: primitiveTokens.typography.fontSizes['2xs'],
      },
    },
    fontWeight: {
      light: primitiveTokens.typography.fontWeights.light,
      normal: primitiveTokens.typography.fontWeights.normal,
      medium: primitiveTokens.typography.fontWeights.medium,
      semibold: primitiveTokens.typography.fontWeights.semibold,
      bold: primitiveTokens.typography.fontWeights.bold,
    },
    lineHeight: {
      tight: primitiveTokens.typography.lineHeights.tight,
      snug: primitiveTokens.typography.lineHeights.snug,
      normal: primitiveTokens.typography.lineHeights.normal,
      relaxed: primitiveTokens.typography.lineHeights.relaxed,
    },
    letterSpacing: {
      tighter: primitiveTokens.typography.letterSpacings.tighter,
      tight: primitiveTokens.typography.letterSpacings.tight,
      normal: primitiveTokens.typography.letterSpacings.normal,
      wide: primitiveTokens.typography.letterSpacings.wide,
      wider: primitiveTokens.typography.letterSpacings.wider,
    },
  },

  // Spacing Semantics
  spacing: {
    // Component internal spacing
    component: {
      xs: primitiveTokens.spacing[1],
      sm: primitiveTokens.spacing[2],
      md: primitiveTokens.spacing[3],
      lg: primitiveTokens.spacing[4],
      xl: primitiveTokens.spacing[6],
      '2xl': primitiveTokens.spacing[8],
    },
    // Layout spacing
    layout: {
      xs: primitiveTokens.spacing[2],
      sm: primitiveTokens.spacing[4],
      md: primitiveTokens.spacing[6],
      lg: primitiveTokens.spacing[8],
      xl: primitiveTokens.spacing[12],
      '2xl': primitiveTokens.spacing[16],
      '3xl': primitiveTokens.spacing[24],
    },
    // Inset/padding
    inset: {
      none: primitiveTokens.spacing[0],
      xs: primitiveTokens.spacing[2],
      sm: primitiveTokens.spacing[3],
      md: primitiveTokens.spacing[4],
      lg: primitiveTokens.spacing[6],
      xl: primitiveTokens.spacing[8],
    },
    // Gap
    gap: {
      none: primitiveTokens.spacing[0],
      xs: primitiveTokens.spacing[1],
      sm: primitiveTokens.spacing[2],
      md: primitiveTokens.spacing[3],
      lg: primitiveTokens.spacing[4],
      xl: primitiveTokens.spacing[6],
      '2xl': primitiveTokens.spacing[8],
    },
  },

  // Border Radius Semantics
  borderRadius: {
    none: primitiveTokens.borderRadius.none,
    sm: primitiveTokens.borderRadius.sm,
    DEFAULT: primitiveTokens.borderRadius.DEFAULT,
    md: primitiveTokens.borderRadius.md,
    lg: primitiveTokens.borderRadius.lg,
    xl: primitiveTokens.borderRadius.xl,
    '2xl': primitiveTokens.borderRadius['2xl'],
    '3xl': primitiveTokens.borderRadius['3xl'],
    full: primitiveTokens.borderRadius.full,
  },

  // Shadow Semantics
  shadow: {
    none: primitiveTokens.shadow.none,
    xs: primitiveTokens.shadow.xs,
    sm: primitiveTokens.shadow.sm,
    DEFAULT: primitiveTokens.shadow.DEFAULT,
    md: primitiveTokens.shadow.md,
    lg: primitiveTokens.shadow.lg,
    xl: primitiveTokens.shadow.xl,
    '2xl': primitiveTokens.shadow['2xl'],
    inner: primitiveTokens.shadow.inner,
    // Glow shadows
    glow: {
      cyan: primitiveTokens.shadow.glow.cyan,
      green: primitiveTokens.shadow.glow.green,
      amber: primitiveTokens.shadow.glow.amber,
      rose: primitiveTokens.shadow.glow.rose,
      violet: primitiveTokens.shadow.glow.violet,
    },
    // Panel-specific glows
    panel: {
      khalifa: primitiveTokens.shadow.glow.cyan,
      nour: primitiveTokens.shadow.glow.violet,
      office: primitiveTokens.shadow.glow.green,
      inbox: primitiveTokens.shadow.glow.amber,
    },
  },

  // Animation Semantics
  animation: {
    duration: {
      instant: primitiveTokens.animation.duration.instant,
      fastest: primitiveTokens.animation.duration.fastest,
      faster: primitiveTokens.animation.duration.faster,
      fast: primitiveTokens.animation.duration.fast,
      normal: primitiveTokens.animation.duration.normal,
      slow: primitiveTokens.animation.duration.slow,
      slower: primitiveTokens.animation.duration.slower,
      slowest: primitiveTokens.animation.duration.slowest,
    },
    easing: {
      linear: primitiveTokens.animation.easing.linear,
      in: primitiveTokens.animation.easing.in,
      out: primitiveTokens.animation.easing.out,
      inOut: primitiveTokens.animation.easing.inOut,
      spring: primitiveTokens.animation.easing.spring,
      bounce: primitiveTokens.animation.easing.bounce,
    },
  },

  // Z-Index Semantics
  zIndex: primitiveTokens.zIndex,

  // Breakpoint Semantics
  breakpoint: primitiveTokens.breakpoint,

  // Container Semantics
  container: primitiveTokens.container,
} as const;

export type SemanticTokens = typeof semanticTokens;