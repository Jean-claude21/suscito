// What an agent does in a conversation of several, beside answering: it asks everyone, and gives its opinion.
import { z } from 'zod';
import { schema } from './base-tools.ts';
import { VoteInput } from './marks.ts';
import type { Message } from './model.ts';
import type { Current } from './passes.ts';
import { tellPointed } from './pointed.ts';
import { read } from './read.ts';
import { isGroup } from './telling.ts';
import type { ToolExtras } from './tools.ts';
import type { Work } from './work.ts';

const Cast = z.object({
  vote: z.uuid().describe('Its id, from `vote` in the conversation.'),
  option: z.string().min(1).max(20).describe('The id of the option.'),
});
/** Several are there to answer. */
const votes = (now: Current) => isGroup(now) && !now.run.call && !now.case.record;

export const talkTools = (work: Work): ToolExtras => ({
  list: (now) =>
    votes(now)
      ? [
          {
            name: 'start_vote',
            description:
              'Asks everyone here to choose among a few options, in the conversation. Only when several people are to agree and the choice is theirs. A person ends it, and you are called with what was decided: do not wait, and do not write the options again.',
            inputSchema: schema(VoteInput),
          },
          {
            name: 'cast_vote',
            description:
              'Gives your opinion in a vote that is open, once. Only when you were asked, or know something that matters for the choice: say why in your answer. People decide.',
            inputSchema: schema(Cast),
          },
        ]
      : [],
  async call(tx, now, name, raw) {
    const actor = { kind: 'agent', id: now.agent.id } as const;
    if (name === 'start_vote') {
      const vote = read(VoteInput, raw);
      const { id } = await work.say(tx, {
        case: now.run.case,
        actor,
        text: vote.question,
        run: now.run.id,
        vote,
      });
      return { text: `It is asked. Its id is ${id}. You are called again once it is decided.` };
    }
    const { vote, option } = read(Cast, raw);
    await work.cast(tx, { case: now.run.case, message: vote, by: actor }, option);
    return { text: 'Your opinion is given.' };
  },
});

type Name = (who: { kind: string; id: string }) => string;
/** A message as an agent reads it, with what others put on it. */
export function tellMessage(m: Message, who: Name) {
  const signs = m.marks.filter((k) => !k.voted);
  return {
    by: who(m.actor),
    text: m.text,
    ...(m.gone ? { taken_back: true } : {}),
    ...(m.edited ? { corrected_since: true } : {}),
    ...(m.spoken
      ? {
          said_aloud: m.text
            ? 'a machine wrote these words down: a name or a number may be wrong'
            : 'its words could not be written down: ask them to write it',
        }
      : {}),
    // Only which: read through the door, it goes to whoever may see it.
    ...(m.records.length ? { records_joined: m.records } : {}),
    ...(m.pointed ? { looking_at: tellPointed(m.pointed) } : {}),
    ...(m.useful === null ? {} : { they_found_it: m.useful ? 'useful' : 'not useful' }),
    ...(m.piece ? { shown: m.piece } : {}),
    ...(m.pinned ? { pinned: true } : {}),
    ...(signs.length ? { signs: signs.map((k) => `${who(k)} ${k.value}`) } : {}),
    ...(m.vote
      ? {
          vote: {
            id: m.id,
            options: m.vote.options.map((o) => ({
              ...o,
              chosen_by: m.marks.filter((k) => k.voted && k.value === o.id).map(who),
            })),
            decided: m.vote.decided
              ? `${m.vote.options.find((o) => o.id === m.vote!.decided!.option)?.label}, by ${who(m.vote.decided.by)}`
              : 'not yet',
          },
        }
      : {}),
    ...(m.replies ? { answers_in_its_thread: m.replies.n } : {}),
  };
}
/** Who has a name to be told in these messages. */
export const speakersOf = (messages: Message[]) =>
  messages.flatMap((m) => [
    m.actor,
    ...m.marks.map(({ kind, id }) => ({ kind, id })),
    ...(m.vote?.decided ? [m.vote.decided.by] : []),
  ]);

/** Told to an agent that answers beside the talk. */
export function tellThread(now: Current): string {
  if (!now.run.thread) return '';
  return [
    'You were called in a thread: what answers one message, beside the conversation. It is told in the case as `thread`, and your answer goes there.',
    now.run.because?.kind === 'thread'
      ? 'You were the last agent to speak in it: what was just said is most likely for you. Answer it, unless they only thank you or speak to someone else.'
      : '',
  ]
    .filter(Boolean)
    .join(' ');
}
export const tellDecided = (now: Current): string =>
  now.run.because?.kind === 'vote'
    ? 'The vote you asked for is decided: it is told where you asked it. Go on with what was decided, in a few words.'
    : '';
