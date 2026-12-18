import { pool } from '../../../db.js'
import { recordFinances } from './finance-history.js'
import { notifyOrderApproved, notifyOrderFinished, notifyOrderRejected } from './notifications.js'
import {STOCK_AVAILABLE, STOCK_ORDERED_TO_SUPPLIER} from './regular-user.js'

const num = (v) => (v == null ? null : Number(v)); // mysql2 returns DECIMAL as strings

class HttpError extends Error {
    constructor(status, message) { super(message); this.status = status; }
}
const round2 = (x) => Math.round(x * 100) / 100;
const ST_PENDING = 1,
      ST_APPROVED = 2,
      ST_FINISHED = 3,
      ST_NOT_APPROVED = 4,
      ST_PARTIAL = 5;

export async function queryOrderLines(orderId) {
    const [rows] = await pool.query(
        `SELECT io.id, io.item_id, COALESCE(NULLIF(i.name_en, ''), i.name_pt) AS name, i.reference,
                io.quantity, io.cost, io.cost_tax,
                CAST(COALESCE(io.delivered, 0) AS UNSIGNED) AS delivered,
                io.delivered_quantity,
                CAST(COALESCE(io.changed_by_manager, 0) AS UNSIGNED) AS changed_by_manager,
                io.change_reason
        FROM items_orders io
        JOIN items i ON i.id = io.item_id
        WHERE io.order_id = ?
        ORDER BY name`,
        [orderId]
    );
    return rows.map((r) => ({
        ...r,
        cost: num(r.cost),
        cost_tax: num(r.cost_tax),
        delivered: !!r.delivered,
        changed_by_manager: !!r.changed_by_manager,
    }));
}


const managedOrdersSql = (where = '') => `
    SELECT o.id, DATE_FORMAT(o.datetime, '%Y-%m-%d %H:%i') AS datetime,
            o.account_id, a.name_en AS account, p.name AS ordered_by,
            o.total_cost, o.total_cost_tax,
            st.order_status_id AS status_id, os.name_en AS status,
            (SELECT COALESCE(SUM(io.delivered_quantity), 0)
                FROM items_orders io WHERE io.order_id = o.id) AS delivered_units
        FROM orders o
        JOIN accounts a ON a.id = o.account_id
        LEFT JOIN people p ON p.user_id = o.user_ordered_id
        LEFT JOIN order_status_track st ON st.id = (
            SELECT t.id FROM order_status_track t
                WHERE t.order_id = o.id ORDER BY t.datetime DESC, t.id DESC LIMIT 1)
        LEFT JOIN order_statuses os ON os.id = st.order_status_id
    ${where}`;

const mapManaged = (r) => ({
    ...r,
    total_cost: num(r.total_cost),
    total_cost_tax: num(r.total_cost_tax),
    delivered_units: Number(r.delivered_units),
});

async function managedOrder(orderId) {
    const [rows] = await pool.query(managedOrdersSql('WHERE o.id = ?'), [orderId]);
    return mapManaged(rows[0]);
}

// ?statuses=1,2,5  (empty = all)
export async function getManagedOrders(req, res) {
    const statuses = String(req.query.statuses ?? '').split(',').map(Number).filter(Boolean);
    const [rows] = await pool.query(
        `${managedOrdersSql(statuses.length ? 'WHERE st.order_status_id IN (?)' : '')}
        ORDER BY o.datetime DESC LIMIT 500`,
        statuses.length ? [statuses] : []
    );
    res.json(rows.map(mapManaged));
}

export async function getManagedOrderLines(req, res) {
    res.json(await queryOrderLines(req.params.orderId));
}

// ---- helpers for the order actions
const portion = (total, q, of) => (of === 0 ? 0 : round2((Number(total) * q) / of));

async function currentStatus(conn, orderId) {
    const [[r]] = await conn.query(
        `SELECT order_status_id AS id FROM order_status_track
        WHERE order_id = ? ORDER BY datetime DESC, id DESC LIMIT 1`,
        [orderId]
    );
    return r?.id ?? null;
}

