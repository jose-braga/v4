// middleware/requireAuth.js
import jwt from 'jsonwebtoken'
import { pool } from '../db.js'

const JWT_SECRET = process.env.JWT_SECRET

export async function requireAuth(req, res, next) {
    const token = req.cookies.token

    if (!token) {
        return res.status(401).json({ message: 'Not authenticated.' })
    }

    let decoded
    try {
        decoded = jwt.verify(token, JWT_SECRET)
    } catch (err) {
        // Covers both expired tokens (TokenExpiredError) and tampered/invalid
        // ones (JsonWebTokenError) — both should look identical to the client.
        return res.status(401).json({ message: 'Session expired or invalid.' })
    }

    try {
        // Credentials changed by a manager after this token was issued? Then it is no longer valid.
        const [rows] = await pool.query(
            'SELECT UNIX_TIMESTAMP(sessions_valid_after) AS valid_after FROM users WHERE id = ?',
            [decoded.sub]
        )
        if (rows.length === 0) {
            return res.status(401).json({ message: 'User no longer exists.' })
        }
        if (rows[0].valid_after && decoded.iat < rows[0].valid_after) {
            return res.status(401).json({ message: 'Your session has ended. Please log in again.' })
        }
    } catch (err) {
        console.error('requireAuth error:', err)
        return res.status(500).json({ message: 'Something went wrong. Please try again.' })
    }

    req.user = {
        id: decoded.sub,
        username: decoded.username,
        personId: decoded.person_id,
        tokenExp: decoded.exp,
    }
    next()
}