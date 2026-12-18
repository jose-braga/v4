import { pool } from '../../../db.js'
import { recordFinances } from './finance-history.js'
import { queryOrderLines } from './manager-orders.js'
import { notifyOrderPlaced } from './notifications.js'

// ids from stock_item_statuses
export const STOCK_AVAILABLE = 1;
export const STOCK_ORDERED_TO_SUPPLIER = 2;

const num = (v) => (v == null ? null : Number(v)); // mysql2 returns DECIMAL as strings

async function isAccountMember(userId, accountId) {
    const [r] = await pool.query(
        'SELECT 1 FROM accounts_people WHERE user_id = ? AND account_id = ? LIMIT 1',
        [userId, accountId]
    );
    return r.length > 0;
}

// accounts of the logged user, with this year's finances
export async function getMyAccounts(req, res) {
    const [rows] = await pool.query(
        `SELECT a.id, a.name_en AS name, ar.id AS role_id, ar.name_en AS role,
                f.year, f.initial_amount, f.current_amount, f.current_amount_tax,
                f.amount_requests, f.amount_requests_tax,
                (f.current_amount_tax - f.amount_requests_tax) AS available_amount
        FROM accounts_people ap
        JOIN accounts a ON a.id = ap.account_id AND a.active = 1
        JOIN account_roles ar ON ar.id = ap.account_role_id
        LEFT JOIN account_finances f ON f.account_id = a.id AND f.year = YEAR(CURDATE())
        WHERE ap.user_id = ?
        ORDER BY a.name_en`,
        [req.user.id]
    );
    res.json(rows.map((r) => ({
        ...r,
        initial_amount: num(r.initial_amount),
        current_amount: num(r.current_amount),
        current_amount_tax: num(r.current_amount_tax),
        amount_requests: num(r.amount_requests),
        amount_requests_tax: num(r.amount_requests_tax),
        available_amount: num(r.available_amount),
    })));
}

export async function getInventory(req, res) {
    const [rows] = await pool.query(
        `SELECT i.id, COALESCE(NULLIF(i.name_en, ''), i.name_pt) AS name,
                i.brand, i.reference, i.description,
                i.current_unit_price AS unit_price, i.tax,
                qt.name_singular_en AS unit_singular, qt.name_plural_en AS unit_plural,
                (SELECT GROUP_CONCAT(ic.category_id) FROM items_categories ic
                WHERE ic.item_id = i.id) AS category_ids,
                (SELECT COALESCE(SUM(s.quantity_in_stock - s.quantity_in_requests), 0)
                FROM stock s
                WHERE s.item_id = i.id AND s.deleted = 0 AND s.status_id = ?) AS available,
                (SELECT COALESCE(SUM(s.quantity_in_stock), 0)
                FROM stock s
                WHERE s.item_id = i.id AND s.deleted = 0 AND s.status_id = ?) AS incoming
        FROM items i
        LEFT JOIN quantity_types qt ON qt.id = i.quantity_type_id
        WHERE i.visible = 1
        ORDER BY name`,
        [STOCK_AVAILABLE, STOCK_ORDERED_TO_SUPPLIER]
    );
    res.json(rows.map((r) => ({
        ...r,
        unit_price: num(r.unit_price),
        tax: num(r.tax),
        available: Math.max(0, Number(r.available)),
        incoming: Number(r.incoming),
        category_ids: r.category_ids ? r.category_ids.split(',').map(Number) : [],
    })));
}

export async function getAccountOrders(req, res) {
    const { accountId } = req.params;
    if (!(await isAccountMember(req.user.id, accountId))) {
        return res.status(403).json({ message: 'You are not a member of this account' });
    }

    const [rows] = await pool.query(
        `SELECT o.id, DATE_FORMAT(o.datetime, '%Y-%m-%d %H:%i') AS datetime,
                o.total_cost, o.total_cost_tax,
                o.user_ordered_id = ? AS is_mine,
                p.name AS ordered_by,
                st.order_status_id AS status_id, os.name_en AS status
        FROM orders o
        LEFT JOIN users u ON u.id = o.user_ordered_id
        LEFT JOIN people p ON p.user_id = u.id
        LEFT JOIN order_status_track st ON st.id = (
                SELECT t.id FROM order_status_track t
                WHERE t.order_id = o.id ORDER BY t.datetime DESC, t.id DESC LIMIT 1)
        LEFT JOIN order_statuses os ON os.id = st.order_status_id
        WHERE o.account_id = ?
        ORDER BY o.datetime DESC
        LIMIT 500`,
        [req.user.id, accountId]
    );
    res.json(rows.map((r) => ({
        ...r,
        is_mine: !!r.is_mine,
        total_cost: num(r.total_cost),
        total_cost_tax: num(r.total_cost_tax),
    })));
}

