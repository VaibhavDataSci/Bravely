import {
  ACESFilmicToneMapping, Color, DirectionalLight, HemisphereLight, MathUtils, MeshStandardMaterial, PMREMGenerator, PerspectiveCamera, Quaternion,
  SRGBColorSpace, Scene, Timer, VSMShadowMap, Vector3, WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { VISEMES, mouthAt } from './lipSync';

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
const LIGHT = {
  light: { sun: '#fff4e4', sunPower: 2.5, fill: '#dfe9ee', ground: '#b9a893', fillPower: 0.75, env: 0.42, rim: 0.7, exposure: 1.02 },
  dark: { sun: '#ffd9ae', sunPower: 2.3, fill: '#8fb3a4', ground: '#3b2f25', fillPower: 0.5, env: 0.26, rim: 1.3, exposure: 0.95 },
};

/** Slow wandering between -1 and 1 that never visibly repeats. */
const drift = (t, seed) => (Math.sin(t * 0.61 + seed) + Math.sin(t * 1.07 + seed * 2.3) * 0.6 + Math.sin(t * 1.93 + seed * 4.1) * 0.35) / 1.95;

/**
 * A 3D person on a canvas, seen from the chest up. The page behind the canvas shows through.
 * set({ mode, level, theme }) with mode idle | speaking | listening | thinking.
 * speak(cues, clock) moves the lips: cues are [viseme number, start, end], clock() is the time in the recording.
 */
export async function createPerson(canvas, { url, theme = 'light', calm = false, frame = 1 }) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = VSMShadowMap;

  let gltf;
  try {
    gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  } catch (err) {
    renderer.dispose();
    throw err;
  }

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.add(gltf.scene);
  gltf.scene.updateMatrixWorld(true);

  const meshes = [];
  const bones = {};
  gltf.scene.traverse((o) => {
    if (o.isBone) bones[o.name.replace(/^Bip01_?/, '')] = o;
    if (!o.isMesh) return;
    meshes.push(o);
    o.frustumCulled = false;
    o.castShadow = true;
    o.receiveShadow = true;
    o.morphTargetInfluences?.fill(0);
    const m = o.material;
    m.envMapIntensity = m.name === 'eye' ? 2.2 : 1;
    [m.map, m.normalMap].forEach((tex) => { if (tex) tex.anisotropy = 8; });
    if (m.name === 'head') warmShadows(m);
  });
  meshes.filter((m) => m.material.name === 'hair').forEach((m) => meshes.push(softHair(m)));

  // Every movement is a turn around the room's axes, laid over the pose the model was saved in.
  const joints = ['Spine2', 'Neck', 'Head', 'LEye', 'REye', 'L_Clavicle', 'R_Clavicle'].filter((n) => bones[n]).reduce((all, n) => {
    const parent = bones[n].parent.getWorldQuaternion(new Quaternion());
    all[n] = { bone: bones[n], rest: bones[n].quaternion.clone(), parent, back: parent.clone().invert() };
    return all;
  }, {});
  const q = new Quaternion();
  const turn = (name, nod, look, tilt) => {
    const j = joints[name];
    if (!j) return;
    q.setFromAxisAngle(Y, look).multiply(new Quaternion().setFromAxisAngle(X, nod)).multiply(new Quaternion().setFromAxisAngle(Z, tilt));
    j.bone.quaternion.copy(j.back).multiply(q).multiply(j.parent).multiply(j.rest);
  };
  const morph = (name, v) => { for (const m of meshes) { const i = m.morphTargetDictionary?.[name]; if (i !== undefined) m.morphTargetInfluences[i] = v; } };

  const head = bones.Head.getWorldPosition(new Vector3());
  const camera = new PerspectiveCamera(20, 1, 0.1, 20);
  const sun = new DirectionalLight();
  sun.position.set(head.x - 1.5, head.y + 1.1, head.z + 1.7);
  sun.target.position.copy(head);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -0.5, right: 0.5, top: 0.45, bottom: -0.6, near: 0.5, far: 5 });
  sun.shadow.radius = 7;
  sun.shadow.blurSamples = 16;
  sun.shadow.normalBias = 0.02;
  sun.shadow.intensity = 0.75;
  const rim = new DirectionalLight('#ffffff');
  rim.position.set(head.x + 1.6, head.y + 0.8, head.z - 1.6);
  rim.target.position.copy(head);
  const fill = new HemisphereLight();
  scene.add(sun, sun.target, rim, rim.target, fill);

  const state = { mode: 'idle', level: 0, theme };
  const setTheme = (name) => {
    const l = LIGHT[name] || LIGHT.light;
    sun.color = new Color(l.sun); sun.intensity = l.sunPower;
    fill.color = new Color(l.fill); fill.groundColor = new Color(l.ground); fill.intensity = l.fillPower;
    rim.intensity = l.rim; scene.environmentIntensity = l.env; renderer.toneMappingExposure = l.exposure;
  };
  setTheme(theme);

  let speech = null;
  const mouth = {};
  const eased = { talk: 0, listen: 0, think: 0, read: 0, nod: 0, energy: 0, gazeX: 0, gazeY: 0 };
  let blinkAt = 1.4;
  let blinkStart = -1;
  let gaze = [0, 0];
  let gazeAt = 0;
  let heard = 0;
  let quietFor = 0;
  let nodStart = -9;

  const step = (t, dt) => {
    const ease = (key, to, speed) => { eased[key] += (to - eased[key]) * (1 - Math.exp(-dt * speed)); return eased[key]; };
    const talk = ease('talk', speech ? 1 : 0, 5);
    const listen = ease('listen', state.mode === 'listening' ? 1 : 0, 3);
    const think = ease('think', state.mode === 'thinking' ? 1 : 0, 3);
    const read = ease('read', state.mode === 'reading' ? 1 : 0, 6);
    const move = calm ? 0 : 1;

    // Lips.
    if (speech) {
      const now = speech.clock();
      mouthAt(speech.cues, now, mouth);
      if (now > speech.end + 0.3) speech = null;
    } else {
      VISEMES.forEach((v) => { mouth[v] = (mouth[v] || 0) * Math.exp(-dt * 14); });
    }
    VISEMES.forEach((v) => morph(`v_${v}`, mouth[v]));
    // At rest these models' lips stand slightly open, so they are held closed whenever no sound is shaped.
    const shaped = Math.min(1, VISEMES.reduce((sum, v) => sum + mouth[v], 0) * 1.6);
    morph('close', 0.17 * (1 - shaped));
    const open = mouth.aa + mouth.O + mouth.E * 0.7;
    const energy = ease('energy', open, 7);

    // Blinks: every few seconds, sometimes twice.
    if (blinkStart < 0 && t > blinkAt) blinkStart = t;
    let lid = 0;
    if (blinkStart >= 0) {
      const p = (t - blinkStart) / 0.19;
      lid = p < 0.35 ? p / 0.35 : Math.max(0, 1 - (p - 0.35) / 0.65);
      if (p >= 1) { blinkStart = -1; blinkAt = t + (Math.random() < 0.14 ? 0.12 : 2.2 + Math.random() * 3.4); }
    }
    // Lids rest a touch lower while talking, so the eyes stay soft.
    const rest = 0.05 + talk * 0.05 + read * 0.4;
    morph('blinkL', Math.max(lid, rest)); morph('blinkR', Math.max(lid, rest));

    // Eyes rest on the user and make small jumps. They look away while thinking.
    if (t > gazeAt) {
      const away = state.mode === 'thinking';
      gaze = away ? [0.16 + Math.random() * 0.08, -0.1] : [(Math.random() - 0.5) * 0.02, (Math.random() - 0.5) * 0.014];
      gazeAt = t + (away ? 0.9 : 0.7) + Math.random() * 1.8;
    }
    const gx = ease('gazeX', gaze[0], 26);
    const gy = ease('gazeY', gaze[1] + read * 0.24, 26);

    // A nod when the user pauses after speaking for a while.
    if (listen > 0.5) {
      if (state.level > 0.12) { heard += dt; quietFor = 0; } else quietFor += dt;
      if (heard > 2.2 && quietFor > 0.35 && t - nodStart > 3) { nodStart = t; heard = 0; }
    } else { heard = 0; quietFor = 0; }
    const np = (t - nodStart) / 1.05;
    const nod = np > 0 && np < 1 ? Math.sin(np * Math.PI * 2) * (1 - np) * 0.085 : 0;

    const amount = move * (0.4 + talk * 0.35 + listen * 0.15);
    const nodAll = drift(t * 0.9, 1) * 0.02 * amount + energy * talk * 0.035 * move + nod - think * 0.03 + listen * 0.012 + read * 0.22;
    const look = drift(t * 0.7, 7) * 0.045 * amount + think * 0.07;
    const tilt = drift(t * 0.6, 13) * 0.026 * amount + listen * 0.035 * move;
    const breath = Math.sin(t * 1.35);
    turn('Spine2', breath * 0.006 * move + talk * 0.01, look * 0.25, tilt * 0.2);
    turn('L_Clavicle', 0, 0, breath * 0.008 * move);
    turn('R_Clavicle', 0, 0, -breath * 0.008 * move);
    turn('Neck', nodAll * 0.45, look * 0.4, tilt * 0.4);
    turn('Head', nodAll * 0.55, look * 0.6, tilt * 0.6);
    // The eyes hold still while the head moves.
    turn('LEye', gy - nodAll + read * 0.22, gx - look * 1.25, 0);
    turn('REye', gy - nodAll + read * 0.22, gx - look * 1.25, 0);

    // Face: relaxed and kind, brows lift with stressed words, a little focus while listening.
    const smile = 0.74 - listen * 0.12 - talk * 0.2 - think * 0.4;
    morph('smileL', smile); morph('smileR', smile * 0.94);
    morph('squintL', smile * 0.14); morph('squintR', smile * 0.14);
    const lift = Math.max(0, drift(t * 1.4, 21)) * 0.12 * talk + energy * 0.06 * talk + listen * 0.08;
    morph('browUp', lift + 0.05); morph('browOutL', lift * 0.6); morph('browOutR', lift * 0.5);
    morph('browDownL', think * 0.22); morph('browDownR', think * 0.22);
  };

  const fit = () => {
    const w = canvas.clientWidth || 280;
    const h = canvas.clientHeight || 356;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Keep the shoulders in view on narrow frames.
    const height = Math.max(0.56, 0.44 / camera.aspect) * frame;
    const far = height / 2 / Math.tan(MathUtils.degToRad(camera.fov / 2));
    camera.position.set(head.x, head.y + 0.03, head.z + far);
    camera.lookAt(head.x, head.y + 0.085 - height * 0.17, head.z);
    camera.updateProjectionMatrix();
  };
  const resize = new ResizeObserver(fit);
  resize.observe(canvas);
  fit();

  const timer = new Timer();
  timer.connect(document);
  const draw = (ms) => {
    timer.update(ms);
    step(timer.getElapsed(), Math.min(0.1, timer.getDelta()));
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
    speak(cues, clock) { speech = cues?.length ? { cues, clock, end: cues[cues.length - 1][2] } : null; },
    dispose() {
      renderer.setAnimationLoop(null);
      seen.disconnect(); resize.disconnect(); timer.dispose();
      scene.environment?.dispose();
      meshes.forEach((m) => { m.geometry.dispose(); [m.material.map, m.material.normalMap].forEach((x) => x?.dispose()); m.material.dispose(); });
      renderer.dispose();
    },
  };
}

