// The agent beside the page: a real conversation, that knows what one looks at.
import { Icon, IconButton, Loading, Panel } from '@kete/ui';
import type { Thing } from '@kete/chat';
import { Link, useRouterState } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { useAlone } from '../../shared/alone.ts';
import { useCompany } from '../../shared/api.ts';
import { type OpenApp, useAppHere } from '../../shared/apps.ts';
import { pageShown } from '../../shared/pointing.ts';
import { Face } from '../../shared/team.tsx';
import { t } from '../../i18n/index.ts';
import { type Held, NewRoom, TalkRoom } from '../talks/index.ts';
import { Pointing } from './pointing.tsx';
import { type Asking, asking, useAsking, usePointing } from './store.ts';
import { draftOf, useAsk, useAskers } from './tasks.ts';

/** Beside whatever page of an application is open, once one asked for it. */
export function AskPanel() {
  const { app, setting } = useAppHere();
  const now = useAsking(app?.id);
  const { mayWork } = useCompany();
  if (!app || !now || setting || !mayWork) return null;
  return <Beside key={app.id} app={app} now={now} />;
}

function Beside({ app, now }: { app: OpenApp; now: Asking }) {
  const { id: company } = useCompany();
  const alone = useAlone(company);
  const pointing = usePointing(app.id);
  const { page } = useAppHere();
  const agent = useAskers(app).of({ agent: now.agent });
  const ask = useAsk(app);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const was = useRef(pathname);
  useEffect(() => {
    if (was.current === pathname) return;
    was.current = pathname;
    // What was shown is no longer there. On a small screen, one went to see something: it is under this.
    asking.change(app.id, { at: undefined });
    if (matchMedia('(max-width: 860px)').matches) asking.close(app.id);
  }, [pathname]);
  // Gone since, or no longer the one of this application.
  if (!agent) return null;
  const { at } = now;
  const things: Thing[] = at
    ? [
        {
          id: 'pointed',
          face: <Icon name="point" size={18} />,
          name: at.label,
          note: t('you_show'),
          onRemove: () => asking.change(app.id, { at: undefined }),
        },
      ]
    : [];
  const held: Held = {
    draftKey: draftOf(app.id),
    things,
    adds: [{ icon: 'point', text: t('show_something'), onClick: () => asking.point(app.id) }],
    offers: at ? [t('explain_this'), t('what_next')] : [],
    sending: (send) => (said) => {
      const here = pageShown();
      const page = JSON.stringify(here);
      // The page is told of once, and again when it is no longer the same.
      const pointed = at ?? (page === now.told ? undefined : here);
      return send({ ...said, ...(pointed && { pointed }) }).then((sent) => {
        asking.change(app.id, { at: undefined, told: page });
        return sent;
      });
    },
  };
  const its = app.tasks
    .filter((task) => (page?.model ? task.model === page.model : true))
    .slice(0, 6);
  return (
    <>
      {pointing && (
        <Pointing
          onStop={() => asking.point(null)}
          onShow={(shown) => {
            asking.change(app.id, { at: shown });
            asking.point(null);
          }}
        />
      )}
      <Panel
        whole
        className="askp"
        title={agent.name}
        face={<Face who={agent} size={26} awake />}
        onClose={() => asking.close(app.id)}
        acts={
          <>
            {now.talk && !alone && (
              <Link
                className="ib"
                to="/c/$company/agents/$agent"
                params={{ company, agent: agent.id }}
                search={{ talk: now.talk }}
                aria-label={t('whole_talk')}
                title={t('whole_talk')}
              >
                <Icon name="out" />
              </Link>
            )}
            {now.talk && (
              <IconButton
                icon="pen"
                name={t('new_talk')}
                onClick={() => asking.open(app.id, now.agent)}
              />
            )}
          </>
        }
      >
        {now.leaving ? (
          <Loading />
        ) : now.talk ? (
          <TalkRoom key={now.talk} id={now.talk} here held={held} />
        ) : (
          <NewRoom
            key={now.turn}
            to={{ with: [{ kind: 'agent', id: agent.id }] }}
            name={agent.name}
            held={held}
            onOpen={(talk) => asking.change(app.id, { talk })}
            empty={
              <div className="ask-in">
                <p className="tx">
                  {page
                    ? t('agent_sees_page', { name: agent.name, page: page.name })
                    : t('agent_here', { name: agent.name })}
                </p>
                {its.map((task) => (
                  <button key={task.id} type="button" onClick={() => void ask(task, at)}>
                    <Icon name="spark" size={15} />
                    {task.name}
                  </button>
                ))}
                <button type="button" onClick={() => asking.point(app.id)}>
                  <Icon name="point" size={15} />
                  {t('show_something')}
                </button>
              </div>
            }
          />
        )}
      </Panel>
    </>
  );
}
