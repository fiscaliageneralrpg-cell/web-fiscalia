const mysql = require("mysql2/promise");
require("dotenv").config();

const configuracion = {
  host: process.env.MYSQL_HOST || "2.56.246.128",
  port: Number(process.env.MYSQL_PORT || 3306),
  database: process.env.MYSQL_DATABASE || "s61796_medellin",
  user: process.env.MYSQL_USER || "u61796_rJwfDT6PRv",
  password: process.env.MYSQL_PASSWORD || "jkP5qyB7p3b12+O@mw4ZiDKE",
  waitForConnections: true,
  connectionLimit: Number(process.env.MYSQL_CONNECTION_LIMIT || 10),
  queueLimit: 0,
  charset: "utf8mb4",
  timezone: "-05:00",
};

const pool = mysql.createPool(configuracion);

async function probarConexion() {
  const conexion = await pool.getConnection();
  try {
    await conexion.ping();
    console.log("[MYSQL] Web conectada correctamente a MySQL.");
  } finally {
    conexion.release();
  }
}

async function buscarUsuarioPorDiscord(discordId) {
  const [filas] = await pool.execute(
    `SELECT id, discord_id, nuip, nombre, nombres, apellidos, sexo,
            fecha_nacimiento, fecha_nac, nacionalidad, lugar_nac,
            fecha_exp, lugar_exp, roblox_id, roblox_name,
            cedula_imagen_url, creado_en, actualizado_en
     FROM usuarios
     WHERE discord_id = ?
     LIMIT 1`,
    [discordId],
  );
  return filas[0] || null;
}

module.exports = { pool, probarConexion, buscarUsuarioPorDiscord };
