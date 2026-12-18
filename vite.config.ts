import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          const fbConfigSrc = path.resolve(__dirname, 'firebase-applet-config.json');
          const fbConfigDist = path.resolve(distDir, 'firebase-applet-config.json');
          if (fs.existsSync(distDir) && fs.existsSync(fbConfigSrc)) {
            fs.copyFileSync(fbConfigSrc, fbConfigDist);
          }
        },
      },
      {
        name: 'inline-single-html',
        apply: 'build',
        enforce: 'post',
        generateBundle(_options, bundle) {
          const htmlAsset = bundle['index.html'];
          if (!htmlAsset || htmlAsset.type !== 'asset' || typeof htmlAsset.source !== 'string') {
            return;
          }
          let html = htmlAsset.source;
          for (const [fileName, chunk] of Object.entries(bundle)) {
            if (chunk.type === 'chunk' && fileName.endsWith('.js')) {
              const escapedFile = fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              const scriptTagRegex = new RegExp(
                `<script[^>]*type="module"[^>]*src="\\/${escapedFile}"[^>]*><\\/script>`
              );
              if (scriptTagRegex.test(html)) {
                html = html.replace(
                  scriptTagRegex,
                  () => `<script type="module">\n${chunk.code}\n</script>`
                );
                delete bundle[fileName];
              }
            }
          }
          htmlAsset.source = html;
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
