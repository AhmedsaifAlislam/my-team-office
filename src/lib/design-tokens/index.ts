/**
 * Design Tokens - Main Entry Point
 * Three-layer token architecture: Primitives → Semantic → Component
 */

export { primitiveTokens } from './primitives';
export { semanticTokens } from './semantic';
export { componentTokens } from './components';

export type { PrimitiveTokens } from './primitives';
export type { SemanticTokens } from './semantic';
export type { ComponentTokens } from './components';

/**
 * Generate CSS Custom Properties from tokens
 * Use this in global CSS or Tailwind config
 */
export function generateCSSVariables(): string {
  const primitives = primitiveTokens;
  let css = ':root {\n';

  // Color primitives
  css += '  /* Color Primitives */\n';
  Object.entries(primitives.color.neutral).forEach(([key, value]) => {
    css += `  --color-neutral-${key}: ${value};\n`;
  });
  Object.entries(primitives.color.brand).forEach(([brand, shades]) => {
    Object.entries(shades).forEach(([key, value]) => {
      css += `  --color-${brand}-${key}: ${value};\n`;
    });
  });

  // Typography primitives
  css += '\n  /* Typography Primitives */\n';
  Object.entries(primitives.typography.fontSizes).forEach(([key, value]) => {
    css += `  --font-size-${key}: ${value};\n`;
  });
  Object.entries(primitives.typography.fontWeights).forEach(([key, value]) => {
    css += `  --font-weight-${key}: ${value};\n`;
  });
  Object.entries(primitives.typography.lineHeights).forEach(([key, value]) => {
    css += `  --line-height-${key}: ${value};\n`;
  });
  Object.entries(primitives.typography.letterSpacings).forEach(([key, value]) => {
    css += `  --letter-spacing-${key}: ${value};\n`;
  });

  // Spacing primitives
  css += '\n  /* Spacing Primitives */\n';
  Object.entries(primitives.spacing).forEach(([key, value]) => {
    css += `  --spacing-${key}: ${value};\n`;
  });

  // Border radius
  css += '\n  /* Border Radius Primitives */\n';
  Object.entries(primitives.borderRadius).forEach(([key, value]) => {
    css += `  --radius-${key}: ${value};\n`;
  });

  // Shadows
  css += '\n  /* Shadow Primitives */\n';
  Object.entries(primitives.shadow).forEach(([key, value]) => {
    if (typeof value === 'string' && !key.startsWith('glow')) {
      css += `  --shadow-${key}: ${value};\n`;
    }
  });
  Object.entries(primitives.shadow.glow).forEach(([key, value]) => {
    css += `  --shadow-glow-${key}: ${value};\n`;
  });

  // Animation
  css += '\n  /* Animation Primitives */\n';
  Object.entries(primitives.animation.duration).forEach(([key, value]) => {
    css += `  --duration-${key}: ${value};\n`;
  });
  Object.entries(primitives.animation.easing).forEach(([key, value]) => {
    css += `  --easing-${key}: ${value};\n`;
  });

  // Z-index
  css += '\n  /* Z-Index Primitives */\n';
  Object.entries(primitives.zIndex).forEach(([key, value]) => {
    css += `  --z-${key}: ${value};\n`;
  });

  // Breakpoints
  css += '\n  /* Breakpoint Primitives */\n';
  Object.entries(primitives.breakpoint).forEach(([key, value]) => {
    css += `  --breakpoint-${key}: ${value};\n`;
  });

  css += '}\n\n';

  // Semantic color variables
  const semantic = semanticTokens;
  css += '/* Semantic Color Variables */\n';
  css += ':root {\n';

  Object.entries(semantic.color.background).forEach(([key, value]) => {
    css += `  --bg-${key}: ${value};\n`;
  });
  Object.entries(semantic.color.foreground).forEach(([key, value]) => {
    css += `  --fg-${key}: ${value};\n`;
  });
  Object.entries(semantic.color.border).forEach(([key, value]) => {
    css += `  --border-${key}: ${value};\n`;
  });
  Object.entries(semantic.color.brand).forEach(([key, value]) => {
    css += `  --brand-${key}: ${value};\n`;
  });

  // Status colors
  Object.entries(semantic.color.status).forEach(([status, colors]) => {
    Object.entries(colors).forEach(([key, value]) => {
      css += `  --status-${status}-${key}: ${value};\n`;
    });
  });

  // Panel colors
  Object.entries(semantic.color.panel).forEach(([panel, colors]) => {
    Object.entries(colors).forEach(([key, value]) => {
      css += `  --panel-${panel}-${key}: ${value};\n`;
    });
  });

  css += '}\n\n';

  // Dark mode (already default)
  css += '@media (prefers-color-scheme: dark) {\n';
  css += '  :root {\n';
  css += '    /* Dark mode is default, but can override if needed */\n';
  css += '  }\n';
  css += '}\n\n';

  // Light mode override
  css += '@media (prefers-color-scheme: light) {\n';
  css += '  :root {\n';
  css += '    --bg-primary: var(--color-neutral-50);\n';
  css += '    --bg-secondary: var(--color-neutral-100);\n';
  css += '    --bg-tertiary: var(--color-neutral-200);\n';
  css += '    --fg-primary: var(--color-neutral-950);\n';
  css += '    --fg-secondary: var(--color-neutral-600);\n';
  css += '    --fg-tertiary: var(--color-neutral-500);\n';
  css += '    --border-primary: var(--color-neutral-300);\n';
  css += '    --border-secondary: var(--color-neutral-400);\n';
  css += '  }\n';
  css += '}\n';

  return css;
}

/**
 * Tailwind theme configuration from tokens
 */
export const tailwindTheme = {
  colors: {
    // Neutral
    neutral: primitiveTokens.color.neutral,
    // Brand colors
    cyan: primitiveTokens.color.brand.cyan,
    violet: primitiveTokens.color.brand.violet,
    // Semantic backgrounds
    background: semanticTokens.color.background,
    foreground: semanticTokens.color.foreground,
    border: semanticTokens.color.border,
    brand: semanticTokens.color.brand,
    status: semanticTokens.color.status,
    panel: semanticTokens.color.panel,
  },
  fontFamily: {
    sans: semanticTokens.typography.fontFamily.sans,
    mono: semanticTokens.typography.fontFamily.mono,
    pixel: semanticTokens.typography.fontFamily.pixel,
    display: semanticTokens.typography.fontFamily.display,
  },
  fontSize: semanticTokens.typography.fontSize,
  fontWeight: semanticTokens.typography.fontWeight,
  lineHeight: semanticTokens.typography.lineHeight,
  letterSpacing: semanticTokens.typography.letterSpacing,
  spacing: semanticTokens.spacing.layout,
  borderRadius: semanticTokens.borderRadius,
  boxShadow: {
    ...semanticTokens.shadow,
    glow: semanticTokens.shadow.glow,
    panel: semanticTokens.shadow.panel,
  },
  transitionDuration: semanticTokens.animation.duration,
  transitionTimingFunction: semanticTokens.animation.easing,
  zIndex: semanticTokens.zIndex,
  screens: semanticTokens.breakpoint,
  container: semanticTokens.container,
} as const;

// Re-export primitives for tailwind
import { primitiveTokens } from './primitives';
import { semanticTokens } from './semantic';