/** When a limit starts afresh, in the person's own time: "today at 7:00 PM", "tomorrow at 1:00 AM", "on Monday at 1:00 AM". */
export function whenResets(resets: number, now = Date.now()): string {
  const at = new Date(resets);
  const midnight = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(at) - midnight(new Date(now))) / 86_400_000);
  const time = at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return days <= 0 ? `today at ${time}` : days === 1 ? `tomorrow at ${time}` : `on ${at.toLocaleDateString([], { weekday: 'long' })} at ${time}`;
}

/**
 * Everyone's free AI together has reached its ceiling for the day or the week (the server's free_cap_day /
 * free_cap_week): what the person is told, with when it starts afresh if that is known.
 */
export const freeLimitWords = (kind: 'day' | 'week', resets?: number | null, now = Date.now()): string =>
  `Web Whimsy has reached its free AI usage limit for ${kind === 'day' ? 'today' : 'this week'}. Your remaining credits are safe and will be available again when the limit resets.${typeof resets === 'number' && resets > 0 ? ` It resets ${whenResets(resets, now)}.` : ''}`;
