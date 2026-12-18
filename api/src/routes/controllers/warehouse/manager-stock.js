import { pool } from '../../../db.js'

const num = (v) => (v == null ? null : Number(v))
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status }
}
const fail = (res, err) => {
  if (err instanceof HttpError) return res.status(err.status).json({ message: err.message })
  throw err
}

// One row per item (one stock row per item). Includes removed items; the UI filters them.
const stockSql = (where = '') => `
  SELECT i.id AS item_id, s.id AS stock_id,
         i.name_en, i.name_pt, i.brand, i.reference, i.description,
         lc.id AS category_id, lc.name_en AS category,
         i.quantity_type_id, qt.name_singular_en AS quantity_type,
         i.current_unit_price, i.tax,
         COALESCE(s.quantity_in_stock, 0)    AS quantity_in_stock,
         COALESCE(s.quantity_in_requests, 0) AS quantity_in_requests,
         s.status_id, st.name_en AS status,
         CAST(COALESCE(i.visible, 0) AS UNSIGNED) AS visible,
         CAST(COALESCE(s.deleted, 0) AS UNSIGNED) AS deleted
    FROM items i
    LEFT JOIN stock s                ON s.item_id = i.id
    LEFT JOIN stock_item_statuses st ON st.id = s.status_id
    LEFT JOIN quantity_types qt      ON qt.id = i.quantity_type_id
    LEFT JOIN items_categories ic    ON ic.item_id = i.id
    LEFT JOIN list_categories lc     ON lc.id = ic.category_id
   ${where}`

const mapStock = (r) => ({
    ...r,
    current_unit_price: num(r.current_unit_price),
    tax: num(r.tax),
    quantity_in_stock: Number(r.quantity_in_stock),
    quantity_in_requests: Number(r.quantity_in_requests),
    free: Number(r.quantity_in_stock) - Number(r.quantity_in_requests),
    visible: !!Number(r.visible),
    deleted: !!Number(r.deleted),
})

export async function getManagedStock(req, res) {
    const [rows] = await pool.query(`${stockSql()} ORDER BY i.name_en`)
    res.json(rows.map(mapStock))
}

const stockRow = async (itemId) => mapStock((await pool.query(stockSql('WHERE i.id = ?'), [itemId]))[0][0])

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

// body: { name_en, name_pt, brand, reference, description, quantity_type_id, category_id,
//         current_unit_price, tax, visible }
export async function updateStockItem(req, res) {
  const { itemId } = req.params
  const b = req.body

  await inTransaction(async (conn) => {
    // lock the stock row so a concurrent order or delivery sees a consistent state
    const [[stock]] = await conn.query(
      `SELECT id, quantity_in_stock, quantity_in_requests, status_id
         FROM stock WHERE item_id = ? FOR UPDATE`,
      [itemId]
    )

    await conn.query(
      `UPDATE items
          SET name_en = ?, name_pt = ?, brand = ?, reference = ?, description = ?,
              quantity_type_id = ?, current_unit_price = ?, tax = ?, visible = ?
        WHERE id = ?`,
      [b.name_en, b.name_pt, b.brand, b.reference, b.description,
       b.quantity_type_id, b.current_unit_price, b.tax, b.visible ? 1 : 0, itemId]
    )

    // one category per item
    await conn.query('DELETE FROM items_categories WHERE item_id = ?', [itemId])
    if (b.category_id != null) {
      await conn.query('INSERT INTO items_categories (item_id, category_id) VALUES (?, ?)', [itemId, b.category_id])
    }

    if (stock) {
      await conn.query(
        `INSERT INTO stock_history
           (stock_id, item_id, quantity_in_stock, quantity_in_requests, status_id, operation, timestamp)
         VALUES (?, ?, ?, ?, ?, 'U', NOW())`,
        [stock.id, itemId, stock.quantity_in_stock, stock.quantity_in_requests, stock.status_id]
      )
    }
  })

  res.json(await stockRow(itemId))
}

