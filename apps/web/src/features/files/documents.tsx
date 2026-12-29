import { FileTiles, IconButton, Part, Sure, tell } from '@kete/ui';
import { useRef, useState } from 'react';
import { call, cardOf, client, useCompany, useDo, useFilesOn, useSend } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';

/** What was given to it for good. What comes with its teams is shown too, and changed there. */
export function Documents({
  place,
  inherited = [],
  help,
  page,
  may,
  title = t('reference'),
}: {
  place: string;
  inherited?: { id: string; name: string }[];
  help: string;
  /** On a page of its own, a part is larger. */
  page?: boolean;
  /** Who may add and take away. Who manages, when nothing is said. */
  may?: boolean;
  title?: string;
}) {
  const { id: company, path, mayManage: manages } = useCompany();
  const mayManage = may ?? manages;
  const places = [place, ...inherited.map((i) => `team:${i.id}`)];
  const { data: files } = useFilesOn(places);
  const send = useSend(place);
  const picked = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState(0);
  const [over, setOver] = useState(false);
  const [removing, remove] = useState<{ id: string; name: string } | null>(null);
  const gone = useDo<string>((at, id) => call('DELETE', `${at}/files/${id}?on=${place}`), {
    then: ['files'],
  });
  async function take(list: Iterable<File>) {
    const given = [...list];
    setSending((n) => n + given.length);
    // One after the other: their order is kept, and one refused does not stop the rest.
    for (const file of given) {
      await send(file).catch(tell);
      setSending((n) => n - 1);
    }
    void client.invalidateQueries({ queryKey: [company, 'files'] });
  }
  const from = new Map(
    (files ?? []).flatMap((f) => {
      const team = inherited.find((i) => f.on.some((p) => p.kind === 'team' && p.id === i.id));
      return team && !f.on.some((p) => `${p.kind}:${p.id}` === place) ? [[f.id, team.name]] : [];
    }),
  );
  const drops = mayManage && {
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: (e: React.DragEvent) =>
      e.currentTarget.contains(e.relatedTarget as Node | null) || setOver(false),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setOver(false);
      void take(e.dataTransfer.files);
    },
  };
  return (
    <div className={`drops ${over ? 'over' : ''}`} {...(drops || {})}>
      <Part
        title={title}
        count={files?.length}
        level={page ? 'h2' : 'h3'}
        action={
          mayManage && (
            <IconButton
              small
              icon="plus"
              name={t('add_document')}
              onClick={() => picked.current?.click()}
            />
          )
        }
      >
        {!!files?.length && (
          <FileTiles
            files={files.map((f) => cardOf(path, f))}
            large={!!page}
            first={page ? 12 : 6}
            note={(f) => from.get(f.id)}
            act={(f) =>
              mayManage &&
              !from.has(f.id) && (
                <IconButton
                  small
                  icon="x"
                  name={t('remove_named', { name: f.name })}
                  onClick={() => remove(f)}
                />
              )
            }
          />
        )}
        {files && !files.length && !sending && <p className="tx">{help}</p>}
        {sending > 0 && (
          <p className="tx" role="status">
            {t('sending_files', { n: sending })}
          </p>
        )}
        <input
          ref={picked}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            void take(e.target.files ?? []);
            e.target.value = '';
          }}
        />
      </Part>
      {removing && (
        <Sure
          title={t('remove_named_sure', { name: removing.name })}
          text={t('remove_document_tip')}
          action={t('remove')}
          onClose={() => remove(null)}
          onYes={() => gone.mutate(removing.id, { onSuccess: () => remove(null) })}
        />
      )}
    </div>
  );
}
