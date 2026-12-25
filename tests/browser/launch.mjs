import { chromium } from 'playwright';

export function launchBrowser() {
  const executablePath = process.env.BROWSER_EXECUTABLE_PATH;
  const channel =
    process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : 'chromium');
  return chromium.launch({
    ...(executablePath ? { executablePath } : { channel }),
    headless: true,
    args:
      process.env.SOFTWARE_WEBGL === '1'
        ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox']
        : ['--enable-gpu'],
  });
}
