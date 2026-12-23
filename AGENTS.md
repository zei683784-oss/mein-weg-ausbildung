# Repository Rules

For all future tasks in this repository:

1. Always run `npm run build` after editing code.
2. Never stage or commit `node_modules/` or `dist/`.
3. If and only if `npm run build` succeeds with zero errors, automatically commit the modified files with a clear message and push directly to `main`.

## Mobile Graphics & FPS Rules

- **Reuse cached assets:** Share module-level geometries, materials, and compact procedural `CanvasTexture`s (mark shared entries with `userData._sharedCache = true` and skip them in per-scene `dispose()`).
- **Batch repeated props:** Use `InstancedMesh` or `mergeGeometries` (never deprecated `mergeBufferGeometries`) for repeated static geometry, and keep `frustumCulled = true` on world props.
- **Keep lighting lean:** Cap scenes at 1–2 lightweight lights where possible, avoid shadow-casting `PointLight`s, and prefer baked/cached `PMREMGenerator` reflections plus soft radial contact shadow decals over heavy shadow maps.
- **Zero per-frame allocations:** Never instantiate `THREE.Vector3`, `THREE.Color`, `THREE.Box3`, `CanvasTexture`, geometries, or materials inside `update()` / `_loop()` / `animate()` callbacks.
- **Strict scene isolation & cleanup:** Pause rendering/updates when a scene is inactive or the document is hidden, avoid duplicate `requestAnimationFrame` loops, and cleanly dispose per-scene resources and listeners on exit.

