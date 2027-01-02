// Reads camera pictures into a few numbers, on this device. Every picture is dropped right after it is read.
// Gets { frame, at, during }, gives { at, during, seen, turn, nod, smile, lean }: degrees, and 0 to 1 for the smile. First of all it says { ready }.
import { FaceLandmarker, PoseLandmarker } from './lib/vision_bundle.mjs';
import loader from './lib/vision_wasm_module_internal.js';

const at = (name) => new URL(name, import.meta.url).href;
const DEG = 180 / Math.PI;
let face, pose;
// MediaPipe writes its plain messages as errors.
const say = console.error;
console.error = (...a) => { if (!/^INFO/.test(a[0])) say(...a); };

const start = (async () => {
  const files = { wasmBinaryPath: at('./lib/vision_wasm_module_internal.wasm') };
  const base = (name) => ({ baseOptions: { modelAssetPath: at(name), delegate: 'CPU' }, runningMode: 'VIDEO' });
  // MediaPipe takes the loader away after each use.
  self.ModuleFactory = loader;
  face = await FaceLandmarker.createFromOptions(files, { ...base('./face_landmarker.task'), numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true });
  self.ModuleFactory = loader;
  pose = await PoseLandmarker.createFromOptions(files, { ...base('./pose_landmarker_lite.task'), numPoses: 1 });
  postMessage({ ready: true });
})();
start.catch((e) => postMessage({ failed: String(e) }));

function read(frame, time) {
  const f = face.detectForVideo(frame, time);
  const marks = f.faceLandmarks[0];
  const shapes = f.faceBlendshapes[0]?.categories;
  const m = f.facialTransformationMatrixes[0]?.data;
  if (!marks || !shapes || !m) return { seen: false };
  const by = Object.fromEntries(shapes.map((c) => [c.categoryName, c.score]));
  const pair = (a, b) => ((by[a] ?? 0) + (by[b] ?? 0)) / 2;
  // Where the head points, plus where the eyes point in the head. Eyes move about 30 degrees at most.
  const turn = Math.atan2(m[8], m[10]) * DEG + (pair('eyeLookOutLeft', 'eyeLookInRight') - pair('eyeLookInLeft', 'eyeLookOutRight')) * 30;
  const nod = Math.asin(Math.max(-1, Math.min(1, m[9]))) * DEG + (pair('eyeLookUpLeft', 'eyeLookUpRight') - pair('eyeLookDownLeft', 'eyeLookDownRight')) * 25;
  const smile = pair('mouthSmileLeft', 'mouthSmileRight');
  // How far the head is to the side of the middle of the shoulders, as an angle. 0 is upright.
  const p = pose.detectForVideo(frame, time).landmarks[0];
  const ok = p && Math.min(p[11].visibility, p[12].visibility) > 0.6;
  const x = (i) => p[i].x * frame.width, y = (i) => p[i].y * frame.height;
  const lean = ok ? Math.atan2((x(7) + x(8)) / 2 - (x(11) + x(12)) / 2, (y(11) + y(12)) / 2 - (y(7) + y(8)) / 2) * DEG : null;
  return { seen: true, turn, nod, smile, lean };
}

let last = 0;
onmessage = async ({ data: { frame, at: time, during } }) => {
  let reading = { seen: false };
  try {
    await start;
    last = Math.max(last + 1, Math.round(time));
    reading = read(frame, last);
  } catch (e) { reading.failed = String(e); } finally { frame.close(); }
  postMessage({ at: time, during, ...reading });
};
