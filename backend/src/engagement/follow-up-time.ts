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
  const words: Record<string, string> = {
    one: '1',
    two: '2',
    three: '3',
    four: '4',
    five: '5',
    six: '6',
    seven: '7',
    eight: '8',
    nine: '9',
    ten: '10',
  };
  const match = duration.exec(
    body.replace(
      /\b(one|two|three|four|five|six|seven|eight|nine|ten)\b/gi,
      (word) => words[word.toLowerCase()]!,
    ),
  );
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
  body = body
    .normalize('NFKC')
    .toLowerCase()
    .replace(
      /\bat\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm))\s+(today|tomorrow)\b/g,
      '$2 at $1',
    )
    .replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966))
    .replace(/आज|\baaj\b/g, 'today')
    .replace(/कल|\bkal\b/g, 'tomorrow')
    .replace(/सुबह|\bsubah\b/g, 'am')
    .replace(/दोपहर|\bafternoon\b/g, 'pm')
    .replace(/शाम|\bshaam\b/g, 'pm')
    .replace(/बजे|\bbaje\b/g, '')
    .replace(/(today|tomorrow)\s+(am|pm)\s+(\d{1,2})/g, '$1 at $3 $2')
    .replace(/(today|tomorrow)\s+(\d{1,2})\s*(am|pm)/g, '$1 at $2 $3');
  // Explicit offsets take precedence over the persisted customer timezone.
  const offset = /utc([+-])(\d{2}):(\d{2})/.exec(body);
  if (offset) {
    if (
      Number(offset[2]) > 14 ||
      Number(offset[3]) > 59 ||
      (Number(offset[2]) === 14 && Number(offset[3]) !== 0)
    )
      return null;
    timezone = 'UTC';
  } else if (/\bist\b/.test(body)) timezone = 'Asia/Kolkata';
  else if (/\b(?:utc|gmt)\b/.test(body)) timezone = 'UTC';
  else if (/\b(?:est|edt|cst|cdt|pst|pdt|bst)\b/.test(body)) return null;
  const explicit =
    /\b(\d{1,2})\s+(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{4})\s+at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/.exec(
      body,
    );
  if (explicit) {
    const month =
      [
        'january',
        'february',
        'march',
        'april',
        'may',
        'june',
        'july',
        'august',
        'september',
        'october',
        'november',
        'december',
      ].indexOf(explicit[2]!) + 1;
    const hour = Number(explicit[4]),
      minute = Number(explicit[5] ?? 0);
    if (hour < 1 || hour > 12 || minute > 59) return null;
    const result = localInstant(
      Number(explicit[3]),
      month,
      Number(explicit[1]),
      (hour % 12) + (explicit[6] === 'pm' ? 12 : 0),
      minute,
      timezone,
    );
    if (!result) return null;
    if (offset)
      result.setTime(
        result.getTime() -
          (offset[1] === '+' ? 1 : -1) *
            (Number(offset[2]) * 60 + Number(offset[3])) *
            60000,
      );
    return validateFollowUpTime(result.toISOString(), now);
  }
  const match =
    /\b(today|tomorrow|next\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\s+at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i.exec(
      body,
    );
  if (!match) return null;
  const hour = Number(match[2]);
  const minute = Number(match[3] ?? 0);
  if (hour < 1 || hour > 12 || minute > 59) return null;
  const offsetMinutes = offset
    ? (offset[1] === '+' ? 1 : -1) *
      (Number(offset[2]) * 60 + Number(offset[3]))
    : 0;
  const local = localParts(
    new Date(now.getTime() + offsetMinutes * 60000),
    timezone,
  );
  const today = new Date(Date.UTC(local.year, local.month - 1, local.day));
  let days = match[1] === 'today' ? 0 : 1;
  if (!['today', 'tomorrow'].includes(match[1]!.toLowerCase())) {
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
  if (result && offset)
    result.setTime(
      result.getTime() -
        (offset[1] === '+' ? 1 : -1) *
          (Number(offset[2]) * 60 + Number(offset[3])) *
          60000,
    );
  return result ? validateFollowUpTime(result.toISOString(), now) : null;
}
