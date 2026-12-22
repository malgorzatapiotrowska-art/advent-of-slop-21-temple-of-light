// Shader code shared by everything in the temple.
export const common = /* glsl */ `
  uniform float uTime;
  uniform float uDawn;
  uniform vec4 uWaves[12];   // x, z, seconds since waking (negative while asleep), seconds since last chime
  uniform vec3 uTints[12];
  uniform vec4 uTouch;       // x, y, z, seconds since the touch
  uniform vec3 uLantern;

  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float hash3(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3. - 2. * f);
    return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { return .5 * noise(p) + .25 * noise(p * 2.03) + .125 * noise(p * 4.1) + .0625 * noise(p * 8.2); }

  // Air: cold and green at first, warm once the window is lit.
  vec3 air(vec3 dir, vec3 eye) {
    float toward = pow(max(dot(dir, normalize(vec3(0., 11.5, -34.) - eye)), 0.), 7.);
    vec3 low = mix(vec3(.004, .013, .017), vec3(.016, .010, .012), uDawn);
    vec3 high = mix(vec3(.010, .034, .042), vec3(.060, .026, .030), uDawn);
    return mix(low, high, smoothstep(-.15, .55, dir.y)) + toward * mix(vec3(.012, .05, .06), vec3(.20, .092, .030), uDawn);
  }
  vec3 fogged(vec3 c, vec3 wp) {
    vec3 ray = wp - cameraPosition;
    float d = length(ray);
    return mix(clamp(c, 0., 30.), air(ray / d, cameraPosition), 1. - exp(-pow(d * .0185, 1.7)));
  }

  // Light that woken mushrooms throw on whatever stands near them, and the ring that runs out when they wake.
  vec3 spread(vec2 p, out float ringSum) {
    vec3 sum = vec3(0.);
    ringSum = 0.;
    for (int i = 0; i < 12; i++) {
      float age = uWaves[i].z;
      if (age < 0.) continue;
      float d = distance(p, uWaves[i].xy), r = age * 6.5;
      float lit = (1. - smoothstep(r - 5., r, d)) * exp(-d * .21);
      float ring = exp(-pow((d - r) * .9, 2.)) * exp(-age * .42) * 2.2;
      float chime = exp(-uWaves[i].w * 2.4) * .5;
      sum += uTints[i] * (lit * (1. + chime) + ring);
      ringSum += ring;
    }
    if (uTouch.w >= 0.) {
      float d = distance(p, uTouch.xz), r = uTouch.w * 5.;
      float ring = exp(-pow((d - r) * 1.3, 2.)) * exp(-uTouch.w * 1.1) * 1.6;
      sum += vec3(.45, 1., .62) * (ring + exp(-d * 1.2 - uTouch.w * .7) * .8);
      ringSum += ring;
    }
    return sum;
  }
  vec3 lantern(vec3 wp, vec3 n) {
    vec3 l = uLantern - wp;
    float d = length(l);
    return vec3(1., .58, .22) * (.35 + .65 * max(dot(n, l / d), 0.)) * 1.5 / (1. + d * d * .7);
  }
`;

