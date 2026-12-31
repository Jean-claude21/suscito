/** What the microphone hears, in pieces of 40 ms. `level`: how loud, from 0 to 1. */
export interface Mic {
  level(): number;
  mute(muted: boolean): void;
  close(): void;
}
export class NoMic extends Error {}

/** Asks for the microphone: at the person's own gesture, since browsers give it only then. */
export async function openMic(heard: (piece: ArrayBuffer) => void, lost: () => void): Promise<Mic> {
  const context = new AudioContext();
  const stream = await navigator.mediaDevices
    ?.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    })
    .catch(() => undefined);
  if (!stream) {
    void context.close();
    throw new NoMic();
  }
  const track = stream.getAudioTracks()[0]!;
  const close = () => {
    track.onended = null;
    track.stop();
    if (context.state !== 'closed') void context.close();
  };
  let loud = 0;
  try {
    await context.audioWorklet.addModule('/mic.js');
    const cutter = new AudioWorkletNode(context, 'mic', { numberOfOutputs: 1 });
    cutter.port.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
      const piece = new Int16Array(data);
      let sum = 0;
      for (const v of piece) sum += (v / 32768) ** 2;
      loud = Math.min(1, Math.sqrt(sum / piece.length) * 5);
      if (track.enabled) heard(data);
    };
    // Pulled along, silent: nobody hears themself.
    const silence = context.createGain();
    silence.gain.value = 0;
    context.createMediaStreamSource(stream).connect(cutter);
    cutter.connect(silence).connect(context.destination);
    await context.resume();
  } catch (error) {
    close();
    throw error;
  }
  track.onended = lost;
  return {
    level: () => (track.enabled ? loud : 0),
    mute: (muted) => void (track.enabled = !muted),
    close,
  };
}

const RATE = 24_000;
/** Says what comes, one piece after the other. Made at the person's own gesture too. */
export function openSpeaker() {
  const context = new AudioContext({ sampleRate: RATE });
  void context.resume();
  const meter = context.createAnalyser();
  meter.fftSize = 512;
  meter.connect(context.destination);
  const wave = new Float32Array(meter.fftSize);
  const playing = new Set<AudioBufferSourceNode>();
  let next = 0;
  return {
    play(bytes: ArrayBuffer) {
      const samples = new Int16Array(bytes, 0, bytes.byteLength >> 1);
      if (!samples.length) return;
      const buffer = context.createBuffer(1, samples.length, RATE);
      buffer.copyToChannel(
        Float32Array.from(samples, (v) => v / 32768),
        0,
      );
      const node = context.createBufferSource();
      node.buffer = buffer;
      node.connect(meter);
      next = Math.max(next, context.currentTime + 0.04);
      node.start(next);
      next += buffer.duration;
      playing.add(node);
      node.onended = () => playing.delete(node);
    },
    /** Someone speaks over it. */
    hush() {
      for (const node of playing) node.stop();
      playing.clear();
      next = 0;
    },
    speaking: () => playing.size > 0,
    /** Once all that was given has been heard. */
    over: () =>
      new Promise<void>((ok) => setTimeout(ok, Math.max(0, next - context.currentTime) * 1000)),
    level() {
      if (!playing.size) return 0;
      meter.getFloatTimeDomainData(wave);
      return Math.min(1, Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length) * 5);
    },
    close: () => void (context.state !== 'closed' && context.close()),
  };
}

/** A line of ours, both ways. */
export function openLine(path: string) {
  const line = new WebSocket(`${location.origin.replace(/^http/, 'ws')}${path}`);
  line.binaryType = 'arraybuffer';
  return line;
}
