import { gzipSync } from 'node:zlib';

import { defineConfig, type Plugin } from 'vite';

/** Fails the build when the shipped JavaScript outgrows the budget in docs/GDD.md. */
function bundleBudget(maxKb: number): Plugin {
  return {
    name: 'bundle-budget',
    apply: 'build',
    generateBundle(_options, bundle) {
      let total = 0;
      for (const output of Object.values(bundle)) {
        if (output.type === 'chunk') total += gzipSync(output.code).length;
      }
      const kb = total / 1024;
      if (kb > maxKb) this.error(`JavaScript is ${kb.toFixed(0)} kB gzipped, over the ${maxKb} kB budget`);
      this.info(`JavaScript: ${kb.toFixed(0)} kB gzipped of ${maxKb} kB`);
    }
  };
}

export default defineConfig({
  plugins: [bundleBudget(300)],
  worker: { format: 'es' },
  server: { host: true, port: 5173 },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 }
});