export const columnVertex = /* glsl */ `
  attribute float part;
  varying float vPart; varying vec2 vUv; varying vec3 vWP; varying vec3 vN;
  void main() {
    vPart = part; vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.);
    vWP = wp.xyz;
    vN = normalize(mat3(modelMatrix) * normal + vec3(0., 1e-4, 0.));
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const columnFragment = /* glsl */ `
  ${common}
  uniform vec3 uTint; uniform float uAge; uniform float uChime; uniform float uHover; uniform float uSeed; uniform float uGills;
  varying float vPart; varying vec2 vUv; varying vec3 vWP; varying vec3 vN;
  void main() {
    vec3 view = normalize(cameraPosition - vWP);
    vec3 n = normalize(vN + 1e-5);
    if (dot(n, view) < 0.) n = -n;
    float a = vUv.x * 6.28318;
    float front = uAge < 0. ? -1. : uAge / 2.1;            // the light climbs the stem, then opens along the gills
    vec3 toWindow = normalize(vec3(0., 11.5, -34.) - vWP);
    float back = pow(max(dot(-view, toWindow), 0.), 3.);
    float fres = pow(1. - clamp(dot(n, view), 0., 1.), 3.);
    vec3 moon = mix(vec3(.035, .11, .125), vec3(.55, .28, .12), uDawn);
    float ringed;
    vec3 near = spread(vWP.xz, ringed) * exp(-vWP.y * .22);
    vec3 col = vec3(0.);

    if (vPart < .5) {                                       // stem
      float s = vUv.y * .5;
      float lit = smoothstep(0., .1, front - s);
      float head = exp(-pow((front - s) * 13., 2.));
      vec3 q = vec3(cos(a) * 3.2, vWP.y * .28, sin(a) * 3.2) + uSeed;
      float fibre = noise(vec3(cos(a) * 16., vWP.y * .55, sin(a) * 16.) + uSeed);
      float bark = fbm(q * 2.);
      float tw = noise(q + .9 * noise(q * 1.7));
      float vein = pow(1. - abs(tw * 2. - 1.), 9.);
      float vein2 = pow(1. - abs(noise(q * 2.3 + 7.) * 2. - 1.), 10.);
      vec3 skin = mix(vec3(.05, .075, .068), vec3(.23, .24, .20), fibre * .6 + bark * .5);
      float moss = smoothstep(3.6, 0., vWP.y + bark * 3.);
      skin = mix(skin, vec3(.018, .055, .025), moss * .8);
      col = skin * (moon * (.16 + 1.5 * fres + .55 * max(dot(n, toWindow), 0.)) + near * .9 + lantern(vWP, n));
      float run = .75 + .25 * sin(vWP.y * 1.3 - uTime * 1.8 + uSeed);
      col += uTint * lit * (vein * 1.25 + vein2 * .5 + .045 + fibre * .05) * run;
      col += uTint * head * (1. + 2.2 * vein + fibre);
      col += vec3(.2, .8, .55) * vein * .05 * (.6 + .4 * sin(uTime * .8 + uSeed));
      col += uTint * lit * smoothstep(.72, 1., vUv.y) * .3;
    } else if (vPart < 1.5) {                               // gills
      float v = clamp(vUv.y, 0., 1.), s = .5 + v * .5;
      float lit = smoothstep(0., .1, front - s);
      float head = exp(-pow((front - s) * 11., 2.));
      float g = vUv.x * uGills;
      float wob = (noise(vec3(cos(a) * 5., sin(a) * 5., v * 5.) + uSeed) - .5) * .5;
      float full = pow(abs(fract(g + wob) - .5) * 2., 2.4);
      float half1 = pow(abs(fract(g + wob + .5) - .5) * 2., 3.5) * smoothstep(.22, .42, v);
      float half2 = pow(abs(fract(g * 2. + wob * 2. + .5) - .5) * 2., 4.) * smoothstep(.55, .72, v);
      float ridge = max(full, max(half1, half2 * .8));
      float soft = clamp(fwidth(g) * 1.3, 0., 1.);
      ridge = mix(ridge, .34, smoothstep(.45, 1., soft));
      float vault = .32 + .68 * pow(v, 1.8) + .55 * exp(-v * 7.);
      float cross = .85 + .3 * fbm(vec3(cos(a) * v * 7., sin(a) * v * 7., uSeed));
      col = vec3(.12, .15, .13) * (.25 + ridge) * (moon * (.22 + .7 * back) + near + lantern(vWP, n));
      col += vec3(.10, .42, .33) * ridge * vault * .10 * (.7 + .3 * sin(uTime * .7 + uSeed + v * 3.));
      vec3 hot = mix(uTint, vec3(1., .93, .78), .22 * ridge);
      col += hot * lit * ridge * vault * cross * .72;
      col += uTint * lit * .06;
      float beat = exp(-pow((v - uChime * 1.15) * 5., 2.)) * exp(-uChime * 1.7);
      col += hot * lit * beat * (.25 + ridge) * 1.5;
      col += hot * head * (.4 + 1.8 * ridge);
      col += hot * uHover * ridge * vault * .35;
      col += hot * smoothstep(.965, 1., v) * (lit * 1.1 + .07);
    } else if (vPart < 2.5) {                               // cap
      float spots = smoothstep(.62, .7, noise(vec3(vUv.x * 26., vUv.y * 9., uSeed)));
      vec3 skin = mix(vec3(.035, .05, .05), uTint * .10 + .03, .6) + spots * .12;
      col = skin * (moon * (.3 + 1.6 * fres) + lantern(vWP, n));
      col += uTint * smoothstep(.0, .1, front - 1.) * (.10 + .35 * smoothstep(.3, 1., vUv.y) + spots * .3);
    } else {                                                // veil
      float lit = smoothstep(0., .1, front - .39);
      float lace = pow(abs(fract(vUv.x * 40.) - .5) * 2., 3.);
      col = vec3(.12, .14, .12) * (moon * (.3 + back) + near);
      col += uTint * lit * (.10 + .5 * lace + smoothstep(.85, 1., vUv.y) * .9);
    }
    gl_FragColor = vec4(fogged(col, vWP), 1.);
  }
