import { pool } from '../../../db.js'

// one query per section; every query takes the person id as its only parameter
const COUNT_QUERIES = {
  publications: 'SELECT COUNT(*) AS n FROM people_publications WHERE person_id = ?',
  // projects:       '...',   add one line per section when its table exists
};

export async function getProductivityCounts(req, res) {
  const { personId } = req.params;
  const entries = await Promise.all(
    Object.entries(COUNT_QUERIES).map(async ([key, sql]) => {
      const [[row]] = await pool.query(sql, [personId]);
      return [key, Number(row.n)];
    })
  );
  res.json(Object.fromEntries(entries));
}