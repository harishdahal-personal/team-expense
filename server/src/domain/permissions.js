// Who may do what. The server enforces this on every request; hiding buttons in the app is only a convenience.
//
// admin: everything, for any member.
// user:  can see team totals and every member's balance and top-up amount,
//        and can add or delete only entries they made themselves:
//          - a deposit paid in by themselves
//          - an expense they paid out of their own pocket (never one paid from the fund)

export const isAdmin = (actor) => actor.role === 'admin';

export function checkCreateTransaction(actor, tx) {
  if (isAdmin(actor)) return null;
  if (tx.type === 'deposit') {
    return tx.memberId === actor.id ? null : 'You can only record deposits for yourself.';
  }
  if (tx.memberId == null) return 'Only an admin can record expenses paid from the fund.';
  return tx.memberId === actor.id ? null : 'You can only record expenses that you paid yourself.';
}

export function checkDeleteTransaction(actor, tx) {
  if (isAdmin(actor)) return null;
  const ownedByActor = tx.createdByMemberId === actor.id && tx.memberId === actor.id;
  return ownedByActor ? null : 'You can only delete your own entries.';
}

export function checkAdmin(actor) {
  return isAdmin(actor) ? null : 'Only an admin can do this.';
}
