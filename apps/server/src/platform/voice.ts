import WebSocket from 'ws';

/** What a voice says and asks while it is on the line. */
export interface VoiceEvents {
  /** To be heard by the person: 16 bits, 24 kHz. */
  sound(bytes: Uint8Array): void;
  /** Words, as they come: what the person said, or what is being said to them. */
  words(who: 'person' | 'agent', text: string): void;
  /** They spoke over it: what was not heard yet must not be. */
  cut(): void;
  /** It has finished speaking. */
  turn(): void;
  tool(call: { name: string; given: Record<string, unknown> }): Promise<string>;
  /** It ended by itself: there is no room at the service, or the line is lost. */
  over(why: 'full' | 'lost'): void;
}
export interface VoiceLine {
  /** What the microphone hears: 16 bits, 16 kHz. */
  hear(bytes: Uint8Array): void;
  /** Nothing comes for a while: the microphone is off. */
  quiet(): void;
  /** Written words, in the middle of the call. */
  say(text: string): void;
  close(): void;
}
export interface VoiceTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}
/** The service that hears and speaks. The trials put another one in its place. */
export interface Voice {
  open(asked: { told: string; tools: VoiceTool[] }, on: VoiceEvents): Promise<VoiceLine>;
  /** The words of a recording: 16 bits, 16 kHz. */
  write(sound: Uint8Array): Promise<string>;
  /** A text read aloud, as it is said: 16 bits, 24 kHz. */
  speak(text: string, gone: AbortSignal): AsyncIterable<Uint8Array>;
}

const HOST = 'generativelanguage.googleapis.com';
const LIVE = `wss://${HOST}/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent`;
const RATE = 16_000;
const TRIES = 4;

interface Heard {
  setupComplete?: object;
  serverContent?: {
    modelTurn?: { parts?: { inlineData?: { data: string } }[] };
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    turnComplete?: boolean;
    interrupted?: boolean;
  };
  toolCall?: { functionCalls?: { id: string; name: string; args?: Record<string, unknown> }[] };
  toolCallCancellation?: { ids?: string[] };
  sessionResumptionUpdate?: { newHandle?: string; resumable?: boolean };
}

