import { Icon, IconButton } from '@kete/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useCompany } from '../../shared/api.ts';
import { stepText } from '../../shared/steps.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { t } from '../../i18n/index.ts';
import { type Call, hangUp, loudness, mute, onOpened, speaking, useCall } from './line.ts';

/** How many of these are drawn: another language draws the page again, a call goes through it. */
let shown = 0;
const time = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** The call that goes on, wherever one is. What it opens comes under it. */
export function CallBar() {
  const { id: company } = useCompany();
  const call = useCall();
  const go = useNavigate();
  useEffect(() => {
    onOpened(({ kind, id, model }) => {
      if (kind === 'record')
        void go({
          to: '/c/$company/base/$model/$record',
          params: { company, model: model!, record: id },
        });
      else if (kind === 'model')
        void go({ to: '/c/$company/base/$model', params: { company, model: id } });
      else void go({ to: '/c/$company/cases/$case', params: { company, case: id } });
    });
    shown++;
    return () => {
      shown--;
      // Nobody stays on a line that is not before their eyes any more.
      setTimeout(() => shown || hangUp(), 1000);
    };
  }, [company]);
  if (!call) return null;
  if (call.company !== company) return <Elsewhere />;
  return <Bar call={call} />;
}
function Elsewhere() {
  useEffect(() => hangUp(), []);
  return null;
}

function Bar({ call }: { call: Call }) {
  const { id: company } = useCompany();
  const { who } = useTeam();
  const agent = who(call.agent);
  const [now, setNow] = useState(Date.now);
  const [voice, setVoice] = useState(false);
  const face = useRef<HTMLSpanElement>(null);
  const place = useRef<HTMLElement>(null);
  // The button that was pressed is gone: the keyboard goes on from here.
  useEffect(() => place.current!.focus(), []);
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    let frame = 0;
    const draw = () => {
      face.current?.style.setProperty('--loud', loudness().toFixed(2));
      setVoice(speaking());
      frame = requestAnimationFrame(draw);
    };
    draw();
    // A phone that goes to sleep would cut the microphone.
    let awake: WakeLockSentinel | undefined;
    navigator.wakeLock?.request('screen').then(
      (lock) => (awake = lock),
      () => {},
    );
    return () => {
      clearInterval(tick);
      cancelAnimationFrame(frame);
      void awake?.release();
    };
  }, []);
  const state = !call.since
    ? t('call_rings')
    : voice
      ? t('call_speaks')
      : call.muted
        ? t('call_muted')
        : call.step
          ? stepText(call.step)
          : t('call_listens');
  return (
    <section
      ref={place}
      tabIndex={-1}
      className="cb"
      aria-label={t('call_with', { name: agent?.name ?? '' })}
    >
      <span ref={face} className={`cb-f ${voice ? 'it' : ''}`}>
        <Face who={agent} size={34} awake />
      </span>
      <div>
        <p>
          <Link
            to="/c/$company/agents/$agent"
            params={{ company, agent: call.agent }}
            search={call.talk ? { talk: call.talk } : {}}
          >
            {agent?.name}
          </Link>
          <time aria-hidden="true">
            {call.since ? time(Math.max(0, Math.floor((now - call.since) / 1000))) : ''}
          </time>
          <span role="status">{state}</span>
        </p>
        {/* Heard already: read only by those who do not hear. */}
        <p className="cb-w">
          {call.words
            ? call.words.who === 'person'
              ? t('you_said', { said: call.words.text })
              : call.words.text
            : t('call_tip')}
        </p>
      </div>
      <IconButton
        icon={call.muted ? 'micoff' : 'mic'}
        name={t(call.muted ? 'mic_on' : 'mic_off')}
        aria-pressed={call.muted}
        className={call.muted ? 'on' : ''}
        onClick={() => mute(!call.muted)}
      />
      <button type="button" className="btn cb-x" onClick={() => hangUp()}>
        <Icon name="hangup" />
        <span>{t('hang_up')}</span>
      </button>
    </section>
  );
}
