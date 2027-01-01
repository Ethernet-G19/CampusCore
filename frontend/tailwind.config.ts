import type { Config } from "tailwindcss";
import defaultTheme from "tailwindcss/defaultTheme";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        ui: {
          brand: "var(--ui-brand)",
          "brand-strong": "var(--ui-brand-strong)",
          "brand-pressed": "var(--ui-brand-pressed)",
          "on-brand": "var(--ui-on-brand)",
          ink: "var(--ui-ink)",
          muted: "var(--ui-muted)",
          surface: "var(--ui-surface)",
          canvas: "var(--ui-canvas)",
          subtle: "var(--ui-subtle)",
          tint: "var(--ui-tint)",
          border: "var(--ui-border)",
          "control-border": "var(--ui-control-border)",
          success: "var(--ui-success)",
          "success-surface": "var(--ui-success-surface)",
          error: "var(--ui-error)",
          "error-surface": "var(--ui-error-surface)",
          focus: "var(--ui-focus)",
        },
      },
      fontFamily: {
        ui: ["var(--font-inter)", "var(--font-geist-sans)", ...defaultTheme.fontFamily.sans],
      },
      fontSize: {
        "ui-title-sm": ["1.5625rem", "2rem"],
        "ui-title": ["1.9375rem", "2.5rem"],
        "ui-section": ["1.125rem", "1.5rem"],
        "ui-body": ["1rem", "1.5rem"],
        "ui-label": ["0.875rem", "1.25rem"],
        "ui-meta": ["0.75rem", "1rem"],
      },
      spacing: {
        "ui-gutter": "1rem",
        "ui-gutter-wide": "2rem",
        "ui-gutter-desktop": "2.5rem",
        "ui-control": "2.75rem",
        "ui-icon-sm": "1rem",
        "ui-icon": "1.25rem",
        "ui-icon-lg": "1.5rem",
      },
      borderRadius: {
        "ui-control": "0.75rem",
        "ui-panel": "1rem",
        "ui-card": "1.25rem",
      },
      boxShadow: {
        "ui-card": "var(--ui-shadow-card)",
      },
    },
  },
  plugins: [],
};
export default config;
