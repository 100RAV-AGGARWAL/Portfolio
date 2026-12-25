# Local avatar authoring

## Folded-arm guide (v10)

The runtime uses the finished GLB and JSON in `public/assets/avatar/`. Only rebuilding the artwork requires the local source files. Keep these outside the website.

- The ten original PNG views in `docs/reference images/` and eight body views in `docs/reference images/body/`, each sorted by capture time. The four main body angles supply fabric samples. The oblique, overhead and underside views guide the modeled contours, stance and footwear.
- The previous rig at `private/avatar-reconstruction/portrait-v3.glb` and the previous motion library at `private/avatar-reconstruction/runtime-v3/human-motion.json`.
- Python 3.11 with NumPy, SciPy and Pillow. The scripts also search the existing local `private/avatar-reconstruction/tooling/` directory.

Run `python scripts/avatar/build_guide.py` from the repository root. The default output is `private/avatar-reconstruction/guide-v10.glb` and its sibling `human-motion.json`. Use a separate directory for each candidate. The two outputs share a bind pose and must be installed together.

`figure.py` builds a fresh single-buffer GLB. It computes new local bone transforms and inverse bind matrices from the folded pose. `portrait.py` uses horizontal cross sections, facial relief, swept hair geometry and eyelid surfaces shaded from the surrounding portrait for blinking. `arms.py` positions the hands, shapes the reference folded pose and generates the watch. `hands.py` fits the palms and finger joints together, joining the forearms to the source hand geometry with shared skin weights and normals. `outfit.py` shapes the collar, sleeves, hem, trousers and stance. It maps the fabric from the body views and builds the compressed folds around the knees and ankles. `trainers.py` builds the leather uppers, laces, panels, perforations and rubber soles in each foot's local frame. `motion.py` transfers the torso animation and authors the arm gestures for this pose. Its greeting clip animates both arms, with separate timing for the wrist and finger movements. The bust uses front-view pixels at 0.76 mm per pixel. The leg and shoe profiles use millimetres. All exported positions are in metres.

For a local review, place the matching pair in `public/assets/avatar/` under the names `sourav.glb` and `human-motion.json`. Run `npm run dev -- --port 5174 --strictPort` and in a second terminal run `node scripts/avatar/capture.mjs --label folded-v10`. Review the actual portfolio view, the angled face renders and the transparent full figure under `private/avatar-reconstruction/candidates/folded-v10/`. Copy the selected `fallback.png` to `public/assets/guide-fallback.png`. Record the GLB digest in `src/data/avatar.js` and run `npm run verify`.

The geometry checks cover indexed triangles, skin weights, the smile, wrist binding, tread contact, shoe orientation, full-body coverage, hand positions, angular speeds and motion endpoints. Browser checks cover the shirt and portrait maps, shoe clearance, responsive framing, gestures, reduced motion and fallback rendering. Inspect the arm transitions visually for intersections.

# Historical authoring notes for v2 and v3

The following sections document the earlier avatar. The v3 fitted head, runtime hair subdivision, photo shader and layered jacket are retired. Their validation numbers and benchmarks apply only to those versions. The current capture script expects a v10 rig and motion pair.

## Portrait refinement (v3)

After preparing the v2 candidate below, run:

```powershell
python scripts/avatar/refine_portrait.py --source private/avatar-reconstruction/candidate.glb --output private/avatar-reconstruction/portrait-v3.glb
node scripts/avatar/capture.mjs --model private/avatar-reconstruction/portrait-v3.glb --label portrait-v3
```

The script uses `public/assets/opening-hoodie.png` as its visual authoring reference. It widens the head by 7.5%, increases height by 2.5% and depth by 4.5%, and lowers it 8 mm with a smooth neck transition. A local lip-corner and cheek deformation strengthens the closed-mouth smile. The exported morph is selected at weight 1.0. The hair crown is raised and rounded with transformed normals; UVs, source maps, rigging and clothing are preserved. The script validates these changes with hair position/normal edits explicitly allowed, and refuses to refine a v3 asset a second time.

`src/features/avatar/hair.js` subdivides only this revision's hair twice and shapes soft waves at load time. It interpolates UVs and skin weights, and uses the deformation Jacobian for normals. This adds 20,370 triangles and no draw calls. `npm run test:avatar` checks actual asset geometry for finite values, normalized weights/normals, UV bounds, index validity and collapsed/inverted triangles. The original v2 and unchanged source remain available for comparisons without this runtime refinement.