const setStatus = (conn, orderId, statusId) =>
    conn.query('INSERT INTO order_status_track (order_id, order_status_id, datetime) VALUES (?, ?, NOW())', [orderId, statusId]);

// takes `qty` out of a stock column (only ever called with two fixed column names)
async function drain(conn, itemId, column, qty) {
    const [rows] = await conn.query(
        `SELECT id, ${column} AS v FROM stock
        WHERE item_id = ? AND deleted = 0 AND status_id = ? AND ${column} > 0
        ORDER BY id FOR UPDATE`,
        [itemId, STOCK_AVAILABLE]
    );
    let left = qty;
    for (const r of rows) {
        if (left <= 0) break;
        const take = Math.min(left, r.v);
        await conn.query(`UPDATE stock SET ${column} = ${column} - ? WHERE id = ?`, [take, r.id]);
        left -= take;
    }
}

// every amount is a decrease of that column, on the finance row of the order's year
async function decreaseFinances(conn, order, { pending, pendingTax, current = 0, currentTax = 0 }) {
    const [r] = await conn.query(
        `UPDATE account_finances
            SET amount_requests = amount_requests - ?, amount_requests_tax = amount_requests_tax - ?,
                current_amount = current_amount - ?, current_amount_tax = current_amount_tax - ?
        WHERE account_id = ? AND year = ?`,
        [pending, pendingTax, current, currentTax, order.account_id, order.year]
    );
    await recordFinances(conn, order.account_id, order.year);
    if (!r.affectedRows) throw new HttpError(409, `No budget row for account ${order.account_id} in ${order.year}`);
}

const orderLinesFor = async (conn, orderId) =>
    (await conn.query(
        `SELECT id, item_id, quantity, delivered_quantity, cost, cost_tax
        FROM items_orders WHERE order_id = ? FOR UPDATE`,
        [orderId]
    ))[0];

// gives back what was never delivered: stock reservation + pending amounts
async function releaseRemainder(conn, order, lines) {
    let cost = 0;
    let costTax = 0;
    for (const l of lines) {
        const remaining = l.quantity - l.delivered_quantity;
        if (remaining <= 0) continue;
        await drain(conn, l.item_id, 'quantity_in_requests', remaining);
        cost += Number(l.cost) - portion(l.cost, l.delivered_quantity, l.quantity);
        costTax += Number(l.cost_tax) - portion(l.cost_tax, l.delivered_quantity, l.quantity);
    }
    await decreaseFinances(conn, order, { pending: round2(cost), pendingTax: round2(costTax) });
    await recordFinances(conn, order.account_id, order.year);
}

// runs one action on one order in a transaction, with the order row locked
async function runOrderAction(req, res, action) {
    const { orderId } = req.params;
    const conn = await pool.getConnection();
    let result; // <-- add this
    try {
        await conn.beginTransaction();
        const [[order]] = await conn.query(
        'SELECT id, account_id, YEAR(datetime) AS year FROM orders WHERE id = ? FOR UPDATE',
        [orderId]
        );
        if (!order) throw new HttpError(404, 'Order not found');
        order.status_id = await currentStatus(conn, orderId);
        result = await action(conn, order);
        await conn.commit();
    } catch (err) {
        await conn.rollback();
        if (err instanceof HttpError) return res.status(err.status).json({ message: err.message });
        throw err;
    } finally {
        conn.release();
    }
    res.json(await managedOrder(orderId));
    return result;
}

// The balance is never checked here: an approved order may leave the account negative.
export const approveOrder = (req, res) =>
    runOrderAction(req, res, async (conn, o) => {
        if (o.status_id !== ST_PENDING) throw new HttpError(409, 'Only orders pending validation can be approved');
        await setStatus(conn, o.id, ST_APPROVED);
        notifyOrderApproved(o.id); // async, no await
    });


