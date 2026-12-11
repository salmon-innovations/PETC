/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx,js,jsx}"],
  theme: {
    extend: {
      colors: {
        panel: {
          950: "#060b17",
          900: "#090f1e",
          850: "#0f172a",
          800: "#1e293b",
          700: "#334155",
          600: "#475569",
          400: "#94a3b8",
          300: "#cbd5e1",
          200: "#e2e8f0",
          100: "#f1f5f9",
        },
      },
      boxShadow: {
        "glow-emerald": "0 0 12px 2px rgba(52,211,153,0.3)",
        "glow-amber":   "0 0 12px 2px rgba(251,191,36,0.28)",
        "glow-sky":     "0 0 12px 2px rgba(56,189,248,0.28)",
        card:           "0 1px 3px 0 rgb(15 23 42 / 0.06), 0 1px 2px -1px rgb(15 23 42 / 0.06)",
        "card-lg":      "0 10px 25px -5px rgb(15 23 42 / 0.08), 0 4px 10px -4px rgb(15 23 42 / 0.05)",
      },
      animation: {
        "pulse-slow": "pulse 3s ease-in-out infinite",
        glow:         "pulse-glow 2s ease-in-out infinite",
        shimmer:      "shimmer 2s linear infinite",
        float:        "float 6s ease-in-out infinite",
      },
      keyframes: {
        float: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%":      { transform: "translateY(-8px)" },
        },
      },
      transitionTimingFunction: {
        "bounce-sm": "cubic-bezier(0.34, 1.56, 0.64, 1)",
      },
    },
  },
  plugins: [],
};
