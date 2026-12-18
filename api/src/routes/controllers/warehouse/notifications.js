import { pool } from '../../../db.js'
import { sendNewOrderEmail, sendOrderApprovedEmail,
        sendOrderFinishedEmail, sendOrderRejectedEmail } from '../../../emailer.js'

const safe = (label, fn) =>
    fn().catch((err) => console.error(`Notification "${label}" failed:`, err))

async function orderInfo(orderId) {
    const [[o]] = await pool.query(
        `SELECT o.id, o.total_cost_tax, o.user_ordered_id, a.name_en AS account, p.name AS requester
           FROM orders o
           JOIN accounts a      ON a.id = o.account_id
           LEFT JOIN people p   ON p.user_id = o.user_ordered_id
          WHERE o.id = ?`,
        [orderId]
    )
    return o
}

async function emailsOfUser(userId) {
    const [rows] = await pool.query(
        `SELECT DISTINCT e.email FROM people p
           JOIN emails e ON e.person_id = p.id
          WHERE p.user_id = ? AND e.email IS NOT NULL AND e.email <> ''`,
        [userId]
    )
    return rows.map((r) => r.email)
}

async function managerEmails() {
    const [rows] = await pool.query(
        `SELECT DISTINCT e.email FROM account_managers am
           JOIN people p ON p.user_id = am.user_id
           JOIN emails e ON e.person_id = p.id
          WHERE am.receives_notifications = 1 AND e.email IS NOT NULL AND e.email <> ''`
    )
    return rows.map((r) => r.email)
}

export const notifyOrderPlaced = (orderId) =>
    safe('placed', async () => {
        const [order, to] = [await orderInfo(orderId), await managerEmails()]
        if (!to.length) return console.warn('No account manager receives notifications.')
        await sendNewOrderEmail(to, order)
    })

export const notifyOrderApproved = (orderId) =>
    safe('approved', async () => {
        const order = await orderInfo(orderId)
        const to = await emailsOfUser(order.user_ordered_id)
        if (to.length) await sendOrderApprovedEmail(to, order)
    })

// call it after any action that can finish an order: it checks the status itself
export const notifyOrderFinished = (orderId) =>
    safe('finished', async () => {
        //console.log(`Checking if order ${orderId} is finished...`)
        const [[last]] = await pool.query(
            'SELECT order_status_id FROM order_status_track WHERE order_id = ? ORDER BY id DESC LIMIT 1',
            [orderId]
        )
        if (last?.order_status_id !== 3) return
        const order = await orderInfo(orderId)
        const to = await emailsOfUser(order.user_ordered_id)
        if (to.length) await sendOrderFinishedEmail(to, order)
    })

export const notifyOrderRejected = (orderId) =>
    console.log(`Notifying order ${orderId} rejected...`) ||
    safe('rejected', async () => {
        //console.log(`Checking if order ${orderId} is rejected...`)
        const [[last]] = await pool.query(
            'SELECT order_status_id FROM order_status_track WHERE order_id = ? ORDER BY id DESC LIMIT 1',
            [orderId]
        )
        if (last?.order_status_id !== 4) return
        const order = await orderInfo(orderId)
        const to = await emailsOfUser(order.user_ordered_id)
        if (to.length) await sendOrderRejectedEmail(to, order)
    })