export const rejectOrder = async (req, res) => {
    const orderId = await runOrderAction(req, res, async (conn, o) => {
        if (o.status_id !== ST_PENDING && o.status_id !== ST_APPROVED) {
        throw new HttpError(409, 'This order can no longer be rejected');
        }
        const lines = await orderLinesFor(conn, o.id);
        if (lines.some((l) => l.delivered_quantity > 0)) {
        throw new HttpError(409, 'An order with delivered items cannot be rejected');
        }
        await releaseRemainder(conn, o, lines);
        await setStatus(conn, o.id, ST_NOT_APPROVED);
        return o.id;
    });
    if (orderId) notifyOrderRejected(orderId); // async, no await
}

// body: { deliveries: [{ line_id, quantity }] }  (quantities delivered now)
export const deliverOrder = async (req, res) => {
    const orderId = await runOrderAction(req, res, async (conn, o) => {
        if (o.status_id !== ST_APPROVED && o.status_id !== ST_PARTIAL) {
        throw new HttpError(409, 'Only approved or partially delivered orders can be delivered');
        }
        const lines = await orderLinesFor(conn, o.id);
        const byId = new Map(lines.map((l) => [l.id, l]));

        let spent = 0;
        let spentTax = 0;
        let any = false;

        for (const { line_id, quantity } of req.body.deliveries ?? []) {
        const l = byId.get(line_id);
        if (!l) throw new HttpError(409, `Line ${line_id} does not belong to this order`);
        const left = l.quantity - l.delivered_quantity;
        if (!(quantity >= 1 && quantity <= left)) {
            throw new HttpError(409, `Cannot deliver ${quantity} of line ${line_id} (${left} left)`);
        }

        const total = l.delivered_quantity + quantity;
        spent += portion(l.cost, total, l.quantity) - portion(l.cost, l.delivered_quantity, l.quantity);
        spentTax += portion(l.cost_tax, total, l.quantity) - portion(l.cost_tax, l.delivered_quantity, l.quantity);

        await drain(conn, l.item_id, 'quantity_in_stock', quantity);
        await drain(conn, l.item_id, 'quantity_in_requests', quantity);
        await conn.query(
            'UPDATE items_orders SET delivered_quantity = ?, delivered = ? WHERE id = ?',
            [total, total >= l.quantity ? 1 : 0, l.id]
        );
        l.delivered_quantity = total;
        any = true;
        }
        if (!any) throw new HttpError(400, 'Nothing to deliver');

        // money leaves the account on delivery: from "pending" into "spent"
        spent = round2(spent);
        spentTax = round2(spentTax);
        await decreaseFinances(conn, o, { pending: spent, pendingTax: spentTax, current: spent, currentTax: spentTax });

        const next = lines.every((l) => l.delivered_quantity >= l.quantity) ? ST_FINISHED : ST_PARTIAL;
        if (next !== o.status_id) await setStatus(conn, o.id, next);
        return o.id;
    });
    if (orderId) notifyOrderFinished(orderId); // async, no await
}

// finishes a partially delivered order; what was not delivered is released
export const closeOrder = async (req, res) => {
    const orderId = await runOrderAction(req, res, async (conn, o) => {
        if (o.status_id !== ST_PARTIAL) throw new HttpError(409, 'Only partially delivered orders can be closed');
        await releaseRemainder(conn, o, await orderLinesFor(conn, o.id));
        await setStatus(conn, o.id, ST_FINISHED);
        return o.id;
    });
    if (orderId) notifyOrderFinished(orderId); // async, no await
}

