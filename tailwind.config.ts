import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}", "./public/**/*.html"],
  theme: {
    extend: {
      colors: {
        accent: {
          50: "#f5fbff",
          100: "#e8f3ff",
          200: "#c8e3ff",
          300: "#95c8ff",
          400: "#53a9ff",
          500: "#0e89ff",
          600: "#0a6de0",
          700: "#0650b3",
          800: "#073f87",
          900: "#063268"
        }
      },
      boxShadow: {
        "soft": "0 10px 30px -12px rgba(11, 20, 45, 0.18)"
      }
    }
  },
  plugins: []
};

export default config;
