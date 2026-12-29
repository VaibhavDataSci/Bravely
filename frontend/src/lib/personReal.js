import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Euler, FrontSide, MathUtils, Matrix3, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera,
  SRGBColorSpace, Scene, TextureLoader, Timer, Vector3, Vector4, WebGLRenderer,
} from 'three';
import { VISEMES, mouthAt, softOpen } from './lipSync';
import { createPaper } from './paper';
import { createPerformance, planSpeech } from './performance';

const ARRAYS = { i2: Int16Array, u2: Uint16Array, i1: Int8Array, u1: Uint8Array };
const ORDER = { sheet: 0, inner: 1, eyeL: 1, eyeR: 1, skin: 2, lash: 3 };
// The portrait was lit by daylight. In the evening room it takes the colour of the lamp.
const LIGHT = { light: [1, 1, 1], dark: [0.7, 0.67, 0.6] };
// How much of the portrait's height is in view, counted from its lower edge.
const IN_VIEW = 1480;
// The widest the lips part, in centimetres. People rarely pass this in calm talk.
const WIDEST = 0.95;

const rotation = (x, y, z) => new Matrix4().makeRotationFromEuler(new Euler(x, y, z, 'YXZ'));

/**
 * An invented person made from one portrait: the picture is laid over a 3D head, so it can talk, blink, turn,
 * breathe, lean and move its shoulders. The elbows rest on a table below the picture, so the lower edge stays put.
 * Same controls as createPerson in person3d.js. The page behind the canvas shows through.
 */
