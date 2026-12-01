// Pool MySQL compartido (reemplaza a database/mysql.js)
const mysql = require("mysql2/promise");
const pool = mysql.createPool({
  host: process.env.MYSQL_HOST || "2.56.246.128",
  port: Number(process.env.MYSQL_PORT || 3306),
  database: process.env.MYSQL_DATABASE || "s61796_medellin",
  user: process.env.MYSQL_USER || "u61796_rJwfDT6PRv",
  password: process.env.MYSQL_PASSWORD || "jkP5qyB7p3b12+O@mw4ZiDKE",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: "utf8mb4",
});
async function probarConexionMySQL() {
  const c = await pool.getConnection();
  try { await c.ping(); } finally { c.release(); }
}
async function sincronizarVehiculosConWeb(discordId, vehiculos = []) {
  await pool.execute(`CREATE TABLE IF NOT EXISTS vehiculos (
    id BIGINT AUTO_INCREMENT PRIMARY KEY, vehiculo_id VARCHAR(100) NOT NULL,
    discord_id VARCHAR(32) NOT NULL, placa VARCHAR(20) NOT NULL,
    modelo VARCHAR(255) NOT NULL, item_id VARCHAR(100) NOT NULL,
    detalles JSON NULL, registrado_en DATETIME NULL,
    UNIQUE KEY vehiculo_unico (vehiculo_id), KEY vehiculos_usuario (discord_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.execute("DELETE FROM vehiculos WHERE discord_id = ?", [String(discordId)]);
  for (const v of vehiculos) {
    await pool.execute("INSERT INTO vehiculos (vehiculo_id,discord_id,placa,modelo,item_id,detalles,registrado_en) VALUES (?,?,?,?,?,?,?)",
      [String(v.id||v.vehiculoId||Date.now()), String(discordId), String(v.placa||""), String(v.modelo||""), String(v.itemId||""), JSON.stringify(v.detalles||{}), v.registradoEn?new Date(v.registradoEn):null]);
  }
}
module.exports = { pool, probarConexionMySQL, sincronizarVehiculosConWeb };
