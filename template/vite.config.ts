import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import svgr from 'vite-plugin-svgr';

const resolvePath = (relativePath: string) => fileURLToPath(new URL(relativePath, import.meta.url));

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  base: command === 'build' ? './' : '/',
  plugins: [
    svgr(),
    react({
      jsxImportSource: 'custom-jsx',
    }),
  ],
  resolve: {
    alias: {
      'custom-jsx/jsx-runtime': resolvePath('./src/jsx/jsx-runtime.ts'),
      'custom-jsx/jsx-dev-runtime': resolvePath('./src/jsx/jsx-dev-runtime.ts'),
      '@img': resolvePath('./public/img'),
      '@': resolvePath('./src'),
      public: resolvePath('./public'),
    },
  },
}));
