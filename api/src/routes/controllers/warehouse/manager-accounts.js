import { pool } from '../../../db.js'
import { recordFinances } from './finance-history.js'

const ROLE_RESPONSIBLE = 1 // account_roles.id of the account responsible

class HttpError extends Error {
    constructor(status, message) { super(message); this.status = status }
}
const num = (v) => (v == null ? null : Number(v))
const round2 = (x) => Math.round(x * 100) / 100

const fail = (res, err) => {
    if (err instanceof HttpError) return res.status(err.status).json({ message: err.message })
    throw err
}

async function inTransaction(fn) {
    const conn = await pool.getConnection()
    try {
        await conn.beginTransaction()
        const result = await fn(conn)
        await conn.commit()
        return result
    } catch (err) {
        await conn.rollback()
        throw err
    } finally {
        conn.release()
    }
}

// ------------------------------------------------------------------ accounts
const accountsSql = (where = '') => `
    SELECT a.id, a.name_en, a.name_pt, a.cost_center_id, cc.name_en AS cost_center, a.active,
            YEAR(CURDATE()) AS year,
            (SELECT p.name FROM accounts_people ap
                JOIN users u ON u.id = ap.user_id
                LEFT JOIN people p ON p.user_id = u.id
            WHERE ap.account_id = a.id AND ap.account_role_id = ${ROLE_RESPONSIBLE} LIMIT 1) AS responsible,
            (SELECT COUNT(*) FROM accounts_people ap
            WHERE ap.account_id = a.id AND ap.account_role_id <> ${ROLE_RESPONSIBLE}) AS delegates,
            EXISTS (SELECT 1 FROM orders o WHERE o.account_id = a.id) AS has_orders,
            f.initial_amount, f.amount_requests_tax,
            (f.current_amount_tax - f.amount_requests_tax) AS available_amount
        FROM accounts a
        LEFT JOIN cost_centers_orders cc ON cc.id = a.cost_center_id
        LEFT JOIN account_finances f ON f.account_id = a.id AND f.year = YEAR(CURDATE())
    ${where}`

const mapAccount = (r) => ({
    ...r,
    active: !!r.active,
    has_orders: !!r.has_orders,
    delegates: Number(r.delegates),
    initial_amount: num(r.initial_amount),
    amount_requests_tax: num(r.amount_requests_tax),
    available_amount: num(r.available_amount),
})

const accountRow = async (id) => mapAccount((await pool.query(accountsSql('WHERE a.id = ?'), [id]))[0][0])

export async function getManagedAccounts(req, res) {
    const [rows] = await pool.query(`${accountsSql()} ORDER BY a.active DESC, a.name_en`)
    res.json(rows.map(mapAccount))
}

// body: { name_en, name_pt, cost_center_id, active, responsible_user_id, budget? }
export async function createAccount(req, res) {
  const { name_en, name_pt, cost_center_id, new_cost_center, active = true, responsible_user_id, budget } = req.body
  const id = await inTransaction(async (conn) => {
    let ccId = cost_center_id
    if (new_cost_center) {
        const [cc] = await conn.query(
            'INSERT INTO cost_centers_orders (name_en, name_pt, active) VALUES (?, ?, 1)',
            [new_cost_center.name_en, new_cost_center.name_pt]
        )
        ccId = cc.insertId
    }
    const [acc] = await conn.query(
        'INSERT INTO accounts (name_en, name_pt, cost_center_id, active) VALUES (?, ?, ?, ?)',
        [name_en, name_pt, ccId, active ? 1 : 0]
    )
    await conn.query(
        'INSERT INTO accounts_people (user_id, account_id, account_role_id) VALUES (?, ?, ?)',
        [responsible_user_id, acc.insertId, ROLE_RESPONSIBLE]
    )
    if (budget != null) {
        await conn.query(
                `INSERT INTO account_finances
                (account_id, year, initial_amount, current_amount, current_amount_tax, amount_requests, amount_requests_tax)
                VALUES (?, YEAR(CURDATE()), ?, ?, ?, 0, 0)`,
                [acc.insertId, budget, budget, budget]
        )
        await recordFinances(conn, acc.insertId, new Date().getFullYear());
    }
    return acc.insertId
  })
  res.status(201).json(await accountRow(id))
}

export async function updateAccount(req, res) {
    const { name_en, name_pt, cost_center_id, active } = req.body
    await pool.query(
        'UPDATE accounts SET name_en = ?, name_pt = ?, cost_center_id = ?, active = ? WHERE id = ?',
        [name_en, name_pt, cost_center_id, active ? 1 : 0, req.params.id]
    )
    res.json(await accountRow(req.params.id))
}

