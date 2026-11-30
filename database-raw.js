/**
 * PUENTE WEB <-> BOT (MySQL)
 * ---------------------------------------------------------------
 * El bot migró TODO su data/*.json a la tabla `bot_data_archivos`.
 * Su fuente de verdad son los JSON guardados ahí (saldo.json,
 * comportamiento.json, tienda.json, trabajos.json, usuarios.json...).
 *
 * Este módulo lee y escribe ESOS MISMOS JSON para que lo que hagas
 * en la web se vea en Discord y viceversa. Las tablas específicas
 * (saldos, tienda, comportamiento_notas...) se mantienen sincronizadas
 * como espejo, pero la fuente es bot_data_archivos.
 */
const { pool } = require("./db");

function parse(valor, fallback) {
  if (valor === null || valor === undefined) return fallback;
  if (typeof valor === "string") {
    try { return JSON.parse(valor); } catch { return fallback; }
  }
  return valor;
}

async function leer(archivo, fallback) {
  const [filas] = await pool.execute(
    "SELECT contenido FROM bot_data_archivos WHERE archivo = ?",
    [archivo],
  );
  if (!filas.length) return fallback;
  return parse(filas[0].contenido, fallback);
}

async function escribir(archivo, datos) {
  await pool.execute(
    `INSERT INTO bot_data_archivos (archivo, contenido, registros)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE contenido = VALUES(contenido),
                            registros = VALUES(registros),
                            actualizado_en = CURRENT_TIMESTAMP`,
    [
      archivo,
      JSON.stringify(datos),
      Array.isArray(datos) ? datos.length : (datos && typeof datos === "object" ? Object.keys(datos).length : 1),
    ],
  );
}

// ============ LECTURAS ============

async function catalogo() {
  const tienda = await leer("tienda.json", []);
  const inventario = await leer("inventario.json", {});
  const tiendaArr = Array.isArray(tienda) ? tienda : Object.values(tienda || {});
  const invArr = Array.isArray(inventario) ? inventario : Object.values(inventario || {});
  return { tienda: tiendaArr, inventario: invArr };
}

async function comportamiento(discordId) {
  const datos = await leer("comportamiento.json", {});
  const registro = datos[String(discordId)] || {};
  const notas = Array.isArray(registro.notas) ? registro.notas : [];
  const sanciones = Array.isArray(registro.sanciones) ? registro.sanciones : [];
  return { notas, sanciones };
}

async function trabajos() {
  const datos = await leer("trabajos.json", []);
  return Array.isArray(datos) ? datos : Object.values(datos || {});
}

async function encuestas() {
  const datos = await leer("encuestas.json", { encuestas: [] });
  return Array.isArray(datos?.encuestas) ? datos.encuestas : [];
}

async function encuesta(id) {
  const todas = await encuestas();
  return todas.find((e) => String(e.id) === String(id)) || null;
}

async function alertas(usuarioId) {
  const datos = await leer("alertas.json", []);
  const arr = Array.isArray(datos) ? datos : Object.values(datos || {});
  return arr.filter((a) => String(a.usuarioId) === String(usuarioId));
}

async function usuarios() {
  const datos = await leer("usuarios.json", {});
  return Object.entries(datos || {}).map(([id, u]) => ({
    id: String(id),
    discordId: String(u?.discordId || id),
    nombre: String(u?.nombres || "") + " " + String(u?.apellidos || "").trim() || "Sin nombre",
    username: u?.robloxName || "",
    nuip: u?.nuip,
  }));
}

async function saldo(discordId) {
  const datos = await leer("saldo.json", []);
  const arr = Array.isArray(datos) ? datos : Object.values(datos || {});
  return arr.find((s) => String(s?.discordId) === String(discordId)) || null;
}

async function vehiculos(discordId) {
  const datos = await leer("vehiculos.json", []);
  const arr = Array.isArray(datos) ? datos : Object.values(datos || {});
  return discordId
    ? arr.filter((v) => String(v?.discordId) === String(discordId))
    : arr;
}

async function inventarioUsuario(discordId) {
  const datos = await leer("inventario.json", {});
  if (Array.isArray(datos)) {
    return datos.filter((x) => String(x?.discordId) === String(discordId));
  }
  const valor = datos[String(discordId)];
  return Array.isArray(valor) ? valor : [];
}

