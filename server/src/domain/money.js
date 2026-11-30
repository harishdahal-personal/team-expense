// Money is handled as whole cents (integers) everywhere on the server.

export function toCents(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return NaN;
  return Math.round(n * 100);
}

// Split an amount between members so the shares add up exactly.
// Any leftover cents go one each to the first members in the list (stable order).
export function splitEvenly(amountCents, memberIds) {
  const n = memberIds.length;
  const base = Math.floor(amountCents / n);
  const extra = amountCents - base * n;
  return memberIds.map((memberId, i) => ({ memberId, shareCents: base + (i < extra ? 1 : 0) }));
}
