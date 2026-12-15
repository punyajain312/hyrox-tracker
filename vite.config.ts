import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base './' so the built app works from any folder or GitHub Pages path.
export default defineConfig({
  base: './',
  plugins: [react()],
  // Build date, sent with crash reports to tell versions apart.
  define: { __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16)) },
  test: { environment: 'node' },
} as never)