Review `portfolio-face.png`, `portfolio.png`, the angled views and mobile screenshots. Refresh the rendered fallback after selecting an asset, then run `npm run verify` and `npm run measure`. Rendering uses at least 1.5x density on standard displays, two MSAA samples in the beauty target and no redundant MSAA on the final canvas; the six-million-pixel cap remains in place.

The final v3 eight-second production sample on 20 December 2026 rendered a 1440 x 900 viewport at 2160 x 1350 on Intel Iris Xe: 28.51 FPS, 50.2 ms frame-time p95, 2.60 ms median CPU time and 15.08 ms median GPU time. Removing redundant canvas MSAA and keeping two beauty samples reduced median GPU time from the initial high-resolution sample's 24.60 ms. These short local measurements reflect the current machine and workload; the older v2 sample below is not a controlled comparison or a current frame-rate promise. The latest report is `test-results/performance.json`.

## Files

| Path                                                | Purpose                                                                                                      |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `scripts/avatar/glb.py`                             | Reads/writes GLBs, updates typed accessors and exports morph targets while retaining untouched asset data.   |
| `scripts/avatar/landmarks.py`                       | Runs local CPU MediaPipe inference, recording 478 landmarks, expression scores and review images.            |
| `scripts/avatar/fit_face.py`                        | Fits the neutral face, refines eyelid/chin residuals, derives the reference smile and validates a candidate. |
| `scripts/avatar/validate_asset.py`                  | Checks structural invariants, geometry, normals, skinning and morph-target integrity.                        |
| `scripts/avatar/capture.mjs`                        | Captures the actual portfolio camera and calibrated neutral front/angled views using the app's renderer.     |
| `private/avatar-reconstruction/original/sourav.glb` | Original backup; never overwrite when preparing a candidate.                                                 |
| `private/avatar-reconstruction/tooling/`            | Python dependencies, excluded from the app and deployment.                                                   |
| `private/avatar-reconstruction/references/`         | Private landmark records and reference previews.                                                             |
| `private/avatar-reconstruction/candidates/`         | Render comparisons and camera calibration records.                                                           |

Original backup SHA-256: `6196ff92961da18ed77028a7c6172981fe9ffca128a7f79da174c884578c03b7`.

## Reproduce a candidate

Run from the repository root with Python 3.11 and the project's Node dependencies installed. To prepare the local Python dependencies:

```powershell
python -m pip install --target private/avatar-reconstruction/tooling --no-cache-dir mediapipe==1.1.1 numpy==2.4.6 scipy==1.17.1 Pillow==13.0.0 pillow-heif==1.8.1
```

