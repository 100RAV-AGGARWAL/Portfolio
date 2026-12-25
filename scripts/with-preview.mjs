import { preview } from 'vite';

export async function withPreview(run) {
  let server;
  try {
    const baseURL =
      process.env.BASE_URL ||
      (await (async () => {
        server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
        return `http://127.0.0.1:${server.httpServer.address().port}`;
      })());
    return await run(baseURL);
  } finally {
    if (server)
      await new Promise((resolve, reject) => {
        server.httpServer.close((error) => (error ? reject(error) : resolve()));
        server.httpServer.closeAllConnections();
      });
  }
}
