/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: { sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"], display: ["Sora", "Inter", "sans-serif"] },
      colors: {
        ink: { 950: "#05050d", 900: "#0a0a1a", 800: "#10102a", 700: "#181838" },
        brand: { purple: "#8b5cf6", blue: "#3b82f6", cyan: "#22d3ee" },
      },
      keyframes: {
        float: { "0%,100%": { transform: "translateY(0)" }, "50%": { transform: "translateY(-18px)" } },
        shimmer: { "100%": { transform: "translateX(100%)" } },
      },
      animation: { float: "float 9s ease-in-out infinite", shimmer: "shimmer 1.6s infinite" },
    },
  },
  plugins: [],
};
