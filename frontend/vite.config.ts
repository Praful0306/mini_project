import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:5050',
      '/predict': 'http://127.0.0.1:5050',
      '/hospitals': 'http://127.0.0.1:5050',
      '/performance': 'http://127.0.0.1:5050',
      '/legacy': 'http://127.0.0.1:5050',
    },
  },
})
