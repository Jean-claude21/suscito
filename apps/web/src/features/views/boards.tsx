import type { Tile } from '@kete/views';
import {
  Button,
  Dialog,
  Field,
  FormError,
  Icon,
  IconButton,
  Loading,
  PageHead,
  Part,
  Problem,
  Seg,
  Sure,
} from '@kete/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { type FormEvent, useRef, useState } from 'react';
import {
  ApiError,
  call,
  type KeptBoardJ,
  useBoards,
  useCompany,
  useDo,
  useModels,
  useViews,
} from '../../shared/api.ts';
import { useTakeAway } from '../../shared/take-away.ts';
import { useModelAddress } from '../../shared/apps.ts';
import { t } from '../../i18n/index.ts';
import { pointed, viewPointed } from '../../shared/pointing.ts';
import { useTeam } from '../../shared/team.tsx';
import { BlockAsk } from '../asking/index.ts';
import { shapeIcon } from './fits.ts';
import type { InBase } from './page.tsx';
import { Shape } from './shape.tsx';

type Saved = Pick<KeptBoardJ, 'name' | 'tiles' | 'about' | 'private'> &
  Partial<Pick<KeptBoardJ, 'id' | 'version'>>;
const useBoardSave = (quiet = false) =>
  useDo<Saved, KeptBoardJ>(
    (path, { id, version, name, tiles, ...rest }) =>
      call('POST', `${path}/boards`, {
        ...rest,
        ...(id ? { id, expect: version } : {}),
        board: { name, tiles },
      }),
    { then: ['boards', 'menu'], quiet },
  );

/** A board by itself, whatever the applications. */
export function BoardPage({ id }: { id: string }) {
  const { id: company } = useCompany();
  const { data: boards, error, refetch } = useBoards();
  const go = useNavigate();
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!boards) return <Loading />;
  const board = boards.find((b) => b.id === id);
  if (!board) return <Problem error={new ApiError('board_unknown', 404)} />;
  return (
    <>
      <PageHead title={board.name} />
      <div className="sc">
        <div className="base">
          <Board
            key={board.id}
            board={board}
            title={false}
            onGone={() => void go({ to: '/c/$company/apps', params: { company } })}
          />
        </div>
      </div>
    </>
  );
}

/** What a team follows, on the page of the team. */
export function TeamBoards({ team, name }: { team: string; name: string }) {
  const { mayWork } = useCompany();
  const { data: boards = [] } = useBoards();
  const [making, make] = useState(false);
  const theirs = boards.filter((b) => b.about === `team:${team}`);
  if (!theirs.length && !mayWork) return null;
  return (
    <Part
      level="h2"
      title={t('nav_boards')}
      action={
        mayWork && <IconButton icon="plus" name={t('new_board')} onClick={() => make(true)} />
      }
    >
      {!theirs.length && <p className="tx">{t('no_team_board')}</p>}
      {theirs.map((b) => (
        <Board key={b.id} board={b} title={theirs.length > 1} onGone={() => {}} />
      ))}
      {making && (
        <BoardForm
          board={{ name, tiles: [], about: `team:${team}`, private: false }}
          onClose={() => make(false)}
        />
      )}
    </Part>
  );
}