export async function createRealPerson(canvas, { url, theme = 'light', calm = false, relax = 1, wake = 1, steady = false, even = false, early = false }) {
  const loader = new TextureLoader();
  const got = async (name) => { const res = await fetch(url + name); if (!res.ok) throw new Error(`${name} did not load`); return res; };
  const [info, bin, photo, eyes, closed, lash, hole] = await Promise.all([
    got('face.json').then((r) => r.json()), got('face.bin').then((r) => r.arrayBuffer()),
    ...['photo.webp', 'eyes.webp', 'closed.webp', 'lash.webp', 'hole.png'].map((f) => loader.loadAsync(url + f)),
  ]);
  const read = ([offset, count, type, scale]) => { const a = new ARRAYS[type](bin, offset, count); return scale === 1 ? a : Float32Array.from(a, (v) => v * scale); };
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  [photo, eyes, closed, lash].forEach((x) => { x.colorSpace = SRGBColorSpace; x.flipY = false; x.anisotropy = 8; });
  hole.flipY = false;

  const [W, H] = info.size;
  const shared = {
    turn: { value: new Matrix4() }, tint: { value: new Color() }, hole: { value: hole }, closed: { value: closed }, eyeRect: { value: new Vector4(...info.eyes) },
    lean: { value: new Vector4() }, chest: { value: new Vector3() },
    open: { value: 0 }, lid: { value: 0 },
  };
  const scene = new Scene();
  const meshes = info.parts.map((part) => {
    const mesh = new Mesh(shapeOf(part, info, read), materialOf(part, { photo, eyes, lash, shared }));
    mesh.frustumCulled = false;
    mesh.renderOrder = ORDER[part.name];
    scene.add(mesh);
    return mesh;
  });

  const paper = createPaper();
  scene.add(paper.mesh);

  const camera = new PerspectiveCamera(2 * MathUtils.radToDeg(Math.atan(H / 2 / info.f / info.D)), W / H, 10, 400);
  camera.position.z = info.D;
  const fit = () => {
    const w = canvas.clientWidth || 280;
    const h = canvas.clientHeight || 356;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    const seen = (IN_VIEW * w) / h;
    camera.setViewOffset(W, H, info.nose[0] - seen / 2, info.photo[1] - 6 - IN_VIEW, seen, IN_VIEW);
  };
  const resize = new ResizeObserver(fit);
  resize.observe(canvas);
  fit();

  const morph = (name, v) => { const i = info.morphs.indexOf(name); if (i >= 0) meshes.forEach((m) => { m.morphTargetInfluences[i] = v; }); };
  const state = { mode: 'idle', level: 0, paper: false, theme };
  const setTheme = (name) => { shared.tint.value.setRGB(...(LIGHT[name] || LIGHT.light)); paper.tint(shared.tint.value); };
  setTheme(theme);

  let speech = null;
  // Shut until the first word. Every shape needs a number from the start, or the whole face disappears.
  const mouth = mouthAt([], 0);
  const act = createPerformance(Math.random, { wake, steady, even, early });
  const eased = { read: 0, page: 0 };
  let heldAt = -9;
  let glanceAt = -9;
  const pivot = new Vector3(0.6, -9, -4);

  const step = (t, dt) => {
    const ease = (key, to, speed) => { eased[key] += (to - eased[key]) * (1 - Math.exp(-dt * speed)); return eased[key]; };
    const move = calm ? 0 : 1;

    // Lips.
    const now = speech ? speech.clock() : null;
    if (speech) {
      mouthAt(speech.cues, now, mouth);
      if (now > speech.end + 0.3) speech = null;
    } else {
      Object.keys(mouth).forEach((v) => { mouth[v] *= Math.exp(-dt * 14); });
    }
    // A real face looks startled much sooner than a drawn one, so big openings are held back.
    const held = softOpen(VISEMES.reduce((sum, v) => sum + Math.max(0, info.gap[`v_${v}`]) * mouth[v], 0), WIDEST);
    // The model's own "oo" shows the teeth, so little of it is used: `round` draws the lips in and forward instead.
    VISEMES.forEach((v) => morph(`v_${v}`, mouth[v] * (info.gap[`v_${v}`] > 0 ? held : 1) * (v === 'U' ? 0.45 : 1)));
    morph('round', mouth.round || 0);
    const a = act(dt, { mode: state.mode, now: speech ? now : null, plan: speech?.plan ?? null, level: state.level });

    // The resume: held while it is needed and for a moment after. Between words the eyes drop to it once more.
    if (state.paper || state.mode === 'reading') heldAt = t;
    const holding = t - heldAt < 0.9;
    const page = ease('page', holding ? 1 : 0, holding ? 5 : 3);
    if (state.mode === 'reading') glanceAt = t + 1.7;
    const glancing = state.paper && t > glanceAt && t < glanceAt + 0.7;
    const read = ease('read', state.mode === 'reading' ? 1 : glancing ? 0.75 : 0, 7);

    // The upper lids follow the eyes down to the page.
    const lid = Math.max(a.lid, read * 0.33);
    morph('blink', lid);

    // Reading: small steps along a line, then back to the start of the next one.
    const line = (t / 0.85) % 1;
    const along = (Math.floor(line * 4) / 3 - 0.5) * 0.17;
    const gx = a.gazeX * (1 - read) + along * read;
    const gy = a.gazeY * (1 - read) + 0.3 * read;

    const nod = a.nod * move + read * 0.17;
    const look = a.look * move * (1 - read * 0.6);
    const tilt = a.tilt * move;
    shared.turn.value.makeTranslation(pivot.x, pivot.y, pivot.z).multiply(rotation(nod, look, tilt)).multiply(new Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
    shared.lean.value.set(a.side * move, a.forward * move, a.twist * move, a.dip * move);
    shared.chest.value.set(a.breath * move, a.left * move, a.right * move);
    paper.place(page, { side: a.side * move, breath: a.breath * move, twist: a.twist * move });
    // The eyes hold still while the head moves.
    const turned = new Matrix3().setFromMatrix4(rotation(gy - (nod - read * 0.17) * 0.8, gx - look * 0.8, 0));
    meshes.forEach((m) => m.material.userData.gaze?.value.copy(turned));

    morph('smile', a.smile);
    morph('frown', a.rest * relax);
    morph('squint', a.squint);
    morph('browUp', a.browUp * (1 - read));
    morph('browDown', Math.max(a.browDown, read * 0.12));

    const w = meshes[0].morphTargetInfluences;
    shared.open.value = MathUtils.smoothstep(info.morphs.reduce((sum, n, i) => sum + info.gap[n] * w[i], 0), 0.05, 0.5);
    shared.lid.value = lid;
  };

  const timer = new Timer();
  timer.connect(document);
  const draw = (ms) => {
    timer.update(ms);
    step(timer.getElapsed(), MathUtils.clamp(timer.getDelta(), 0, 0.1));
    renderer.render(scene, camera);
  };
  // No drawing while the picture is scrolled out of view. The browser already stops hidden tabs.
  const seen = new IntersectionObserver(([e]) => renderer.setAnimationLoop(e.isIntersecting ? draw : null));
  seen.observe(canvas);
  draw(performance.now());

  return {
    set(next) {
      if (next.theme && next.theme !== state.theme) setTheme(next.theme);
      Object.assign(state, next);
    },
    speak(cues, clock, text) { speech = cues?.length ? { cues, clock, end: cues[cues.length - 1][2], plan: planSpeech(cues, text) } : null; },
    dispose() {
      renderer.setAnimationLoop(null);
      seen.disconnect(); resize.disconnect(); timer.dispose();
      meshes.forEach((m) => { m.geometry.dispose(); m.material.dispose(); });
      [photo, eyes, closed, lash, hole].forEach((x) => x.dispose());
      paper.dispose();
      renderer.dispose();
    },
  };
}

/**
 * Where each point of the skin sits in the picture of the shut eyes, so that picture travels down on the lid.
 * The third number is 1 on the lid that comes down and 0 on skin that stays, which changes only when the eye is nearly shut.
 */
function shutPlaces(part, info, read) {
  const at = Float32Array.from(read(part.P));
  const out = new Float32Array(part.n * 3);
  const [ids, moves] = part.M.blink.map(read);
  ids.forEach((id, i) => {
    out[id * 3 + 2] = MathUtils.smoothstep(-moves[i * 3 + 1], 0.02, 0.12);
    for (let k = 0; k < 3; k += 1) at[id * 3 + k] += moves[i * 3 + k];
  });
  const [x, y, w, h] = info.eyes;
  for (let i = 0; i < part.n; i += 1) {
    const k = (info.f * info.D) / (info.D - at[i * 3 + 2]);
    out[i * 3] = ((info.size[0] / 2 + k * at[i * 3]) / info.photo[0] - x) / w;
    out[i * 3 + 1] = ((info.size[1] / 2 - k * at[i * 3 + 1]) / info.photo[1] - y) / h;
  }
  return out;
}

/** One part of the head, with the points that move for each sound and expression. */
function shapeOf(part, info, read) {
  const g = new BufferGeometry();
  const set = (name, data, size, norm) => g.setAttribute(name, new BufferAttribute(data, size, norm));
  set('position', read(part.P), 3);
  set('uv', read(part.uv), 2);
  set('hw', read(part.hw), 1, true);
  set('fa', read(part.a), 1, true);
  set('color', read(part.col), 3, true);
  g.setIndex(new BufferAttribute(read(part.F), 1));
  g.morphTargetsRelative = true;
  if (part.name === 'skin') g.setAttribute('shut', new BufferAttribute(shutPlaces(part, info, read), 3));
  g.morphAttributes.position = info.morphs.map((name) => {
    const all = new Float32Array(part.n * 3);
    if (part.M[name]) {
      const [ids, moves] = part.M[name].map(read);
      ids.forEach((id, i) => all.set(moves.subarray(i * 3, i * 3 + 3), id * 3));
    }
    return new BufferAttribute(all, 3);
  });
  return g;
}

/**
 * Moves the whole seated person. p: the point now, at: where it is in the portrait, so every part agrees.
 * Nothing moves at the table (y -21) and everything above the shoulders (y 0) is carried along.
 */
const SITTING = `
  vec3 sitting(vec3 p, vec3 at) {
    float up = smoothstep(-21.0, 1.0, at.y);
    float above = max(0.0, at.y - 1.0);
    float x = at.x - 0.6;
    // Lean to the side: the spine bends, so one shoulder drops as the other rises.
    p.x += lean.x * (up + above * 0.035);
    p.y -= lean.x * x * 0.03 * up;
    // Lean toward the user.
    p.z += lean.y * (up + above * 0.03);
    p.y -= lean.y * 0.05 * up;
    // Turn: the chest is rounder than the arms, so its middle travels further.
    float round = 9.0 * max(0.0, 1.0 - x * x / 900.0);
    p.x += lean.z * round * up * (1.0 - smoothstep(2.0, 9.0, at.y));
    p.z -= lean.z * x * up;
    // A nod sinks into the shoulders.
    p.y -= lean.w * up;
    // Breath and shoulders.
    float ridge = exp(-pow((at.y + 1.0) / 8.0, 2.0));
    float arm = smoothstep(3.0, 13.0, abs(x));
    p.y += ridge * arm * (chest.x * 0.52 + (x < 0.0 ? chest.y : chest.z));
    p.y += chest.x * 0.22 * up * (1.0 - arm);
    p.x += x * chest.x * 0.01 * exp(-pow((at.y + 9.0) / 7.0, 2.0));
    return p;
  }`;

/**
 * Lashes grow from the edge of the upper lid and swing down with it: up when the eye is open, forward half way, down when shut.
 * color: how far from the root, how long in centimetres, and how far it leans to the side. The open eye has its lashes in the photo.
 */
const LASH = `
  float bend = mix(-0.2, 1.4, smoothstep(0.0, 0.8, lid)) - 0.4 * color.r;
  transformed += color.g * color.r * vec3((color.b - 0.5) * 1.3, -sin(bend), cos(bend));`;

/**
 * The parts are: the picture (sheet), the inside of the mouth (inner), two eyes, the lashes and the skin of the face.
 * hw is how far a point follows the head, fa how solid the skin is, so its edge melts into the picture.
 */
function materialOf(part, { photo, eyes, lash, shared }) {
  const is = { skin: part.name === 'skin', sheet: part.name === 'sheet', inner: part.name === 'inner', lash: part.name === 'lash', eye: part.name.startsWith('eye') };
  const m = new MeshBasicMaterial({
    map: is.inner ? null : is.eye ? eyes : is.lash ? lash : photo, vertexColors: is.inner, transparent: is.skin || is.sheet || is.lash,
    side: is.inner || is.lash ? DoubleSide : FrontSide, depthTest: !is.lash, toneMapped: false,
  });
  const own = is.eye ? { gaze: { value: new Matrix3() }, centre: { value: new Vector3(...part.centre) } } : {};
  m.userData.gaze = own.gaze;
  m.customProgramCacheKey = () => `face-${part.name.slice(0, 3)}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, own);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float hw; attribute float fa; varying float vA; uniform mat4 turn; uniform vec4 lean; uniform vec3 chest;
        ${SITTING}
        ${is.skin ? 'attribute vec3 shut, color; varying vec3 vShut; varying float vEdge;' : ''}
        ${is.lash ? 'attribute vec3 color; uniform float lid;' : ''}
        ${is.eye ? 'uniform mat3 gaze; uniform vec3 centre; uniform vec4 eyeRect;' : ''}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        vA = fa; ${is.eye ? 'vMapUv = (uv - eyeRect.xy) / eyeRect.zw;' : ''}`)
      .replace('#include <project_vertex>', `
        ${is.skin ? 'vShut = shut; vEdge = color.g;' : ''}
        ${is.eye ? 'transformed = gaze * (transformed - centre) + centre;' : ''}
        ${is.lash ? LASH : ''}
        transformed = mix(transformed, (turn * vec4(transformed, 1.0)).xyz, hw);
        transformed = sitting(transformed, position);
        #include <project_vertex>`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vA; uniform vec3 tint; uniform sampler2D hole; uniform float open; uniform float lid; uniform sampler2D closed;
        ${is.skin ? 'varying vec3 vShut; varying float vEdge;' : ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        ${is.sheet ? 'if (texture2D(hole, vMapUv).g > 0.5 || diffuseColor.a < 0.004) discard;' : ''}
        ${is.eye ? 'diffuseColor.rgb *= mix(vec3(1.0), vec3(0.24, 0.17, 0.15), smoothstep(0.34, 0.6, lid));' : ''}
        ${is.lash ? 'diffuseColor.a *= smoothstep(0.05, 0.35, lid);' : ''}
        ${is.skin ? `vec4 shut = texture2D(closed, vShut.xy);
          vec2 inside = step(0.0, vShut.xy) * step(vShut.xy, vec2(1.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, shut.rgb, shut.a * inside.x * inside.y * mix(smoothstep(0.5, 1.0, lid), smoothstep(0.0, 0.4, lid), vShut.z));
          // On the way down the edge of the lid is dark. Once shut, the picture has that line.
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.10, 0.075, 0.07), vEdge * smoothstep(0.0, 0.3, lid) * (1.0 - smoothstep(0.8, 1.0, lid)));
          diffuseColor.a *= vA; if (diffuseColor.a < 0.01) discard;` : ''}`)
      .replace('#include <opaque_fragment>', `${is.inner ? 'outgoingLight *= mix(vec3(0.10, 0.06, 0.06), vec3(1.0), open);' : ''}
        outgoingLight *= tint;
        #include <opaque_fragment>`);
  };
  return m;
}
