// Everything heard here is made on the spot: bells for the mushrooms, a drone for the hall, a choir for the end.
const scale = [146.83, 220, 369.99, 293.66, 440, 329.63, 554.37, 493.88, 739.99, 587.33, 880, 659.25];

export class Organ {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private hall!: ConvolverNode;
  private drone!: GainNode;
  private choir: GainNode | null = null;
  muted = false;

  // Browsers only allow sound after a touch, so the first touch builds the organ.
  start(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = this.muted ? 0 : 0.8;
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -14;
    this.out.connect(limit).connect(ctx.destination);
    this.hall = ctx.createConvolver();
    const length = Math.floor(ctx.sampleRate * 5.5);
    const echo = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let side = 0; side < 2; side++) {
      const data = echo.getChannelData(side);
      let last = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const soft = 0.25 + 0.7 * t;
        last = last * soft + (Math.random() * 2 - 1) * (1 - soft);
        data[i] = last * (1 - t) ** 3.2 * Math.min(1, i / 900);
      }
    }
    this.hall.buffer = echo;
    const wet = ctx.createGain();
    wet.gain.value = 1.5;
    this.hall.connect(wet).connect(this.out);

    this.drone = ctx.createGain();
    this.drone.gain.value = 0;
    this.drone.gain.linearRampToValueAtTime(0.1, ctx.currentTime + 6);
    this.drone.connect(this.out);
    this.drone.connect(this.hall);
    for (const [hz, level] of [[73.42, 0.5], [73.7, 0.4], [110, 0.28], [146.83, 0.12]] as const) {
      const tone = ctx.createOscillator();
      tone.type = 'triangle';
      tone.frequency.value = hz;
      const gain = ctx.createGain();
      gain.gain.value = level;
      const slow = ctx.createOscillator();
      slow.frequency.value = 0.05 + Math.random() * 0.08;
      const depth = ctx.createGain();
      depth.gain.value = level * 0.4;
      slow.connect(depth).connect(gain.gain);
      tone.connect(gain).connect(this.drone);
      tone.start();
      slow.start();
    }
  }

  bell(note: number, level: number, pan = 0): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const hz = scale[note % 12] ?? 440;
    const at = ctx.currentTime;
    const place = ctx.createStereoPanner();
    place.pan.value = pan;
    place.connect(this.hall);
    const dry = ctx.createGain();
    dry.gain.value = 0.4;
    place.connect(dry).connect(this.out);
    for (const [ratio, part, hold] of [[1, 1, 2.6], [2, 0.42, 1.7], [2.99, 0.2, 1], [4.21, 0.1, 0.5], [0.5, 0.28, 3]] as const) {
      const tone = ctx.createOscillator();
      tone.frequency.value = hz * ratio;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(level * part, at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + hold);
      tone.connect(gain).connect(place);
      tone.start(at);
      tone.stop(at + hold + 0.05);
    }
  }

  // The light climbing a stem: a soft rising breath.
  rise(note: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const at = ctx.currentTime;
    const hz = (scale[note % 12] ?? 440) / 2;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.09, at + 1.4);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 4.5);
    const filter = ctx.createBiquadFilter();
    filter.Q.value = 3;
    filter.frequency.setValueAtTime(hz, at);
    filter.frequency.exponentialRampToValueAtTime(hz * 7, at + 2);
    filter.connect(gain).connect(this.hall);
    for (const cents of [-7, 6]) {
      const tone = ctx.createOscillator();
      tone.type = 'sawtooth';
      tone.frequency.value = hz;
      tone.detune.value = cents;
      tone.connect(filter);
      tone.start(at);
      tone.stop(at + 4.6);
    }
  }

  sing(): void {
    const ctx = this.ctx;
    if (!ctx || this.choir) return;
    const at = ctx.currentTime;
    const all = ctx.createGain();
    this.choir = all;
    all.gain.setValueAtTime(0, at);
    all.gain.linearRampToValueAtTime(0.11, at + 7);
    all.gain.linearRampToValueAtTime(0.035, at + 24);
    all.connect(this.hall);
    // Two vowel-like resonances turn plain saw waves into voices.
    for (const [formant, level] of [[620, 1], [1080, 0.55], [2600, 0.12]] as const) {
      const mouth = ctx.createBiquadFilter();
      mouth.type = 'bandpass';
      mouth.frequency.value = formant;
      mouth.Q.value = 4;
      const gain = ctx.createGain();
      gain.gain.value = level;
      mouth.connect(gain).connect(all);
      for (const hz of [146.83, 220, 293.66, 369.99, 440, 659.25]) {
        for (const cents of [-9, 8]) {
          const voice = ctx.createOscillator();
          voice.type = 'sawtooth';
          voice.frequency.value = hz;
          voice.detune.value = cents;
          const wobble = ctx.createOscillator();
          wobble.frequency.value = 4.4 + Math.random();
          const depth = ctx.createGain();
          depth.gain.value = 9;
          wobble.connect(depth).connect(voice.detune);
          const share = ctx.createGain();
          share.gain.value = 0.2;
          voice.connect(share).connect(mouth);
          voice.start(at);
          wobble.start(at);
          this.voices.push(voice, wobble);
        }
      }
    }
  }
  private voices: OscillatorNode[] = [];

  hush(): void {
    const ctx = this.ctx;
    if (!ctx || !this.choir) return;
    this.choir.gain.cancelScheduledValues(ctx.currentTime);
    this.choir.gain.setTargetAtTime(0, ctx.currentTime, 0.8);
    for (const voice of this.voices) voice.stop(ctx.currentTime + 4);
    this.voices = [];
    this.choir = null;
  }

  mute(on: boolean): void {
    this.muted = on;
    if (this.ctx) this.out.gain.setTargetAtTime(on ? 0 : 0.8, this.ctx.currentTime, 0.1);
  }
}
