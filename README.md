# Sourav / In Person

A React portfolio with an interactive Three.js guide, local animation, project walkthroughs and five scroll-driven chapters. The Tech stack chapter turns 37 resume-backed skills and tools into a floating 3D cluster. Scroll controls the page transitions, project selection and career entries. The original portrait and charcoal, cream and lime palette are preserved.

## Develop

Use Node 22.12+ and npm.

```sh
npm ci
npm run dev
```

No backend, API keys or external runtime services are required.

## Commands

| Command                | Purpose                                                                       |
| ---------------------- | ----------------------------------------------------------------------------- |
| `npm run dev`          | Start local development                                                       |
| `npm run build`        | Create the static production site in `dist/`                                  |
| `npm run preview`      | Review that build locally                                                     |
| `npm run lint`         | Check JavaScript, JSX and hooks                                               |
| `npm run format`       | Format maintained source and configuration                                    |
| `npm run check:build`  | Validate deployment contents, asset integrity, lazy loading and unused source |
| `npm run test:browser` | Test the existing build in a real browser; starts its own preview server      |
| `npm run verify`       | Run all checks, including a fresh production build                            |
| `npm run measure`      | Measure the built avatar's rendering performance                              |

Browser checks use Microsoft Edge on Windows. On Linux/macOS, install Chromium with `npx playwright install --with-deps chromium`. See [deployment instructions](docs/deployment.md) for browser overrides and CI.

## Where to edit

- [Portfolio content](src/data/portfolio.js): projects, experience and contact links.
- [Technologies](src/data/technologies.js): ball labels, categories and descriptions.
- [Chapters](src/data/chapters.js): navigation labels and introductions.
- [Scenes](src/scenes): page layouts.
- [Styles](src/styles): shared design and the original Hello overrides.
- [Avatar](src/features/avatar): model loading, animation, lighting and materials.
- [Technology balls](src/features/stack): collision simulation and accessible controls.

[Architecture](docs/architecture.md) explains ownership and lifecycle behavior. [Avatar notes](docs/avatar.md) document the model, texture limitations, diagnostics and asset sources. Licenses and provenance remain in [public/licenses](public/licenses).

## Deploy

Deploy only `dist/`. Vercel configuration and a GitHub Actions verification workflow are included. No deployment has been performed as part of the cleanup.

Original photographs, the two unique unused source models and the avatar authoring inputs (see [avatar authoring](docs/avatar-authoring.md)) are preserved locally in ignored `private/`. The full-body avatar in `public/assets/avatar/sourav.glb` rests with arms crossed. Work and Contact show a close portrait, and Journey shows the whole figure. Private originals, test output and development files must not be published. See [deployment instructions](docs/deployment.md).

Generated screenshots and reports are written to ignored `test-results/`. Historical previews, superseded avatar candidates, review pages and staging comparisons have been removed.
