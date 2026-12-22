import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { content } from './plugins/content'

export default defineConfig({
  // Relative paths, so that the site works at any address: GitHub Pages, nginx or a sub-directory.
  base: './',
  plugins: [content(), react()],
  test: { include: ['tests/**/*.test.ts'] },
})