// only accounts without orders can be deleted; the others should be deactivated
export async function deleteAccount(req, res) {
    const { id } = req.params
    try {
        await inTransaction(async (conn) => {
        const [orders] = await conn.query('SELECT 1 FROM orders WHERE account_id = ? LIMIT 1', [id])
        if (orders.length) {
            throw new HttpError(409, 'This account has orders and cannot be deleted. Deactivate it instead.')
        }
        await conn.query('DELETE FROM accounts_people WHERE account_id = ?', [id])
        await conn.query('DELETE FROM account_finances WHERE account_id = ?', [id])
        await conn.query('DELETE FROM accounts WHERE id = ?', [id])
        })
        res.status(204).end()
    } catch (err) {
        if (err.code === 'ER_ROW_IS_REFERENCED_2') {
        return res.status(409).json({
            message: 'This account is still referenced by other records and cannot be deleted. Deactivate it instead.',
        })
        }
        return fail(res, err)
    }
}

// people
async function peopleOf(accountId) {
    const [rows] = await pool.query(
        `SELECT ap.id, ap.user_id, p.name, ap.account_role_id
        FROM accounts_people ap
        JOIN users u ON u.id = ap.user_id
        LEFT JOIN people p ON p.user_id = u.id
        WHERE ap.account_id = ?
        ORDER BY (ap.account_role_id = ${ROLE_RESPONSIBLE}) DESC, p.name`,
        [accountId]
    )
    return rows
}

export async function getAccountPeople(req, res) {
    res.json(await peopleOf(req.params.id))
}

// body: { people: [{ id?, user_id, account_role_id }] }  (rows without id are new, missing ids are removed)
export async function updateAccountPeople(req, res) {
    const { id } = req.params
    const { people } = req.body

    await inTransaction(async (conn) => {
        const [existing] = await conn.query('SELECT id FROM accounts_people WHERE account_id = ? FOR UPDATE', [id])
        const keep = new Set(people.filter((p) => p.id).map((p) => p.id))
        const gone = existing.map((e) => e.id).filter((x) => !keep.has(x))
        if (gone.length) {
        await conn.query('DELETE FROM accounts_people WHERE account_id = ? AND id IN (?)', [id, gone])
        }
        for (const p of people) {
        if (p.id) {
            await conn.query(
            'UPDATE accounts_people SET user_id = ?, account_role_id = ? WHERE id = ? AND account_id = ?',
            [p.user_id, p.account_role_id, p.id, id]
            )
        } else {
            await conn.query(
            'INSERT INTO accounts_people (user_id, account_id, account_role_id) VALUES (?, ?, ?)',
            [p.user_id, id, p.account_role_id]
            )
        }
        }
    })
    res.json(await peopleOf(id))
}

export async function searchUsers(req, res) {
    const like = `%${(req.query.q ?? '').trim()}%`
    const [rows] = await pool.query(
        `SELECT u.id, p.name FROM users u
        JOIN people p ON p.user_id = u.id
        WHERE p.name LIKE ? ORDER BY p.name LIMIT 20`,
        [like]
    )
    res.json(rows)
}

// budgets
async function budgetsOf(accountId) {
    const [rows] = await pool.query(
        `SELECT year, initial_amount, amount_requests_tax,
                (initial_amount - current_amount_tax) AS spent_tax,
                (current_amount_tax - amount_requests_tax) AS available_amount
        FROM account_finances WHERE account_id = ? ORDER BY year DESC`,
        [accountId]
    )
    return rows.map((r) => ({
        year: r.year,
        initial_amount: num(r.initial_amount),
        amount_requests_tax: num(r.amount_requests_tax),
        spent_tax: num(r.spent_tax),
        available_amount: num(r.available_amount),
    }))
}

export async function getAccountBudgets(req, res) {
    res.json(await budgetsOf(req.params.id))
}

// body: { amount }. New year -> a fresh row; existing year -> the allocation changes and the
// available amounts move by the same difference (spent and pending are kept).
export async function setAccountBudget(req, res) {
    const { id, year } = req.params
    const { amount } = req.body

    await inTransaction(async (conn) => {
        const [[row]] = await conn.query(
        'SELECT id, initial_amount FROM account_finances WHERE account_id = ? AND year = ? FOR UPDATE',
        [id, year]
        )
        if (!row) {
            await conn.query(
                `INSERT INTO account_finances
                (account_id, year, initial_amount, current_amount, current_amount_tax, amount_requests, amount_requests_tax)
                VALUES (?, ?, ?, ?, ?, 0, 0)`,
                [id, year, amount, amount, amount]
            )
            await recordFinances(conn, id, year);
        } else {
            const diff = round2(Number(amount) - Number(row.initial_amount))
            await conn.query(
                `UPDATE account_finances
                    SET initial_amount = ?, current_amount = current_amount + ?, current_amount_tax = current_amount_tax + ?
                WHERE id = ?`,
                [amount, diff, diff, row.id]
            )
            await recordFinances(conn, id, year);
        }
    })
    res.json(await budgetsOf(id))
}