import { pool } from '../../../db.js'
import { issueSession } from '../../../utils/session.js'
import bcrypt from 'bcryptjs'

const userOfPerson = async (personId) => {
  const [rows] = await pool.query(
    'SELECT u.id, u.username FROM people p JOIN users u ON u.id = p.user_id WHERE p.id = ?',
    [personId]
  )
  return rows[0]
}

export async function getPersonUser(req, res) {
    try {
        const user = await userOfPerson(req.params.personId)
        if (!user) return res.status(404).json({ message: 'This person has no user account.' })
        res.json({ username: user.username })
    } catch (err) {
        console.error('getPersonUser error:', err)
        res.status(500).json({ message: 'Something went wrong. Please try again.' })
    }
}

// body: { username, password? }  (no password = keep the current one)
export async function updatePersonUser(req, res) {
    const { username, password } = req.body
    try {
        const user = await userOfPerson(req.params.personId)
        if (!user) return res.status(404).json({ message: 'User not found.' })

        const [taken] = await pool.query('SELECT id FROM users WHERE username = ? AND id <> ? LIMIT 1', [username, user.id])
        if (taken.length) return res.status(409).json({ message: 'This username is already taken.' })

        const changed = !!password || username !== user.username
        const sets = ['username = ?']
        const vals = [username]
        if (password) {
            sets.push('password = ?', 'password_recovery = NULL', 'recovery_expires = NULL')
            vals.push(await bcrypt.hash(password, 10))
        }
        // FROM_UNIXTIME(UNIX_TIMESTAMP()) truncates to whole seconds, so a session re-issued right
        // below is never older than this value (NOW() could round up to the next second)
        if (changed) sets.push('sessions_valid_after = FROM_UNIXTIME(UNIX_TIMESTAMP())')

        await pool.query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...vals, user.id])

        // the manager changed their own credentials: keep them logged in
        if (changed && req.user.id === user.id) {
            issueSession(res, { id: user.id, username, person_id: req.user.personId })
        }

        res.json({ username })
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'This username is already taken.' })
        console.error('updatePersonUser error:', err)
        res.status(500).json({ message: 'Something went wrong. Please try again.' })
    }
}