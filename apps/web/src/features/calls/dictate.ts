import { ApiError, useCompany } from '../../shared/api.ts';
import { NoMic, openLine, openMic } from './sound.ts';

/** Someone speaks instead of writing: the words come back once they stop. */
export function useDictation() {
  const { path, me } = useCompany();
  if (!me.voice) return undefined;
  return async () => {
    // What is said before the line is open waits for it.
    const waiting: ArrayBuffer[] = [];
    const at: { line?: WebSocket } = {};
    const ready = () => at.line?.readyState === WebSocket.OPEN;
    /** Once it is open: one that is closed before is a complaint of the browser. */
    const then = (what: () => void) =>
      at.line?.readyState === WebSocket.CONNECTING
        ? at.line.addEventListener('open', what)
        : what();
    const mic = await openMic(
      (piece) => (ready() ? at.line!.send(piece) : waiting.push(piece)),
      () => then(() => at.line?.close()),
    ).catch((error: unknown) => {
      throw error instanceof NoMic ? new ApiError('microphone', 0) : error;
    });
    // Only now: a microphone that is refused opens nothing.
    const line = openLine(`${path}/dictate`);
    at.line = line;
    const words = new Promise<string>((resolve, reject) => {
      line.onmessage = ({ data }: MessageEvent<string>) => {
        const told = JSON.parse(data) as { text?: string; over?: string };
        if (told.over) reject(new ApiError(told.over, 0));
        else resolve(told.text ?? '');
      };
      line.onclose = () => reject(new ApiError('voice_lost', 0));
    });
    // Whoever cancels does not wait for them.
    words.catch(() => {});
    line.onopen = () => waiting.splice(0).forEach((piece) => line.send(piece));
    return {
      level: mic.level,
      stop() {
        mic.close();
        then(() => ready() && line.send(JSON.stringify({ end: true })));
        return words;
      },
      cancel() {
        mic.close();
        then(() => line.close());
      },
    };
  };
}
