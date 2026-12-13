const teams = /\b(north|south|east|west)\b/gi;
const dates = /\b\d{4}-\d{2}-\d{2}\b/g;
const relativeDates = /\b(today|yesterday|this morning|this afternoon|this evening|last night)\b/i;
const clockTimes = /\b(?:(after|from|since)\s+)?(?:(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\.?|([01]?\d|2[0-3]):([0-5]\d))(?=\W|$)/gi;
const timezones = /\b(?:(?:utc|gmt)(?:\s*[+-]\s*\d{1,2}(?::?\d{2})?)?|ist|[ecmp][sd]t|cest?|bst|a[ew][sd]t|sgt|jst|kst|(?:asia|europe|america|africa|australia|pacific|etc)\/[a-z_]+(?:\/[a-z_]+)?)\b|[+-]\d{2}:\d{2}/gi;

function reportedMessages(item) {
  const messages = item.messages.filter(entry => entry.actor === item.requesterId);
  return messages.length ? messages : [{ text: item.intake }];
}

function latestField(messages, extract) {
  for (const message of [...messages].reverse()) {
    const matches = extract(message.text, message);
    if (matches.length) return [...new Set(matches)];
  }
  return [];
}

function negated(text, index) {
  return /\b(?:not|never|exclude|excluding|except)(?:\s+the)?\s*$/i.test(text.slice(0, index));
}

function matchesOnly(messages, pattern, expected) {
  const values = latestField(messages, text => Array.from(text.matchAll(pattern), match =>
    negated(text, match.index) ? 'excluded' : match[0].toLowerCase()));
  return values.length === 1 && values[0] === expected.toLowerCase();
}

export function collectionScopeMatches(item, scope) {
  const messages = reportedMessages(item);
  return Boolean(scope?.team && scope?.date && matchesOnly(messages, teams, scope.team) &&
    matchesOnly(messages, dates, scope.date));
}

export function reviewScopeMatches(item) {
  const candidateIndex = item.evidence.findIndex(entry => entry.id === item.review?.evidenceId);
  if (candidateIndex < 0) return false;
  const scope = item.review.scope ?? item.evidence[candidateIndex].data.scope ??
    item.evidence.slice(0, candidateIndex).findLast(entry => entry.tool === 'collect' && entry.data.available)?.data.scope;
  return collectionScopeMatches(item, scope);
}

export function historicalScopeMatches(item, match) {
  const messages = reportedMessages(item);
  return Boolean(match?.incidentScope && collectionScopeMatches(item, match.incidentScope) &&
    messages.some(message => /whatsapp|delivery receipts?/i.test(message.text)));
}

function dateInZone(value, zone) {
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(date);
  const get = type => parts.find(part => part.type === type).value;
  return [get('year'), get('month'), get('day')].join('-');
}

function relationshipToObservedDay(value, message, zone) {
  if (/yesterday|last night/i.test(value)) {
    const today = dateInZone(message.at, zone);
    return today ? new Date(Date.parse(today) - 86_400_000).toISOString().slice(0, 10) : null;
  }
  return dateInZone(message.at, zone);
}

export function dialerScopeMatches(item, data) {
  if (!data?.attemptedAt || !data.timezone) return false;
  const messages = reportedMessages(item);
  const observed = data.attemptedAt;
  const localZone = new Set([data.timezone.toLowerCase(), observed.slice(-6), 'ist', 'utc+05:30', 'gmt+05:30']);
  const zones = latestField(messages, text => Array.from(text.matchAll(timezones), match =>
    match[0].toLowerCase().replaceAll(/\s+/g, '')));
  if (zones.some(zone => !localZone.has(zone))) return false;
  const day = latestField(messages, (text, message) => {
    const explicit = Array.from(text.matchAll(dates), match => negated(text, match.index) ? 'excluded' : match[0]);
    const relative = text.match(relativeDates);
    return relative ? [...explicit, relationshipToObservedDay(relative[0], message, data.timezone)] : explicit;
  });
  if (day.length && (day.length !== 1 || day[0] !== observed.slice(0, 10))) return false;
  const observedMinutes = Number(observed.slice(11, 13)) * 60 + Number(observed.slice(14, 16));
  const hourStart = Math.floor(observedMinutes / 60) * 60;
  const times = latestField(messages, text => Array.from(text.matchAll(clockTimes), match => {
    const [, boundary, hour12, minute12, meridiem, hour24, minute24] = match;
    if (negated(text, match.index)) return 'excluded';
    if (meridiem && (Number(hour12) < 1 || Number(hour12) > 12 || Number(minute12) > 59)) return 'unsupported';
    const hour = meridiem ? Number(hour12) % 12 + (meridiem.toLowerCase() === 'p' ? 12 : 0) : Number(hour24);
    const time = hour * 60 + Number(minute12 ?? minute24 ?? 0);
    return boundary && time === hourStart ? observedMinutes : time;
  }));
  return times.length === 1 && times[0] === observedMinutes;
}

const quantity = /\b(?:\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|percent\b|%|cases?|tickets?|calls?|notes?|requests?|errors?)(?=\W|$)/i;
const present = /\b(current(?:ly)?|baseline|today|spends?|takes?|averages?|median|measured|recorded|observed|handles?|processes?)\b/i;
const target = /\b(target|goal|aim|propos(?:e|es|ed)|should|would|could|want|hope|reduce|increase)\b/i;
const unknown = /\b(unknown|not measured|unmeasured|no (?:measured )?baseline|no measurement|not tracked|don.t know)\b/i;

export function reportedBaseline(item) {
  for (const message of [...item.messages].reverse()) {
    if (message.actor === 'agent') continue;
    const clauses = message.text.split(/(?:[.!?](?!\d)|[\n;]|\band\s+(?=(?:the\s+)?(?:target|goal|aim)\b))/i);
    for (const raw of [...clauses].reverse()) {
      const quote = raw.trim();
      if (!quote || target.test(quote)) continue;
      if (present.test(quote) && unknown.test(quote)) {
        return { text: 'Unknown. Collect a representative baseline before assessing the target.', source: null };
      }
      if (present.test(quote) && quantity.test(quote) && quote.length <= 350 &&
          !/\b(not|never|no longer|doesn.t|don.t)\b/i.test(quote)) {
        return { text: 'Reported baseline: “' + quote + '”. Validate with a representative sample.',
          source: { actor: message.actor, at: message.at, quote } };
      }
    }
  }
  return { text: 'Unknown. Collect a representative baseline before assessing the target.', source: null };
}
