import { withPreview } from './with-preview.mjs';

// Exercise the built files on a free local port; no manually started server is needed.
await withPreview(async (baseURL) => {
  process.env.BASE_URL = baseURL;
  await import('../tests/browser/portfolio.mjs');
  if (!process.exitCode) await import('../tests/browser/stack.mjs');
  if (!process.exitCode) await import('../tests/browser/scroll.mjs');
});
