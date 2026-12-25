import { mkdir, writeFile } from 'node:fs/promises';
import { launchBrowser } from '../tests/browser/launch.mjs';
import { withPreview } from './with-preview.mjs';

await withPreview(async (baseURL) => {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
    });
    await page.goto(`${baseURL}/work?diagnostics=1&benchmark=1`, { waitUntil: 'networkidle' });
    await page.waitForFunction(
      () =>
        window.__portfolioAvatar?.loaded &&
        window.__portfolioAvatar.studio.environment !== 'loading',
      undefined,
      { timeout: 45000 },
    );
    await page.waitForTimeout(3000);
    const result = await page.evaluate(async () => {
      const avatar = window.__portfolioAvatar;
      const gl = document.querySelector('.avatar-canvas').getContext('webgl2');
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      avatar.resetMetrics();
      const firstFrame = avatar.frameCount;
      const started = performance.now();
      await new Promise((resolve) => setTimeout(resolve, 8000));
      const percentile = (values, fraction) => {
        if (!values.length) return null;
        const sorted = [...values].sort((a, b) => a - b);
        return Number(
          sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))].toFixed(2),
        );
      };
      return {
        measuredAt: new Date().toISOString(),
        browser: navigator.userAgent,
        gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        averageFPS: Number(
          ((avatar.frameCount - firstFrame) / ((performance.now() - started) / 1000)).toFixed(2),
        ),
        frameP95Ms: percentile(avatar.metrics.frameMs, 0.95),
        cpuMedianMs: percentile(avatar.metrics.cpuMs, 0.5),
        gpuMedianMs: percentile(avatar.metrics.gpuMs, 0.5),
        gpuTimerAvailable: avatar.metrics.gpuTimerAvailable,
        renderSize: avatar.renderSize,
        effects: avatar.effects,
      };
    });
    const directory = new URL('../test-results/', import.meta.url);
    await mkdir(directory, { recursive: true });
    await writeFile(new URL('performance.json', directory), `${JSON.stringify(result, null, 2)}\n`);
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await browser.close();
  }
});
