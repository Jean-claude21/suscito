/** The name of a part inside its own file. */
export const part = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
