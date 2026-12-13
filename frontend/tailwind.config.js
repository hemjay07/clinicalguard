/** @type {import('tailwindcss').Config} */

// Warm gray scale (replaces the default cool slate/neutral) for a considered,
// content-first aesthetic. Backgrounds are off-white, text is near-black-warm.
const warm = {
  // Direction A (design/TOKENS.css): 50 is the sheet, 100 the paper, 300 the hairline rule.
  50: "#FBF9F4",
  100: "#F3EFE6",
  200: "#E6DFD2",
  300: "#DCD4C4",
  400: "#A39B8C",
  500: "#6B655B", // 5.0:1 on the paper (#F3EFE6), 5.6:1 on the sheet (WCAG AA for small text)
  600: "#4A463F",
  700: "#3A3731",
  800: "#26231F",
  900: "#1A1A1A",
};

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"IBM Plex Sans"', "ui-sans-serif", "system-ui", "sans-serif"],
        serif: ['"Newsreader"', "ui-serif", "Georgia", "serif"],
        mono: ['"IBM Plex Mono"', "ui-monospace", "monospace"],
      },
      colors: {
        // The sheet colour: cards and white text on green read as paper, not screen white.
        white: "#FBF9F4",
        // Deeper, considered forest green.
        brand: {
          50: "#EEF4F1",
          100: "#D6E5DD",
          200: "#AECBBE",
          300: "#7FAB97",
          500: "#2F7259",
          600: "#28604B",
          700: "#1F4D3F",
          800: "#173B30",
          900: "#102A22",
        },
        // Muted gold/amber, used sparingly.
        accent: {
          400: "#CDA85A",
          500: "#B8923D",
          600: "#9A7A31",
          700: "#7C6228",
        },
        // Verdict colours for the checklist row: met, missed, flagged.
        // Each passes WCAG AA as text on paper and on white.
        signal: {
          met: "#1F6B4A",
          missed: "#A2321F",
          flag: "#7C6228",
        },
        neutral: warm,
        slate: warm,
      },
      // Two content widths: reading pages and wide pages.
      maxWidth: {
        read: "48rem",
        page: "72rem",
      },
    },
  },
  plugins: [],
};
