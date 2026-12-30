import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Config } from 'tailwindcss';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const config: Config = {
  darkMode: 'class',
  content: [
    path.join(__dirname, 'index.html'),
    path.join(__dirname, 'src/**/*.{ts,tsx}'),
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'Vazirmatn',
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          'Tahoma',
          'sans-serif',
        ],
        mono: [
          'JetBrains Mono',
          'Fira Code',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          'monospace',
        ],
      },
      colors: {
        // Superlab Emerald (Primary Breaking Bad Lab Green)
        brand: {
          50: '#ecfdf3',
          100: '#d1fae5',
          200: '#a7f3cb',
          300: '#6ee7a9',
          400: '#34c774',
          500: '#1fa358',
          600: '#178045',
          700: '#146638',
          800: '#13522f',
          900: '#114328',
          950: '#072616',
        },
        // Hazmat Amber / Ochre (Warnings, Dirty Save Bar, Highlights)
        hazmat: {
          50: '#fefce8',
          100: '#fef6c3',
          200: '#fde98a',
          300: '#fcd54d',
          400: '#f5c43d',
          500: '#e5a91a',
          600: '#c2860a',
          700: '#9a6309',
          800: '#7e4e0f',
          900: '#694012',
          950: '#3d2106',
        },
        // Blue Sky Crystal (Semantic Accent: WARP, Active Telemetry, DoH)
        crystal: {
          50: '#f0f9ff',
          100: '#e0f2fe',
          200: '#bae6fd',
          300: '#7dd3fc',
          400: '#38bdf8',
          500: '#0ea5e9',
          600: '#0284c7',
          700: '#0369a1',
          800: '#075985',
          900: '#0c4a6e',
          950: '#082f49',
        },
        // Lab Surface Neutrals (Obsidian-Olive Dark & Mineral Lab Paper Light)
        lab: {
          50: '#f4f6f1',
          100: '#e8ede4',
          200: '#d4ddd0',
          300: '#b3c2ae',
          400: '#849a80',
          500: '#5d745a',
          600: '#455943',
          700: '#2d3b2d',
          800: '#1c271f',
          850: '#141e18',
          900: '#0f1712',
          950: '#080d0a',
        },
      },
      boxShadow: {
        glass: '0 6px 24px -4px rgba(15, 27, 20, 0.06), 0 1px 2px rgba(15, 27, 20, 0.04)',
        'glass-dark': '0 10px 30px -6px rgba(0, 0, 0, 0.5), 0 1px 0 rgba(52, 199, 116, 0.08) inset',
        'lab-glow': '0 0 0 1px rgba(52, 199, 116, 0.25), 0 8px 24px -6px rgba(31, 163, 88, 0.28)',
        'hazmat-glow': '0 0 0 1px rgba(245, 196, 61, 0.35), 0 12px 32px -6px rgba(0, 0, 0, 0.45)',
      },
    },
  },
  plugins: [],
};

export default config;
