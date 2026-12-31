/** Swim season copy from Zwemwater.nl's season sentence. Pure: no I/O. */

const MONTHS_NL = ['jan', 'feb', 'mrt', 'apr', 'mei', 'juni', 'juli', 'aug', 'sept', 'okt', 'nov', 'dec'];
const SEASON_RANGE = /loopt van (\d{1,2})-(\d{1,2}) tot (\d{1,2})-(\d{1,2})/;

function dayMonthNl(day: string, month: string): string | null {
  const name = MONTHS_NL[Number(month) - 1];
  return name && Number(day) >= 1 && Number(day) <= 31 ? `${Number(day)} ${name}` : null;
}

/** "9 mei – 5 sept" for a readable sentence; otherwise the source text, so no date is made up. */
export function swimSeasonLabelNl(seasonText: string): string {
  const match = seasonText.match(SEASON_RANGE);
  const from = match && dayMonthNl(match[1], match[2]);
  const until = match && dayMonthNl(match[3], match[4]);
  return from && until ? `${from} – ${until}` : seasonText.trim();
}
