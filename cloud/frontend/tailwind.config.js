/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx,js,jsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#F7F7F5",
        sidebar: "#FBFBFA",
        brand: {
          50: "#F0FDFA",
          100: "#CCFBF1",
          200: "#99F6E4",
          500: "#14B8A6",
          600: "#0D9488",
          700: "#0F766E",
          800: "#115E59",
          900: "#134E4A",
        },
        panel: {
          950: "#090D16",
          900: "#111827",
          850: "#182130",
          800: "#1F2937",
          700: "#374151",
          600: "#4B5563",
          400: "#9CA3AF",
          300: "#D1D5DB",
          200: "#E5E7EB",
          100: "#F3F4F6",
        },
      },
      boxShadow: {
        card: "0 1px 2px 0 rgb(15 23 42 / 0.04)",
        "card-hover": "0 4px 12px -2px rgb(15 23 42 / 0.06), 0 1px 3px -1px rgb(15 23 42 / 0.04)",
        "card-lg": "0 12px 28px -8px rgb(15 23 42 / 0.10), 0 4px 10px -4px rgb(15 23 42 / 0.05)",
        drawer: "-8px 0 32px -8px rgb(15 23 42 / 0.12)",
      },
      animation: {
        shimmer: "shimmer 1.8s linear infinite",
      },
      transitionTimingFunction: {
        "ease-out-expo": "cubic-bezier(0.16, 1, 0.3, 1)",
      },
    },
  },
  plugins: [],
};