async function lockStock(conn, itemId) {
  const [[s]] = await conn.query(
    `SELECT id, quantity_in_stock, quantity_in_requests, status_id, deleted
       FROM stock WHERE item_id = ? FOR UPDATE`,
    [itemId]
  )
  if (!s) throw new HttpError(404, 'This item has no stock record.')
  return s
}

// snapshot of the stock row AFTER the change
const logHistory = (conn, stockId, operation) =>
  conn.query(
    `INSERT INTO stock_history
       (stock_id, item_id, quantity_in_stock, quantity_in_requests, status_id, operation, timestamp)
     SELECT id, item_id, quantity_in_stock, quantity_in_requests, status_id, ?, NOW()
       FROM stock WHERE id = ?`,
    [operation, stockId]
  )

// body: { mode?: 'add' | 'remove' | 'set', quantity?, status_id? }
export async function adjustStock(req, res) {
  const { itemId } = req.params
  const { mode, quantity, status_id } = req.body
  try {
    await inTransaction(async (conn) => {
      const s = await lockStock(conn, itemId)
      if (s.deleted) throw new HttpError(409, 'This item has been removed. Restore it first.')

      let q = s.quantity_in_stock
      if (mode === 'add') q += quantity
      else if (mode === 'remove') q -= quantity
      else if (mode === 'set') q = quantity

      if (q < s.quantity_in_requests) {
        throw new HttpError(
          409,
          `The stock cannot go below ${s.quantity_in_requests}, the quantity reserved by pending orders.`
        )
      }
      await conn.query('UPDATE stock SET quantity_in_stock = ?, status_id = ? WHERE id = ?', [
        q, status_id ?? s.status_id, s.id,
      ])
      await logHistory(conn, s.id, 'U')
    })
    res.json(await stockRow(itemId))
  } catch (err) {
    return fail(res, err)
  }
}

// soft delete; not allowed while pending orders hold units of the item
export async function removeStockItem(req, res) {
  const { itemId } = req.params
  try {
    await inTransaction(async (conn) => {
      const s = await lockStock(conn, itemId)
      if (s.quantity_in_requests > 0) {
        throw new HttpError(
          409,
          `This item is in pending orders (${s.quantity_in_requests} reserved) and cannot be removed.`
        )
      }
      await conn.query('UPDATE stock SET deleted = 1 WHERE id = ?', [s.id])
      await logHistory(conn, s.id, 'D')
    })
    res.json(await stockRow(itemId))
  } catch (err) {
    return fail(res, err)
  }
}

export async function restoreStockItem(req, res) {
  const { itemId } = req.params
  try {
    await inTransaction(async (conn) => {
      const s = await lockStock(conn, itemId)
      await conn.query('UPDATE stock SET deleted = 0 WHERE id = ?', [s.id])
      await logHistory(conn, s.id, 'U')
    })
    res.json(await stockRow(itemId))
  } catch (err) {
    return fail(res, err)
  }
}

// body: the item fields of updateStockItem + { quantity_in_stock, status_id }
export async function createStockItem(req, res) {
  const b = req.body

  const itemId = await inTransaction(async (conn) => {
    const [item] = await conn.query(
      `INSERT INTO items
         (name_en, name_pt, brand, reference, description, quantity_type_id, current_unit_price, tax, visible)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [b.name_en, b.name_pt, b.brand, b.reference, b.description,
       b.quantity_type_id, b.current_unit_price, b.tax, b.visible ? 1 : 0]
    )
    if (b.category_id != null) {
      await conn.query('INSERT INTO items_categories (item_id, category_id) VALUES (?, ?)', [item.insertId, b.category_id])
    }
    const [stock] = await conn.query(
      `INSERT INTO stock (item_id, quantity_in_stock, quantity_in_requests, status_id, deleted)
       VALUES (?, ?, 0, ?, 0)`,
      [item.insertId, b.quantity_in_stock, b.status_id]
    )
    await logHistory(conn, stock.insertId, 'C')
    return item.insertId
  })

  res.status(201).json(await stockRow(itemId))
}