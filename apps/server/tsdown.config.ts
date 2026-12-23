import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: ['src/web.ts', 'src/worker.ts'],
  format: 'esm',
  platform: 'node',
  target: 'node24',
  outDir: 'dist',
  clean: true,
  dts: false,
  // Workspace packages export TypeScript source, so they are bundled in.
  // Everything from npm stays external and is installed on the host.
  deps: { alwaysBundle: [/^@inkframe(-ui)?\//] },
});
