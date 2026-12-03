// Pool MySQL compartido (TiDB Cloud) + helpers de tablas reales.
// Ya NO existe bot_data_archivos: cada comando lee/escribe su tabla real.
const mysql = require("mysql2/promise");
require("dotenv").config();
const pool = mysql.createPool({
  host: process.env.MYSQL_HOST || "gateway01.us-west-2.prod.aws.tidbcloud.com",
  port: Number(process.env.MYSQL_PORT || 4000),
  database: process.env.MYSQL_DATABASE || "medellin",
  user: process.env.MYSQL_USER || "3yX2waWfwbvFERY.root",
  password: process.env.MYSQL_PASSWORD || "",
  ssl: {
    minVersion: "TLSv1.2",
    rejectUnauthorized: String(process.env.MYSQL_SSL_REJECT || "true") !== "false",
    ...(process.env.MYSQL_SSL_CA ? { ca: process.env.MYSQL_SSL_CA } : {}),
  },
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

/* Compatibilidad: los comandos viejos pueden pedir estas funciones.
   Ahora NO usan bot_data_archivos, leen de las tablas reales. */
async function cargarCache() { return 0; }
function instalarParcheFs() {
  console.log("[MYSQL-HELPER] Parche fs desactivado: los comandos usan tablas MySQL reales.");
}
function claveDe() { return null; }

module.exports = {
  pool,
  probarConexionMySQL,
  sincronizarVehiculosConWeb,
  cargarCache,
  instalarParcheFs,
  claveDe,
};
