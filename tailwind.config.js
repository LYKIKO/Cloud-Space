export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        accent: '#2563EB',
        'accent-soft': '#EFF6FF',
        sidebar: '#F8FAFC',
        border: '#E5E7EB',
        'text-primary': '#111827',
        'text-secondary': '#64748B',
      },
    },
  },
  plugins: [],
};