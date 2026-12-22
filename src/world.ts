import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  columnFragment, columnVertex, common, groundFragment, roseFragment, skyFragment, smallFragment, smallVertex, waterFragment, waterVertex,
} from './glsl';
import { saints } from './saints';

// The same temple grows on every visit.
let state = 2112;
const rnd = (): number => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const between = (a: number, b: number): number => a + (b - a) * rnd();
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const TAU = Math.PI * 2;
export const ROSE = new THREE.Vector3(0, 10.4, -30);
export const ASLEEP = -1;

// Uniforms shared by every material.
export const shared = {
  uTime: { value: 0 },
  uDawn: { value: 0 },
  uWaves: { value: saints.map(() => new THREE.Vector4(0, 0, ASLEEP, 99)) },
  uTints: { value: saints.map(({ hue }) => new THREE.Vector3(...new THREE.Color(hue).toArray())) },
  uTouch: { value: new THREE.Vector4(0, 0, 0, ASLEEP) },
  uLantern: { value: new THREE.Vector3(0, 1, 19) },
};

// A surface from a function of (u, v). `part` tells the shader which organ of the mushroom it is.
const surface = (nu: number, nv: number, part: number, at: (u: number, v: number) => [number, number, number]): THREE.BufferGeometry => {
  const position: number[] = [], uv: number[] = [], index: number[] = [];
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      position.push(...at(i / nu, j / nv));
      uv.push(i / nu, j / nv);
      if (i < nu && j < nv) {
        const a = j * (nu + 1) + i, b = a + nu + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const made = new THREE.BufferGeometry();
  made.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  made.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  made.setAttribute('part', new THREE.Float32BufferAttribute(new Array<number>(position.length / 3).fill(part), 1));
  made.setIndex(index);
  made.computeVertexNormals();
  return made;
};

const shore = (z: number): number => (3.5 + 0.5 * Math.sin(z * 0.37) + 0.3 * Math.sin(z * 0.9 + 2)) * smooth(-29.5, -24, z);
export const height = (x: number, z: number): number => {
  const bank = smooth(-0.5, 4, Math.abs(x) - shore(z));
  return -0.5 + bank * 1.15 + bank * (0.22 * Math.sin(x * 0.7 + z * 0.3) + 0.16 * Math.sin(z * 0.8 - x * 0.4));
};

export type Column = {
  x: number; z: number; side: number; top: THREE.Vector3; radius: number; age: number; chime: number; hover: number;
  uniforms: { uAge: { value: number }; uChime: { value: number }; uHover: { value: number } };
  targets: THREE.Mesh[];
};

// Columns on the left light the left half of the window, from the top down; those on the right, the right half.
export const petalOf = (i: number): number => (i % 2 === 0 ? i / 2 : 11 - (i - 1) / 2);
export const petals = {
  uGlass: { value: saints.map((_, petal) => shared.uTints.value[petal < 6 ? petal * 2 : (11 - petal) * 2 + 1]!) },
  uPetals: { value: saints.map(() => 0) }, uChimes: { value: saints.map(() => 99) },
};
export const storm = { value: 0 };
export const pointer = { value: new THREE.Vector4(0, 4, 0, 0) };
export const pixel = { value: 1 };
export const hop = { value: new THREE.Vector4(0, 0, ASLEEP, 0) };

const material = (vertexShader: string, fragmentShader: string, more: Record<string, THREE.IUniform> = {}, side: THREE.Side = THREE.DoubleSide): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({ vertexShader, fragmentShader, side, uniforms: { ...shared, ...more } });

const buildColumn = (scene: THREE.Scene, i: number): Column => {
  const side = i % 2 === 0 ? -1 : 1;
  const row = Math.floor(i / 2);
  const x = side * (between(8.1, 8.7) + smooth(2, 5, row) * 1.7), z = 13.5 - row * 7 + between(-0.6, 0.6);
  const tall = between(10.8, 11.3) + (row % 2) * 3.2, radius = between(5.7, 6.5);
  const seed = between(0, 50), lobes = 5 + Math.floor(rnd() * 3), turn = between(-1.4, 1.4);
  const base = height(x, z) - 0.3;
  const lean = -side * between(0.9, 1.6), leanZ = between(-0.6, 0.6);
  const axis = (t: number): [number, number] => [lean * t * t + 0.25 * Math.sin(t * 4 + seed), leanZ * t * t + 0.25 * Math.cos(t * 3.4 + seed)];
  const neck = 1.25;
  const thick = (t: number): number => 0.52 + 1.25 * Math.exp(-t * 8) + 0.26 * Math.exp(-(((t - 0.12) * 9) ** 2)) + (neck - 0.52) * t ** 7;
  const [ax, az] = axis(1);
  const rim = (a: number): number => 1 + 0.05 * Math.sin(a * 3 + seed) + 0.035 * Math.sin(a * 7 + seed * 2) + 0.015 * Math.sin(a * 17);
  const drop = (a: number): number => 0.28 * Math.sin(a * 4 + seed) + 0.16 * Math.sin(a * 9 + seed * 3);
  // Under the cap the gills leave the stem like the ribs of a fan vault and curl down again at the rim.
  const under = (v: number): number => tall + 2.7 * v ** 0.62 - 2.9 * v ** 3.4;
  const stem = surface(44, 46, 0, (u, t) => {
    const a = u * TAU, [cx, cz] = axis(t);
    const r = thick(t) * (1 + 0.09 * Math.cos(a * lobes + t * turn * 5) * (1 - t * 0.7) + 0.04 * Math.sin(a * 3 + t * 9 + seed));
    return [cx + Math.cos(a) * r, t * tall, cz + Math.sin(a) * r];
  });
  const gills = surface(150, 18, 1, (u, v) => {
    const a = u * TAU, r = (neck + (radius - neck) * v) * (1 + (rim(a) - 1) * v);
    return [ax + Math.cos(a) * r, under(v) + drop(a) * v * v, az + Math.sin(a) * r];
  });
  const cap = surface(64, 12, 2, (u, v) => {
    const a = u * TAU, w = Math.sin((v * Math.PI) / 2), r = radius * w * (1 + (rim(a) - 1) * w);
    return [ax + Math.cos(a) * r, under(1) + drop(a) * w * w + 2.6 * Math.max(0, 1 - w ** 3.5) ** 0.6, az + Math.sin(a) * r];
  });
  const veilAt = 0.79, [vx, vz] = axis(veilAt);
  const veil = surface(80, 6, 3, (u, v) => {
    const a = u * TAU, r = thick(veilAt) * 0.95 + v * 1.05 * (1 + 0.12 * Math.sin(a * 9 + seed));
    return [vx + Math.cos(a) * r, veilAt * tall + 0.1 - v * v * 0.85 + v * 0.13 * Math.sin(a * 13 + seed), vz + Math.sin(a) * r];
  });
  const own = { uAge: { value: ASLEEP }, uChime: { value: 99 }, uHover: { value: 0 } };
  const mesh = new THREE.Mesh(
    mergeGeometries([stem, gills, cap, veil]),
    material(columnVertex, columnFragment, { ...own, uTint: { value: shared.uTints.value[i] }, uSeed: { value: seed }, uGills: { value: 84 } }),
  );
  mesh.position.set(x, base, z);
  scene.add(mesh);

  // Simple shapes to touch: they are never drawn.
  const ghost = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.5, tall, 8), ghost);
  trunk.position.set(x + lean * 0.35, base + tall / 2, z);
  const lid = new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 6, 0, TAU, 0, Math.PI / 2), ghost);
  lid.scale.y = 0.55;
  lid.position.set(x + ax, base + tall + 0.1, z + az);
  for (const target of [trunk, lid]) {
    target.userData.column = i;
    target.updateMatrixWorld();
  }
  const wave = shared.uWaves.value[i]!;
  wave.x = x;
  wave.y = z;
  return { x, z, side, top: new THREE.Vector3(x + ax, base + tall + 1, z + az), radius, age: ASLEEP, chime: 99, hover: 0, uniforms: own, targets: [trunk, lid] };
};

