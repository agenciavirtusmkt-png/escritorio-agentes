import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// SINGLEFILE=1 gera um único index.html (usado para o preview).
export default defineConfig({
  plugins: process.env.SINGLEFILE ? [react(), viteSingleFile()] : [react()],
})
