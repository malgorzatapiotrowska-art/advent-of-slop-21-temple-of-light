import '@fontsource/im-fell-double-pica/latin-400.css';
import '@fontsource/im-fell-double-pica/latin-400-italic.css';
import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Organ } from './audio';
import { composite } from './glsl';
import { saints } from './saints';
import { ASLEEP, buildWorld, hop, petalOf, petals, pixel, pointer, ROSE, shared, stones, storm } from './world';

const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');

app.innerHTML = `
  <h1>Temple of light</h1>
  <p class="verse" aria-live="polite"><b></b><span></span></p>
  <nav class="keys" aria-label="Mushrooms"></nav>
  <button class="sleep" type="button" hidden>Let it sleep</button>
  <button class="sound" type="button" aria-pressed="true">Sound on</button>`;
const find = <T extends HTMLElement>(what: string): T => app.querySelector<T>(what)!;
const verse = find('.verse'), verseName = find('.verse b'), verseLine = find('.verse span');
const sleep = find<HTMLButtonElement>('.sleep'), sound = find<HTMLButtonElement>('.sound');

let verseTimer = 0;
const say = (name: string, line: string, seconds: number): void => {
  verseName.textContent = name;
  verseLine.textContent = line;
  verse.classList.add('on');
  clearTimeout(verseTimer);
  if (seconds > 0) verseTimer = window.setTimeout(() => verse.classList.remove('on'), seconds * 1000);
};

