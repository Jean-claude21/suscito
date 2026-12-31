import { FileTiles, IconButton, isPicture, Loading, Part, linksIn } from '@kete/ui';
import { cardOf, type FileJ, useCompany, useStory } from '../../shared/api.ts';
import { t, when } from '../../i18n/index.ts';
import { LinkLine } from '../../shared/links.tsx';
import { useTeam } from '../../shared/team.tsx';

/** All that went in and out of a conversation, sorted: pictures, documents, links. */
export function TalkMedia({ id, onShow }: { id: string; onShow(message: string): void }) {
  const { path } = useCompany();
  const { nameOf } = useTeam();
  const { data: story } = useStory(id);
  if (!story) return <Loading />;
  // The last given comes first: it is the one most often looked for.
  const files = [...story.files].reverse();
  const pictures = files.filter(isPicture);
  const others = files.filter((f) => !isPicture(f));
  const links = [...story.messages]
    .reverse()
    .flatMap((m) => linksIn(m.text).map((url) => ({ url, m })))
    .filter(({ url }, i, all) => all.findIndex((o) => o.url === url) === i);
  const said = (f: FileJ) =>
    story.messages.find((m) =>
      f.on.some((p) => (p.kind === 'message' ? p.id === m.id : p.kind === 'run' && p.id === m.run)),
    )?.id;
  const back = (message: string | undefined) =>
    message && (
      <IconButton small icon="chat" name={t('see_message')} onClick={() => onShow(message)} />
    );
  const tiles = (list: FileJ[]) => (
    <FileTiles
      files={list.map((f) => cardOf(path, f))}
      first={9}
      note={(card) => {
        const f = list.find((x) => x.id === card.id)!;
        return `${nameOf(f.actor)} · ${when(f.at)}`;
      }}
      act={(card) => back(said(list.find((x) => x.id === card.id)!))}
    />
  );
  if (!files.length && !links.length) return <p className="tx">{t('no_media')}</p>;
  return (
    <>
      {pictures.length > 0 && (
        <Part title={t('pictures')} count={pictures.length}>
          {tiles(pictures)}
        </Part>
      )}
      {others.length > 0 && (
        <Part title={t('documents')} count={others.length}>
          {tiles(others)}
        </Part>
      )}
      {links.length > 0 && (
        <Part title={t('links')} count={links.length}>
          <div className="lines">
            {links.map(({ url, m }) => (
              <LinkLine
                key={url}
                url={url}
                note={`${nameOf(m.actor)} · ${when(m.at)}`}
                act={back(m.id)}
              />
            ))}
          </div>
        </Part>
      )}
    </>
  );
}
