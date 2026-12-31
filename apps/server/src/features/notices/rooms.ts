/** A room of the messaging people already use, reached by the address it gives. */
export type RoomKind = 'slack' | 'discord' | 'teams' | 'google-chat' | 'other';
export interface RoomNews {
  title: string;
  text: string;
  /** The whole address a press leads to. */
  url: string;
  open: string;
}

const under = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/** Told by the address itself: nobody has to say which one it is. */
export function roomKind({ hostname }: URL): RoomKind {
  if (hostname === 'hooks.slack.com') return 'slack';
  if (under(hostname, 'discord.com') || under(hostname, 'discordapp.com')) return 'discord';
  if (hostname === 'chat.googleapis.com') return 'google-chat';
  if (
    ['webhook.office.com', 'logic.azure.com', 'api.powerplatform.com'].some((d) =>
      under(hostname, d),
    )
  )
    return 'teams';
  return 'other';
}

/** `<`, `>` and `&` call people and make links there: what is told must not. */
const plain = (words: string) =>
  words.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The same news, in the shape each one reads. */
export function roomBody(kind: RoomKind, { title, text, url, open }: RoomNews): object {
  switch (kind) {
    case 'slack':
    case 'google-chat':
      return { text: `*${plain(title)}*\n${plain(text)}\n<${url}|${open}>` };
    case 'discord':
      return { content: `**${title}**\n${text}\n${url}`, allowed_mentions: { parse: [] } };
    case 'teams':
      return {
        type: 'message',
        attachments: [
          {
            contentType: 'application/vnd.microsoft.card.adaptive',
            content: {
              $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
              type: 'AdaptiveCard',
              version: '1.4',
              body: [
                { type: 'TextBlock', text: title, weight: 'Bolder', wrap: true },
                { type: 'TextBlock', text, wrap: true },
              ],
              actions: [{ type: 'Action.OpenUrl', title: open, url }],
            },
          },
        ],
      };
    case 'other':
      return { title, text, url };
  }
}
