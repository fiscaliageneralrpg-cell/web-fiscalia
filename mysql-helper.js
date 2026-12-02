// Pool MySQL compartido (reemplaza a database/mysql.js) + parche fs -> MySQL
const mysql = require("mysql2/promise");
require("dotenv").config();
const pool = mysql.createPool({
  host: process.env.MYSQL_HOST || "gateway01.us-west-2.prod.aws.tidbcloud.com",
  port: Number(process.env.MYSQL_PORT || 4000),
  database: process.env.MYSQL_DATABASE || "medellin",
  user: process.env.MYSQL_USER || "3yX2waWfwbvFERY.root",
  password: process.env.MYSQL_PASSWORD || "",
  // TiDB Cloud public endpoint exige TLS.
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

/* ============================================================================
 * PARCHE fs -> MySQL  (data/*.json se leen/escriben de bot_data_archivos)
 * Se instala automáticamente al hacer require de este módulo.
 * ========================================================================== */
const fs = require("fs");
const cache = new Map();
let parcheInstalado = false;

function claveDe(ruta) {
  const s = String(ruta).replace(/\\/g, "/");
  const m = s.match(/(?:^|\/)data\/([^/]+?\.json)(?:\.[^/]*)?$/);
  return m ? m[1] : null;
}

async function cargarCache() {
  try {
    const [filas] = await pool.execute("SELECT archivo, contenido FROM bot_data_archivos");
    for (const f of filas) {
      let v = f.contenido;
      if (typeof v === "string") { try { v = JSON.parse(v); } catch {} }
      cache.set(String(f.archivo), v);
    }
    console.log(`[MYSQL-HELPER] ${cache.size} JSON cargados en caché.`);
  } catch {
    console.log("[MYSQL-HELPER] Tabla bot_data_archivos no disponible; se usan tablas reales.");
  }
}

function persistir(nombre, datos) {
  const n = Array.isArray(datos) ? datos.length : (datos && typeof datos === "object" ? Object.keys(datos).length : 1);
  pool.execute(
    `INSERT INTO bot_data_archivos (archivo, contenido, registros) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE contenido=VALUES(contenido), registros=VALUES(registros), actualizado_en=NOW()`,
    [nombre, JSON.stringify(datos), n],
  ).catch((e) => console.error(`[MYSQL-HELPER] Error guardando ${nombre}:`, e.message));
}

function instalarParcheFs() {
  if (parcheInstalado) return;
  parcheInstalado = true;
  const origExists = fs.existsSync.bind(fs);
  const origRead = fs.readFileSync.bind(fs);
  const origWrite = fs.writeFileSync.bind(fs);
  const origReaddir = fs.readdirSync.bind(fs);
  const origStat = fs.statSync.bind(fs);
  const origRename = fs.renameSync.bind(fs);
  const origMkdir = fs.mkdirSync.bind(fs);

  fs.existsSync = (r, ...a) => {
    const k = claveDe(r);
    if (k) return cache.has(k) || origExists(r, ...a);
    return origExists(r, ...a);
  };
  fs.readFileSync = (r, ...a) => {
    const k = claveDe(r);
    if (k && cache.has(k)) {
      const txt = JSON.stringify(cache.get(k), null, 2);
      return String(a[0]) === "utf8" ? txt : Buffer.from(txt, "utf8");
    }
    return origRead(r, ...a);
  };
  fs.writeFileSync = (r, d, ...a) => {
    const k = claveDe(r);
    if (k) {
      let v = Buffer.isBuffer(d) ? d.toString("utf8") : d;
      try { v = JSON.parse(v); } catch {}
      cache.set(k, v);
      persistir(k, v);
      return undefined;
    }
    return origWrite(r, d, ...a);
  };
  fs.readdirSync = (r, ...a) => {
    const s = String(r).replace(/\\/g, "/");
    if (/(?:^|\/)data\/?$/.test(s)) {
      const nombres = new Set([...cache.keys()]);
      try { for (const x of origReaddir(r, ...a)) if (String(x).endsWith(".json")) nombres.add(String(x)); } catch {}
      return [...nombres];
    }
    return origReaddir(r, ...a);
  };
  fs.statSync = (r, ...a) => {
    const k = claveDe(r);
    if (k && cache.has(k)) {
      const f = new Date();
      return { isFile: () => true, isDirectory: () => false, size: JSON.stringify(cache.get(k)).length, mtimeMs: f.getTime(), mtime: f };
    }
    return origStat(r, ...a);
  };
  fs.renameSync = (o, d, ...a) => { if (claveDe(o) || claveDe(d)) return undefined; return origRename(o, d, ...a); };
  fs.mkdirSync = (r, ...a) => { if (/(?:^|\/)data\/?$/.test(String(r).replace(/\\/g,"/"))) return undefined; return origMkdir(r, ...a); };
  console.log("[MYSQL-HELPER] Parche fs instalado: data/*.json -> MySQL.");
}

module.exports = { pool, probarConexionMySQL, sincronizarVehiculosConWeb, cargarCache, instalarParcheFs, cache };