// Threads that hang from the vault with a drop of light at the end, and the spores each cap lets go when it wakes.
const buildDrops = (scene: THREE.Scene, columns: Column[]): void => {
  const line: number[] = [], lineTint: number[] = [], lineInfo: number[] = [];
  const bead: number[] = [], beadTint: number[] = [], beadInfo: number[] = [];
  const fall: number[] = [], fallTint: number[] = [], fallInfo: number[] = [];
  columns.forEach((column, i) => {
    const tint = shared.uTints.value[i]!.toArray();
    for (let k = 0; k < 30; k++) {
      const a = rnd() * TAU, r = column.radius * Math.sqrt(between(0.18, 0.93));
      const x = column.top.x + Math.cos(a) * r, z = column.top.z + Math.sin(a) * r;
      const y = column.top.y + 0.6 - (r / column.radius) ** 4 * 1.6, long = between(0.7, 4.6), phase = rnd();
      line.push(x, y, z, x, y - long, z);
      lineTint.push(...tint, ...tint);
      lineInfo.push(i, 0, phase, i, 1, phase);
      bead.push(x, y - long, z);
      beadTint.push(...tint);
      beadInfo.push(i, 1, phase);
    }
    for (let k = 0; k < 260; k++) {
      const a = rnd() * TAU, r = column.radius * Math.sqrt(rnd());
      fall.push(column.top.x + Math.cos(a) * r, column.top.y, column.top.z + Math.sin(a) * r);
      fallTint.push(...tint);
      fallInfo.push(i, rnd(), rnd());
    }
  });
  const geometry = (position: number[], tint: number[], info: number[]): THREE.BufferGeometry => {
    const made = new THREE.BufferGeometry();
    made.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    made.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3));
    made.setAttribute('info', new THREE.Float32BufferAttribute(info, 3));
    return made;
  };
  const glow = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;
  const head = `${common} attribute vec3 tint; attribute vec3 info; varying vec3 vTint; varying float vA; uniform float uPixel;`;
  const sway = `vec3 p = position; float w = sin(uTime * .6 + info.z * 30. + p.x) * .10 * info.y; p.x += w; p.z += w * .6;
    vec4 wave = uWaves[int(info.x)]; float lit = smoothstep(1.7, 3.2, wave.z);`;
  const lines = new THREE.LineSegments(geometry(line, lineTint, lineInfo), new THREE.ShaderMaterial({
    ...glow, uniforms: { ...shared },
    vertexShader: `${head} void main() { ${sway} vTint = tint; vA = (.03 + lit * .30) * (.25 + .75 * info.y); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: 'varying vec3 vTint; varying float vA; void main() { gl_FragColor = vec4(vTint * vA, 1.); }',
  }));
  const dot = `varying vec3 vTint; varying float vA; void main() { float d = length(gl_PointCoord - .5) * 2.; float g = exp(-d * d * 5.) - .007; if (g <= 0.) discard; gl_FragColor = vec4(vTint * vA * g, 1.); }`;
  const beads = new THREE.Points(geometry(bead, beadTint, beadInfo), new THREE.ShaderMaterial({
    ...glow, uniforms: { ...shared, uPixel: pixel }, fragmentShader: dot,
    vertexShader: `${head} void main() { ${sway} vTint = mix(vec3(.2, .8, .6), mix(tint, vec3(1., .9, .7), .35), lit);
      vA = (.10 + lit * 1.9) * (.75 + .25 * sin(uTime * 1.6 + info.z * 60.)) + lit * exp(-wave.w * 3.) * 2.;
      vec4 mv = viewMatrix * vec4(p, 1.); gl_PointSize = clamp(uPixel * 150. / -mv.z, 1.5, 34. * uPixel); gl_Position = projectionMatrix * mv; }`,
  }));
  const falling = new THREE.Points(geometry(fall, fallTint, fallInfo), new THREE.ShaderMaterial({
    ...glow, uniforms: { ...shared, uPixel: pixel }, fragmentShader: dot,
    vertexShader: `${head} void main() {
      vec4 wave = uWaves[int(info.x)]; float age = wave.z - 1.9 - info.y * 2.6; float life = clamp(age / (6. + info.z * 5.), 0., 1.);
      vec3 p = position; p.y -= life * (9. + info.z * 4.); p.x += sin(age * .7 + info.y * 40.) * (.2 + life); p.z += cos(age * .6 + info.z * 40.) * (.2 + life);
      vTint = mix(tint, vec3(1., .92, .75), .3); vA = age < 0. ? 0. : sin(life * 3.14159) * (.5 + .5 * sin(uTime * 5. + info.y * 90.)) * 1.5;
      vec4 mv = viewMatrix * vec4(p, 1.); gl_PointSize = vA <= 0. ? 0. : clamp(uPixel * (50. + 50. * info.z) / -mv.z, 1., 16. * uPixel); gl_Position = projectionMatrix * mv; }`,
  }));
  for (const thing of [lines, beads, falling]) {
    thing.frustumCulled = false;
    scene.add(thing);
  }
};

const buildSpores = (scene: THREE.Scene, count: number): void => {
  const position: number[] = [], info: number[] = [];
  for (let i = 0; i < count; i++) {
    position.push(between(-13, 13), between(0, 14), between(-34, 27));
    info.push(rnd(), rnd(), rnd());
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('info', new THREE.Float32BufferAttribute(info, 3));
  const spores = new THREE.Points(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { ...shared, uPixel: pixel, uStorm: storm, uPointer: pointer },
    vertexShader: `${common} attribute vec3 info; uniform float uPixel, uStorm; uniform vec4 uPointer; varying vec3 vC;
      void main() {
        vec3 p = position; float t = uTime * (.12 + info.x * .2);
        p.y = mod(p.y + uTime * (.05 + info.y * .12) + uStorm * info.z * 9., 14.);
        p += vec3(sin(t + info.y * 40.), .5 * sin(t * 1.3 + info.x * 40.), cos(t * .9 + info.z * 40.)) * (.8 + info.x);
        // At the end they all turn around the nave.
        float a = uStorm * (1.2 + info.x * 1.6) * .9; float r = length(p.xy - vec2(0., 7.)); float th = atan(p.y - 7., p.x) + a;
        vec3 whirl = vec3(cos(th) * r * .8, 7. + sin(th) * min(r, 7.) * .9, p.z);
        p = mix(p, whirl, smoothstep(0., .6, uStorm));
        vec3 to = uPointer.xyz - p; float d = length(to);
        float pull = uPointer.w * exp(-d * d * .10);
        p += to * pull * .72 + cross(to / (d + .01), vec3(0., 0., 1.)) * pull * 1.3;
        float ringed; vec3 near = spread(p.xz, ringed) * exp(-p.y * .12);
        float twinkle = .45 + .55 * sin(uTime * (1. + info.x * 2.) + info.y * 80.);
        vC = (mix(vec3(.22, .75, .55), vec3(1., .72, .36), max(uDawn, step(.8, info.z))) * (.30 + pull * 1.5 + uDawn * .5) + near * .6) * twinkle;
        vec4 mv = viewMatrix * vec4(p, 1.);
        vC *= smoothstep(.6, 3., -mv.z);
        gl_PointSize = clamp(uPixel * (26. + 60. * info.x * info.x) / -mv.z, 1., 15. * uPixel);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec3 vC; void main() { float d = length(gl_PointCoord - .5) * 2.; float g = exp(-d * d * 4.5) - .011; if (g <= 0.) discard; gl_FragColor = vec4(vC * g * 1.5, 1.); }`,
  }));
  spores.frustumCulled = false;
  scene.add(spores);
};

// Where a smaller mushroom really stands once the shader has bent it, for touching.
export type Small = { root: THREE.Vector3; cap: THREE.Sphere };

const buildUndergrowth = (scene: THREE.Scene, columns: Column[], count: number): Small[] => {
  // Two builds of mushroom: a bell and a parasol.
  const build = (flat: number): THREE.BufferGeometry => mergeGeometries([
    surface(9, 7, 0, (u, t) => { const r = 0.045 + 0.035 * Math.exp(-t * 6); return [Math.cos(u * TAU) * r, t * 0.93, Math.sin(u * TAU) * r]; }),
    surface(22, 3, 1, (u, v) => { const r = 0.04 + v * (0.22 + flat * 0.2); return [Math.cos(u * TAU) * r, 0.92 - v * v * (0.26 - flat * 0.2), Math.sin(u * TAU) * r]; }),
    surface(22, 7, 2, (u, v) => {
      const w = Math.sin((v * Math.PI) / 2), r = w * (0.26 + flat * 0.2), low = 0.66 + flat * 0.2;
      return [Math.cos(u * TAU) * r, low + (1.06 - low) * Math.sqrt(Math.max(0, 1 - w * w)), Math.sin(u * TAU) * r];
    }),
  ]);
  type Plant = { x: number; z: number; tall: number };
  const plants: Plant[] = [];
  const free = (x: number, z: number): boolean => Math.abs(x) > shore(z) + 0.9 && !(z > 15 && Math.abs(x) < 4.5);
  while (plants.length < count) {
    const kind = rnd();
    let x: number, z: number, tall: number;
    if (kind < 0.42) {                                    // at the feet of the columns
      const column = columns[Math.floor(rnd() * columns.length)]!, a = rnd() * TAU, r = 1.4 + rnd() ** 2 * 3;
      x = column.x + Math.cos(a) * r; z = column.z + Math.sin(a) * r; tall = between(0.3, 1.5);
    } else if (kind < 0.72) {                             // along the water
      z = between(-30, 22); x = (shore(z) + 0.9 + rnd() ** 2 * 3) * (rnd() < 0.5 ? -1 : 1); tall = between(0.18, 0.85);
    } else if (kind < 0.84) {                             // around the altar
      const a = between(-0.1, Math.PI + 0.1), r = between(2.2, 9); x = Math.cos(a) * r; z = -32 + Math.sin(a) * r * 0.55; tall = between(0.4, 2.2) * (0.5 + r / 9);
    } else {                                              // the side aisles
      z = between(-40, 18); x = between(12.5, 26) * (rnd() < 0.5 ? -1 : 1); tall = between(3, 10);
    }
    if (free(x, z)) plants.push({ x, z, tall });
  }
  const places: Small[] = [];
  [0, 1].forEach((flat) => {
    const mine = plants.filter((_, i) => i % 2 === flat);
    const geometry = build(flat);
    const seeds: number[] = [], tints: number[] = [];
    const mesh = new THREE.InstancedMesh(geometry, material(smallVertex, smallFragment), mine.length);
    const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), color = new THREE.Color();
    mine.forEach(({ x, z, tall }, i) => {
      const wide = tall * between(0.75, 1.25);
      turn.setFromAxisAngle(up, rnd() * TAU);
      matrix.compose(new THREE.Vector3(x, height(x, z) - 0.05, z), turn, new THREE.Vector3(wide, tall, wide));
      mesh.setMatrixAt(i, matrix);
      const phase = rnd(), leanX = between(-1, 1), leanZ = between(-1, 1);
      seeds.push(phase, leanX, leanZ, 0);
      places.push({
        root: new THREE.Vector3().setFromMatrixPosition(matrix),
        cap: new THREE.Sphere(new THREE.Vector3(leanX * 0.27, 0.86, leanZ * 0.27).applyMatrix4(matrix), wide * (0.25 + flat * 0.13)),
      });
      const pick = rnd();
      color.setHSL(pick < 0.62 ? between(0.4, 0.5) : pick < 0.85 ? between(0.07, 0.12) : between(0.88, 0.97), 0.85, 0.56);
      tints.push(color.r, color.g, color.b);
    });
    geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(seeds), 4));
    geometry.setAttribute('tint', new THREE.InstancedBufferAttribute(new Float32Array(tints), 3));
    mesh.frustumCulled = false;
    scene.add(mesh);
  });
  return places;
};

const buildRose = (scene: THREE.Scene): void => {
  const R = 8;
  const rim = (a: number): number => 1 + 0.02 * Math.sin(a * 5 + 1) + 0.012 * Math.sin(a * 11);
  const face = surface(192, 20, 1, (u, v) => { const a = u * TAU + Math.PI / 2, r = v * R * (1 + (rim(a) - 1) * v); return [Math.cos(a) * r, Math.sin(a) * r, 1.1 * v ** 3 - 0.6]; });
  const cap = surface(120, 14, 2, (u, v) => {
    const a = u * TAU + Math.PI / 2, w = v * 1.5, bulge = Math.cos(w * Math.PI / 2 - 0.35), r = R * rim(a) * (1 + 0.075 * Math.max(0, bulge));
    return [Math.cos(a) * r, Math.sin(a) * r, 0.55 - Math.sin(w * Math.PI / 2 - 0.35) * 0.9];
  });
  const stem = surface(40, 40, 0, (u, t) => {
    const a = u * TAU, r = 1.0 + 1.7 * Math.exp(-t * 7) + 0.1 * Math.cos(a * 7 + t * 5);
    return [Math.cos(a) * r + 0.3 * Math.sin(t * 5), -11.6 + t * 11.6, -2.4 - Math.sin(t * Math.PI) * 0.6 + Math.sin(a) * r * 0.8];
  });
  const rose = new THREE.Mesh(mergeGeometries([face, cap, stem]), material(columnVertex, roseFragment, petals));
  rose.position.copy(ROSE);
  rose.rotation.x = 0.04;
  rose.scale.setScalar(1.18);
  scene.add(rose);
};

export const stones = Array.from({ length: 13 }, (_, i) => new THREE.Vector3(Math.sin(i * 1.15) * 0.85, 0.12, 19 - i * 3.45));

const buildPath = (scene: THREE.Scene): { stoneGlow: { value: number }[] } => {
  const stoneGlow = stones.map(() => ({ value: 0 }));
  stones.forEach((stone, i) => {
    const seed = rnd() * 9;
    const disc = surface(40, 8, 2, (u, v) => {
      const a = u * TAU, r = 0.86 * v * (1 + 0.07 * Math.sin(a * 3 + seed) + 0.03 * Math.sin(a * 8 + seed));
      return [Math.cos(a) * r, 0.05 * Math.sin(v * 3) - v ** 6 * 0.14, Math.sin(a) * r];
    });
    const mesh = new THREE.Mesh(disc, material(columnVertex, `${common} uniform float uGlow; varying float vPart; varying vec2 vUv; varying vec3 vWP; varying vec3 vN;
      void main() { vec3 n = normalize(vN + 1e-5); if (n.y < 0.) n = -n; float ringed; vec3 near = spread(vWP.xz, ringed);
        float zones = noise(vec3(vUv.y * 9., vUv.x * 3., ${seed.toFixed(2)}));
        vec3 skin = mix(vec3(.05, .05, .035), vec3(.17, .14, .09), zones);
        vec3 col = skin * (mix(vec3(.06, .16, .17), vec3(1., .5, .2), uDawn) + near + lantern(vWP, n) * 1.4);
        float edge = smoothstep(.86, 1., vUv.y);
        col += vec3(1., .62, .25) * uGlow * (edge * 1.1 + pow(zones, 4.) * .5 + .03) + vec3(.1, .6, .45) * edge * .10;
        gl_FragColor = vec4(fogged(col, vWP), 1.); }`, { uGlow: stoneGlow[i]! }));
    mesh.position.copy(stone);
    scene.add(mesh);
  });
  return { stoneGlow };
};

// The visitor: a small mushroom in a cloak, carrying a lantern.
const buildPilgrim = (scene: THREE.Scene): THREE.Group => {
  const pilgrim = new THREE.Group();
  const cloak = mergeGeometries([
    surface(28, 14, 0, (u, t) => { const a = u * TAU, r = (0.27 - 0.17 * t ** 0.8) * (1 + 0.07 * Math.cos(a * 7) * (1 - t)); return [Math.cos(a) * r, t * 0.62, Math.sin(a) * r]; }),
    surface(28, 12, 2, (u, v) => { const a = u * TAU, w = Math.sin((v * Math.PI) / 2), r = 0.36 * w; return [Math.cos(a) * r, 0.6 + 0.36 * Math.sqrt(Math.max(0, 1 - w * w)) ** 1.1, Math.sin(a) * r]; }),
    surface(28, 3, 1, (u, v) => { const a = u * TAU, r = 0.08 + 0.28 * v; return [Math.cos(a) * r, 0.62 - 0.02 * v, Math.sin(a) * r]; }),
  ]);
  pilgrim.add(new THREE.Mesh(cloak, material(columnVertex, `${common} varying float vPart; varying vec2 vUv; varying vec3 vWP; varying vec3 vN;
    void main() { vec3 view = normalize(cameraPosition - vWP); vec3 n = normalize(vN + 1e-5); if (dot(n, view) < 0.) n = -n;
      float fres = pow(1. - clamp(dot(n, view), 0., 1.), 2.); float ringed; vec3 near = spread(vWP.xz, ringed);
      vec2 grid = vec2(fract(vUv.x * 7.), vUv.y * 4.); vec2 c = vec2(grid.x - .5, fract(grid.y) - .5);
      float spot = vPart > 1.5 ? smoothstep(.27, .2, length(c * vec2(1., 1.))) * step(.6, vUv.y * 4.) : 0.;
      vec3 skin = vPart < .5 ? vec3(.20, .15, .10) : vPart < 1.5 ? vec3(.8, .62, .4) : mix(vec3(.55, .045, .03), vec3(.95, .85, .68), spot);
      vec3 moon = mix(vec3(.10, .26, .28), vec3(1.1, .6, .28), uDawn);
      vec3 col = skin * (moon * (.45 + 1.6 * fres) + near * .8 + lantern(vWP, n) * .55);
      col += (vPart > 1.5 ? vec3(1., .25, .1) : vec3(.9, .5, .2)) * (.05 + .10 * fres);
      gl_FragColor = vec4(fogged(col, vWP), 1.); }`)));
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), new THREE.ShaderMaterial({
    vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'void main() { gl_FragColor = vec4(5.5, 2.9, 1.05, 1.); }',
  }));
  lamp.position.set(0.4, 0.42, -0.08);
  lamp.name = 'lamp';
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.4, 5), new THREE.MeshBasicMaterial({ color: '#0b0805' }));
  stick.position.set(0.25, 0.5, -0.05);
  stick.rotation.z = 1.25;
  pilgrim.add(lamp, stick);
  scene.add(pilgrim);
  return pilgrim;
};

export const buildWorld = (light: boolean) => {
  const scene = new THREE.Scene();
  const plain = columnVertex.replace('attribute float part;', 'const float part = 0.;');
  const sky = new THREE.Mesh(new THREE.SphereGeometry(160, 32, 20), material(plain, skyFragment, {}, THREE.BackSide));
  scene.add(sky);

  const columns = saints.map((_, i) => buildColumn(scene, i));
  buildRose(scene);
  const undergrowth = buildUndergrowth(scene, columns, light ? 420 : 760);
  buildDrops(scene, columns);
  buildSpores(scene, light ? 1300 : 2600);
  const { stoneGlow } = buildPath(scene);
  const pilgrim = buildPilgrim(scene);

  const ground = new THREE.Mesh(surface(110, 130, 0, (u, v) => { const x = (u - 0.5) * 80, z = 36 - v * 88; return [x, height(x, z), z]; }), material(columnVertex, groundFragment));
  scene.add(ground);

  const size = light ? 512 : 1024;
  const water = new Reflector(new THREE.PlaneGeometry(14, 70), {
    textureWidth: size, textureHeight: size, clipBias: 0.002, multisample: 0,
    shader: { name: 'Water', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } }, vertexShader: waterVertex, fragmentShader: waterFragment },
  });
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0, 0);
  Object.assign((water.material as THREE.ShaderMaterial).uniforms, shared, { uHop: hop });
  scene.add(water);
  return { scene, columns, undergrowth, stoneGlow, pilgrim };
};
