import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        /* ========================================
           New Design Token Colors (Semantic)
           ======================================== */
        // Neutral scale
        neutral: {
          0: "#FFFFFF",
          50: "#FAFAFA",
          100: "#F5F5F5",
          200: "#E5E5E5",
          300: "#D4D4D4",
          400: "#A3A3A3",
          500: "#737373",
          600: "#525252",
          700: "#404040",
          800: "#262626",
          900: "#171717",
          950: "#0A0A0A",
          1000: "#000000",
        },
        // Brand - Cyan
        cyan: {
          50: "#ECFEFF",
          100: "#CFFAFE",
          200: "#A5F3FC",
          300: "#67E8F9",
          400: "#22D3EE",
          500: "#06B6D4",
          600: "#0891B2",
          700: "#0E7490",
          800: "#155E75",
          900: "#164E63",
          950: "#083344",
        },
        // Brand - Green
        green: {
          50: "#F0FDF4",
          100: "#DCFCE7",
          200: "#BBF7D0",
          300: "#86EFAC",
          400: "#4ADE80",
          500: "#22C55E",
          600: "#16A34A",
          700: "#15803D",
          800: "#166534",
          900: "#14532D",
          950: "#052E16",
        },
        // Brand - Amber
        amber: {
          50: "#FFFAEB",
          100: "#FEF3C7",
          200: "#FDE68A",
          300: "#FCD34D",
          400: "#FBBF24",
          500: "#F59E0B",
          600: "#D97706",
          700: "#B45309",
          800: "#92400E",
          900: "#78350F",
          950: "#451A03",
        },
        // Brand - Rose
        rose: {
          50: "#FFF1F2",
          100: "#FFE4E6",
          200: "#FECDD3",
          300: "#FDA4AF",
          400: "#FB7185",
          500: "#F43F5E",
          600: "#E11D48",
          700: "#BE123C",
          800: "#9F1239",
          900: "#881337",
          950: "#4C0519",
        },
        // Brand - Violet
        violet: {
          50: "#F5F3FF",
          100: "#EDE9FE",
          200: "#DDD6FE",
          300: "#C4B5FD",
          400: "#A78BFA",
          500: "#8B5CF6",
          600: "#7C3AED",
          700: "#6D28D9",
          800: "#5B21B6",
          900: "#4C1D95",
          950: "#2E1065",
        },

        /* ========================================
           Legacy Colors (Backward Compatibility)
           ======================================== */
        ink: {
          950: "#080b10",
          900: "#0c1118",
          850: "#101722",
          800: "#141d2b",
          700: "#1c2839",
          600: "#26364b",
          500: "#3b4f6b",
          400: "#5d7391",
          300: "#8ba2bd",
          200: "#b9c9db",
          100: "#e2ebf5",
        },
        neon: {
          green: "#5ef2a0",
          cyan: "#5ee7f2",
          amber: "#f2c85e",
          rose: "#f25e8a",
          violet: "#a78bfa",
        },

        /* ========================================
           Semantic Color Aliases
           ======================================== */
        background: {
          primary: "var(--bg-primary)",
          secondary: "var(--bg-secondary)",
          tertiary: "var(--bg-tertiary)",
          inverse: "var(--bg-inverse)",
          accent: "var(--bg-accent)",
          hover: "var(--bg-hover)",
          active: "var(--bg-active)",
          disabled: "var(--bg-disabled)",
        },
        foreground: {
          primary: "var(--fg-primary)",
          secondary: "var(--fg-secondary)",
          tertiary: "var(--fg-tertiary)",
          inverse: "var(--fg-inverse)",
          accent: "var(--fg-accent)",
          muted: "var(--fg-muted)",
          disabled: "var(--fg-disabled)",
        },
        border: {
          primary: "var(--border-primary)",
          secondary: "var(--border-secondary)",
          accent: "var(--border-accent)",
          focus: "var(--border-focus)",
          error: "var(--border-error)",
          success: "var(--border-success)",
          warning: "var(--border-warning)",
          disabled: "var(--border-disabled)",
        },
        brand: {
          primary: "var(--brand-primary)",
          "primary-hover": "var(--brand-primary-hover)",
          "primary-active": "var(--brand-primary-active)",
          secondary: "var(--brand-secondary)",
          tertiary: "var(--brand-tertiary)",
        },
        status: {
          success: {
            bg: "var(--status-success-bg)",
            fg: "var(--status-success-fg)",
            border: "var(--status-success-border)",
            glow: "var(--status-success-glow)",
          },
          warning: {
            bg: "var(--status-warning-bg)",
            fg: "var(--status-warning-fg)",
            border: "var(--status-warning-border)",
            glow: "var(--status-warning-glow)",
          },
          error: {
            bg: "var(--status-error-bg)",
            fg: "var(--status-error-fg)",
            border: "var(--status-error-border)",
            glow: "var(--status-error-glow)",
          },
          info: {
            bg: "var(--status-info-bg)",
            fg: "var(--status-info-fg)",
            border: "var(--status-info-border)",
            glow: "var(--status-info-glow)",
          },
          processing: {
            bg: "var(--status-processing-bg)",
            fg: "var(--status-processing-fg)",
            border: "var(--status-processing-border)",
            glow: "var(--status-processing-glow)",
          },
        },
        panel: {
          khalifa: {
            bg: "var(--panel-khalifa-bg)",
            border: "var(--panel-khalifa-border)",
            accent: "var(--panel-khalifa-accent)",
            glow: "var(--panel-khalifa-glow)",
          },
          nour: {
            bg: "var(--panel-nour-bg)",
            border: "var(--panel-nour-border)",
            accent: "var(--panel-nour-accent)",
            glow: "var(--panel-nour-glow)",
          },
          office: {
            bg: "var(--panel-office-bg)",
            border: "var(--panel-office-border)",
            accent: "var(--panel-office-accent)",
            glow: "var(--panel-office-glow)",
          },
          inbox: {
            bg: "var(--panel-inbox-bg)",
            border: "var(--panel-inbox-border)",
            accent: "var(--panel-inbox-accent)",
            glow: "var(--panel-inbox-glow)",
          },
        },
      },

      fontFamily: {
        sans: ["var(--font-family-sans)"],
        mono: ["var(--font-family-mono)"],
        pixel: ["var(--font-family-pixel)"],
        display: ["var(--font-family-display)"],
        // Legacy
        arabic: ["Cairo", "Segoe UI", "Tahoma", "sans-serif"],
      },

      fontSize: {
        // Display (fluid)
        "display-xl": ["var(--font-size-5xl)", { lineHeight: "var(--line-height-tight)", letterSpacing: "var(--letter-spacing-tighter)" }],
        "display-lg": ["var(--font-size-4xl)", { lineHeight: "var(--line-height-tight)", letterSpacing: "var(--letter-spacing-tighter)" }],
        "display-md": ["var(--font-size-3xl)", { lineHeight: "var(--line-height-tight)", letterSpacing: "var(--letter-spacing-tight)" }],
        "display-sm": ["var(--font-size-2xl)", { lineHeight: "var(--line-height-snug)", letterSpacing: "var(--letter-spacing-tight)" }],

        // Heading
        h1: ["var(--font-size-4xl)", { lineHeight: "var(--line-height-tight)", letterSpacing: "var(--letter-spacing-tighter)" }],
        h2: ["var(--font-size-3xl)", { lineHeight: "var(--line-height-tight)", letterSpacing: "var(--letter-spacing-tight)" }],
        h3: ["var(--font-size-2xl)", { lineHeight: "var(--line-height-snug)", letterSpacing: "var(--letter-spacing-tight)" }],
        h4: ["var(--font-size-xl)", { lineHeight: "var(--line-height-snug)", letterSpacing: "var(--letter-spacing-normal)" }],
        h5: ["var(--font-size-lg)", { lineHeight: "var(--line-height-normal)", letterSpacing: "var(--letter-spacing-normal)" }],
        h6: ["var(--font-size-base)", { lineHeight: "var(--line-height-normal)", letterSpacing: "var(--letter-spacing-normal)" }],

        // Body (fluid)
        "body-lg": ["var(--font-size-lg)", { lineHeight: "var(--line-height-relaxed)" }],
        "body-md": ["var(--font-size-base)", { lineHeight: "var(--line-height-normal)" }],
        "body-sm": ["var(--font-size-sm)", { lineHeight: "var(--line-height-normal)" }],
        "body-xs": ["var(--font-size-xs)", { lineHeight: "var(--line-height-normal)" }],
        "body-2xs": ["var(--font-size-2xs)", { lineHeight: "var(--line-height-normal)" }],

        // UI
        "ui-button": ["var(--font-size-sm)", { lineHeight: "var(--line-height-normal)", letterSpacing: "var(--letter-spacing-wide)" }],
        "ui-label": ["var(--font-size-xs)", { lineHeight: "var(--line-height-normal)", letterSpacing: "var(--letter-spacing-wide)" }],
        "ui-caption": ["var(--font-size-2xs)", { lineHeight: "var(--line-height-normal)", letterSpacing: "var(--letter-spacing-wider)" }],
        "ui-overline": ["var(--font-size-2xs)", { lineHeight: "var(--line-height-normal)", letterSpacing: "var(--letter-spacing-widest)", textTransform: "uppercase" }],
      },

      fontWeight: {
        thin: "var(--font-weight-thin)",
        extralight: "var(--font-weight-extralight)",
        light: "var(--font-weight-light)",
        normal: "var(--font-weight-normal)",
        medium: "var(--font-weight-medium)",
        semibold: "var(--font-weight-semibold)",
        bold: "var(--font-weight-bold)",
        extrabold: "var(--font-weight-extrabold)",
        black: "var(--font-weight-black)",
      },

      lineHeight: {
        none: "var(--line-height-none)",
        tight: "var(--line-height-tight)",
        snug: "var(--line-height-snug)",
        normal: "var(--line-height-normal)",
        relaxed: "var(--line-height-relaxed)",
        loose: "var(--line-height-loose)",
      },

      letterSpacing: {
        tighter: "var(--letter-spacing-tighter)",
        tight: "var(--letter-spacing-tight)",
        normal: "var(--letter-spacing-normal)",
        wide: "var(--letter-spacing-wide)",
        wider: "var(--letter-spacing-wider)",
        widest: "var(--letter-spacing-widest)",
      },

      spacing: {
        // Component spacing
        "comp-xs": "var(--spacing-1)",
        "comp-sm": "var(--spacing-2)",
        "comp-md": "var(--spacing-3)",
        "comp-lg": "var(--spacing-4)",
        "comp-xl": "var(--spacing-6)",
        "comp-2xl": "var(--spacing-8)",

        // Layout spacing
        "layout-xs": "var(--spacing-2)",
        "layout-sm": "var(--spacing-4)",
        "layout-md": "var(--spacing-6)",
        "layout-lg": "var(--spacing-8)",
        "layout-xl": "var(--spacing-12)",
        "layout-2xl": "var(--spacing-16)",
        "layout-3xl": "var(--spacing-24)",

        // Inset
        "inset-none": "var(--spacing-0)",
        "inset-xs": "var(--spacing-2)",
        "inset-sm": "var(--spacing-3)",
        "inset-md": "var(--spacing-4)",
        "inset-lg": "var(--spacing-6)",
        "inset-xl": "var(--spacing-8)",

        // Gap
        "gap-none": "var(--spacing-0)",
        "gap-xs": "var(--spacing-1)",
        "gap-sm": "var(--spacing-2)",
        "gap-md": "var(--spacing-3)",
        "gap-lg": "var(--spacing-4)",
        "gap-xl": "var(--spacing-6)",
        "gap-2xl": "var(--spacing-8)",
      },

      borderRadius: {
        none: "var(--radius-none)",
        sm: "var(--radius-sm)",
        DEFAULT: "var(--radius-default)",
        md: "var(--radius-md)",
        lg: "var(--radius-lg)",
        xl: "var(--radius-xl)",
        "2xl": "var(--radius-2xl)",
        "3xl": "var(--radius-3xl)",
        full: "var(--radius-full)",
      },

      boxShadow: {
        none: "var(--shadow-none)",
        xs: "var(--shadow-xs)",
        sm: "var(--shadow-sm)",
        DEFAULT: "var(--shadow-default)",
        md: "var(--shadow-md)",
        lg: "var(--shadow-lg)",
        xl: "var(--shadow-xl)",
        "2xl": "var(--shadow-2xl)",
        inner: "var(--shadow-inner)",

        // Glow shadows
        "glow-cyan": "var(--shadow-glow-cyan)",
        "glow-green": "var(--shadow-glow-green)",
        "glow-amber": "var(--shadow-glow-amber)",
        "glow-rose": "var(--shadow-glow-rose)",
        "glow-violet": "var(--shadow-glow-violet)",

        // Panel glows
        "panel-khalifa": "var(--panel-khalifa-glow)",
        "panel-nour": "var(--panel-nour-glow)",
        "panel-office": "var(--panel-office-glow)",
        "panel-inbox": "var(--panel-inbox-glow)",

        // Legacy
        pixel: "0 0 0 2px #0c1118, 0 6px 0 0 #0c1118",
        glow: "0 0 24px rgba(94, 242, 160, 0.18)",
      },

      transitionDuration: {
        instant: "var(--duration-instant)",
        fastest: "var(--duration-fastest)",
        faster: "var(--duration-faster)",
        fast: "var(--duration-fast)",
        normal: "var(--duration-normal)",
        slow: "var(--duration-slow)",
        slower: "var(--duration-slower)",
        slowest: "var(--duration-slowest)",
      },

      transitionTimingFunction: {
        linear: "var(--easing-linear)",
        in: "var(--easing-in)",
        out: "var(--easing-out)",
        "in-out": "var(--easing-in-out)",
        spring: "var(--easing-spring)",
        bounce: "var(--easing-bounce)",
      },

      zIndex: {
        hide: "var(--z-hide)",
        base: "var(--z-base)",
        dropdown: "var(--z-dropdown)",
        sticky: "var(--z-sticky)",
        fixed: "var(--z-fixed)",
        "modal-backdrop": "var(--z-modal-backdrop)",
        modal: "var(--z-modal)",
        popover: "var(--z-popover)",
        tooltip: "var(--z-tooltip)",
        toast: "var(--z-toast)",
        max: "var(--z-max)",
      },

      screens: {
        sm: "var(--breakpoint-sm)",
        md: "var(--breakpoint-md)",
        lg: "var(--breakpoint-lg)",
        xl: "var(--breakpoint-xl)",
        "2xl": "var(--breakpoint-2xl)",
      },

      container: {
        sm: "var(--container-sm)",
        md: "var(--container-md)",
        lg: "var(--container-lg)",
        xl: "var(--container-xl)",
        "2xl": "var(--container-2xl)",
        full: "var(--container-full)",
        center: true,
        padding: {
          DEFAULT: "var(--spacing-4)",
          sm: "var(--spacing-6)",
          lg: "var(--spacing-8)",
          xl: "var(--spacing-10)",
          "2xl": "var(--spacing-12)",
        },
      },

      animation: {
        // Legacy
        blink: "blink 1.1s steps(2, start) infinite",
        float: "float 4s ease-in-out infinite",
        pulseSoft: "pulseSoft 2.4s ease-in-out infinite",

        // New
        "animate-in": "animate-in var(--duration-normal) var(--easing-out) forwards",
        "animate-out": "animate-out var(--duration-fast) var(--easing-in) forwards",
        shimmer: "shimmer 1.5s infinite",
        "pulse-slow": "pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "bounce-slow": "bounce 2s infinite",
        "spin-slow": "spin 3s linear infinite",
      },

      keyframes: {
        // Legacy
        blink: {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.25" },
        },
        float: {
          "0%, 100%": { transform: "translateY(0px)" },
          "50%": { transform: "translateY(-4px)" },
        },
        pulseSoft: {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.55" },
        },

        // New
        "animate-in": {
          from: { opacity: "0", transform: "translateY(4px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "animate-out": {
          from: { opacity: "1", transform: "translateY(0)" },
          to: { opacity: "0", transform: "translateY(-4px)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "200% 0" },
          "100%": { backgroundPosition: "-200% 0" },
        },
      },

      backgroundImage: {
        "gradient-radial": "radial-gradient(var(--tw-gradient-stops))",
        "gradient-conic": "conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))",
        "mesh-gradient": "linear-gradient(135deg, var(--tw-gradient-stops))",
        "office-floor": "linear-gradient(rgba(94, 231, 242, 0.055) 1px, transparent 1px), linear-gradient(90deg, rgba(94, 231, 242, 0.055) 1px, transparent 1px)",
      },

      backgroundSize: {
        "office-floor": "24px 24px",
      },
    },
  },
  plugins: [],
};

export default config;