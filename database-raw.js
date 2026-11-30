/**
 * Acceso directo a MySQL para los paneles de Fundación y Staff.
 * Los JSON del bot ya están sincronizados en estas tablas, así que la web
 * no depende de NEQUI_API_URL para mostrar los datos.
 */
const { pool } = require("./db");

function obj(valor, fallback = {}) {
  if (valor === null || valor === undefined) return fallback;
  if (typeof valor === "string") {
    try { return JSON.parse(valor); } catch { return fallback; }
  }
  return valor;
}

// Tienda + inventario -> /api/fundacion/catalogo
async function catalogo() {
  const [tienda] = await pool.execute("SELECT payload FROM tienda ORDER BY producto_id");
  const [inventario] = await pool.execute("SELECT payload FROM inventario ORDER BY discord_id, item_id");
  return {
    tienda: tienda.map((f) => obj(f.payload)),
    inventario: inventario.map((f) => obj(f.payload)),
  };
}

// Comportamiento -> /api/fundacion/comportamiento/:discordId
async function comportamiento(discordId) {
  const [notas] = await pool.execute(
    "SELECT payload FROM comportamiento_notas WHERE discord_id = ? ORDER BY id DESC",
    [discordId],
  );
  const [sanciones] = await pool.execute(
    "SELECT payload FROM comportamiento_sanciones WHERE discord_id = ? ORDER BY id DESC",
    [discordId],
  );
  return {
    notas: notas.map((f) => obj(f.payload)),
    sanciones: sanciones.map((f) => obj(f.payload)),
  };
}

// Trabajos -> /api/fundacion/trabajos
async function trabajos() {
  const [filas] = await pool.execute("SELECT payload FROM bot_trabajos ORDER BY rol_id");
  return filas.map((f) => obj(f.payload));
}

// Encuestas -> /api/fundacion/encuestas
async function encuestas() {
  const [filas] = await pool.execute("SELECT payload FROM bot_encuestas ORDER BY actualizado_en DESC");
  return filas.map((f) => obj(f.payload));
}

async function encuesta(id) {
  const [filas] = await pool.execute("SELECT payload FROM bot_encuestas WHERE id = ? LIMIT 1", [id]);
  return filas.length ? obj(filas[0].payload) : null;
}

// Alertas -> /api/alertas/:id
async function alertas(usuarioId) {
  const [filas] = await pool.execute(
    "SELECT payload FROM bot_alertas WHERE usuario_id = ? ORDER BY id DESC",
    [String(usuarioId)],
  );
  return filas.map((f) => obj(f.payload));
}

// Usuarios (ciudadanos registrados) -> /api/policial/usuarios y fundacion
async function usuarios() {
  const [filas] = await pool.execute(
    "SELECT discord_id, nombre, nombres, apellidos, nuip, roblox_name FROM usuarios ORDER BY nombre",
  );
  return filas.map((f) => ({
    id: String(f.discord_id),
    discordId: String(f.discord_id),
    nombre: f.nombre || `${f.nombres || ""} ${f.apellidos || ""}`.trim() || "Sin nombre",
    username: f.roblox_name || "",
    nuip: f.nuip,
  }));
}

module.exports = {
  catalogo,
  comportamiento,
  trabajos,
  encuestas,
  encuesta,
  alertas,
  usuarios,
};
