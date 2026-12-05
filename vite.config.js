import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// En desarrollo, /api lo atiende el mismo handler que las funciones de Vercel (server/api.js).
const apiLocal = () => ({
  name: 'api-local',
  configureServer(server) {
    Object.assign(process.env, loadEnv('development', process.cwd(), ''));
    server.middlewares.use(async (req, res, next) => {
      if (!req.url.startsWith('/api/')) return next();
      const { handle } = await server.ssrLoadModule('/server/api.js');
      return handle(req, res);
    });
  },
});

export default defineConfig({
  plugins: [react(), apiLocal()],
  server: { port: 5173 },
});
