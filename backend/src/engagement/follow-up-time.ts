const duration =
  /\b(?:in|after)\s+(\d{1,3})\s*(minutes?|mins?|hours?|hrs?|days?)\b/i;

export function validateFollowUpTime(value: string, now: Date): string | null {
  if (
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(
      value,
    )
  )
    return null;
  const parsed = new Date(value);
  const delta = parsed.getTime() - now.getTime();
  return Number.isFinite(delta) && delta > 60_000 && delta < 90 * 86400_000
    ? parsed.toISOString()
    : null;
}

export function parseRelativeFollowUpTime(
  body: string,
  now: Date,
): string | null {
  const match = duration.exec(body);
  if (!match) return null;
  const amount = Number(match[1]);
  const unit = match[2]!.toLowerCase();
  const multiplier = unit.startsWith('day')
    ? 86400_000
    : unit.startsWith('h')
      ? 3600_000
      : 60_000;
  const candidate = new Date(now.getTime() + amount * multiplier);
  return validateFollowUpTime(candidate.toISOString(), now);
}

function localParts(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
  };
}

function localInstant(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timezone: string,
): Date | null {
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let guess = target;
  for (let i = 0; i < 3; i++) {
    const p = localParts(new Date(guess), timezone);
    const displayed = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    guess += target - displayed;
  }
  const result = new Date(guess);
  const p = localParts(result, timezone);
  return p.year === year &&
    p.month === month &&
    p.day === day &&
    p.hour === hour &&
    p.minute === minute
    ? result
    : null;
}

export function parseCalendarFollowUpTime(
  body: string,
  now: Date,
  timezone: string,
): string | null {
  const match =
    /\b(tomorrow|next\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\s+at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i.exec(
      body,
    );
  if (!match) return null;
  const hour = Number(match[2]);
  const minute = Number(match[3] ?? 0);
  if (hour < 1 || hour > 12 || minute > 59) return null;
  const local = localParts(now, timezone);
  const today = new Date(Date.UTC(local.year, local.month - 1, local.day));
  let days = 1;
  if (match[1]!.toLowerCase() !== 'tomorrow') {
    const names = [
      'sunday',
      'monday',
      'tuesday',
      'wednesday',
      'thursday',
      'friday',
      'saturday',
    ];
    const target = names.indexOf(
      match[1]!.toLowerCase().replace(/^next\s+/, ''),
    );
    days = (target - today.getUTCDay() + 7) % 7 || 7;
  }
  today.setUTCDate(today.getUTCDate() + days);
  const result = localInstant(
    today.getUTCFullYear(),
    today.getUTCMonth() + 1,
    today.getUTCDate(),
    (hour % 12) + (match[4]!.toLowerCase() === 'pm' ? 12 : 0),
    minute,
    timezone,
  );
  return result ? validateFollowUpTime(result.toISOString(), now) : null;
}
