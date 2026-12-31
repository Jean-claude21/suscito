import type { Question } from '@kete/work';

/** What a reading took, in the units of the service. */
export interface Taken {
  given: number;
  written: number;
}
/** The service that reads a message and answers in a shape. The trials put another one in its place. */
export interface Reader {
  read(question: Question, taken?: (t: Taken) => void): Promise<unknown>;
}

const HOST = 'https://generativelanguage.googleapis.com/v1beta/models';

export function httpReader({
  key,
  model,
  within = 4000,
}: {
  key: string;
  model: string;
  /** Someone waits: beyond this many milliseconds, it is as if nothing was read. */
  within?: number;
}): Reader {
  return {
    async read({ told, read, shape, within: longer }, taken) {
      const answer = await fetch(`${HOST}/${model}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: told }] },
          contents: [{ role: 'user', parts: [{ text: read }] }],
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json',
            responseJsonSchema: shape,
            thinkingConfig: { thinkingLevel: 'minimal' },
          },
        }),
        signal: AbortSignal.timeout(longer ?? within),
      });
      if (!answer.ok)
        throw new Error(`reader ${answer.status}: ${(await answer.text()).slice(0, 200)}`);
      const said = (await answer.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
      };
      taken?.({
        given: said.usageMetadata?.promptTokenCount ?? 0,
        written: said.usageMetadata?.candidatesTokenCount ?? 0,
      });
      return JSON.parse(
        (said.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join(''),
      ) as unknown;
    },
  };
}