`;

export const roseFragment = /* glsl */ `
  ${common}
  uniform float uPetals[12]; uniform float uChimes[12]; uniform vec3 uGlass[12];
  varying float vPart; varying vec2 vUv; varying vec3 vWP; varying vec3 vN;
  // Stained glass between the gills of the oldest mushroom. Twelve petals, one for each column.
  vec2 cell(vec2 p) {
    #define hash(q) fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453)
    vec2 i = floor(p), f = fract(p); float a = 9., b = 9.; float id = 0.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(x, y), h = vec2(hash(i + o), hash(i + o + 17.3));
      float d = length(o + h - f);
      if (d < a) { b = a; a = d; id = hash(i + o + 5.1); } else if (d < b) b = d;
    }
    #undef hash
    return vec2(b - a, id);
  }
  void main() {
    vec3 view = normalize(cameraPosition - vWP);
    vec3 n = normalize(vN + 1e-5); if (dot(n, view) < 0.) n = -n;
    float fres = pow(1. - clamp(dot(n, view), 0., 1.), 2.);
    vec3 col;
    if (vPart > .5 && vPart < 1.5) {
      float v = clamp(vUv.y, 0., 1.), turn = vUv.x * 12.;
      int id = int(mod(floor(turn), 12.));
      float x = fract(turn) - .5;                         // -.5 to .5 across one petal
      float on = 0., chime = 9.; vec3 tint = vec3(0.);
      for (int i = 0; i < 12; i++) if (i == id) { on = uPetals[i]; tint = uGlass[i]; chime = uChimes[i]; }
      float arc = x * v * 6.28318 / 12. * 8.;              // the same, in units of length
      // Outer petal: a lancet with a round head. Inner ring: a small one.
      float wide = .5 * v * 6.28318 / 12. * 8.;
      float head = .80;
      float outer = v > head ? length(vec2(arc, (v - head) * 8.)) - .5 * head * 4.18 * .86 : abs(arc) - wide * .86;
      outer = max(outer, (.44 - v) * 8.);
      float inner = max(abs(arc) - wide * .80, max((.185 - v) * 8., (v - .405) * 8.));
      // Between the round heads, small lights.
      float x2 = fract(turn + .5) - .5;
      float gem = length(vec2(x2 * v * 4.18, (v - .945) * 8.)) - .25;
      float eye = (v - .15) * 8.;
      float lead = min(min(outer, inner), min(gem, eye));
      float glass = smoothstep(.03, -.05, lead);
      vec2 p = vec2(cos(vUv.x * 6.28318), sin(vUv.x * 6.28318)) * v * 8.;
      vec2 shard = cell(p * 1.05 + 3.);
      float cames = smoothstep(.015, .085, shard.x);
      float gill = pow(abs(fract(vUv.x * 144.) - .5) * 2., 1.6);
      gill = mix(gill, .5, smoothstep(.5, 1., fwidth(vUv.x * 144.)));
      vec3 asleep = mix(vec3(.018, .10, .15), vec3(.03, .19, .17), shard.y) * (.75 + .25 * sin(uTime * .5 + float(id)));
      vec3 lit = mix(tint, tint.gbr * .5 + tint * .5, (shard.y - .5) * .55) * (.55 + .9 * shard.y);
      lit = mix(lit, vec3(1., .74, .36), .06 + .10 * uDawn) * (.88 + .10 * uDawn + .55 * exp(-chime * 2.2));
      vec3 light = mix(asleep, lit, on);
      if (gem < .02) light = mix(asleep, vec3(1., .66, .24) * 1.2, on);
      if (eye < .1) {
        float rays = .6 + .4 * sin(vUv.x * 6.28318 * 24.);
        light = mix(vec3(.05, .26, .24) * rays, vec3(1., .66, .26) * (.8 + rays), uDawn) * (1.2 - v * 3.);
        cames = 1.;
      }
      col = light * glass * (.12 + .88 * cames) * (.42 + .75 * gill);
      col += vec3(.02, .035, .034) * (1. - glass) * (1. + 2. * uDawn);
      col += mix(vec3(.03, .15, .14), vec3(.7, .38, .13), uDawn) * exp(-abs(lead) * 16.) * .28;
      gl_FragColor = vec4(clamp(col, 0., 30.), 1.);
      return;
    }
    float fibre = noise(vec3(vUv.x * 60., vWP.y * .5, 3.));
    col = vec3(.06, .08, .07) * (.4 + fibre) * (vec3(.04, .12, .13) * (.4 + 2. * fres) + uDawn * vec3(.9, .45, .18) * (.2 + fres));
    col += mix(vec3(.05, .28, .24), vec3(1.4, .72, .25), uDawn) * pow(fibre, 5.) * .8;
    if (vPart > 1.5) col += mix(vec3(.02, .12, .11), vec3(1., .5, .18), uDawn) * smoothstep(.55, 1., vUv.y) * .5;
    gl_FragColor = vec4(fogged(col, vWP), 1.);
  }
