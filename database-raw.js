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

/* Sin bot_data_archivos: cada archivo lógico se mapea a su tabla real. */
const TABLAS = {
  "trabajos.json": "trabajos",
  "tienda.json": "tienda",
  "items.json": "tienda",
  "inventario.json": "inventario",
  "saldo.json": "saldos",
  "usuarios.json": "usuarios",
  "vehiculos.json": "vehiculos",
  "arrestos.json": "expediente_arrestos",
  "antecedentes.json": "expediente_antecedentes",
  "multas.json": "expediente_multas",
  "comportamiento.json": "comportamiento_notas",
  "alertas.json": "bot_alertas",
  "encuestas.json": "bot_encuestas",
  "cooldowns_trabajo.json": "bot_cooldowns_trabajo",
  "modelos-vehiculos.json": "bot_modelos_vehiculos",
};

async function leer(archivo, fallback) {
  const tabla = TABLAS[archivo];
  if (!tabla) return fallback;
  try {
    const [filas] = await pool.execute(`SELECT * FROM ${tabla}`);
    if (archivo === "trabajos.json") return filas.map(f => ({
      rolId: String(f.rol_id), rolNombre: f.rol_nombre,
      pago: Number(f.pago || 0), tiempo: Number(f.tiempo || 0),
      unidad: f.unidad || "horas", ultimaEjecucion: f.actualizado_en || null,
    }));
    if (archivo === "tienda.json" || archivo === "items.json") return filas.map(f => ({ id: f.producto_id, ...f }));
    if (archivo === "saldo.json") return filas.map(f => ({ discordId: String(f.discord_id), billetera: Number(f.billetera || 0), banco: Number(f.banco || 0) }));
    if (archivo === "comportamiento.json") {
      const obj = {};
      const [filas] = await pool.execute(`SELECT * FROM comportamiento_notas`);
      for (const f of filas) {
        const id = String(f.discord_id);
        (obj[id] = obj[id] || { notas: [], sanciones: [] }).notas.push({
          contenido: f.contenido, autorId: f.autor_id, autorTag: f.autor_tag,
          fecha: f.fecha, id: f.id,
        });
      }
      const [san] = await pool.execute(`SELECT * FROM comportamiento_sanciones`);
      for (const f of san) {
        const id = String(f.discord_id);
        (obj[id] = obj[id] || { notas: [], sanciones: [] }).sanciones.push({
          motivo: f.motivo, autorId: f.autor_id, autorTag: f.autor_tag,
          fecha: f.fecha, id: f.id,
        });
      }
      return obj;
    }
    return filas;
  } catch (e) { console.error("[RAW leer]", archivo, e.message); return fallback; }
}

async function escribir(archivo, datos) {
  const tabla = TABLAS[archivo];
  if (!tabla) return;
  try {
    if (archivo === "trabajos.json") {
      for (const t of (Array.isArray(datos) ? datos : [])) {
        await pool.execute(
          `INSERT INTO trabajos (rol_id, rol_nombre, pago, tiempo, unidad) VALUES (?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE rol_nombre=VALUES(rol_nombre), pago=VALUES(pago), tiempo=VALUES(tiempo), unidad=VALUES(unidad)`,
          [String(t.rolId), t.rolNombre || "Trabajo", Number(t.pago || 0), Number(t.tiempo || 0), t.unidad || "horas"],
        );
      }
    }
    // Las demás tablas se escriben desde sus endpoints específicos.
  } catch (e) { console.error("[RAW escribir]", archivo, e.message); }
}

// ============ LECTURAS ============

