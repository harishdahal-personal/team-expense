// Turns members + transactions into balances, alert status and suggested top-ups.
// A transaction here looks like:
//   { type:'deposit', memberId, amountCents, date }
//   { type:'expense', memberId|null, amountCents, date, splits:[{memberId, shareCents}] }

const DAY = 86400000;
const dayNumber = (iso) => Math.floor(Date.parse(iso + 'T00:00:00Z') / DAY);

export function computeSummary({ members, transactions, alertBelowCents, today }) {
  const now = dayNumber(today);
  const ym = today.slice(0, 7);
  const acc = new Map(members.map((m) => [m.id, { dep: 0, paid: 0, share: 0, recent: 0 }]));
  let poolCents = 0, monthCents = 0, firstExpenseDay = null;

  for (const t of transactions) {
    if (t.type === 'deposit') {
      poolCents += t.amountCents;
      acc.get(t.memberId) && (acc.get(t.memberId).dep += t.amountCents);
      continue;
    }
    const d = dayNumber(t.date);
    if (firstExpenseDay === null || d < firstExpenseDay) firstExpenseDay = d;
    if (t.date.slice(0, 7) === ym) monthCents += t.amountCents;
    if (t.memberId == null) poolCents -= t.amountCents;
    else acc.get(t.memberId) && (acc.get(t.memberId).paid += t.amountCents);
    for (const s of t.splits || []) {
      const a = acc.get(s.memberId);
      if (!a) continue;
      a.share += s.shareCents;
      if (now - d <= 56) a.recent += s.shareCents;
    }
  }

  // "Usual weekly spend" looks at the last 8 weeks, or less if the fund is newer than that.
  const weeks = firstExpenseDay === null ? 1 : Math.min(8, Math.max(1, (now - firstExpenseDay) / 7));
  const rows = members.map((m) => {
    const a = acc.get(m.id);
    const balanceCents = a.dep + a.paid - a.share;
    const weeklyCents = Math.round(a.recent / weeks);
    const status = balanceCents < 0 ? 'debt' : balanceCents < alertBelowCents ? 'low' : 'ok';
    const targetCents = Math.max(alertBelowCents * 2, weeklyCents * 4); // about 4 weeks of play
    const suggestedCents = Math.max(0, Math.ceil((targetCents - balanceCents) / 500) * 500); // round up to 5.00
    const flagged = m.active && status !== 'ok';
    return { memberId: m.id, name: m.name, active: m.active, balanceCents, weeklyCents, status: m.active ? status : 'ok', flagged, suggestedCents: flagged ? suggestedCents : 0 };
  });
  rows.sort((x, y) => (x.active === y.active ? x.balanceCents - y.balanceCents : x.active ? -1 : 1));
  return { poolCents, monthCents, members: rows };
}
