// Puts the program that reads the camera picture in public/watch/lib, so camera feedback works without another website.
// Runs before "dev" and "build". The folder is made from node_modules, so it is not kept in git. The two models beside it are.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const from = path.resolve('node_modules/@mediapipe/tasks-vision');
const to = path.resolve('public/watch/lib');
mkdirSync(to, { recursive: true });
copyFileSync(path.join(from, 'vision_bundle.mjs'), path.join(to, 'vision_bundle.mjs'));
for (const file of ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']) copyFileSync(path.join(from, 'wasm', file), path.join(to, file));
writeFileSync(path.join(to, 'LICENSE.txt'), `MediaPipe Tasks Vision, and the face and pose models in the folder above. Apache License 2.0.
Source: https://github.com/google-ai-edge/mediapipe
`);
