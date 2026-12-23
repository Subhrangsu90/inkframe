// In development the browser talks only to the app's address, and these paths go
// on to the server. In production the live connection goes to the server
// directly (product plan, section 4.15).
const target = `http://localhost:${process.env.INKFRAME_SERVER_PORT ?? 3000}`;

export default {
  '/api': { target },
  '/v1': { target },
  '/collab': { target, ws: true },
};