export function BoardForm({
  board,
  onClose,
  onDone,
}: {
  board?: Saved;
  onClose(): void;
  onDone?(board: KeptBoardJ): void;
}) {
  const { teams } = useTeam();
  const [name, setName] = useState(board?.name ?? '');
  const [about, setAbout] = useState(board?.about ?? null);
  const [own, setOwn] = useState(board?.private ?? false);
  const save = useBoardSave(true);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(
      { tiles: [], ...board, name, about, private: own },
      { onSuccess: (saved) => (onClose(), onDone?.(saved)) },
    );
  };
  return (
    <Dialog title={board?.id ? board.name : t('new_board')} onClose={onClose}>
      <form className="ed" onSubmit={submit}>
        <Field label={t('called')}>
          <input
            className="inp"
            required
            maxLength={60}
            placeholder={t('board_name_ex')}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        {teams.length > 0 && (
          <Field label={t('board_about')}>
            <select
              className="inp"
              value={about ?? ''}
              onChange={(e) => setAbout(e.target.value || null)}
            >
              <option value="">{t('board_company')}</option>
              {teams.map((g) => (
                <option key={g.id} value={`team:${g.id}`}>
                  {g.definition.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <div className="fd">
          <span>{t('for_whom')}</span>
          <Seg
            name={t('for_whom')}
            value={own ? 'me' : 'all'}
            onChange={(who) => setOwn(who === 'me')}
            options={[
              ['all', t('for_all')],
              ['me', t('for_me')],
            ]}
          />
        </div>
        <FormError error={save.error} />
        <div className="row">
          <Button type="submit" kind="pri" busy={save.isPending}>
            {t('save')}
          </Button>
          <Button kind="gh" onClick={onClose}>
            {t('cancel')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Views side by side. Arranging them is a moment of its own: elsewhere nothing moves by accident. */
export function Board({
  board,
  title,
  onGone,
}: {
  board: KeptBoardJ;
  title: boolean;
  /** Without it, it is not taken away from here: it is the page of an application. */
  onGone?: () => void;
}) {
  const { me, mayManage } = useCompany();
  const { data: views } = useViews();
  const [arranging, arrange] = useState(false);
  const [adding, add] = useState(false);
  const [editing, edit] = useState(false);
  const [removing, remove] = useState(false);
  const save = useBoardSave();
  const gone = useTakeAway(
    (path) => call('DELETE', `${path}/boards/${board.id}`),
    ['boards', 'menu'],
    () => onGone?.(),
  );
  const mine = board.owner === me.id || mayManage;
  // Shown as it will be, while it is being written.
  const [wanted, want] = useState<Tile[] | null>(null);
  const tiles = wanted ?? board.tiles;
  const line = useRef<Promise<KeptBoardJ>>(null);
  // One after the other: each begins from what the one before made.
  const set = (next: Tile[]) => {
    want(next);
    const turn = (line.current ?? Promise.resolve(board))
      .catch(() => board)
      .then(({ version }) =>
        save.mutateAsync({ ...board, version: Math.max(version, board.version), tiles: next }),
      );
    line.current = turn;
    const over = () => line.current === turn && want(null);
    // What went wrong is told by the mutation.
    turn.then(over, over);
  };
  const shift = (at: number, by: number) => {
    const next = [...tiles];
    next.splice(at + by, 0, ...next.splice(at, 1));
    set(next);
  };
  if (!views) return <Loading />;
  return (
    <section className="brd" aria-label={board.name}>
      <header className="row sb">
        {title ? <h2>{board.name}</h2> : <span />}
        {mine && (
          <span className="row">
            {(arranging || !tiles.length) && (
              <Button icon="plus" onClick={() => add(true)}>
                {t('add_view')}
              </Button>
            )}
            {arranging && (
              <>
                <IconButton icon="pen" name={t('change')} onClick={() => edit(true)} />
                {onGone && (
                  <IconButton icon="trash" name={t('delete')} onClick={() => remove(true)} />
                )}
              </>
            )}
            {(tiles.length > 0 || arranging) && (
              <Button kind={arranging ? 'pri' : 'gh'} onClick={() => arrange(!arranging)}>
                {t(arranging ? 'arranged' : 'arrange')}
              </Button>
            )}
          </span>
        )}
      </header>
      {!tiles.length && <p className="tx">{t('empty_board')}</p>}
      <div className="bviews">
        {tiles.map((tile, at) => (
          <article key={`${tile.view}:${at}`} className={`bview w${tile.width}`}>
            <OneTile id={tile.view} quiet={arranging} />
            {arranging && (
              <div className="row arr">
                <IconButton
                  icon="left"
                  name={t('move_before')}
                  disabled={at === 0 || save.isPending}
                  onClick={() => shift(at, -1)}
                />
                <IconButton
                  icon="right"
                  name={t('move_after')}
                  disabled={at === tiles.length - 1 || save.isPending}
                  onClick={() => shift(at, 1)}
                />
                <Seg
                  small
                  name={t('width')}
                  value={String(tile.width) as '1' | '2' | '3' | '4'}
                  onChange={(w) =>
                    set(tiles.map((x, i) => (i === at ? { ...x, width: Number(w) } : x)))
                  }
                  options={[
                    ['1', '1'],
                    ['2', '2'],
                    ['3', '3'],
                    ['4', '4'],
                  ]}
                />
                <IconButton
                  icon="x"
                  className="end"
                  name={t('take_off')}
                  onClick={() => set(tiles.filter((_, i) => i !== at))}
                />
              </div>
            )}
          </article>
        ))}
      </div>
      {adding && (
        <AddView
          taken={tiles.map((x) => x.view)}
          onClose={() => add(false)}
          onAdd={(view, width) => {
            add(false);
            arrange(true);
            set([...tiles, { view, width }]);
          }}
        />
      )}
      {editing && <BoardForm board={board} onClose={() => edit(false)} />}
      {removing && (
        <Sure
          title={t('delete_board', { name: board.name })}
          text={t('delete_board_tip')}
          action={t('delete')}
          onClose={() => remove(false)}
          onYes={gone}
        />
      )}
    </section>
  );
}

/** `quiet`: it is being arranged, one asks nothing of it. */
function OneTile({ id, quiet }: { id: string; quiet: boolean }) {
  const find = useModelAddress();
  const { id: company } = useCompany();
  const { data: views = [] } = useViews();
  const { data: models = [] } = useModels();
  const go = useNavigate();
  const kept = views.find((v) => v.id === id);
  const model = models.find((m) => m.id === kept?.view.model);
  if (!kept || !model) return <p className="tx">{t('tile_unseen')}</p>;
  // Straight to the page that shows it: the way back is then this board.
  const at = find?.(model.id, id);
  const { to, params } = at ?? {
    to: '/c/$company/base/$model' as const,
    params: { company, model: model.id },
  };
  const its = at && !at.view ? {} : { view: id };
  const open = (search: InBase) => void go({ to, params, search: { ...its, ...search } } as never);
  const shown = viewPointed(kept.view);
  return (
    <div className="tile1" {...pointed(shown)}>
      <header>
        <h3>
          <Link to={to} params={params as never} search={its as never}>
            {kept.view.name}
          </Link>
        </h3>
        {!quiet && <BlockAsk model={model.id} at={shown} />}
      </header>
      <Shape
        view={kept.view}
        model={model}
        small
        onOpen={(record) => open({ record })}
        // A number has no part: all that it counts.
        onPart={(part) => open(part === undefined ? { as: 'list' } : { part })}
      />
    </div>
  );
}

function AddView({
  taken,
  onAdd,
  onClose,
}: {
  taken: string[];
  onAdd(view: string, width: number): void;
  onClose(): void;
}) {
  const { id: company } = useCompany();
  const { data: views = [] } = useViews();
  const { data: models = [] } = useModels();
  const left = views.filter((v) => !taken.includes(v.id));
  return (
    <Dialog title={t('add_view')} onClose={onClose}>
      {!left.length && (
        <>
          <p>{t('no_view_left')}</p>
          <Link className="btn pri" to="/c/$company/apps" params={{ company }}>
            {t('nav_apps')}
          </Link>
        </>
      )}
      <div className="adds">
        {models.map((m) => {
          const its = left.filter((v) => v.view.model === m.id);
          return (
            its.length > 0 && (
              <section key={m.id}>
                <h3>{m.name}</h3>
                {its.map((v) => {
                  const { shape } = v.view;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() =>
                        onAdd(
                          v.id,
                          { number: 1, chart: 2, gallery: 2, table: 2, list: 2 }[shape as string] ??
                            4,
                        )
                      }
                    >
                      <Icon name={shapeIcon(shape)} />
                      <span>{v.view.name}</span>
                      <i>{t(`shape_${shape}`)}</i>
                    </button>
                  );
                })}
              </section>
            )
          );
        })}
      </div>
    </Dialog>
  );
}