const start = (): void => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const light = matchMedia('(pointer: coarse)').matches || innerWidth < 700;
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the last pass does the conversion
  app.prepend(renderer.domElement);
  const canvas = renderer.domElement;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'A temple whose columns are giant mushrooms. A round window glows at the far end.');

  const { scene, columns, undergrowth, stoneGlow, pilgrim } = buildWorld(light);
  const camera = new THREE.PerspectiveCamera(56, 1, 0.1, 400);
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: light ? 2 : 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.75, 0.5);
  composer.addPass(bloom);
  const last = new ShaderPass(composite);
  const look = last.uniforms as Record<string, THREE.IUniform>;
  look.uSun!.value = new THREE.Vector2(0.5, 0.6);
  composer.addPass(last);

  let ratio = Math.min(devicePixelRatio, light ? 1.5 : 1.75);
  let back = 0;
  const fit = (): void => {
    const w = innerWidth, h = innerHeight, aspect = w / h;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(ratio);
    composer.setSize(w, h);
    pixel.value = (ratio * h) / 900;
    camera.aspect = aspect;
    // A tall screen sees less of the nave to the sides, so it stands further back and looks wider.
    camera.fov = aspect < 1 ? 74 : aspect < 1.5 ? 62 : 56;
    back = aspect < 1 ? 5 : 0;
    camera.updateProjectionMatrix();
    look.uAspect!.value = aspect;
  };
  fit();
  addEventListener('resize', fit);

  const organ = new Organ();
  let woken = 0, finale = -1, touched = false;
  let from = stones[0]!.clone(), to = stones[0]!.clone(), hopAge = 9, standing = 0;

  const chime = (i: number, level: number): void => {
    const column = columns[i]!;
    column.chime = 0;
    organ.bell(i, level, column.side * 0.5);
  };

  const wake = (i: number): void => {
    const column = columns[i], saint = saints[i];
    if (!column || !saint) return;
    organ.start();
    touched = true;
    if (finale < 0 || finale > 12) say(saint.latin, saint.line, 6);
    if (column.age >= 0) { chime(i, 0.32); return; }
    column.age = 0;
    woken++;
    organ.rise(i);
    setTimeout(() => { if (column.age >= 0) chime(i, 0.4); }, 1900);
  };

  const rest = (): void => {
    for (const column of columns) column.age = ASLEEP;
    woken = 0;
    finale = -1;
    sleep.hidden = true;
    organ.hush();
    say('Touch a mushroom', '', 0);
    touched = false;
  };
  sleep.addEventListener('click', rest);
  sound.addEventListener('click', () => {
    organ.mute(!organ.muted);
    organ.start();
    sound.textContent = organ.muted ? 'Sound off' : 'Sound on';
    sound.setAttribute('aria-pressed', String(!organ.muted));
  });
  const keys = find('.keys');
  saints.forEach(({ latin }, i) => {
    const key = document.createElement('button');
    key.type = 'button';
    key.textContent = latin;
    key.addEventListener('click', () => wake(i));
    keys.append(key);
  });

  // Looking and touching.
  const ray = new THREE.Raycaster();
  const at = new THREE.Vector2(0, 0), gaze = new THREE.Vector2(0, 0), dragged = new THREE.Vector2(0, 0);
  const targets = columns.flatMap((column) => column.targets);
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.1);
  const spot = new THREE.Vector3();
  let present = false, down: { x: number; y: number; moved: number } | null = null, over = -1;
  const aim = (event: PointerEvent): void => { at.set((event.clientX / innerWidth) * 2 - 1, 1 - (event.clientY / innerHeight) * 2); };
  const pick = (): number => {
    ray.setFromCamera(at, camera);
    return (ray.intersectObjects(targets, false)[0]?.object.userData.column as number | undefined) ?? -1;
  };
  canvas.addEventListener('pointermove', (event) => {
    aim(event);
    present = true;
    if (down) {
      const dx = event.clientX - down.x, dy = event.clientY - down.y;
      down.moved += Math.abs(dx) + Math.abs(dy);
      down.x = event.clientX;
      down.y = event.clientY;
      if (event.pointerType !== 'mouse' || down.moved > 8) {
        dragged.x = THREE.MathUtils.clamp(dragged.x + (dx / innerWidth) * 1.5, -0.75, 0.75);
        dragged.y = THREE.MathUtils.clamp(dragged.y + (dy / innerHeight) * 1.1, -0.35, 0.5);
      }
    }
  });
  canvas.addEventListener('pointerdown', (event) => {
    aim(event);
    present = true;
    down = { x: event.clientX, y: event.clientY, moved: 0 };
    canvas.setPointerCapture(event.pointerId);
  });
  const lift = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') { present = false; over = -1; }
    const still = down !== null && down.moved < 12;
    down = null;
    if (!still || event.type === 'pointercancel') return;
    aim(event);
    const i = pick();
    // A smaller mushroom in front answers with a ring of light, and passes it on to the nearest giant still asleep.
    let reach = ray.intersectObjects(targets, false)[0]?.distance ?? 90, small = -1;
    undergrowth.forEach(({ root, cap }, k) => {
      const far = cap.center.distanceTo(camera.position);
      const hit = ray.ray.intersectsSphere(cap) || ray.ray.distanceSqToSegment(root, cap.center) < (cap.radius * 0.3) ** 2;
      if (hit && far < reach) { reach = far; small = k; }
    });
    const found = undergrowth[small];
    if (found) {
      organ.start();
      const { x, z } = found.root;
      shared.uTouch.value.set(x, 0, z, 0);
      organ.bell(small % 12, 0.16, THREE.MathUtils.clamp(x / 10, -1, 1));
      const away = (column: { x: number; z: number }): number => Math.hypot(column.x - x, column.z - z);
      const near = columns.reduce((best, column, k) => (away(column) < away(columns[best]!) ? k : best), 0);
      if (columns[near]!.age < 0) wake(near);
      return;
    }
    if (i >= 0) { wake(i); return; }
    organ.start();
    if (ray.ray.intersectPlane(floor, spot) && spot.distanceTo(camera.position) < 60) {
      shared.uTouch.value.set(spot.x, 0, spot.z, 0);
      organ.bell(Math.floor(Math.abs(spot.x * 3 + spot.z * 5)) % 12, 0.1, THREE.MathUtils.clamp(spot.x / 10, -1, 1));
    }
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('pointerleave', () => { present = false; over = -1; });

  const lamp = pilgrim.getObjectByName('lamp')!;
  const eye = new THREE.Vector3(0, 2.5, 28), aimAt = new THREE.Vector3(0, 7, -20), wish = new THREE.Vector3(), sun = new THREE.Vector3(), way = new THREE.Vector3();
  let time = 0, before = performance.now(), step = 0, stepAt = 0, fade = 0, slow = 0, frames = 0, first = true;

  const tick = (dt: number): void => {
    time += dt;
    shared.uTime.value = time;
    const ease = (speed: number): number => 1 - Math.exp(-dt * speed);

    // Each woken mushroom keeps its place in a round of twelve notes.
    stepAt += dt;
    if (stepAt > 0.46) {
      stepAt %= 0.46;
      step = (step + 1) % 12;
      const i = (step * 5) % 12;
      if (columns[i]!.age > 4) chime(i, finale >= 0 ? 0.13 : 0.1);
    }

    columns.forEach((column, i) => {
      if (column.age >= 0) column.age += dt;
      column.chime += dt;
      column.hover += ((over === i ? 1 : 0) - column.hover) * ease(7);
      // Before anyone has touched anything, the first two breathe as an invitation.
      const invite = !touched && i < 2 ? 0.35 + 0.35 * Math.sin(time * 1.6 + i * 1.5) : 0;
      column.uniforms.uAge.value = column.age;
      column.uniforms.uChime.value = column.chime;
      column.uniforms.uHover.value = Math.max(column.hover, invite);
      const wave = shared.uWaves.value[i]!;
      wave.z = column.age;
      wave.w = column.chime;
      const on = column.age > 2.4 ? 1 : 0;
      petals.uPetals.value[petalOf(i)]! += (on - petals.uPetals.value[petalOf(i)]!) * ease(on ? 1.3 : 2.5);
      petals.uChimes.value[petalOf(i)] = column.chime;
    });

    // The visitor takes one step for every light.
    hopAge += dt;
    if (hopAge > 1.1 && standing !== Math.min(woken, 12)) {
      from = stones[standing]!;
      standing += woken > standing ? 1 : -1;
      to = stones[standing]!;
      hopAge = 0;
    }
    const jump = Math.min(1, hopAge / 0.75), arc = jump * jump * (3 - 2 * jump);
    pilgrim.position.lerpVectors(from, to, arc);
    const squash = jump < 1 ? 1 : 1 - 0.18 * Math.exp(-(hopAge - 0.75) * 7) * Math.cos((hopAge - 0.75) * 16);
    pilgrim.position.y = 0.17 + Math.sin(jump * Math.PI) * 0.75;
    pilgrim.scale.set(2 - squash, squash, 2 - squash).multiplyScalar(1.35);
    pilgrim.rotation.z = Math.sin(time * 1.1) * 0.03;
    if (hopAge >= 0.75 && hopAge - dt < 0.75) {
      hop.value.set(to.x, to.z, 0, 0);
      if (touched) organ.bell(standing, 0.07);
    }
    if (hop.value.z >= 0) hop.value.z += dt;
    if (shared.uTouch.value.w >= 0) shared.uTouch.value.w += dt;
    stoneGlow.forEach((glow, i) => { glow.value += ((i <= standing ? 1 : 0) - glow.value) * ease(2.2); });
    lamp.getWorldPosition(shared.uLantern.value);

    // All twelve: the window catches fire and the temple turns from night to morning.
    if (finale < 0 && woken === 12 && columns.every((column) => column.age > 5)) {
      finale = 0;
      organ.sing();
      say('The temple is awake', '', 9);
      sleep.hidden = false;
    }
    if (finale >= 0) finale += dt;
    const dawn = shared.uDawn;
    dawn.value += ((finale >= 0 ? 1 : 0) - dawn.value) * ease(finale >= 0 ? 0.38 : 1.2);
    const whirl = finale >= 0 && !calm ? 1 : 0;
    storm.value += (whirl - storm.value) * ease(0.22);

    // Where to stand.
    const along = finale >= 0 ? THREE.MathUtils.smootherstep(finale, 1, 17) : 0;
    const tilt = calm ? 0.35 : 1;
    gaze.x += (((present && !down ? at.x : 0) * 0.16 * tilt) - gaze.x) * ease(1.8);
    gaze.y += (((present && !down ? at.y : 0) * 0.09 * tilt) - gaze.y) * ease(1.8);
    const walked = Math.min(woken, 12) * 0.34;
    wish.set(gaze.x * 5 + Math.sin(time * 0.13) * 0.25 * tilt, 2.5 + along * 1.3 + Math.sin(time * 0.21) * 0.12 * tilt, 27.5 + back - walked - along * 15);
    if (first) eye.copy(wish); else eye.lerp(wish, ease(1.3));
    first = false;
    camera.position.copy(eye);
    const yaw = -gaze.x + dragged.x, pitch = 0.155 + along * 0.07 + gaze.y + dragged.y;
    way.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    camera.lookAt(aimAt.copy(eye).add(way));
    camera.updateMatrixWorld();

    if (present) {
      ray.setFromCamera(at, camera);
      if (!down) over = pick();
      ray.ray.at(11, spot);
      pointer.value.x += (spot.x - pointer.value.x) * ease(6);
      pointer.value.y += (Math.max(0.4, spot.y) - pointer.value.y) * ease(6);
      pointer.value.z += (spot.z - pointer.value.z) * ease(6);
    }
    pointer.value.w += ((present ? 1 : 0) - pointer.value.w) * ease(3);
    canvas.classList.toggle('over', over >= 0);

    sun.copy(ROSE).project(camera);
    (look.uSun!.value as THREE.Vector2).set(sun.x * 0.5 + 0.5, sun.y * 0.5 + 0.5);
    look.uRays!.value = (1.0 - (woken / 12) * 0.6 + dawn.value * 0.08) * (sun.z < 1 ? 1 : 0);
    look.uDawn!.value = dawn.value;
    look.uClock!.value = time;
    fade = Math.min(1, fade + dt / 2.5);
    look.uFade!.value = fade * fade * (3 - 2 * fade);
  };

  const frame = (now: number): void => {
    const real = (now - before) / 1000;
    before = now;
    tick(Math.min(real, 0.05));
    composer.render();
    // If the machine struggles, draw fewer pixels rather than fewer frames.
    if (real < 0.25 && ++frames > 40) {
      slow += real > 0.026 ? 1 : -0.5;
      slow = Math.max(0, slow);
      if (slow > 45 && ratio > 0.7) {
        ratio = Math.max(0.7, ratio * 0.82);
        slow = 0;
        frames = 0;
        fit();
      }
    }
  };
  renderer.setAnimationLoop(frame);

  // `?awake` opens the temple with every mushroom already lit.
  if (new URLSearchParams(location.search).has('awake')) {
    columns.forEach((column, i) => { column.age = 6 + i; });
    woken = 12;
    touched = true;
  } else setTimeout(() => { if (!touched) say('Touch a mushroom', '', 0); }, 2600);
};

try {
  start();
} catch (error) {
  console.error(error);
  const sorry = document.createElement('p');
  sorry.className = 'sorry';
  sorry.textContent = 'The temple needs WebGL, and this browser has it switched off. Try another browser, or turn on hardware acceleration.';
  app.append(sorry);
}
