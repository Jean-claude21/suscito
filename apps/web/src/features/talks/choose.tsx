import { useState } from 'react';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam, type Who } from '../../shared/team.tsx';

const MANY = 12;

/** One or several people and agents, oneself aside. */
export function Choose({
  value,
  onChange,
  people: only = false,
  without = [],
}: {
  value: string[];
  onChange(next: string[]): void;
  /** Without the agents. */
  people?: boolean;
  /** Those who need not be chosen. */
  without?: string[];
}) {
  const { me } = useCompany();
  const { agents: every, people } = useTeam();
  const agents = (only ? [] : every).filter((w) => !without.includes(w.id));
  const [text, setText] = useState('');
  const others = people.filter((p) => p.id !== me.id && !without.includes(p.id));
  const fits = (w: Who) =>
    value.includes(w.id) || w.name.toLowerCase().includes(text.trim().toLowerCase());
  const part = (title: string, all: Who[]) =>
    all.some(fits) && (
      <div role="group" aria-label={title}>
        <h3>{title}</h3>
        <div className="wh">
          {all.filter(fits).map((w) => {
            const on = value.includes(w.id);
            return (
              <button
                key={w.id}
                type="button"
                className={on ? 'on' : ''}
                aria-pressed={on}
                onClick={() => onChange(on ? value.filter((v) => v !== w.id) : [...value, w.id])}
              >
                <Face who={w} size={30} awake={on} />
                <span>{w.name}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  return (
    <div className="chs">
      {agents.length + others.length > MANY && (
        <input
          className="inp"
          type="search"
          aria-label={t('search_someone')}
          placeholder={t('search_someone')}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      )}
      {part(t('people'), others)}
      {part(t('agents'), agents)}
    </div>
  );
}
