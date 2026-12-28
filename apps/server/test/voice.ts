import WebSocket from 'ws';
import type { Voice, VoiceEvents, VoiceTool } from '../src/platform/voice.ts';

/** A service that hears and speaks, in this very process: it says back what it is told to. */
export function fakeVoice() {
  const lines: (VoiceEvents & {
    told: string;
    tools: VoiceTool[];
    heard: number;
    notes: string[];
  })[] = [];
  const state = { full: false, deaf: false };
  /** What was read aloud. */
  const read: string[] = [];
  const voice: Voice = {
    async open(asked, on) {
      if (state.full) throw new Error('full');
      const line = { ...on, ...asked, heard: 0, notes: [] as string[] };
      lines.push(line);
      return {
        hear: (bytes) => void (line.heard += bytes.length),
        quiet: () => line.notes.push('quiet'),
        say: (text) => line.notes.push(text),
        close: () => line.notes.push('closed'),
      };
    },
    async write(sound) {
      if (state.deaf) throw new Error('deaf');
      return `heard ${sound.length} bytes`;
    },
    async *speak(text, gone) {
      if (state.full) throw new Error('full');
      read.push(text);
      // Two seconds, a tenth at a time.
      for (let i = 0; i < 20 && !gone.aborted; i++) {
        yield tone();
        await new Promise((ok) => setTimeout(ok, 20));
      }
    },
  };
  return {
    voice,
    state,
    lines,
    read,
    /** The person says something, and it answers, in a voice. */
    exchange(asked: string, answer: string, line = lines.at(-1)!) {
      line.words('person', asked);
      speak(answer, line);
    },
    speak,
  };
  function speak(answer: string, line = lines.at(-1)!) {
    for (const word of answer.split(/(?= )/)) line.words('agent', word);
    line.sound(tone());
    line.turn();
  }
}

/** A soft one, a tenth of a second. */
const tone = () =>
  new Uint8Array(new Int16Array(2400).map((_, i) => Math.sin(i / 8) * 4000).buffer);

/** A page on the line. */
export function dial(url: string, path: string, cookie: string, origin = url) {
  const socket = new WebSocket(url.replace('http', 'ws') + path, { headers: { cookie, origin } });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const told: any[] = [];
  let sound = 0;
  socket.on('message', (data: Buffer, binary) => {
    if (binary) sound += data.length;
    else told.push(JSON.parse(data.toString()));
  });
  const closed = new Promise<string>((ok) => {
    socket.on('error', (error) => ok(error.message));
    socket.on('close', () => ok(told.at(-1)?.over ?? 'closed'));
  });
  return {
    told,
    sound: () => sound,
    closed,
    ready: new Promise<void>((ok) => socket.on('open', () => ok())),
    send: (what: object | Uint8Array) =>
      socket.send(what instanceof Uint8Array ? what : JSON.stringify(what)),
    drop: () => socket.terminate(),
  };
}
