import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// Base '/hometasks-solana/' no GitHub Pages; raiz ('/') na Vercel
// (a Vercel define VERCEL=1 durante o build). Sem isto os assets
// seriam pedidos em /hometasks-solana/assets/... e o app ficaria em branco.
const base = process.env.VERCEL ? '/' : '/hometasks-solana/'
export default defineConfig({
  base,
  plugins: [react(), tailwindcss()],
  server: {
    // Dev only: '/api/prices' é servido pelo proxy local
    // (server/proxy.mjs, `npm run proxy`), que chama a API Pro do
    // CoinGecko com a chave do servidor. Sem o proxy a rodar, o app cai
    // para a API pública (ver src/lib/prices.ts).
    proxy: {
      '/api/prices': 'http://127.0.0.1:8787',
    },
  },
})
