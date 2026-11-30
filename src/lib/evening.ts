// Evening mode: after `from` o'clock (until 4am) Today turns into a dark, reflection-first page.

/** Default switch-over hour for new and existing installs. */
export const EVENING_DEFAULT = 18;
/** Before this hour it's still "last night". */
export const EVENING_ENDS = 4;

export function isEveningHour(hour: number, from: number | null | undefined): boolean {
  const f = from === undefined ? EVENING_DEFAULT : from;
  if (f === null) return false;
  return hour >= f || hour < EVENING_ENDS;
}

/** The evening's question. Fixed on purpose: the same question every night builds the habit. */
export const EVENING_QUESTION = 'What went right today, and what did you do to make it happen?';
