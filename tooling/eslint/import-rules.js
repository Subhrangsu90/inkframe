// @ts-check
// The import rules from the product plan, section 4.2. Each area may import only
// the workspace packages listed for it. No package imports an app.
import { createNodeResolver, importX } from 'eslint-plugin-import-x';

/**
 * Reaching into another package or app by a relative path (`../../convert/src`)
 * would skip the rules below, so it is never allowed: import a package by name.
 * @type {import('eslint').Linter.Config}
 */
export const noRelativePackages = {
  files: ['**/*.{js,ts}'],
  plugins: { 'import-x': /** @type {any} */ (importX) },
  settings: {
    'import-x/resolver-next': [createNodeResolver({ extensions: ['.ts', '.js', '.json'] })],
  },
  rules: { 'import-x/no-relative-packages': 'error' },
};

const packages = [
  '@inkframe-ui/model',
  '@inkframe-ui/convert',
  '@inkframe/docx',
  '@inkframe/contracts',
  '@inkframe-ui/editor',
];

/**
 * `banned` lists other imports an area may not use. A later area replaces the
 * rules of an earlier one for the files they share.
 * @type {Record<string, { files: string[], allowed: string[], isPackage: boolean, banned?: string[] }>}
 */
const areas = {
  model: { files: ['packages/model/**'], allowed: [], isPackage: true },
  contracts: { files: ['packages/contracts/**'], allowed: [], isPackage: true },
  convert: { files: ['packages/convert/**'], allowed: ['@inkframe-ui/model'], isPackage: true },
  docx: { files: ['packages/docx/**'], allowed: ['@inkframe-ui/model'], isPackage: true },
  editor: {
    files: ['packages/editor/**'],
    // Its entry points import each other by name, so each is built once.
    allowed: ['@inkframe-ui/model', '@inkframe-ui/convert', '@inkframe-ui/editor'],
    isPackage: true,
  },
  // Everything outside /collab stays free of Yjs (product plan, section 8).
  'editor without /collab': {
    files: ['packages/editor/{core,src,toolbar}/**'],
    allowed: ['@inkframe-ui/model', '@inkframe-ui/convert', '@inkframe-ui/editor'],
    isPackage: true,
    banned: [
      'yjs',
      'y-prosemirror',
      'y-protocols',
      '@inkframe-ui/model/ydoc',
      '@inkframe-ui/editor/collab',
    ],
  },
  web: {
    files: ['apps/web/**'],
    allowed: [
      '@inkframe-ui/model',
      '@inkframe-ui/convert',
      '@inkframe/contracts',
      '@inkframe-ui/editor',
    ],
    isPackage: false,
  },
  server: {
    files: ['apps/server/**'],
    allowed: [
      '@inkframe-ui/model',
      '@inkframe-ui/convert',
      '@inkframe/docx',
      '@inkframe/contracts',
    ],
    isPackage: false,
  },
  e2e: { files: ['apps/e2e/**'], allowed: ['@inkframe/contracts'], isPackage: false },
};

/** @type {import('eslint').Linter.Config[]} */
export const importRules = Object.entries(areas).map(([name, area]) => {
  const forbidden = packages.filter((pkg) => !area.allowed.includes(pkg));
  const patterns = forbidden.map((pkg) => ({
    group: [pkg, `${pkg}/*`],
    message: `${name} may not import ${pkg} (product plan, section 4.2).`,
  }));
  for (const banned of area.banned ?? []) {
    patterns.push({
      group: [banned, `${banned}/*`],
      message: 'Only @inkframe-ui/editor/collab may use Yjs (product plan, section 8).',
    });
  }
  if (area.isPackage) {
    patterns.push({
      group: ['@inkframe/server', '@inkframe/e2e'],
      message: 'No package imports an app.',
    });
  }
  return {
    files: area.files.map((glob) => `${glob}/*.{js,ts}`),
    rules: { 'no-restricted-imports': ['error', { patterns }] },
  };
});
