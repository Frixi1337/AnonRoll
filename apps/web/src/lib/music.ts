// Фоновая мелодия: генерируется в браузере через Web Audio, поэтому не нужно грузить файлы и нет вопросов с правами.
// Медленный эмбиент в ла-миноре: пэды, бас, мягкое арпеджио и редкие ноты мелодии с эхом и ревербом.
const BPM = 72;
const STORAGE_KEY = 'anonroll:music';
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

// 4 аккорда по 8 долей: Am7 → Fmaj7 → Cmaj7 → G6
const PROGRESSION = [
  { bass: 45, pad: [57, 60, 64, 67], arp: [64, 67, 69, 72, 76] },
  { bass: 41, pad: [57, 60, 64, 65], arp: [64, 65, 69, 72, 77] },
  { bass: 48, pad: [59, 60, 64, 67], arp: [64, 67, 71, 72, 76] },
  { bass: 43, pad: [59, 62, 64, 67], arp: [62, 67, 71, 74, 76] },
];
const MELODY = [69, 72, 74, 76, 79, 81, 84];
const ARP_PATTERN = [0, 1, 2, 1, 3, 2, 4, 2];

class MusicEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private reverb: GainNode | null = null;
  private echo: GainNode | null = null;
  private padBus: GainNode | null = null;
  private timer: number | null = null;
  private nextTime = 0;
  private step = 0;
  private melodyIndex = 3;
  private running = false;
  private readonly level = 0.5;
  enabled = true;

  constructor() {
    try { this.enabled = localStorage.getItem(STORAGE_KEY) !== 'off'; } catch { /* storage may be blocked */ }
  }

  setEnabled(value: boolean) {
    this.enabled = value;
    try { localStorage.setItem(STORAGE_KEY, value ? 'on' : 'off'); } catch { /* ignore */ }
    if (value) void this.start(); else this.stop();
  }

  private build() {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return false;
    const ctx: AudioContext = new Ctx();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = 0;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -22; compressor.ratio.value = 3; compressor.attack.value = 0.02; compressor.release.value = 0.3;
    master.connect(compressor); compressor.connect(ctx.destination);
    this.master = master;

    const convolver = ctx.createConvolver();
    convolver.buffer = this.impulse(ctx, 3.4, 2.4);
    const wet = ctx.createGain(); wet.gain.value = 0.55;
    const reverb = ctx.createGain();
    reverb.connect(convolver); convolver.connect(wet); wet.connect(master);
    this.reverb = reverb;

    const delay = ctx.createDelay(2);
    delay.delayTime.value = 0.75 * (60 / BPM);
    const feedback = ctx.createGain(); feedback.gain.value = 0.36;
    const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 2200;
    const echo = ctx.createGain();
    echo.connect(delay); delay.connect(tone); tone.connect(feedback); feedback.connect(delay);
    tone.connect(master); tone.connect(reverb);
    this.echo = echo;

    const padFilter = ctx.createBiquadFilter(); padFilter.type = 'lowpass'; padFilter.frequency.value = 1100; padFilter.Q.value = 0.5;
    const padBus = ctx.createGain();
    padBus.connect(padFilter); padFilter.connect(master); padFilter.connect(reverb);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lfoDepth = ctx.createGain(); lfoDepth.gain.value = 380;
    lfo.connect(lfoDepth); lfoDepth.connect(padFilter.frequency); lfo.start();
    this.padBus = padBus;
    return true;
  }

  private impulse(ctx: AudioContext, seconds: number, decay: number) {
    const rate = ctx.sampleRate, length = Math.floor(rate * seconds);
    const buffer = ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
    return buffer;
  }

  private voice(type: OscillatorType, freq: number, t: number, peak: number, attack: number, hold: number, release: number, outs: AudioNode[], detune = 0) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator(); osc.type = type; osc.frequency.value = freq; osc.detune.value = detune;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(peak, t + attack);
    gain.gain.setValueAtTime(peak, t + attack + hold);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
    osc.connect(gain); outs.forEach(o => gain.connect(o));
    osc.start(t); osc.stop(t + attack + hold + release + 0.05);
  }

  private pad(freq: number, t: number, len: number, index: number) {
    const outs = [this.padBus!];
    this.voice('triangle', freq, t, 0.028, 1.6, Math.max(0, len - 1.6), 2.6, outs, -5 + index);
    this.voice('sine', freq, t, 0.03, 1.8, Math.max(0, len - 1.8), 2.6, outs, 5 - index);
  }
  private bass(midi: number, t: number, len: number) {
    const outs = [this.master!];
    this.voice('sine', mtof(midi), t, 0.2, 0.05, len * 0.35, len * 0.7, outs);
    this.voice('triangle', mtof(midi + 12), t, 0.035, 0.05, len * 0.2, len * 0.5, outs);
  }
  private pluck(freq: number, t: number, peak: number) {
    const outs = [this.master!, this.echo!, this.reverb!];
    this.voice('triangle', freq, t, peak, 0.006, 0.02, 0.85, outs);
    this.voice('sine', freq * 2, t, peak * 0.35, 0.004, 0.01, 0.4, outs);
  }
  private lead(freq: number, t: number) {
    const outs = [this.master!, this.echo!, this.reverb!];
    this.voice('sine', freq, t, 0.05, 0.05, 0.15, 2.2, outs, 3);
    this.voice('triangle', freq, t, 0.018, 0.08, 0.1, 1.8, outs, -4);
  }

  private schedule = () => {
    const ctx = this.ctx;
    if (!ctx || !this.running) return;
    const beat = 60 / BPM, stepLen = beat / 2;
    while (this.nextTime < ctx.currentTime + 0.6) {
      const s = this.step, t = this.nextTime;
      const chord = PROGRESSION[Math.floor(s / 16) % PROGRESSION.length];
      const pos = s % 16;
      if (pos === 0) { chord.pad.forEach((m, i) => this.pad(mtof(m), t + i * 0.05, 16 * stepLen, i)); this.bass(chord.bass, t, 4 * beat); }
      if (pos === 8) this.bass(chord.bass + 7, t, 3 * beat);
      if (Math.random() > 0.16) {
        const idx = (ARP_PATTERN[pos % 8] + (pos >= 8 ? 1 : 0)) % chord.arp.length;
        this.pluck(mtof(chord.arp[idx] + 12), t, pos % 4 === 0 ? 0.034 : 0.022);
      }
      if ((pos === 0 || pos === 6 || pos === 10) && Math.random() < 0.55) {
        this.melodyIndex = Math.max(0, Math.min(MELODY.length - 1, this.melodyIndex + Math.round((Math.random() - 0.5) * 4)));
        this.lead(mtof(MELODY[this.melodyIndex]), t + 0.02);
      }
      this.nextTime += stepLen; this.step++;
    }
  };

  async start() {
    if (!this.enabled) return;
    try {
      if (!this.ctx && !this.build()) return;
      const ctx = this.ctx!;
      if (ctx.state === 'suspended') await ctx.resume();
      if (!this.running) {
        this.running = true;
        this.nextTime = ctx.currentTime + 0.15;
        this.timer = window.setInterval(this.schedule, 120);
      }
      this.master!.gain.cancelScheduledValues(ctx.currentTime);
      this.master!.gain.setTargetAtTime(this.level, ctx.currentTime, 1.2);
    } catch { /* аудио необязательно */ }
  }

  stop() {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    this.running = false;
    if (this.timer !== null) { window.clearInterval(this.timer); this.timer = null; }
    this.master.gain.cancelScheduledValues(ctx.currentTime);
    this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
    window.setTimeout(() => { if (!this.running) void ctx.suspend().catch(() => undefined); }, 1200);
  }

  // При сворачивании приложения музыка паузится, при возврате продолжается.
  suspend() { if (this.ctx && this.running) void this.ctx.suspend().catch(() => undefined); }
  wake() { if (this.ctx && this.running && this.enabled) void this.ctx.resume().catch(() => undefined); }
}

export const music = new MusicEngine();
