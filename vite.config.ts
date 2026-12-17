
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Set MUSYNC_SERVER (for example http://localhost:3737) to develop against a running Musync server.
  server: process.env.MUSYNC_SERVER ? { proxy: { '/api': process.env.MUSYNC_SERVER } } : undefined,
})
