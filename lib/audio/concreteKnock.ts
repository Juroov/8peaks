let sharedContext: AudioContext | null = null;
let noiseBufferCache: AudioBuffer | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;

  if (!AudioCtx) return null;

  if (!sharedContext) {
    sharedContext = new AudioCtx();
  }

  if (sharedContext.state === "suspended") {
    void sharedContext.resume().catch(() => {});
  }

  return sharedContext;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBufferCache && noiseBufferCache.sampleRate === ctx.sampleRate) {
    return noiseBufferCache;
  }

  const length = Math.floor(ctx.sampleRate * 0.08);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  for (let i = 0; i < length; i++) {
    const env = Math.exp(-i / (ctx.sampleRate * 0.012));
    data[i] = (Math.random() * 2 - 1) * env;
  }

  noiseBufferCache = buffer;
  return buffer;
}

/**
 * Synthesizes a dry, dense board-formed concrete knock using a lazily
 * initialized AudioContext (call from a user click/keydown gesture).
 */
export function playConcreteKnock(intensity = 1): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const gainScale = Math.max(0.15, Math.min(1.5, intensity));
    // ±6% pitch jitter for organic repeated knocks
    const jitter = 0.94 + Math.random() * 0.12;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.42 * gainScale, now);
    master.connect(ctx.destination);

    // 1. Filtered knuckle impulse transient
    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = getNoiseBuffer(ctx);

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = "bandpass";
    bandpass.frequency.setValueAtTime(920 * jitter, now);
    bandpass.Q.setValueAtTime(1.9, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.55, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);

    noiseSource.connect(bandpass);
    bandpass.connect(noiseGain);
    noiseGain.connect(master);
    noiseSource.start(now);
    noiseSource.stop(now + 0.04);

    // 2. Primary 108Hz structural mass resonance
    const lowOsc = ctx.createOscillator();
    lowOsc.type = "sine";
    lowOsc.frequency.setValueAtTime(108 * jitter, now);
    lowOsc.frequency.exponentialRampToValueAtTime(90 * jitter, now + 0.11);

    const lowGain = ctx.createGain();
    lowGain.gain.setValueAtTime(0.001, now);
    lowGain.gain.linearRampToValueAtTime(0.75, now + 0.004);
    lowGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    lowOsc.connect(lowGain);
    lowGain.connect(master);
    lowOsc.start(now);
    lowOsc.stop(now + 0.16);

    // 3. Secondary 218Hz concrete slab harmonic
    const highOsc = ctx.createOscillator();
    highOsc.type = "triangle";
    highOsc.frequency.setValueAtTime(218 * jitter, now);
    highOsc.frequency.exponentialRampToValueAtTime(188 * jitter, now + 0.075);

    const highGain = ctx.createGain();
    highGain.gain.setValueAtTime(0.001, now);
    highGain.gain.linearRampToValueAtTime(0.28, now + 0.003);
    highGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    highOsc.connect(highGain);
    highGain.connect(master);
    highOsc.start(now);
    highOsc.stop(now + 0.11);
  } catch {
    // Silently skip audio synthesis if blocked or unsupported
  }
}
