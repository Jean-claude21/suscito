import { tell } from '@kete/ui';
import { useSyncExternalStore } from 'react';
import { ApiError } from '../../shared/api.ts';
import { type Mic, NoMic, openLine, openMic, openSpeaker } from './sound.ts';

/** What the page must go to. */
export type Opened = { kind: 'record' | 'case' | 'model'; id: string; model?: string };
type Told = {
  ready?: true;
  words?: { who: 'person' | 'agent'; text: string };
  cut?: true;
  turn?: true;
  step?: string;
  open?: Opened;
  over?: string;
};
/** The one call of this page, as it is shown. */
export interface Call {
  company: string;
  agent: string;
  talk: string;
  /** Null while it rings. */
  since: number | null;
  muted: boolean;
  /** The last words, of one or the other. */
  words: { who: 'person' | 'agent'; text: string } | null;
  /** What it does while nothing is said. */
  step: string | null;
}

let call: Call | null = null;
let held: { line?: WebSocket; mic?: Mic; speaker: ReturnType<typeof openSpeaker> } | undefined;
let go: ((to: Opened) => void) | undefined;
const heard = new Set<() => void>();
const set = (more: Partial<Call> | null) => {
  call = more && call ? { ...call, ...more } : null;
  heard.forEach((f) => f());
};

export const useCall = () =>
  useSyncExternalStore(
    (f) => {
      heard.add(f);
      return () => heard.delete(f);
    },
    () => call,
  );
/** Who moves the page when the agent opens something. */
export const onOpened = (move: (to: Opened) => void) => {
  go = move;
};
export const speaking = () => !!held?.speaker.speaking();
/** How loud it is now, whoever speaks. */
export const loudness = () => (speaking() ? held!.speaker.level() : (held?.mic?.level() ?? 0));

/** Calls an agent. `talk`: where; opened if there is none yet. */
export async function start(
  who: { company: string; path: string; agent: string },
  talk: () => Promise<string>,
): Promise<void> {
  if (call) return;
  const mine: NonNullable<typeof held> = { speaker: openSpeaker() };
  held = mine;
  call = { ...who, talk: '', since: null, muted: false, words: null, step: null };
  heard.forEach((f) => f());
  const still = () => held === mine;
  try {
    const mic = await openMic(
      (piece) => {
        if (call?.since && mine.line?.readyState === WebSocket.OPEN) mine.line.send(piece);
      },
      () => still() && hangUp('microphone'),
    );
    if (!still()) return mic.close();
    mine.mic = mic;
    const at = await talk();
    if (!still()) return;
    set({ talk: at });
    const line = openLine(`${who.path}/cases/${at}/call`);
    mine.line = line;
    line.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
      if (!still()) return;
      if (data instanceof ArrayBuffer) return mine.speaker.play(data);
      const told = JSON.parse(data) as Told;
      if (told.ready) set({ since: Date.now() });
      if (told.words) set({ words: told.words, step: null });
      if (told.cut) mine.speaker.hush();
      if (told.step) set({ step: told.step });
      if (told.turn) set({ step: null });
      if (told.open) go?.(told.open);
      if (told.over) hangUp(told.over);
    };
    line.onclose = () => still() && hangUp('voice_lost');
  } catch (error) {
    if (still()) hangUp(error instanceof NoMic ? 'microphone' : error);
  }
}

/** Ends it, and says why when it is not their choice. */
export function hangUp(why?: unknown) {
  const { line, mic, speaker } = held ?? {};
  held = undefined;
  set(null);
  if (line?.readyState === WebSocket.OPEN) line.send(JSON.stringify({ end: true }));
  // Closed before it is open, the browser would complain: it closes as it opens.
  if (line?.readyState === WebSocket.CONNECTING) line.onopen = () => line.close(1000);
  else line?.close(1000);
  mic?.close();
  speaker?.close();
  if (why && why !== 'ended') tell(typeof why === 'string' ? new ApiError(why, 0) : (why as Error));
}

export function mute(muted: boolean) {
  if (!call) return;
  held?.mic?.mute(muted);
  if (muted) held?.line?.send(JSON.stringify({ quiet: true }));
  set({ muted });
}

/** Written during the call. */
export function sayInCall(text: string) {
  held?.line?.send(JSON.stringify({ say: text }));
}
