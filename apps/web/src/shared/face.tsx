import type { CSSProperties } from 'react';

const BODIES = [
  'M24 4C36 4 43 17 43 28S35 45 24 45 5 39 5 28 12 4 24 4z',
  'M15 7H33C39 7 43 11 43 17V35C43 41 39 45 33 45H15C9 45 5 41 5 35V17C5 11 9 7 15 7z',
  'M8 5L18 12H30L40 5 43 28C43 39 35 45 24 45S5 39 5 28z',
  'M14 14C15 5 32 3 34 13 44 13 47 26 41 31 43 41 32 47 25 43 17 48 6 42 8 32 1 26 5 14 14 14z',
  'M5 45V24C5 12 13 4 24 4S43 12 43 24V45L36.700 41 30.300 45 24 41 17.700 45 11.300 41z',
  'M24 2C29 11 43 18 43 30 43 39 35 45 24 45S5 39 5 30C5 18 19 11 24 2z',
];
const HUES = ['#e8743b', '#3b7dd8', '#2f9e6e', '#d9568a', '#7a63d6', '#eab02e'];

export type Mood = 'sleep' | 'work' | 'wait';

/** An agent has a body, and sleeps until something wakes it. `look`: its rank among the agents. */
export function AgentFace({ look, size = 32, mood }: { look: number; size?: number; mood: Mood }) {
  const hue = HUES[look % HUES.length]!;
  const pupil = `color-mix(in oklab, ${hue} 40%, #141a26)`;
  const eye = (x: number) =>
    mood === 'sleep' ? (
      <path
        d={`M${x - 5} 25q5 4.6 10 0`}
        fill="none"
        stroke="#fff"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    ) : (
      <>
        <circle cx={x} cy="25" r="5.8" fill="#fff" />
        <circle
          className="pup"
          cx={x + (mood === 'work' ? 1 : 0)}
          cy={25 + (mood === 'wait' ? -1.8 : 1)}
          r="3"
          fill={pupil}
        />
      </>
    );
  return (
    <svg
      className={`fc m-${mood}`}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      aria-hidden="true"
    >
      <path d={BODIES[look % BODIES.length]} fill={hue} />
      <ellipse cx="24" cy="39" rx="9" ry="5" fill="#fff" opacity=".22" />
      {eye(16.5)}
      {eye(31.5)}
      <path
        d={mood === 'wait' ? 'M22 34h4' : 'M20.5 33q3.5 3 7 0'}
        fill="none"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** A person has initials. */
export function PersonFace({ name, size = 32 }: { name: string; size?: number }) {
  const style: CSSProperties = { width: size, height: size, fontSize: Math.max(9, size * 0.36) };
  const initials = name
    .split(/\s+/)
    .map((w) => w[0] ?? '')
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <span className="hu" style={style} aria-hidden="true">
      {initials}
    </span>
  );
}
