import { getWeek } from '../api/assist';

const usd = (n) => `$${Math.round(Number(n) || 0).toLocaleString('en-US')}`;

// The week as plain text: what was booked, the margin, replies, and the
// best lanes, carriers and customers. Ready to paste into an email.
export function weekText(week) {
  const lines = [`Week of ${week.start} to ${week.end}`, ''];
  lines.push(`Booked: ${week.booked} load${week.booked === 1 ? '' : 's'}`);
  lines.push(`Margin: ${usd(week.gp)}${week.gpLogged < week.booked ? ` (logged on ${week.gpLogged} of ${week.booked})` : ''}`);
  if (week.avgGp !== null && week.avgGp !== undefined) lines.push(`Average per load: ${usd(week.avgGp)}`);
  lines.push(`Replies sent: ${week.replies}`, '');
  lines.push('By day');
  for (const day of week.days || []) lines.push(`  ${day.day}  ${day.booked} booked  ${usd(day.gp)}`);
  const section = (title, list) => {
    if (!list || list.length === 0) return;
    lines.push('', title);
    for (const row of list) lines.push(`  ${row.name}: ${row.loads} load${row.loads === 1 ? '' : 's'}, ${usd(row.gp)}`);
  };
  section('Top lanes', week.lanes);
  section('Top carriers', week.carriers);
  section('Top customers', week.customers);
  return lines.join('\n');
}

// Downloads this week's report (or the week starting on `start`).
export async function downloadWeeklyReport(start) {
  const week = await getWeek(start);
  const blob = new Blob([weekText(week)], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `week-${week.start}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return week;
}
