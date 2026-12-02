/* Pool MySQL (mysql2) con TLS para TiDB Cloud. */
const mysql = require("mysql2/promise");
require("dotenv").config();

const configuracion = {
  host: process.env.MYSQL_HOST || "1wglyngtn9y100oz.gateway01.us-east-1.prod.aws.tidbcloud.com",
  port: Number(process.env.MYSQL_PORT || 4000),
  database: process.env.MYSQL_DATABASE || "medellin",
  user: process.env.MYSQL_USER || "1wglyngtn9y100oz.root",
  password: process.env.MYSQL_PASSWORD || "",
  // El endpoint publico de TiDB Cloud exige TLS.
  ssl: {
    minVersion: "TLSv1.2",
    rejectUnauthorized: String(process.env.MYSQL_SSL_REJECT || "true") !== "false",
    ...(process.env.MYSQL_SSL_CA ? { ca: process.env.MYSQL_SSL_CA } : {}),
  },
  waitForConnections: true,
  connectionLimit: Number(process.env.MYSQL_CONNECTION_LIMIT || 10),
  queueLimit: 0,
  charset: "utf8mb4",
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
