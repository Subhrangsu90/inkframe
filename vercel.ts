// The app on Vercel (docs/staging.md). Runs at build time.

/** The server on Render, such as https://inkframe-staging.onrender.com. */
const serverUrl = process.env['SERVER_URL'];
if (!serverUrl) throw new Error('SERVER_URL is not set in the Vercel project.');
const server = new URL(serverUrl).origin;
if (!server.startsWith('https://')) throw new Error('SERVER_URL must start with https://');
const liveServer = server.replace(/^https/, 'wss');
/** Where the browser sends and gets files, such as https://BUCKET.s3.ap-south-1.amazonaws.com. */
const storage = process.env['STORAGE_URL'] ? new URL(process.env['STORAGE_URL']).origin : '';

const securityPolicy = [
  "default-src 'none'",
  "script-src 'self'",
  // Angular adds the styles of components to the page while it runs.
  "style-src 'self' 'unsafe-inline'",
  // `blob:` shows an image while it is on its way to the storage.
  `img-src 'self' blob: ${storage}`.trim(),
  "font-src 'self'",
  `connect-src 'self' ${liveServer} ${storage}`.trim(),
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export const config = {
  framework: null,
  // Vercel refuses a computed value here, so the shell fills in the server's address.
  buildCommand:
    'pnpm ng build web --define LIVE_SERVER="\'wss://${SERVER_URL#https://}\'" && node apps/web/document-page.mjs',
  outputDirectory: 'dist/web/browser',
  // Staging. Other branches would get another address, and sign-in and the live connection
  // accept only one. The project's Production Branch must be the same (docs/staging.md).
  // `**` also covers names with a slash, such as feat/tables; `*` does not.
  git: { deploymentEnabled: { '**': false, development: true } },
  routes: [
    {
      src: '/(.*)',
      headers: {
        'Content-Security-Policy': securityPolicy,
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
        // Staging only: keeps it out of search engines.
        'X-Robots-Tag': 'noindex, nofollow',
      },
      continue: true,
    },
    {
      // Their names change with their contents.
      src: '/(?:media/)?[^/]+-[\\w-]{8}\\.(?:js|css|woff2)',
      headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
      continue: true,
    },
    {
      // Through the app's own address, so that session cookies work. The secret
      // proves to the server that the visitor's address comes from Vercel.
      src: '/((?:api|v1)/.*)',
      dest: `${server}/$1`,
      transforms: [
        {
          type: 'request.headers',
          op: 'set',
          target: { key: 'x-origin-secret' },
          args: '$ORIGIN_SECRET',
          env: ['ORIGIN_SECRET'],
        },
      ],
    },
    { handle: 'filesystem' },
    // Pages that exist only in the browser. A document's names the editor's files as well.
    { src: '/doc/[^/]+', dest: '/doc.html' },
    { src: '/(?:docs|docs/trash|docs/folder/[^/]+|signin|signup|reset)', dest: '/index.csr.html' },
  ],
};