/** Hair is drawn twice: the solid middle of each strand, then its thin edges blended over the top. */
function softHair(mesh) {
  mesh.castShadow = false;
  const edges = mesh.clone();
  edges.bind(mesh.skeleton, mesh.bindMatrix);
  edges.morphTargetInfluences = mesh.morphTargetInfluences;
  edges.material = mesh.material.clone();
  Object.assign(mesh.material, { transparent: false, alphaTest: 0.75, depthWrite: true, roughness: 0.72 });
  Object.assign(edges.material, { transparent: true, alphaTest: 0.03, depthWrite: false, roughness: 0.72 });
  edges.renderOrder = 1;
  mesh.parent.add(edges);
  return edges;
}

/** Skin lets light through, so its shadow edges are red-brown, not grey. */
function warmShadows(material) {
  if (!(material instanceof MeshStandardMaterial)) return;
  material.onBeforeCompile = (shader) => {
    // Hair painted on the scalp is dark. It must not shine like the skin beside it.
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      float dark = 1.0 - smoothstep(0.02, 0.11, dot(diffuseColor.rgb, vec3(0.33)));
      roughnessFactor = mix(roughnessFactor, 0.95, dark);`).replace('#include <opaque_fragment>', `
      float lum = dot(outgoingLight, vec3(0.3, 0.59, 0.11));
      outgoingLight *= mix(vec3(1.16, 0.96, 0.88), vec3(1.0), smoothstep(0.02, 0.34, lum));
      #include <opaque_fragment>`);
  };
}
