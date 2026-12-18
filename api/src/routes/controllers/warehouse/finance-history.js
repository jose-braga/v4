// Snapshot of the account's finance row for that year. Call it inside the same transaction,
// right after the change, so the history can never disagree with the data.
export async function recordFinances(conn, accountId, year) {
  await conn.query(
    `INSERT INTO account_finances_history
       (account_finance_id, account_id, initial_amount, current_amount, amount_requests,
        current_amount_tax, amount_requests_tax, year, datetime)
     SELECT id, account_id, initial_amount, current_amount, amount_requests,
            current_amount_tax, amount_requests_tax, year, NOW()
       FROM account_finances
      WHERE account_id = ? AND year = ?`,
    [accountId, year]
  )
}