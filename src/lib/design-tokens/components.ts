/**
 * Component Design Tokens - Component-Specific Values
 * Layer 3: Component (component-specific tokens)
 * These are the final tokens used directly in components
 */

import { semanticTokens } from './semantic';

export const componentTokens = {
  // Button Component
  button: {
    // Base
    base: {
      fontFamily: semanticTokens.typography.fontFamily.sans,
      fontSize: semanticTokens.typography.fontSize.ui.button,
      fontWeight: semanticTokens.typography.fontWeight.medium,
      lineHeight: semanticTokens.typography.lineHeight.normal,
      letterSpacing: semanticTokens.typography.letterSpacing.wide,
      borderRadius: semanticTokens.borderRadius.lg,
      paddingX: semanticTokens.spacing.component.md,
      paddingY: semanticTokens.spacing.component.sm,
      gap: semanticTokens.spacing.gap.sm,
      transition: 'all 150ms cubic-bezier(0.4, 0, 0.2, 1)',
    },
    // Variants
    variant: {
      // Primary - Cyan brand
      primary: {
        bg: semanticTokens.color.brand.primary,
        bgHover: semanticTokens.color.brand.primaryHover,
        bgActive: semanticTokens.color.brand.primaryActive,
        fg: semanticTokens.color.foreground.inverse,
        border: 'none',
        shadow: semanticTokens.shadow.glow.cyan,
        shadowHover: '0 0 30px rgb(6 182 212 / 0.5), 0 0 60px rgb(6 182 212 / 0.3)',
      },
      // Secondary - Violet
      secondary: {
        bg: semanticTokens.color.background.tertiary,
        bgHover: semanticTokens.color.background.hover,
        bgActive: semanticTokens.color.background.active,
        fg: semanticTokens.color.foreground.primary,
        border: `1px solid ${semanticTokens.color.border.primary}`,
        shadow: semanticTokens.shadow.none,
      },
      // Outline - Border only
      outline: {
        bg: 'transparent',
        bgHover: semanticTokens.color.background.hover,
        bgActive: semanticTokens.color.background.active,
        fg: semanticTokens.color.foreground.primary,
        border: `1px solid ${semanticTokens.color.border.primary}`,
        shadow: semanticTokens.shadow.none,
      },
      // Ghost - No border, no bg
      ghost: {
        bg: 'transparent',
        bgHover: semanticTokens.color.background.hover,
        bgActive: semanticTokens.color.background.active,
        fg: semanticTokens.color.foreground.secondary,
        border: 'none',
        shadow: semanticTokens.shadow.none,
      },
      // Destructive - Rose
      destructive: {
        bg: semanticTokens.color.status.error.border,
        bgHover: semanticTokens.color.status.error.fg,
        bgActive: semanticTokens.color.status.error.border,
        fg: semanticTokens.color.foreground.inverse,
        border: 'none',
        shadow: semanticTokens.color.status.error.glow,
      },
      // Success - Green
      success: {
        bg: semanticTokens.color.status.success.border,
        bgHover: semanticTokens.color.status.success.fg,
        bgActive: semanticTokens.color.status.success.border,
        fg: semanticTokens.color.foreground.inverse,
        border: 'none',
        shadow: semanticTokens.color.status.success.glow,
      },
      // Panel-specific
      khalifa: {
        bg: semanticTokens.color.panel.khalifa.bg,
        bgHover: semanticTokens.color.background.hover,
        bgActive: semanticTokens.color.background.active,
        fg: semanticTokens.color.foreground.primary,
        border: `1px solid ${semanticTokens.color.panel.khalifa.border}`,
        shadow: semanticTokens.color.panel.khalifa.glow,
      },
      nour: {
        bg: semanticTokens.color.panel.nour.bg,
        bgHover: semanticTokens.color.background.hover,
        bgActive: semanticTokens.color.background.active,
        fg: semanticTokens.color.foreground.primary,
        border: `1px solid ${semanticTokens.color.panel.nour.border}`,
        shadow: semanticTokens.color.panel.nour.glow,
      },
    },
    // Sizes
    size: {
      xs: {
        fontSize: semanticTokens.typography.fontSize.ui.caption,
        paddingX: semanticTokens.spacing.component.xs,
        paddingY: '0.125rem',
        gap: semanticTokens.spacing.gap.xs,
        borderRadius: semanticTokens.borderRadius.md,
      },
      sm: {
        fontSize: semanticTokens.typography.fontSize.ui.label,
        paddingX: semanticTokens.spacing.component.sm,
        paddingY: semanticTokens.spacing.component.xs,
        gap: semanticTokens.spacing.gap.xs,
        borderRadius: semanticTokens.borderRadius.md,
      },
      md: {
        fontSize: semanticTokens.typography.fontSize.ui.button,
        paddingX: semanticTokens.spacing.component.md,
        paddingY: semanticTokens.spacing.component.sm,
        gap: semanticTokens.spacing.gap.sm,
        borderRadius: semanticTokens.borderRadius.lg,
      },
      lg: {
        fontSize: semanticTokens.typography.fontSize.body.sm,
        paddingX: semanticTokens.spacing.component.lg,
        paddingY: semanticTokens.spacing.component.md,
        gap: semanticTokens.spacing.gap.md,
        borderRadius: semanticTokens.borderRadius.xl,
      },
      xl: {
        fontSize: semanticTokens.typography.fontSize.body.md,
        paddingX: semanticTokens.spacing.component.xl,
        paddingY: semanticTokens.spacing.component.lg,
        gap: semanticTokens.spacing.gap.lg,
        borderRadius: semanticTokens.borderRadius['2xl'],
      },
    },
    // States
    state: {
      disabled: {
        opacity: 0.5,
        cursor: 'not-allowed',
      },
      loading: {
        cursor: 'wait',
      },
      focus: {
        outline: 'none',
        ring: `2px solid ${semanticTokens.color.border.focus}`,
        ringOffset: '2px',
        ringOffsetColor: semanticTokens.color.background.primary,
      },
    },
  },

  // Card Component
  card: {
    base: {
      bg: semanticTokens.color.background.secondary,
      border: `1px solid ${semanticTokens.color.border.primary}`,
      borderRadius: semanticTokens.borderRadius.xl,
      padding: semanticTokens.spacing.component.lg,
      shadow: semanticTokens.shadow.lg,
      transition: 'all 200ms cubic-bezier(0.4, 0, 0.2, 1)',
    },
    variant: {
      default: {
        bg: semanticTokens.color.background.secondary,
        border: `1px solid ${semanticTokens.color.border.primary}`,
      },
      elevated: {
        bg: semanticTokens.color.background.tertiary,
        border: `1px solid ${semanticTokens.color.border.secondary}`,
        shadow: semanticTokens.shadow.xl,
      },
      outlined: {
        bg: 'transparent',
        border: `1px solid ${semanticTokens.color.border.primary}`,
        shadow: semanticTokens.shadow.none,
      },
      glass: {
        bg: 'rgba(17, 17, 17, 0.7)',
        border: `1px solid ${semanticTokens.color.border.secondary}`,
        backdropFilter: 'blur(20px)',
        shadow: semanticTokens.shadow.xl,
      },
      // Panel-specific cards
      khalifa: {
        bg: semanticTokens.color.panel.khalifa.bg,
        border: `1px solid ${semanticTokens.color.panel.khalifa.border}`,
        shadow: semanticTokens.shadow.panel.khalifa,
      },
      nour: {
        bg: semanticTokens.color.panel.nour.bg,
        border: `1px solid ${semanticTokens.color.panel.nour.border}`,
        shadow: semanticTokens.shadow.panel.nour,
      },
      office: {
        bg: semanticTokens.color.panel.office.bg,
        border: `1px solid ${semanticTokens.color.panel.office.border}`,
        shadow: semanticTokens.shadow.panel.office,
      },
      inbox: {
        bg: semanticTokens.color.panel.inbox.bg,
        border: `1px solid ${semanticTokens.color.panel.inbox.border}`,
        shadow: semanticTokens.shadow.panel.inbox,
      },
    },
    interactive: {
      hover: {
        border: `1px solid ${semanticTokens.color.border.accent}`,
        shadow: semanticTokens.shadow.glow.cyan,
        transform: 'translateY(-2px)',
      },
      active: {
        transform: 'translateY(0)',
      },
    },
  },

  // Input Component
  input: {
    base: {
      fontFamily: semanticTokens.typography.fontFamily.sans,
      fontSize: semanticTokens.typography.fontSize.body.sm,
      fontWeight: semanticTokens.typography.fontWeight.normal,
      lineHeight: semanticTokens.typography.lineHeight.normal,
      bg: semanticTokens.color.background.tertiary,
      fg: semanticTokens.color.foreground.primary,
      placeholder: semanticTokens.color.foreground.tertiary,
      border: `1px solid ${semanticTokens.color.border.primary}`,
      borderRadius: semanticTokens.borderRadius.lg,
      paddingX: semanticTokens.spacing.component.md,
      paddingY: semanticTokens.spacing.component.sm,
      transition: 'all 150ms cubic-bezier(0.4, 0, 0.2, 1)',
    },
    state: {
      hover: {
        border: `1px solid ${semanticTokens.color.border.secondary}`,
      },
      focus: {
        border: `1px solid ${semanticTokens.color.border.focus}`,
        boxShadow: `0 0 0 3px ${semanticTokens.color.brand.primary}33`,
        outline: 'none',
      },
      error: {
        border: `1px solid ${semanticTokens.color.border.error}`,
        boxShadow: `0 0 0 3px ${semanticTokens.color.status.error.border}33`,
      },
      disabled: {
        bg: semanticTokens.color.background.disabled,
        fg: semanticTokens.color.foreground.disabled,
        border: `1px solid ${semanticTokens.color.border.disabled}`,
        cursor: 'not-allowed',
      },
    },
  },

  // Badge/Tag Component
  badge: {
    base: {
      fontFamily: semanticTokens.typography.fontFamily.sans,
      fontSize: semanticTokens.typography.fontSize.ui.caption,
      fontWeight: semanticTokens.typography.fontWeight.medium,
      lineHeight: semanticTokens.typography.lineHeight.normal,
      letterSpacing: semanticTokens.typography.letterSpacing.wide,
      borderRadius: semanticTokens.borderRadius.full,
      paddingX: semanticTokens.spacing.component.sm,
      paddingY: '0.125rem',
      gap: semanticTokens.spacing.gap.xs,
    },
    variant: {
      default: {
        bg: semanticTokens.color.background.tertiary,
        fg: semanticTokens.color.foreground.secondary,
        border: `1px solid ${semanticTokens.color.border.primary}`,
      },
      primary: {
        bg: semanticTokens.color.brand.primary,
        fg: semanticTokens.color.foreground.inverse,
      },
      success: {
        bg: semanticTokens.color.status.success.bg,
        fg: semanticTokens.color.status.success.fg,
        border: `1px solid ${semanticTokens.color.status.success.border}`,
      },
      warning: {
        bg: semanticTokens.color.status.warning.bg,
        fg: semanticTokens.color.status.warning.fg,
        border: `1px solid ${semanticTokens.color.status.warning.border}`,
      },
      error: {
        bg: semanticTokens.color.status.error.bg,
        fg: semanticTokens.color.status.error.fg,
        border: `1px solid ${semanticTokens.color.status.error.border}`,
      },
      info: {
        bg: semanticTokens.color.status.info.bg,
        fg: semanticTokens.color.status.info.fg,
        border: `1px solid ${semanticTokens.color.status.info.border}`,
      },
      processing: {
        bg: semanticTokens.color.status.processing.bg,
        fg: semanticTokens.color.status.processing.fg,
        border: `1px solid ${semanticTokens.color.status.processing.border}`,
      },
      // Panel-specific
      khalifa: {
        bg: semanticTokens.color.panel.khalifa.bg,
        fg: semanticTokens.color.panel.khalifa.accent,
        border: `1px solid ${semanticTokens.color.panel.khalifa.border}`,
      },
      nour: {
        bg: semanticTokens.color.panel.nour.bg,
        fg: semanticTokens.color.panel.nour.accent,
        border: `1px solid ${semanticTokens.color.panel.nour.border}`,
      },
      office: {
        bg: semanticTokens.color.panel.office.bg,
        fg: semanticTokens.color.panel.office.accent,
        border: `1px solid ${semanticTokens.color.panel.office.border}`,
      },
    },
    size: {
      sm: {
        fontSize: semanticTokens.typography.fontSize.ui.caption,
        paddingX: semanticTokens.spacing.component.xs,
        paddingY: '0.0625rem',
      },
      md: {
        fontSize: semanticTokens.typography.fontSize.ui.label,
        paddingX: semanticTokens.spacing.component.sm,
        paddingY: '0.125rem',
      },
      lg: {
        fontSize: semanticTokens.typography.fontSize.ui.button,
        paddingX: semanticTokens.spacing.component.md,
        paddingY: semanticTokens.spacing.component.xs,
      },
    },
  },

  // Avatar Component
  avatar: {
    size: {
      xs: '1.5rem',   // 24px
      sm: '2rem',     // 32px
      md: '2.5rem',   // 40px
      lg: '3rem',     // 48px
      xl: '4rem',     // 64px
      '2xl': '5rem',  // 80px
    },
    borderRadius: semanticTokens.borderRadius.full,
    border: `2px solid ${semanticTokens.color.border.primary}`,
    ring: `2px solid ${semanticTokens.color.background.primary}`,
  },

  // Table Component
  table: {
    container: {
      borderRadius: semanticTokens.borderRadius.xl,
      border: `1px solid ${semanticTokens.color.border.primary}`,
      overflow: 'hidden',
    },
    header: {
      bg: semanticTokens.color.background.tertiary,
      fg: semanticTokens.color.foreground.secondary,
      fontSize: semanticTokens.typography.fontSize.ui.label,
      fontWeight: semanticTokens.typography.fontWeight.semibold,
      paddingX: semanticTokens.spacing.component.md,
      paddingY: semanticTokens.spacing.component.sm,
      borderBottom: `1px solid ${semanticTokens.color.border.primary}`,
    },
    row: {
      bg: semanticTokens.color.background.secondary,
      fg: semanticTokens.color.foreground.primary,
      fontSize: semanticTokens.typography.fontSize.body.sm,
      paddingX: semanticTokens.spacing.component.md,
      paddingY: semanticTokens.spacing.component.sm,
      borderBottom: `1px solid ${semanticTokens.color.border.primary}`,
      transition: 'background-color 150ms ease',
    },
    rowHover: {
      bg: semanticTokens.color.background.hover,
    },
    rowStriped: {
      bg: semanticTokens.color.background.tertiary,
    },
    cell: {
      paddingX: semanticTokens.spacing.component.md,
      paddingY: semanticTokens.spacing.component.sm,
    },
  },

  // Tabs Component
  tabs: {
    container: {
      borderBottom: `1px solid ${semanticTokens.color.border.primary}`,
      gap: semanticTokens.spacing.gap.xs,
    },
    trigger: {
      base: {
        fontFamily: semanticTokens.typography.fontFamily.sans,
        fontSize: semanticTokens.typography.fontSize.ui.button,
        fontWeight: semanticTokens.typography.fontWeight.medium,
        fg: semanticTokens.color.foreground.tertiary,
        paddingX: semanticTokens.spacing.component.md,
        paddingY: semanticTokens.spacing.component.sm,
        borderRadius: semanticTokens.borderRadius.md,
        transition: 'all 150ms cubic-bezier(0.4, 0, 0.2, 1)',
        border: 'none',
        bg: 'transparent',
      },
      active: {
        fg: semanticTokens.color.brand.primary,
        bg: semanticTokens.color.background.hover,
      },
      hover: {
        fg: semanticTokens.color.foreground.primary,
        bg: semanticTokens.color.background.hover,
      },
      disabled: {
        fg: semanticTokens.color.foreground.disabled,
        cursor: 'not-allowed',
      },
    },
    indicator: {
      height: '2px',
      bg: semanticTokens.color.brand.primary,
      borderRadius: '2px 2px 0 0',
      transition: 'all 200ms cubic-bezier(0.4, 0, 0.2, 1)',
    },
  },

  // Sidebar/Navigation
  sidebar: {
    container: {
      bg: semanticTokens.color.background.primary,
      borderRight: `1px solid ${semanticTokens.color.border.primary}`,
      width: '16rem',
      minHeight: '100vh',
    },
    item: {
      base: {
        fontFamily: semanticTokens.typography.fontFamily.sans,
        fontSize: semanticTokens.typography.fontSize.body.sm,
        fontWeight: semanticTokens.typography.fontWeight.medium,
        fg: semanticTokens.color.foreground.secondary,
        paddingX: semanticTokens.spacing.component.md,
        paddingY: semanticTokens.spacing.component.sm,
        borderRadius: semanticTokens.borderRadius.lg,
        gap: semanticTokens.spacing.gap.sm,
        transition: 'all 150ms cubic-bezier(0.4, 0, 0.2, 1)',
      },
      active: {
        fg: semanticTokens.color.foreground.primary,
        bg: semanticTokens.color.background.hover,
        borderLeft: `3px solid ${semanticTokens.color.brand.primary}`,
      },
      hover: {
        fg: semanticTokens.color.foreground.primary,
        bg: semanticTokens.color.background.hover,
      },
    },
    group: {
      label: {
        fontSize: semanticTokens.typography.fontSize.ui.caption,
        fontWeight: semanticTokens.typography.fontWeight.semibold,
        fg: semanticTokens.color.foreground.tertiary,
        textTransform: 'uppercase',
        letterSpacing: semanticTokens.typography.letterSpacing.wider,
        paddingX: semanticTokens.spacing.component.md,
        paddingY: semanticTokens.spacing.component.xs,
        marginTop: semanticTokens.spacing.component.md,
      },
    },
  },

  // Modal/Dialog
  modal: {
    overlay: {
      bg: 'rgba(0, 0, 0, 0.8)',
      backdropFilter: 'blur(4px)',
    },
    container: {
      bg: semanticTokens.color.background.secondary,
      border: `1px solid ${semanticTokens.color.border.primary}`,
      borderRadius: semanticTokens.borderRadius['2xl'],
      padding: semanticTokens.spacing.component.xl,
      shadow: semanticTokens.shadow['2xl'],
      maxWidth: '32rem',
      width: '90vw',
      maxHeight: '90vh',
      overflow: 'auto',
    },
    header: {
      paddingBottom: semanticTokens.spacing.component.md,
      borderBottom: `1px solid ${semanticTokens.color.border.primary}`,
      marginBottom: semanticTokens.spacing.component.md,
    },
    title: {
      fontSize: semanticTokens.typography.fontSize.heading.h4,
      fontWeight: semanticTokens.typography.fontWeight.bold,
      fg: semanticTokens.color.foreground.primary,
    },
    description: {
      fontSize: semanticTokens.typography.fontSize.body.sm,
      fg: semanticTokens.color.foreground.secondary,
      marginTop: semanticTokens.spacing.component.xs,
    },
    content: {
      paddingY: semanticTokens.spacing.component.md,
    },
    footer: {
      paddingTop: semanticTokens.spacing.component.md,
      borderTop: `1px solid ${semanticTokens.color.border.primary}`,
      display: 'flex',
      justifyContent: 'flex-end',
      gap: semanticTokens.spacing.gap.sm,
    },
  },

  // Toast/Notification
  toast: {
    container: {
      bg: semanticTokens.color.background.secondary,
      border: `1px solid ${semanticTokens.color.border.primary}`,
      borderRadius: semanticTokens.borderRadius.xl,
      padding: semanticTokens.spacing.component.md,
      shadow: semanticTokens.shadow.xl,
      minWidth: '18rem',
      maxWidth: '24rem',
      gap: semanticTokens.spacing.gap.sm,
    },
    variant: {
      default: {
        borderLeft: `4px solid ${semanticTokens.color.brand.primary}`,
      },
      success: {
        borderLeft: `4px solid ${semanticTokens.color.status.success.border}`,
      },
      warning: {
        borderLeft: `4px solid ${semanticTokens.color.status.warning.border}`,
      },
      error: {
        borderLeft: `4px solid ${semanticTokens.color.status.error.border}`,
      },
      info: {
        borderLeft: `4px solid ${semanticTokens.color.status.info.border}`,
      },
    },
    title: {
      fontSize: semanticTokens.typography.fontSize.body.sm,
      fontWeight: semanticTokens.typography.fontWeight.semibold,
      fg: semanticTokens.color.foreground.primary,
    },
    description: {
      fontSize: semanticTokens.typography.fontSize.body.xs,
      fg: semanticTokens.color.foreground.secondary,
    },
  },

  // Progress/Loading
  progress: {
    track: {
      bg: semanticTokens.color.background.tertiary,
      borderRadius: semanticTokens.borderRadius.full,
      height: '0.5rem',
    },
    indicator: {
      bg: semanticTokens.color.brand.primary,
      borderRadius: semanticTokens.borderRadius.full,
      transition: 'width 300ms cubic-bezier(0.4, 0, 0.2, 1)',
    },
    indicatorVariant: {
      success: semanticTokens.color.status.success.border,
      warning: semanticTokens.color.status.warning.border,
      error: semanticTokens.color.status.error.border,
    },
  },

  // Skeleton/Placeholder
  skeleton: {
    base: {
      bg: 'linear-gradient(90deg, var(--color-neutral-800) 25%, var(--color-neutral-700) 50%, var(--color-neutral-800) 75%)',
      backgroundSize: '200% 100%',
      animation: 'shimmer 1.5s infinite',
      borderRadius: semanticTokens.borderRadius.md,
    },
    variant: {
      text: {
        height: '1rem',
        borderRadius: semanticTokens.borderRadius.sm,
      },
      circular: {
        borderRadius: semanticTokens.borderRadius.full,
      },
      rectangular: {
        borderRadius: semanticTokens.borderRadius.lg,
      },
    },
  },

  // Divider/Separator
  divider: {
    default: {
      borderColor: semanticTokens.color.border.primary,
      borderWidth: '1px',
      borderStyle: 'solid',
    },
    subtle: {
      borderColor: semanticTokens.color.border.secondary,
      borderWidth: '1px',
      borderStyle: 'solid',
    },
    accent: {
      borderColor: semanticTokens.color.border.accent,
      borderWidth: '1px',
      borderStyle: 'solid',
    },
    vertical: {
      borderLeftColor: semanticTokens.color.border.primary,
      borderLeftWidth: '1px',
      borderLeftStyle: 'solid',
      height: '100%',
    },
  },

  // Tooltip
  tooltip: {
    container: {
      bg: semanticTokens.color.background.tertiary,
      border: `1px solid ${semanticTokens.color.border.primary}`,
      borderRadius: semanticTokens.borderRadius.md,
      paddingX: semanticTokens.spacing.component.sm,
      paddingY: semanticTokens.spacing.component.xs,
      fontSize: semanticTokens.typography.fontSize.ui.caption,
      fg: semanticTokens.color.foreground.primary,
      shadow: semanticTokens.shadow.lg,
      maxWidth: '16rem',
    },
    arrow: {
      size: '0.5rem',
    },
  },

  dropdown: {
    trigger: {
      fontFamily: semanticTokens.typography.fontFamily.sans,
      fontSize: semanticTokens.typography.fontSize.body.md,
      fontWeight: semanticTokens.typography.fontWeight.normal,
      lineHeight: semanticTokens.typography.lineHeight.normal,
      bg: semanticTokens.color.background.secondary,
      fg: semanticTokens.color.foreground.primary,
      border: `1px solid ${semanticTokens.color.border.primary}`,
      borderRadius: semanticTokens.borderRadius.lg,
      paddingX: semanticTokens.spacing.component.md,
      paddingY: semanticTokens.spacing.component.sm,
      paddingRight: '2.5rem', // Space for chevron
    },
    content: {
      bg: semanticTokens.color.background.secondary,
      border: `1px solid ${semanticTokens.color.border.primary}`,
      borderRadius: semanticTokens.borderRadius.lg,
      shadow: semanticTokens.shadow.xl,
      padding: semanticTokens.spacing.component.xs,
      minWidth: '12rem',
      maxHeight: '24rem',
      overflow: 'auto',
    },
    item: {
      base: {
        fontSize: semanticTokens.typography.fontSize.body.sm,
        fg: semanticTokens.color.foreground.primary,
        paddingX: semanticTokens.spacing.component.md,
        paddingY: semanticTokens.spacing.component.sm,
        borderRadius: semanticTokens.borderRadius.md,
        gap: semanticTokens.spacing.gap.sm,
        transition: 'all 100ms ease',
      },
      hover: {
        bg: semanticTokens.color.background.hover,
        fg: semanticTokens.color.foreground.primary,
      },
      active: {
        bg: semanticTokens.color.brand.primary,
        fg: semanticTokens.color.foreground.inverse,
      },
      disabled: {
        fg: semanticTokens.color.foreground.disabled,
        cursor: 'not-allowed',
      },
    },
    divider: {
      borderTop: `1px solid ${semanticTokens.color.border.primary}`,
      margin: `${semanticTokens.spacing.component.xs} 0`,
    },
  },

  // Accordion
  accordion: {
    container: {
      border: `1px solid ${semanticTokens.color.border.primary}`,
      borderRadius: semanticTokens.borderRadius.xl,
      overflow: 'hidden',
    },
    item: {
      borderBottom: `1px solid ${semanticTokens.color.border.primary}`,
    },
    trigger: {
      base: {
        fontSize: semanticTokens.typography.fontSize.body.sm,
        fontWeight: semanticTokens.typography.fontWeight.medium,
        fg: semanticTokens.color.foreground.primary,
        padding: semanticTokens.spacing.component.md,
        width: '100%',
        textAlign: 'left',
        bg: 'transparent',
        border: 'none',
        gap: semanticTokens.spacing.gap.sm,
      },
      hover: {
        bg: semanticTokens.color.background.hover,
      },
    },
    content: {
      padding: semanticTokens.spacing.component.md,
      fg: semanticTokens.color.foreground.secondary,
      fontSize: semanticTokens.typography.fontSize.body.sm,
      lineHeight: semanticTokens.typography.lineHeight.relaxed,
    },
    icon: {
      transition: 'transform 200ms cubic-bezier(0.4, 0, 0.2, 1)',
      open: 'rotate(180deg)',
    },
  },
} as const;

export type ComponentTokens = typeof componentTokens;