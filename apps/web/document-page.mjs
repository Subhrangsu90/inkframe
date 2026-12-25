/**
 * Runs after `ng build web`. Makes doc.html, the page that opens a document: the same
 * as index.csr.html, but it also names the files of the editor. The browser then loads
 * them at once, and not one after the other as each file mentions the next.
 */
import { readFile, writeFile } from 'node:fs/promises';

const dist = new URL('../../dist/web/', import.meta.url);
const { outputs } = JSON.parse(await readFile(new URL('browser-stats.json', dist), 'utf8'));

/** The built file of a source file, and everything it can't start without. */
const filesOf = (source) => {
  const entry = Object.keys(outputs).find((file) => outputs[file].entryPoint?.endsWith(source));
  if (!entry) throw new Error(`The build has no file of its own for ${source}.`);
  const files = new Set([entry]);
  for (const file of files) {
    for (const { path, kind } of outputs[file].imports) {
      if (kind === 'import-statement' && path in outputs) files.add(path);
    }
  }
  return files;
};

const first = filesOf('apps/web/src/main.ts');
const links = [...filesOf('features/editor/editor.routes.ts')]
  .filter((file) => !first.has(file))
  .map((file) => `<link rel="modulepreload" href="${file}">`);

const page = await readFile(new URL('browser/index.csr.html', dist), 'utf8');
if (!page.includes('</head>')) throw new Error('index.csr.html has no </head>.');
await writeFile(
  new URL('browser/doc.html', dist),
  page.replace('</head>', `${links.join('')}</head>`),
);
console.log(`doc.html names ${links.length} files of the editor.`);