export async function editOrderLine(req, res) {
    const { orderId, lineId } = req.params
    const { quantity, reason } = req.body
    const newQty = Number(quantity)

    const conn = await pool.getConnection()
    try {
        await conn.beginTransaction()

        const [[order]] = await conn.query(
        'SELECT id, account_id, YEAR(datetime) AS year FROM orders WHERE id = ? FOR UPDATE',
        [orderId]
        )
        if (!order) throw new HttpError(404, 'Order not found.')

        const [[last]] = await conn.query(
        'SELECT order_status_id FROM order_status_track WHERE order_id = ? ORDER BY id DESC LIMIT 1',
        [orderId]
        )
        if (![2, 5].includes(last?.order_status_id)) {
        throw new HttpError(409, 'Only approved or partially delivered orders can be edited.')
        }

        const [[line]] = await conn.query(
        `SELECT id, item_id, quantity, COALESCE(delivered_quantity, 0) AS delivered, cost, cost_tax
            FROM items_orders WHERE id = ? AND order_id = ? FOR UPDATE`,
        [lineId, orderId]
        )
        if (!line) throw new HttpError(404, 'Order line not found.')
        if (newQty >= line.quantity) throw new HttpError(409, 'The quantity can only be reduced.')
        if (newQty < line.delivered) {
        throw new HttpError(409, `${line.delivered} units were already delivered, so the quantity cannot go below that.`)
        }

        // proportional to the line's own price
        const newCost = round2((Number(line.cost) * newQty) / line.quantity)
        const newCostTax = round2((Number(line.cost_tax) * newQty) / line.quantity)
        const diffCost = round2(Number(line.cost) - newCost)
        const diffCostTax = round2(Number(line.cost_tax) - newCostTax)
        const diffQty = line.quantity - newQty

        await conn.query(
        `UPDATE items_orders
            SET quantity = ?, cost = ?, cost_tax = ?, changed_by_manager = 1, change_reason = ?
            WHERE id = ?`,
        [newQty, newCost, newCostTax, reason, line.id]
        )
        await conn.query(
        'UPDATE orders SET total_cost = total_cost - ?, total_cost_tax = total_cost_tax - ? WHERE id = ?',
        [diffCost, diffCostTax, orderId]
        )

        // release the reservation
        const [[stock]] = await conn.query('SELECT id FROM stock WHERE item_id = ? FOR UPDATE', [line.item_id])
        if (stock) {
        await conn.query('UPDATE stock SET quantity_in_requests = quantity_in_requests - ? WHERE id = ?', [diffQty, stock.id])
        await conn.query(
            `INSERT INTO stock_history
            (stock_id, item_id, quantity_in_stock, quantity_in_requests, status_id, operation, timestamp)
            SELECT id, item_id, quantity_in_stock, quantity_in_requests, status_id, 'U', NOW()
            FROM stock WHERE id = ?`,
            [stock.id]
        )
        }

        // release the pending amounts
        const [fin] = await conn.query(
        'SELECT id FROM account_finances WHERE account_id = ? AND year = ? FOR UPDATE',
        [order.account_id, order.year]
        )
        if (fin.length) {
        await conn.query(
            `UPDATE account_finances
                SET amount_requests = amount_requests - ?, amount_requests_tax = amount_requests_tax - ?
            WHERE id = ?`,
            [diffCost, diffCostTax, fin[0].id]
        )
        await recordFinances(conn, order.account_id, order.year)
        }

        // nothing left to deliver -> finished
        const [[left]] = await conn.query(
        'SELECT COUNT(*) AS n FROM items_orders WHERE order_id = ? AND quantity > COALESCE(delivered_quantity, 0)',
        [orderId]
        )
        if (left.n === 0) {
        await conn.query(
            'INSERT INTO order_status_track (order_id, order_status_id, datetime) VALUES (?, 3, NOW())',
            [orderId]
        )
        }

        await conn.commit()
        notifyOrderFinished(orderId) // sends only if the order is now finished
        res.json({ ok: true })
    } catch (err) {
        await conn.rollback()
        if (err instanceof HttpError) return res.status(err.status).json({ message: err.message })
        throw err
    } finally {
        conn.release()
    }
}