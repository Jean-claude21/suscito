import { type InputHTMLAttributes, useEffect, useRef, useState } from 'react';

/** Written in place: kept when one leaves it or presses Enter, as it was with Escape. */
export function KeptInput({
  value,
  onKeep,
  className = 'inp',
  required,
  ...more
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string;
  onKeep(next: string): void;
}) {
  const [now, set] = useState(value);
  const left = useRef(false);
  useEffect(() => set(value), [value]);
  return (
    <input
      {...more}
      className={className}
      value={now}
      onChange={(e) => set(e.target.value)}
      onBlur={() => {
        const next = now.trim();
        if (left.current || next === value || (required && !next)) set(value);
        else onKeep(next);
        left.current = false;
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') left.current = true;
        if (e.key === 'Escape' || e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
}