export function httpVoice({
  key,
  models,
  name,
  ear,
  mouth,
}: {
  key: string;
  /** In order: each has its own ceiling at the service, the next one speaks when one is full. */
  models: string[];
  /** The voice, by its name at the service. */
  name: string;
  /** The model that writes down a recording. */
  ear: string;
  /** The model that reads aloud. */
  mouth: string;
}): Voice {
  return {
    async open({ told, tools }, on) {
      let model = 0;
      let socket: WebSocket | undefined;
      let ready = false;
      let closed = false;
      let handle: string | undefined;
      let tries = 0;
      const dropped = new Set<string>();
      const send = (message: object) => {
        if (ready && socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
      };
      const receive = (heard: Heard) => {
        const { serverContent: said, sessionResumptionUpdate: next } = heard;
        if (next?.resumable && next.newHandle) handle = next.newHandle;
        for (const id of heard.toolCallCancellation?.ids ?? []) dropped.add(id);
        if (said?.interrupted) on.cut();
        if (said?.inputTranscription?.text) on.words('person', said.inputTranscription.text);
        if (said?.outputTranscription?.text) on.words('agent', said.outputTranscription.text);
        for (const { inlineData } of said?.modelTurn?.parts ?? [])
          if (inlineData) on.sound(Buffer.from(inlineData.data, 'base64'));
        if (said?.turnComplete) on.turn();
        for (const { id, name, args } of heard.toolCall?.functionCalls ?? [])
          void on
            .tool({ name, given: args ?? {} })
            .catch(() => 'It failed. Say so.')
            .then((result) => {
              if (dropped.has(id)) return;
              send({
                toolResponse: { functionResponses: [{ id, name, response: { result } }] },
              });
            });
      };
      const connect = () =>
        new Promise<void>((resolve, reject) => {
          const line = new WebSocket(LIVE, { headers: { 'x-goog-api-key': key } });
          socket = line;
          const late = setTimeout(() => line.terminate(), 12_000);
          line.on('error', () => {});
          line.on('open', () =>
            line.send(
              JSON.stringify({
                setup: {
                  model: `models/${models[model]}`,
                  generationConfig: {
                    responseModalities: ['AUDIO'],
                    speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: name } } },
                  },
                  systemInstruction: { parts: [{ text: told }] },
                  tools: [
                    {
                      functionDeclarations: tools.map((t) => ({
                        name: t.name,
                        description: t.description,
                        parametersJsonSchema: t.inputSchema,
                      })),
                    },
                  ],
                  inputAudioTranscription: {},
                  outputAudioTranscription: {},
                  contextWindowCompression: { slidingWindow: {} },
                  sessionResumption: handle ? { handle } : {},
                },
              }),
            ),
          );
          line.on('message', (data: Buffer) => {
            const heard = JSON.parse(data.toString()) as Heard;
            if (heard.setupComplete) {
              clearTimeout(late);
              ready = true;
              tries = 0;
              resolve();
            }
            receive(heard);
          });
          line.on('close', (code, reason) => {
            clearTimeout(late);
            if (socket !== line) return;
            const opened = ready;
            ready = false;
            if (closed) return reject(new Error('closed'));
            const full = code === 1011 && /quota|exhausted/i.test(reason.toString());
            if (full && model < models.length - 1) {
              // Another one takes the call. What was said is in the talk, not in its ear.
              model++;
              handle = undefined;
              connect().then(resolve, (error: Error) => (opened ? over('full') : reject(error)));
              return;
            }
            if (!opened) return reject(new Error(full ? 'full' : `lost ${code} ${reason}`));
            if (full) over('full');
            else again();
          });
        });
      const over = (why: 'full' | 'lost') => {
        if (closed) return;
        closed = true;
        socket?.terminate();
        on.over(why);
      };
      /** The line dropped: a few tries, further and further apart, then it says so. */
      const again = () => {
        if (closed) return;
        if (!handle || tries >= TRIES) return over('lost');
        setTimeout(() => void connect().catch(again), 300 * 2 ** tries++);
      };
      await connect();
      return {
        hear: (bytes) =>
          send({
            realtimeInput: {
              audio: {
                mimeType: `audio/pcm;rate=${RATE}`,
                data: Buffer.from(bytes).toString('base64'),
              },
            },
          }),
        quiet: () => send({ realtimeInput: { audioStreamEnd: true } }),
        say: (text) => send({ realtimeInput: { text } }),
        close() {
          closed = true;
          socket?.close();
        },
      };
    },

    async write(sound) {
      const answer = await fetch(`https://${HOST}/v1beta/models/${ear}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { inlineData: { mimeType: 'audio/wav', data: wav(sound).toString('base64') } },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(50_000),
      });
      if (!answer.ok)
        throw new Error(`voice ${answer.status}: ${(await answer.text()).slice(0, 200)}`);
      const said = (await answer.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      return (said.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join('')
        .trim();
    },

    async *speak(text, gone) {
      const answer = await fetch(`https://${HOST}/v1beta/interactions`, {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({
          model: mouth,
          stream: true,
          store: false,
          input: [{ type: 'user_input', content: [{ type: 'text', text }] }],
          response_format: { type: 'audio' },
          generation_config: { speech_config: [{ voice: name }] },
        }),
        signal: gone,
      });
      if (answer.status === 429) throw new Error('full');
      if (!answer.ok || !answer.body)
        throw new Error(`voice ${answer.status}: ${(await answer.text()).slice(0, 200)}`);
      let rest = '';
      const line = answer.body.pipeThrough(new TextDecoderStream()).getReader();
      for (;;) {
        const { done, value } = await line.read();
        if (done) return;
        const lines = (rest + value).split('\n');
        rest = lines.pop()!;
        for (const line of lines) {
          if (!line.startsWith('data:') || !line.includes('"audio"')) continue;
          const { delta } = JSON.parse(line.slice(5)) as {
            delta?: { type?: string; data?: string };
          };
          if (delta?.type === 'audio' && delta.data) yield Buffer.from(delta.data, 'base64');
        }
      }
    },
  };
}

/** A sound of ours, that any player reads. */
export function wav(sound: Uint8Array): Buffer {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + sound.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(sound.length, 40);
  return Buffer.concat([head, sound]);
}
