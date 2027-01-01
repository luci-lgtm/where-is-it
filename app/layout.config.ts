import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { layoutService } from '../server/src/layout-service.ts';

// Opens the layout page at the address itself, instead of the app.
const layoutPage: Plugin = {
  name: 'layout-page',
  configureServer(server) {
    server.middlewares.use((request, _response, next) => {
      if (request.url === '/' || request.url?.startsWith('/?')) request.url = '/layout/index.html';
      next();
    });
  },
};

// Reads and saves the drawings, from the page's own address.
const drawings: Plugin = {
  name: 'layout-service',
  configureServer(server) {
    const handle = layoutService({
      plans: process.env.HOUSE_PLANS ?? '../house-plans',
      database: process.env.DB_PATH,
    });
    server.middlewares.use('/api/layout', (request, response) => void handle(request, response));
  },
};

// The local page for drawing furniture. It is never built or published.
export default defineConfig({
  appType: 'mpa', // an unknown address is an error, not the app
  cacheDir: '/tmp/vite-layout',
  plugins: [react(), layoutPage, drawings],
  server: {
    host: '0.0.0.0', // inside the container; compose.yaml publishes it on the laptop only
    port: 5174,
    strictPort: true,
    cors: false,
    // The project only: the drawings and the database are mounted outside it.
    fs: { allow: ['../app', '../shared', '../node_modules'] },
  },
});
