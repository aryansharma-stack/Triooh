require('dotenv/config');
const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'DGDrive_triooh',
  waitForConnections: true,
  connectionLimit: 10,
});

function prepare(sql) {
  return {
    async get(...params) {
      const [rows] = await pool.execute(sql, params);
      return rows[0] ?? undefined;
    },
    async all(...params) {
      const [rows] = await pool.execute(sql, params);
      return rows;
    },
    async run(...params) {
      const [result] = await pool.execute(sql, params);
      return { lastInsertRowid: result.insertId, changes: result.affectedRows };
    },
  };
}

async function exec(sql) {
  const statements = sql
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const statement of statements) {
    await pool.query(statement);
  }
}

// Export with both direct and db property for compatibility
const db = { prepare, exec, pool };
module.exports = db;
module.exports.db = db;
