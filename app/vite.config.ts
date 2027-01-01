import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

// Only in the published build: the dev server needs inline scripts.
function contentSecurityPolicy(apiUrl: string): Plugin {
  const policy = [
    "default-src 'self'",
    `connect-src 'self' ${apiUrl}`,
    "img-src 'self' data: https://*.googleusercontent.com",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; ');
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' },
    ],
  };
}

export default defineConfig(({ command }) => {
  const apiUrl = process.env.VITE_API_URL;
  if (command === 'build' && !apiUrl) throw new Error('Set VITE_API_URL to the server address');
  return {
    base: './', // works under the repository sub-path on GitHub Pages
    cacheDir: '/tmp/vite',
    plugins: [react(), contentSecurityPolicy(apiUrl ?? '')],
    server: { fs: { allow: ['..'] } },
  };
});
