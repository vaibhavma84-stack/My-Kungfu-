# Photo to 3D

An Android app that turns one photograph into a 3D model, entirely on the phone.
It has no internet permission. Separate from the deck log and Ledger.

- **Just the object** cuts the subject out and makes a closed solid.
- **Whole picture** raises the entire photo as a relief on a slab.
- Saves GLB (with the photo on it) or STL (for 3D printing, sized in mm).

## What it cannot do

One photo shows one side. The front is estimated by a depth network, so it is
plausible rather than measured, and the back is a rounded or flat guess wearing
the front's photo. It is not a scanner: do not take dimensions from it.

## Working on it

    pip install onnx numpy && python3 models.py   # once; fetches both networks
    npm ci && npm run build                       # writes dist/
    npm test                                      # app-test.js needs playwright

`src/mesh.js` is the geometry, `src/models.js` the networks, `src/main.js` the
screen. CI (`android-photo3d.yml`) puts `dist/` in the APK. A build on `main`
is published under the `photo3d-latest` tag; on any other branch the APK is only
an Actions artifact. Bump `APP_BUILD` in `src/main.js` for a release.

## Whose work is inside

MiDaS v2.1 small (MIT, Intel ISL), U2-Net small (Apache 2.0, Qin et al., ONNX
file from rembg), ONNX Runtime Web (MIT), three.js (MIT). `tests/coffee.jpg` is
scikit-image's CC0 sample.
