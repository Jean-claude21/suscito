import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const server = process.env.SUSCITO_API ?? 'http://localhost:8790';

export default defineConfig({
  plugins: [react()],
  // Everything is a file of ours: the policy of the page refuses what is written inside it.
  build: { assetsInlineLimit: 0 },
  server: {
    port: 5190,
    proxy: Object.fromEntries(
      ['/v1', '/auth', '/in', '/forms', '/mcp', '/machine', '/health'].map((path) => [
        path,
        { target: server, ws: path === '/v1' },
      ]),
    ),
  },
});
