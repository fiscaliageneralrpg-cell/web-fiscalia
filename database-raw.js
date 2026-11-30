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

// --- ESCRITURA ---

async function addMoney(discordId, tipoDinero, monto) {
  const columna = tipoDinero === "banco" ? "banco" : "billetera";
  await pool.execute(
    `INSERT INTO saldos (discord_id, billetera, banco, actualizado_en)
     VALUES (?, ?, ?, NOW())
     ON DUPLICATE KEY UPDATE ${columna} = ${columna} + VALUES(${columna}), actualizado_en = NOW()`,
    [String(discordId), columna === "billetera" ? monto : 0, columna === "banco" ? monto : 0],
  );
  return { correcto: true, mensaje: "Dinero agregado en MySQL." };
}

async function removeMoney(discordId, tipoDinero, monto) {
  const columna = tipoDinero === "banco" ? "banco" : "billetera";
  const [filas] = await pool.execute(`SELECT ${columna} AS valor FROM saldos WHERE discord_id = ?`, [String(discordId)]);
  const actual = Number(filas[0]?.valor || 0);
  if (actual < monto) throw Object.assign(new Error("No hay suficiente dinero."), { statusCode: 400 });
  await pool.execute(
    `UPDATE saldos SET ${columna} = ${columna} - ?, actualizado_en = NOW() WHERE discord_id = ?`,
    [monto, String(discordId)],
  );
  return { correcto: true, mensaje: "Dinero retirado en MySQL." };
}

async function addNota(discordId, contenido, autorId, autorTag) {
  const fecha = new Date();
  const payload = { contenido, autorId, autorTag, fecha: fecha.toISOString() };
  await pool.execute(
    "INSERT INTO comportamiento_notas (discord_id, contenido, autor_id, autor_tag, fecha, payload) VALUES (?, ?, ?, ?, ?, ?)",
    [String(discordId), contenido, String(autorId || ""), String(autorTag || ""), fecha, JSON.stringify(payload)],
  );
  return { correcto: true };
}

async function addSancion(discordId, motivo, autorId, autorTag) {
  const fecha = new Date();
  const payload = { motivo, autorId, autorTag, fecha: fecha.toISOString() };
  await pool.execute(
    "INSERT INTO comportamiento_sanciones (discord_id, motivo, autor_id, autor_tag, fecha, payload) VALUES (?, ?, ?, ?, ?, ?)",
    [String(discordId), motivo, String(autorId || ""), String(autorTag || ""), fecha, JSON.stringify(payload)],
  );
  return { correcto: true };
}

async function addItem(datos) {
  const id = `${Date.now()}-${datos.adminId || "admin"}`;
  const payload = { ...datos, id, creadoEn: new Date().toISOString() };
  await pool.execute(
    "INSERT INTO tienda (producto_id, nombre, descripcion, precio, emoji, tipo, payload) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [id, datos.nombre || "Objeto", datos.descripcion || null, Number(datos.precio) || 0, datos.emoji || "🎁", datos.tipo || "otro", JSON.stringify(payload)],
  );
  return { correcto: true, id };
}

async function addTrabajo(datos) {
  const payload = { ...datos, ultimaEjecucion: Date.now() };
  await pool.execute(
    "INSERT INTO bot_trabajos (rol_id, rol_nombre, pago, tiempo, unidad, ultima_ejecucion, payload) VALUES (?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE rol_nombre=VALUES(rol_nombre), pago=VALUES(pago), tiempo=VALUES(tiempo), unidad=VALUES(unidad), payload=VALUES(payload)",
    [String(datos.rolId), datos.rolNombre || "Trabajo", Number(datos.pago) || 0, Number(datos.tiempo) || 0, datos.unidad || "horas", payload.ultimaEjecucion, JSON.stringify(payload)],
  );
  return { correcto: true };
}

async function deleteItem(id) {
  await pool.execute("DELETE FROM tienda WHERE producto_id = ?", [id]);
  return { correcto: true };
}

async function deleteNota(discordId, indice) {
  const [filas] = await pool.execute("SELECT id FROM comportamiento_notas WHERE discord_id = ? ORDER BY id DESC", [String(discordId)]);
  if (!filas[Number(indice)]) return { correcto: false };
  await pool.execute("DELETE FROM comportamiento_notas WHERE id = ?", [filas[Number(indice)].id]);
  return { correcto: true };
}

async function deleteSancion(discordId, indice) {
  const [filas] = await pool.execute("SELECT id FROM comportamiento_sanciones WHERE discord_id = ? ORDER BY id DESC", [String(discordId)]);
  if (!filas[Number(indice)]) return { correcto: false };
  await pool.execute("DELETE FROM comportamiento_sanciones WHERE id = ?", [filas[Number(indice)].id]);
  return { correcto: true };
}

async function deleteTrabajo(id) {
  await pool.execute("DELETE FROM bot_trabajos WHERE rol_id = ?", [String(id)]);
  return { correcto: true };
}

module.exports = {
  catalogo,
  comportamiento,
  trabajos,
  encuestas,
  encuesta,
  alertas,
  usuarios,
  addMoney,
  removeMoney,
  addNota,
  addSancion,
  addItem,
  addTrabajo,
  deleteItem,
  deleteNota,
  deleteSancion,
  deleteTrabajo,
};