The fitting and landmark scripts add this private tooling directory to their import path. Dependencies and model weights are authoring tools, not website assets. Inputs remain on-device; the current MediaPipe package documents performance/utilization telemetry, so do not describe it as a library that can never make network requests. See its [privacy notice](https://pypi.org/project/mediapipe/).

Start Vite in a separate terminal:

```powershell
npm run dev -- --port 5174 --strictPort
```

Capture the unchanged backup first. This supplies the camera calibration and baseline image required by the fitter:

```powershell
node scripts/avatar/capture.mjs --model private/avatar-reconstruction/original/sourav.glb --label baseline
python scripts/avatar/landmarks.py --download-model private/photos/20261024_194553.heic private/photos/WIN_20261024_22_22_35_Pro.jpg private/avatar-reconstruction/candidates/baseline/front.png
```

`--download-model` downloads the publisher's model bundle only when absent. It does not upload a photograph. The fitter reads `20261024_194553.json`, `WIN_20261024_22_22_35_Pro.json` and `baseline-front.json`. Inspect their landmark overlays before fitting.

```powershell
python scripts/avatar/fit_face.py --output private/avatar-reconstruction/candidate.glb --strength 0.75 --smile-strength 1.0
python scripts/avatar/validate_asset.py --original private/avatar-reconstruction/original/sourav.glb --candidate private/avatar-reconstruction/candidate.glb --output private/avatar-reconstruction/candidate.validation.json
node scripts/avatar/capture.mjs --model private/avatar-reconstruction/candidate.glb --label candidate
```

These commands prepare and review a candidate; they do not publish it. The capture script routes the chosen model into the app for that browser session. `BASE_URL` can specify a different local Vite address. After integrating a selected export, run `npm run verify` and `npm run measure` for application compatibility and performance.

## Base fitting method (v2)

MediaPipe returns 478 estimated face landmarks. The neutral `20261024_194553.heic` and smiling `WIN_20261024_22_22_35_Pro.jpg` references are each similarity-aligned to the neutral avatar render using iris centers. This removes translation, roll and uniform scale, but does not solve every perspective or camera-pitch difference.

Only the first two landmark coordinates drive the neutral fit. A regularized thin-plate RBF transfers image-plane differences onto the existing front-facing head vertices. Fixed peripheral controls and smooth masks protect the neck, ears, scalp and body. Predicted landmark Z coordinates are deliberately unused. Base positions are changed in the exported mesh; normals are updated while retaining the source smoothing behavior. Triangle connectivity, UVs, skin weights, joints, clothing and embedded texture images remain intact.

The first rendered fit left the eyelid opening and chin-to-lip height compressed. The selected revision adds a smooth local expansion around each fixed iris center and a masked 3.5 mm chin correction, guided by rendered measurements and reference review. These remain image-plane surface edits, not inferred depth reconstruction.

The smile comes from the difference between the aligned references, with mouth-center anchoring, a local mouth-region mask and bounded displacement. The exported relative `referenceSmile` morph includes normal deltas. The selected identity strength is 0.75, smile fitting strength is 1.0 and runtime morph weight is 0.9. It is an authored expression informed by photographs, not a motion-captured facial rig. Runtime code only selects the exported morph; the older procedural runtime smile has been removed.

The v2 stage preserves hair geometry and maps exactly. Material roughness is remapped to 0.65-0.82, with anisotropy 0.45 and specular intensity 0.4. The v3 stage described above subsequently changes the crown and adds surface waves.

Fitting strengths are artistic controls, not anatomical confidence scores. Increasing them does not reliably improve likeness. Inspect photographs and renders after every meaningful adjustment.

## Acceptance checks

Structural validation checks indexed geometry, preserved UVs/rigging, untouched clothing data, finite values, normal lengths, normalized skin weights and morph counts. It compares base and fully applied morph geometry for newly collapsed triangles and flipped normals, and records area ratios and displacement magnitudes. These checks do not prove the absence of every possible self-intersection or shading defect.

The base v2 export changes 1,993 body vertices, with maximum identity displacement 12.43 mm and maximum smile displacement 2.85 mm at morph weight 1. V3 additionally adjusts 3,715 body vertices and all 740 hair vertices, with maximum base displacements of 11.08 mm and 18.34 mm relative to v2. Validation reports no newly degenerate triangles or inverted triangle normals in the v3 base, full smile or default expression. The GLB retains 22,865 triangles, four skinned meshes and 52 joints; runtime hair refinement brings the rendered total to 43,235 triangles. These measurements describe edits and integrity, not likeness accuracy.

Visual acceptance must compare the reference with `portfolio-face.png` and `portfolio.png`, not only the calibrated front render. Review jaw/chin width, cheek shape, nose/mouth proportions, eye spacing, brow shape, hair silhouette, closed lips and smile asymmetry. Inspect both angled views, mobile framing and existing idle/gesture poses. Matching 2D landmarks does not establish correct 3D depth or identity. The original Hello layout and the avatar's responsive tour-camera composition must remain usable.

The integrated `photo-fitted-v2` revision passed `npm run verify` on 26 October 2026: lint, formatting, production build, asset/privacy checks and all 32 browser checks. An eight-second `npm run measure` sample at 1440 x 900 on Intel Iris Xe measured 60.06 FPS, 16.8 ms frame-time p95, 1.10 ms median CPU time and 7.24 ms median GPU time, with SSAO and bloom enabled. This local headless Edge measurement is not a guarantee for every device. Reports are written to `test-results/`.

## Limits and licensing

This is constrained likeness correction, not photogrammetry or a measured face scan. Frontal photographs cannot determine hidden surfaces or true profile depth. The existing 2048 x 2048 photographic color layer is unchanged and contains approximately 1070 x 1193 captured frontal-face pixels. No new normal, roughness, AO, thickness or subsurface textures are created. The eyes remain painted surfaces without separate movable eyeballs or corneas.

If the result still lacks recognizable likeness, use consistent neutral front, three-quarter and profile references or a licensed textured head scan, followed by retopology, rig transfer and calibrated texture authoring. Upscaling and subdivision alone do not provide this missing information.

MediaPipe code and FaceMesh-V2 / Blendshape-V2 models use Apache 2.0. Private tooling retains its package notices. The photographs, supplied Avaturn model and derived likeness are not thereby open-source or public domain. No FLAME, DECA or other restricted reconstruction weights are used.

- [MediaPipe Python Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker/python)
- [FaceMesh-V2 model card and license](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20MediaPipe%20Face%20Mesh%20V2.pdf)
- [Blendshape-V2 model card and license](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20Blendshape%20V2.pdf)
- [SciPy RBFInterpolator](https://docs.scipy.org/doc/scipy/reference/generated/scipy.interpolate.RBFInterpolator.html)
