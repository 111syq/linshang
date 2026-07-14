import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}", "./tests/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          950: "#061b36",
          900: "#092649",
          800: "#0d3563"
        },
        bank: {
          50: "#eff6ff",
          100: "#dbeafe",
          500: "#1d6ff2",
          600: "#155bd4",
          700: "#1249a8"
        }
      },
      boxShadow: {
        soft: "0 10px 30px rgba(15, 23, 42, 0.08)"
      }
    }
  },
  plugins: []
};

export default config;