async function catalogo() {
  const [tienda, inventario, vehiculos, licencias] = await Promise.all([
    leer("tienda.json", []),
    leer("inventario.json", {}),
    pool.execute("SELECT modelo, categoria, precio, emoji, descripcion FROM catalogo_vehiculos ORDER BY precio ASC").then(r => r[0]).catch(() => []),
    pool.execute("SELECT id, nombre, categoria, precio, descripcion FROM licencias ORDER BY precio ASC").then(r => r[0]).catch(() => []),
  ]);
  return {
    tienda: Array.isArray(tienda) ? tienda : Object.values(tienda || {}),
    inventario: inventario,
    vehiculosCatalogo: vehiculos,
    licenciasCatalogo: licencias,
  };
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

/** Expediente completo desde los JSON del bot (fuente real). */
async function expediente(discordId) {
  // Fuente única: expediente_antecedentes. Cada fila tiene el payload completo
  // con delitos, tiempo, foto, etc. Así no se duplica el mismo arresto al
  // leer también expediente_arrestos.
  const [ant] = await pool.execute(
    "SELECT registro_id, discord_id, nuip, ciudadano, descripcion, fecha, estado, payload FROM expediente_antecedentes WHERE discord_id = ? ORDER BY fecha DESC",
    [String(discordId)],
  );
  const registros = ant.map((f) => {
    let p = {};
    try { p = typeof f.payload === "string" ? JSON.parse(f.payload) : (f.payload || {}); } catch { p = {}; }
    return {
      ...p,
      id: p.id || f.registro_id,
      registroId: f.registro_id,
      discordId: String(f.discord_id),
      nuip: f.nuip,
      ciudadano: f.ciudadano,
      descripcion: f.descripcion,
      fecha: f.fecha,
      estado: f.estado,
      delitos: p.delitos || (f.descripcion ? f.descripcion.split(", ").map(d => ({ delito: d })) : []),
      fotoUrl: p.fotoUrl || null,
    };
  });
  const [lic] = await pool.execute("SELECT id, nombre, categoria FROM licencias ORDER BY precio ASC").catch(() => [[]]);
  return {
    licencias: lic[0] || [],
    arrestos: registros,
    antecedentes: registros,
    multas: [],
    conteos: { arrestos: registros.length, antecedentes: registros.length, multas: 0, ordenes: 0 },
  };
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

// --- ARRESTOS (panel policial) ---
async function registrarArresto({ discordId, delitos, imagenBase64, oficialId, oficial }) {
  const [filas] = await pool.execute("SELECT nombres, apellidos, nombre, nuip FROM usuarios WHERE discord_id = ? LIMIT 1", [String(discordId)]);
  const u = filas[0] || {};
  const nombreCiudadano = [u.nombres, u.apellidos].filter(Boolean).join(" ").trim() || u.nombre || "Ciudadano";
  const fecha = new Date().toISOString();
  const id = `WEB-AR-${Date.now()}`;
  const registro = {
    id, discordId: String(discordId), nuip: u.nuip || null,
    ciudadano: nombreCiudadano,
    delitos: (Array.isArray(delitos) ? delitos : []).map(d => ({ delito: String(d) })),
    oficialId: String(oficialId || ""), oficial: oficial || `Oficial ${oficialId || ""}`,
    fecha, fotoUrl: null, imagenBase64: String(imagenBase64 || ""),
    origen: "panel_policial_web",
  };
  const descripcion = registro.delitos.map(d => d.delito).join(", ");
  const registroId = id + "-" + fecha;
  // UNA sola fila por arresto en cada tabla (sin duplicados).
  for (const tabla of ["expediente_arrestos", "expediente_antecedentes"]) {
    await pool.execute(
      `INSERT INTO ${tabla} (registro_id,discord_id,nuip,ciudadano,descripcion,fecha,estado,payload)
       VALUES (?,?,?,?,?,?,'activo',?)`,
      [registroId, String(discordId), registro.nuip, nombreCiudadano, descripcion, new Date(fecha), JSON.stringify(registro)],
    );
  }
  return { correcto: true, registro };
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

/** Operación Nequi directa en MySQL (depositar/retirar/transferir). */
async function operacionNequi(discordId, tipo, monto, destinoId) {
  const montoNumero = Number(monto);
  if (!Number.isFinite(montoNumero) || montoNumero <= 0) {
    throw Object.assign(new Error("Monto inválido."), { statusCode: 400 });
  }
  const saldos = await leer("saldo.json", []);
  const arr = Array.isArray(saldos) ? saldos : Object.values(saldos || {});
  const obtener = (id) => arr.find((s) => String(s?.discordId) === String(id));
  const crear = (id) => {
    const fila = { discordId: String(id), billetera: 0, banco: 0, numeroTarjeta: null, actualizadoEn: new Date().toISOString() };
    arr.push(fila);
    return fila;
  };
  const yo = obtener(discordId) || crear(discordId);

  if (tipo === "depositar") {
    yo.billetera = Number(yo.billetera || 0) + montoNumero;
  } else if (tipo === "retirar") {
    if (Number(yo.billetera || 0) < montoNumero) throw Object.assign(new Error("Saldo insuficiente."), { statusCode: 400 });
    yo.billetera = Number(yo.billetera || 0) - montoNumero;
  } else if (tipo === "transferir") {
    if (!destinoId) throw Object.assign(new Error("Falta el destinatario."), { statusCode: 400 });
    if (Number(yo.banco || 0) < montoNumero) throw Object.assign(new Error("Saldo insuficiente en Nequi."), { statusCode: 400 });
    yo.banco = Number(yo.banco || 0) - montoNumero;
    const otro = obtener(destinoId) || crear(destinoId);
    otro.banco = Number(otro.banco || 0) + montoNumero;
    otro.actualizadoEn = new Date().toISOString();
  } else {
    throw Object.assign(new Error("Tipo de operación no válido."), { statusCode: 400 });
  }
  yo.actualizadoEn = new Date().toISOString();
  await escribir("saldo.json", arr);

  // Espejo en tabla saldos
  for (const fila of arr) {
    await pool.execute(
      `INSERT INTO saldos (discord_id, billetera, banco, actualizado_en) VALUES (?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE billetera=VALUES(billetera), banco=VALUES(banco), actualizado_en=NOW()`,
      [String(fila.discordId), Number(fila.billetera || 0), Number(fila.banco || 0)],
    );
  }
  return { correcto: true, origen: "mysql", saldo: { billetera: yo.billetera, banco: yo.banco } };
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
  await pool.execute("DELETE FROM trabajos WHERE rol_id = ?", [String(id)]);
  return { correcto: true };
}

module.exports = {
  leer, escribir,
  catalogo, comportamiento, trabajos, encuestas, encuesta, alertas, usuarios, saldo,
  vehiculos, inventarioUsuario, registrarVehiculo, eliminarVehiculo,
  registrarArresto,
  expediente,
  operacionNequi,
  addMoney, removeMoney, addNota, addSancion, addItem, addTrabajo,
  deleteItem, deleteNota, deleteSancion, deleteTrabajo,
};