async function registrarVehiculo(discordId, itemId, placa, modelo) {
  const arr = await leer("vehiculos.json", []);
  const lista = Array.isArray(arr) ? arr : Object.values(arr || {});
  const vehiculo = {
    id: "VEH-" + Date.now(),
    discordId: String(discordId),
    placa: String(placa || "").toUpperCase(),
    modelo: String(modelo || "Vehículo"),
    itemId: String(itemId || ""),
    detalles: {},
    registradoEn: new Date().toISOString(),
  };
  lista.push(vehiculo);
  await escribir("vehiculos.json", lista);
  return vehiculo;
}

async function eliminarVehiculo(discordId, id) {
  const arr = await leer("vehiculos.json", []);
  const lista = Array.isArray(arr) ? arr : Object.values(arr || {});
  const nuevo = lista.filter((v) => !(String(v?.id) === String(id) && String(v?.discordId) === String(discordId)));
  await escribir("vehiculos.json", nuevo);
  return { correcto: true };
}

// ============ ESCRITURAS (escriben el JSON que lee el bot) ============

async function actualizarSaldo(discordId, tipoDinero, delta) {
  const datos = await leer("saldo.json", []);
  const arr = Array.isArray(datos) ? datos : Object.values(datos || {});
  let fila = arr.find((s) => String(s?.discordId) === String(discordId));
  if (!fila) {
    fila = { discordId: String(discordId), billetera: 0, banco: 0, actualizadoEn: new Date().toISOString() };
    arr.push(fila);
  }
  const columna = tipoDinero === "banco" ? "banco" : "billetera";
  const actual = Number(fila[columna] || 0);
  const nuevo = actual + delta;
  if (nuevo < 0) throw Object.assign(new Error("No hay suficiente dinero."), { statusCode: 400 });
  fila[columna] = nuevo;
  fila.actualizadoEn = new Date().toISOString();
  await escribir("saldo.json", arr);

  // Espejo en tabla saldos
  await pool.execute(
    `INSERT INTO saldos (discord_id, billetera, banco, actualizado_en)
     VALUES (?, ?, ?, NOW())
     ON DUPLICATE KEY UPDATE billetera=VALUES(billetera), banco=VALUES(banco), actualizado_en=NOW()`,
    [String(discordId), Number(fila.billetera || 0), Number(fila.banco || 0)],
  );
  return { correcto: true, billetera: fila.billetera, banco: fila.banco };
}

async function addMoney(discordId, tipoDinero, monto) {
  return actualizarSaldo(discordId, tipoDinero, Math.abs(Number(monto)));
}
async function removeMoney(discordId, tipoDinero, monto) {
  return actualizarSaldo(discordId, tipoDinero, -Math.abs(Number(monto)));
}

async function addNota(discordId, contenido, autorId, autorTag) {
  const datos = await leer("comportamiento.json", {});
  const id = String(discordId);
  if (!datos[id]) datos[id] = {};
  if (!Array.isArray(datos[id].notas)) datos[id].notas = [];
  datos[id].notas.push({
    contenido: String(contenido || ""),
    autorId: String(autorId || ""),
    autorTag: String(autorTag || ""),
    fecha: new Date().toISOString(),
  });
  await escribir("comportamiento.json", datos);
  await pool.execute(
    "INSERT INTO comportamiento_notas (discord_id, contenido, autor_id, autor_tag, fecha, payload) VALUES (?, ?, ?, ?, ?, ?)",
    [id, contenido, String(autorId || ""), String(autorTag || ""), new Date(), JSON.stringify(datos[id].notas.at(-1))],
  );
  return { correcto: true };
}

async function addSancion(discordId, motivo, autorId, autorTag) {
  const datos = await leer("comportamiento.json", {});
  const id = String(discordId);
  if (!datos[id]) datos[id] = {};
  if (!Array.isArray(datos[id].sanciones)) datos[id].sanciones = [];
  datos[id].sanciones.push({
    motivo: String(motivo || ""),
    autorId: String(autorId || ""),
    autorTag: String(autorTag || ""),
    fecha: new Date().toISOString(),
  });
  await escribir("comportamiento.json", datos);
  await pool.execute(
    "INSERT INTO comportamiento_sanciones (discord_id, motivo, autor_id, autor_tag, fecha, payload) VALUES (?, ?, ?, ?, ?, ?)",
    [id, motivo, String(autorId || ""), String(autorTag || ""), new Date(), JSON.stringify(datos[id].sanciones.at(-1))],
  );
  return { correcto: true };
}