export async function getOrderLines(req, res) {
    const { orderId } = req.params;
    const [[order]] = await pool.query('SELECT account_id FROM orders WHERE id = ?', [orderId]);
    if (!order || !(await isAccountMember(req.user.id, order.account_id))) {
        return res.status(403).json({ message: 'You cannot see this order' });
    }

    res.json(await queryOrderLines(orderId));
}

class HttpError extends Error {
    constructor(status, message) { super(message); this.status = status; }
}
const round2 = (x) => Math.round(x * 100) / 100;

// body: { items: [{ item_id, quantity }] }
export async function placeOrder(req, res) {
    const { accountId } = req.params;

    // merge repeated items
    const wanted = new Map();
    for (const { item_id, quantity } of req.body.items ?? []) {
        wanted.set(item_id, (wanted.get(item_id) ?? 0) + quantity);
    }
    if (!wanted.size) return res.status(400).json({ message: 'The order is empty' });

    if (!(await isAccountMember(req.user.id, accountId))) {
        return res.status(403).json({ message: 'You are not a member of this account' });
    }

    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();

        // this year's budget row, locked until commit (the balance may go negative)
        const [[fin]] = await conn.query(
        `SELECT f.id
            FROM account_finances f
            JOIN accounts a ON a.id = f.account_id AND a.active = 1
            WHERE f.account_id = ? AND f.year = YEAR(CURDATE())
            FOR UPDATE`,
        [accountId]
        );
        await recordFinances(conn, accountId, new Date().getFullYear());
        if (!fin) throw new HttpError(409, 'No budget is allocated to this account for the current year');

        let total = 0;
        let totalTax = 0;
        const lines = [];

        for (const [itemId, qty] of [...wanted].sort((a, b) => a[0] - b[0])) {
        const [[item]] = await conn.query(
            `SELECT id, COALESCE(NULLIF(name_en, ''), name_pt) AS name, current_unit_price, tax
            FROM items WHERE id = ? AND visible = 1`,
            [itemId]
        );
        if (!item) throw new HttpError(409, `Item ${itemId} is not available`);

        const [stockRows] = await conn.query(
            `SELECT id, quantity_in_stock - quantity_in_requests AS free
            FROM stock
            WHERE item_id = ? AND deleted = 0 AND status_id = ?
            ORDER BY id
                FOR UPDATE`,
            [itemId, STOCK_AVAILABLE]
        );
        const free = stockRows.reduce((s, r) => s + Math.max(0, r.free), 0);
        if (!(qty >= 1 && qty <= free)) {
            throw new HttpError(409, `Not enough stock of "${item.name}" (${free} available)`);
        }

        // reserve the quantity, row by row
        let left = qty;
        for (const row of stockRows) {
            const take = Math.min(left, Math.max(0, row.free));
            if (take > 0) {
            await conn.query(
                'UPDATE stock SET quantity_in_requests = quantity_in_requests + ? WHERE id = ?',
                [take, row.id]
            );
            left -= take;
            }
            if (left === 0) break;
        }

        const cost = round2(qty * Number(item.current_unit_price));
        const costTax = round2(cost * (1 + Number(item.tax ?? 0) / 100));
        total += cost;
        totalTax += costTax;
        lines.push({ itemId, qty, cost, costTax });
        }
        total = round2(total);
        totalTax = round2(totalTax);

        const [order] = await conn.query(
        `INSERT INTO orders (datetime, account_id, user_ordered_id, total_cost, total_cost_tax)
        VALUES (NOW(), ?, ?, ?, ?)`,
        [accountId, req.user.id, total, totalTax]
        );

        for (const l of lines) {
        await conn.query(
            `INSERT INTO items_orders
            (item_id, order_id, delivered, delivered_quantity, quantity, cost, cost_tax, changed_by_manager)
            VALUES (?, ?, 0, 0, ?, ?, ?, 0)`,
            [l.itemId, order.insertId, l.qty, l.cost, l.costTax]
        );
        }

        await conn.query(
        'INSERT INTO order_status_track (order_id, order_status_id, datetime) VALUES (?, 1, NOW())',
        [order.insertId]
        );

        // the amount stays "pending" until a manager processes the order
        await conn.query(
        `UPDATE account_finances
            SET amount_requests = amount_requests + ?, amount_requests_tax = amount_requests_tax + ?
            WHERE id = ?`,
        [total, totalTax, fin.id]
        );

        await conn.commit();
        notifyOrderPlaced(order.insertId); // async, no await
        res.status(201).json({ order_id: order.insertId, total_cost: total, total_cost_tax: totalTax });
    } catch (err) {
        await conn.rollback();
        if (err instanceof HttpError) return res.status(err.status).json({ message: err.message });
        throw err;
    } finally {
        conn.release();
    }
}