`;

export const smallVertex = /* glsl */ `
  ${common}
  attribute float part; attribute vec4 seed; attribute vec3 tint;
  varying float vPart; varying vec2 vUv; varying vec3 vWP; varying vec3 vN; varying vec3 vLight; varying vec3 vTint; varying float vSeed;
  void main() {
    vPart = part; vUv = uv; vTint = tint; vSeed = seed.x;
    vec3 root = (modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz;
    float ringed;
    vLight = spread(root.xz, ringed);
    vec3 p = position;
    float bend = p.y * p.y;
    p.x += (seed.y * .35 + .035 * sin(uTime * .9 + seed.x * 40.) + ringed * .12) * bend;
    p.z += (seed.z * .35 + .03 * cos(uTime * .7 + seed.x * 31.)) * bend;
    p.xz *= 1. + ringed * .12 * p.y;
    vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.);
    vWP = wp.xyz;
    vN = normalize(mat3(modelMatrix * instanceMatrix) * normal + vec3(0., 1e-4, 0.));
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const smallFragment = /* glsl */ `
  ${common}
  varying float vPart; varying vec2 vUv; varying vec3 vWP; varying vec3 vN; varying vec3 vLight; varying vec3 vTint; varying float vSeed;
  void main() {
    vec3 view = normalize(cameraPosition - vWP);
    vec3 n = normalize(vN + 1e-5); if (dot(n, view) < 0.) n = -n;
    float fres = pow(1. - clamp(dot(n, view), 0., 1.), 2.);
    vec3 bright = vLight / (1. + .7 * max(vLight.r, max(vLight.g, vLight.b)));
    float power = dot(bright, vec3(.55));
    float idle = step(.72, fract(vSeed * 7.13)) * (.55 + .45 * sin(uTime * (.5 + vSeed) + vSeed * 50.));
    float glow = idle * .5 + min(power * 1.5, .85) + uDawn * .08;
    vec3 tint = mix(vTint, vLight / max(max(vLight.r, vLight.g), max(vLight.b, .001)), min(power * 1.2, .55));
    vec3 moon = mix(vec3(.05, .15, .16), vec3(.42, .2, .09), uDawn);
    vec3 col;
    if (vPart < .5) col = vec3(.16, .18, .15) * (moon * (.25 + fres) + bright * .5 + lantern(vWP, n)) + tint * glow * .26 * smoothstep(.2, 1., vUv.y);
    else if (vPart < 1.5) {
      float gill = pow(abs(fract(vUv.x * 26.) - .5) * 2., 2.);
      col = tint * glow * (.35 + gill * .9) + vec3(.05) * lantern(vWP, n);
    } else {
      float spots = smoothstep(.60, .80, noise(vec3(vUv.x * 16., vUv.y * 7., vSeed * 90.)));
      col = mix(tint * .13, vec3(.3), spots * .4) * (moon * (.35 + 1.5 * fres) + bright * .22 + lantern(vWP, n));
      col += tint * glow * (.16 + .6 * pow(max(vUv.y, 0.), 3.) + spots * .35);
    }
    gl_FragColor = vec4(fogged(col, vWP), 1.);
  }
`;

export const groundFragment = /* glsl */ `
  ${common}
  varying vec2 vUv; varying vec3 vWP; varying vec3 vN; varying float vPart;
  void main() {
    vec3 n = normalize(vN + 1e-5);
    float moss = fbm(vWP * 1.6), grain = noise(vWP * 14.);
    n = normalize(n + (vec3(noise(vWP * 5.), .5, noise(vWP * 5. + 9.)) - .5) * .9);
    vec3 base = mix(vec3(.018, .03, .022), vec3(.05, .10, .045), moss * 1.3) * (.6 + .7 * grain);
    float ringed;
    vec3 near = spread(vWP.xz, ringed);
    vec3 moon = mix(vec3(.05, .15, .16), vec3(.5, .25, .11), uDawn);
    vec3 toWindow = normalize(vec3(0., 11.5, -34.) - vWP);
    vec3 col = base * (moon * (.25 + .8 * max(dot(n, toWindow), 0.)) + near * 1.7 + lantern(vWP, n) * 1.6);
    // Mycelium: thin threads that only show where light travels through them.
    vec3 q = vec3(vWP.x, 0., vWP.z);
    float w1 = noise(q * .9 + noise(q * 2.) * .8), w2 = noise(q * 2.1 + 20.);
    float thread = pow(1. - abs(w1 * 2. - 1.), 22.) + .6 * pow(1. - abs(w2 * 2. - 1.), 20.);
    col += near * thread * (1.1 + ringed * 2.) + vec3(.05, .3, .2) * thread * .07;
    gl_FragColor = vec4(fogged(col, vWP), 1.);
  }
`;

export const skyFragment = /* glsl */ `
  ${common}
  varying vec2 vUv; varying vec3 vWP; varying vec3 vN; varying float vPart;
  void main() {
    vec3 dir = normalize(vWP - cameraPosition);
    vec3 col = air(dir, cameraPosition);
    vec3 cellp = dir * 90.; vec3 id = floor(cellp);
    float s = hash3(id), d = length(fract(cellp) - .5);
    float star = step(.985, s) * smoothstep(.32, 0., d) * (.6 + .4 * sin(uTime * (1. + s * 3.) + s * 900.));
    float river = fbm(dir * 3. + vec3(0., 0., uTime * .004));
    col += smoothstep(.05, .4, dir.y) * (star * vec3(.8, 1., .95) * (1. - uDawn * .6) + pow(river, 3.) * mix(vec3(.04, .13, .14), vec3(.35, .16, .1), uDawn));
    gl_FragColor = vec4(col, 1.);
  }
`;

export const waterVertex = /* glsl */ `
  uniform mat4 textureMatrix; varying vec4 vMirror; varying vec3 vWP;
  void main() {
    vMirror = textureMatrix * vec4(position, 1.);
    vec4 wp = modelMatrix * vec4(position, 1.);
    vWP = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const waterFragment = /* glsl */ `
  ${common}
  uniform sampler2D tDiffuse; uniform vec3 color; uniform vec4 uHop; varying vec4 vMirror; varying vec3 vWP;
  vec2 rings(vec2 p, vec2 c, float age, float power) {
    vec2 d = p - c; float r = length(d) + .001;
    float w = sin((r - age * 1.5) * 9.) * exp(-pow((r - age * 1.5) * 1.1, 2.)) * exp(-age * .9);
    return age < 0. ? vec2(0.) : d / r * w * power;
  }
  void main() {
    vec2 p = vWP.xz;
    float t = uTime * .35;
    vec2 wave = vec2(noise(vec3(p * vec2(1.6, .8), t)) - .5, noise(vec3(p * vec2(1.6, .8) + 31., t)) - .5) * .034;
    wave += (vec2(noise(vec3(p * 5., t * 2.)), noise(vec3(p * 5. + 9., t * 2.))) - .5) * .016;
    wave += rings(p, uHop.xy, uHop.z, .09) + rings(p, uTouch.xz, uTouch.w, .09);
    vec4 uv = vMirror;
    uv.xy += wave * uv.w;
    vec3 mirror = texture2DProj(tDiffuse, uv).rgb;
    vec3 view = normalize(cameraPosition - vWP);
    float f = .30 + .70 * pow(1. - clamp(view.y, 0., 1.), 4.);
    float ringed; vec3 near = spread(p, ringed);
    vec3 col = mirror * f * vec3(.86, .97, 1.) + vec3(.002, .010, .012) + near * .018;
    gl_FragColor = vec4(fogged(col, vWP), 1.);
  }
`;

export const composite = {
  uniforms: {
    tDiffuse: { value: null }, uSun: { value: null as unknown }, uRays: { value: 0 }, uClock: { value: 0 }, uAspect: { value: 1 }, uFade: { value: 0 }, uDawn: { value: 0 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 uSun; uniform float uRays, uClock, uAspect, uFade, uDawn; varying vec2 vUv;
    float rnd(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
    vec3 film(vec3 x) { return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      // Shafts of light: what is bright near the window is smeared away from it, and the columns cut into it.
      float jitter = rnd(gl_FragCoord.xy + 5.588238 * floor(mod(uClock * 60., 64.)));
      vec2 way = (uSun - vUv) * .82;
      vec3 rays = vec3(0.); float fall = 1.;
      for (int i = 0; i < 28; i++) {
        vec2 at = vUv + way * (float(i) + jitter) / 28.;
        vec2 off = (at - uSun) * vec2(uAspect, 1.);
        vec3 s = texture2D(tDiffuse, clamp(at, .002, .998)).rgb;
        rays += min(max(s - .22, 0.), 1.1) * exp(-dot(off, off) * 9.);
      }
      col += rays / 28. * uRays;
      vec2 c = vUv - .5;
      col *= 1. - dot(c, c) * .95;
      col = film(col * 1.22);
      col = pow(col, vec3(1. / 2.2));
      col = mix(col, col * col * (3. - 2. * col), .22);
      col += (rnd(gl_FragCoord.xy + fract(uClock) * 61.) - .5) * .022;
      gl_FragColor = vec4(col * uFade, 1.);
    }
  `,
};
