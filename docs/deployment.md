# Production deployment

Use Node 22.12+ (Node 22 is selected by `.nvmrc`). From a fresh checkout:

```sh
npm ci
npm run verify
```

The browser suite uses installed Microsoft Edge on Windows. On Linux/macOS install Playwright Chromium with `npx playwright install --with-deps chromium`. `BROWSER_CHANNEL` or `BROWSER_EXECUTABLE_PATH` can override the browser. Set `SOFTWARE_WEBGL=1` for machines without a usable GPU; use hardware rendering when measuring performance.

`npm run verify` runs lint, formatting checks, a production build, output/source validation and browser checks against an automatically started local preview server. Screenshots and reports go to `test-results/`. CI runs the same command and retains those results on failure.

## Vercel

The included `vercel.json` selects Vite, `npm run build` and `dist/`. It adds MIME-sniffing, framing, referrer and unused-device permission headers. Vercel manages static compression and caching. Vercel rewrites the chapter paths to the application entry point. Other static hosts need equivalent SPA rewrites for those paths. `.vercelignore` excludes private originals and review/test output from uploads.

Import this repository into Vercel and select Node 22 in the project settings. No environment variables or backend setup are required. Deployment has not been performed by the cleanup task.

## Other static hosts

Upload only the contents of `dist/`, including assets and license notices. Never publish the workspace itself. Enable gzip/Brotli for text assets, including animation JSON. Cache hashed JavaScript/CSS/fonts long term; revalidate HTML and unversioned GLB/HDR/image assets when deploying updates.

Use `npm run preview` to review the build locally; Vite's preview server is not a production server. Run a final smoke check on the deployed domain, including direct `/work` and `/journey` links, project dialogs and the contact links.

References: [Vite static deployment](https://vite.dev/guide/static-deploy.html), [Vercel project configuration](https://vercel.com/docs/project-configuration/vercel-json), [Playwright browser installation](https://playwright.dev/docs/browsers).