async function addItem(datos) {
  const arr = await leer("tienda.json", []);
  const id = `${Date.now()}-${datos.adminId || "admin"}`;
  const item = {
    id,
    nombre: datos.nombre || "Objeto",
    precio: Number(datos.precio) || 0,
    emoji: datos.emoji || "🎁",
    descripcion: datos.descripcion || "",
    tipo: datos.tipo || "otro",
    creadoPor: String(datos.adminId || ""),
    creadoEn: new Date().toISOString(),
  };
  arr.push(item);
  await escribir("tienda.json", arr);
  await pool.execute(
    "INSERT INTO tienda (producto_id, nombre, descripcion, precio, emoji, tipo, payload) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [id, item.nombre, item.descripcion, item.precio, item.emoji, item.tipo, JSON.stringify(item)],
  );
  return { correcto: true, id };
}

async function addTrabajo(datos) {
  const arr = await leer("trabajos.json", []);
  const trabajo = {
    rolId: String(datos.rolId),
    rolNombre: datos.rolNombre || "Trabajo",
    pago: Number(datos.pago) || 0,
    tiempo: Number(datos.tiempo) || 0,
    unidad: datos.unidad || "horas",
    ultimaEjecucion: Date.now(),
  };
  const idx = arr.findIndex((t) => String(t?.rolId) === trabajo.rolId);
  if (idx >= 0) arr[idx] = trabajo; else arr.push(trabajo);
  await escribir("trabajos.json", arr);
  await pool.execute(
    "INSERT INTO bot_trabajos (rol_id, rol_nombre, pago, tiempo, unidad, ultima_ejecucion, payload) VALUES (?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE rol_nombre=VALUES(rol_nombre), pago=VALUES(pago), tiempo=VALUES(tiempo), unidad=VALUES(unidad), payload=VALUES(payload)",
    [trabajo.rolId, trabajo.rolNombre, trabajo.pago, trabajo.tiempo, trabajo.unidad, trabajo.ultimaEjecucion, JSON.stringify(trabajo)],
  );
  return { correcto: true };
}

async function deleteItem(id) {
  const arr = await leer("tienda.json", []);
  const nuevo = arr.filter((x) => String(x?.id) !== String(id));
  await escribir("tienda.json", nuevo);
  await pool.execute("DELETE FROM tienda WHERE producto_id = ?", [id]);
  return { correcto: true };
}

async function deleteNota(discordId, indice) {
  const datos = await leer("comportamiento.json", {});
  const id = String(discordId);
  const arr = datos[id]?.notas || [];
  if (!arr[Number(indice)]) return { correcto: false };
  arr.splice(Number(indice), 1);
  await escribir("comportamiento.json", datos);
  return { correcto: true };
}

async function deleteSancion(discordId, indice) {
  const datos = await leer("comportamiento.json", {});
  const id = String(discordId);
  const arr = datos[id]?.sanciones || [];
  if (!arr[Number(indice)]) return { correcto: false };
  arr.splice(Number(indice), 1);
  await escribir("comportamiento.json", datos);
  return { correcto: true };
}

async function deleteTrabajo(id) {
  const arr = await leer("trabajos.json", []);
  const nuevo = arr.filter((t) => String(t?.rolId) !== String(id));
  await escribir("trabajos.json", nuevo);
  await pool.execute("DELETE FROM bot_trabajos WHERE rol_id = ?", [String(id)]);
  return { correcto: true };
}

module.exports = {
  leer, escribir,
  catalogo, comportamiento, trabajos, encuestas, encuesta, alertas, usuarios, saldo,
  vehiculos, inventarioUsuario, registrarVehiculo, eliminarVehiculo,
  addMoney, removeMoney, addNota, addSancion, addItem, addTrabajo,
  deleteItem, deleteNota, deleteSancion, deleteTrabajo,
};
