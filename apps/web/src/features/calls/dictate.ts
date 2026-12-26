import { ApiError, useCompany } from '../../shared/api.ts';
import { NoMic, openLine, openMic } from './sound.ts';

/** Someone speaks instead of writing: the words come back once they stop. */
export function useDictation() {
  const { path, me } = useCompany();
  if (!me?.voice) return undefined;
  return async () => {
    const line = openLine(`${path}/dictate`);
    const waiting: ArrayBuffer[] = [];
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
    const mic = await openMic(
      (piece) => (line.readyState === WebSocket.OPEN ? line.send(piece) : waiting.push(piece)),
      () => line.close(),
    ).catch((error: unknown) => {
      line.close();
      throw error instanceof NoMic ? new ApiError('microphone', 0) : error;
    });
    return {
      level: mic.level,
      stop() {
        mic.close();
        const end = () => line.send(JSON.stringify({ end: true }));
        if (line.readyState === WebSocket.OPEN) end();
        else line.addEventListener('open', end);
        return words;
      },
      cancel() {
        mic.close();
        line.close();
      },
    };
  };
}
