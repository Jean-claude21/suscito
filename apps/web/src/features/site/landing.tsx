import { Icon } from '@kete/ui';
import { useState } from 'react';
import { t } from '../../i18n/index.ts';
import { AgentFace } from '../../shared/face.tsx';
import { Film } from './film.tsx';
import { PublicFrame } from './frame.tsx';
import { Knock } from './knock.tsx';
import { Path } from './path.tsx';
import { TryIt } from './try.tsx';
import { words } from './words.ts';

const Faces = () => (
  <div className="ld-faces" aria-hidden="true">
    <AgentFace look={0} size={72} mood="work" />
    <AgentFace look={1} size={72} mood="work" />
  </div>
);

export function Landing() {
  const w = words();
  return (
    <PublicFrame wide>
      <section className="ld-hero">
        <Faces />
        <h1>
          {w.title.map((line) => (
            <span key={line}>{line} </span>
          ))}
        </h1>
        <p>{w.lead}</p>
        <Knock />
      </section>
      <section className="ld-show">
        <h2 className="sr">{w.film}</h2>
        <Film />
      </section>
      <section className="ld-two ld-band">
        <div className="ld-say">
          <h2>{w.try}</h2>
          <p>{w.try_t}</p>
          <p className="ld-note">{w.try_note}</p>
        </div>
        <TryIt />
      </section>
      <section className="ld-two">
        <Trust />
        <div className="ld-say">
          <h2>{w.trust}</h2>
          <p>{w.trust_1}</p>
          <p>{w.trust_2}</p>
          <p>{w.trust_3}</p>
        </div>
      </section>
      <section className="ld-two ld-band">
        <div className="ld-say">
          <h2>{w.yours}</h2>
          <p>{w.yours_t}</p>
          <p>{w.yours_u}</p>
        </div>
        <Letter />
      </section>
      <Path />
      <section className="ld-two ld-need ld-band">
        <div className="ld-say">
          <h2>{w.need}</h2>
          <p>{w.need_t}</p>
          <ul className="ld-logos">
            <li>
              <img src="/logos/openai.svg" alt="" width="28" height="28" />
              Codex
            </li>
            <li>
              <img src="/logos/antigravity.svg" alt="" width="28" height="28" />
              Antigravity
            </li>
          </ul>
        </div>
        <ol>
          <li>{w.need_1}</li>
          <li>{w.need_2}</li>
          <li>{w.need_3}</li>
        </ol>
      </section>
      <section className="ld-end">
        <Faces />
        <h2>{w.end}</h2>
        <Knock />
        <p className="ld-note">
          {w.state} <a href="https://github.com/Jean-claude21/suscito">{w.code}</a>
        </p>
      </section>
    </PublicFrame>
  );
}

/** Ten looked at, then ten done alone, two of which are still shown. */
function Trust() {
  const w = words();
  const row = (kind: (i: number) => string) =>
    Array.from({ length: 10 }, (_, i) => (
      <i key={i} className={kind(i)}>
        {kind(i) !== 'alone' && <Icon name={kind(i) === 'seen' ? 'check' : 'eye'} size={20} />}
      </i>
    ));
  return (
    <figure className="ld-trust">
      <figcaption>{w.trust_a}</figcaption>
      <div aria-hidden="true">{row(() => 'seen')}</div>
      <figcaption>{w.trust_b}</figcaption>
      <div aria-hidden="true">{row((i) => ([2, 8].includes(i) ? 'shown' : 'alone'))}</div>
      <figcaption>
        <Icon name="eye" size={18} />
        {w.trust_c}
      </figcaption>
    </figure>
  );
}

/** The yes, to give: played here, nothing is sent. */
function Letter() {
  const w = words();
  const [yes, setYes] = useState(false);
  return (
    <div className={`ld-letter ${yes ? 'gone' : ''}`}>
      <header>
        <AgentFace look={1} size={44} mood={yes ? 'work' : 'wait'} />
        <h3>{t('ask_send', { to: w.try_for })}</h3>
      </header>
      <div>
        {w.letter.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      <div className="ld-row" role="status">
        {yes ? (
          <>
            <b>
              <Icon name="check" size={18} />
              {w.sent}
            </b>
            <button type="button" className="btn" onClick={() => setYes(false)}>
              {w.restart}
            </button>
          </>
        ) : (
          <button type="button" className="btn pri" onClick={() => setYes(true)}>
            {t('send')}
          </button>
        )}
      </div>
    </div>
  );
}
