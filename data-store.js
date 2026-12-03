/**
 * DATA-STORE directo a tablas MySQL reales (SIN bot_data_archivos, SIN archivos).
 * Cada "archivo" lógico se mapea a su tabla real:
 *   saldo.json -> saldos, usuarios.json -> usuarios, tienda.json -> tienda, ...
 * Mantiene la MISMA interfaz (get/getAsync/set) para no tocar los comandos.
 */
let pool = null;

function setPool(p) { pool = p; }

function parsear(v, fallback) {
  if (v === null || v === undefined) return fallback;
  if (typeof v === "string") { try { return JSON.parse(v); } catch { return fallback; } }
  return v;
}

/* --- MAPEO archivo -> tabla real --- */
const TABLA = {
  "saldo.json": "saldos",
  "saldos.json": "saldos",
  "usuarios.json": "usuarios",
  "vehiculos.json": "vehiculos",
  "inventario.json": "inventario",
  "tienda.json": "tienda",
  "items.json": "tienda",
  "arrestos.json": "expediente_arrestos",
  "antecedentes.json": "expediente_antecedentes",
  "multas.json": "expediente_multas",
  "comportamiento.json": "comportamiento_notas",
  "trabajos.json": "bot_trabajos",
  "alertas.json": "bot_alertas",
  "encuestas.json": "bot_encuestas",
  "cooldowns_trabajo.json": "bot_cooldowns_trabajo",
  "modelos-vehiculos.json": "bot_modelos_vehiculos",
};

const cache = new Map();
let iniciado = false;

async function leerTabla(nombre, fallback) {
  const tabla = TABLA[nombre];
  if (!tabla || !pool) return fallback;
  try {
    const [filas] = await pool.execute(`SELECT * FROM ${tabla}`);
    if (nombre === "saldo.json" || nombre === "saldos.json") {
      return filas.map((f) => ({
        discordId: String(f.discord_id),
        billetera: Number(f.billetera || 0),
        banco: Number(f.banco || 0),
        numeroTarjeta: f.numero_tarjeta || null,
        actualizadoEn: f.actualizado_en || null,
      }));
    }
    if (nombre === "usuarios.json") {
      const obj = {};
      for (const f of filas) obj[String(f.discord_id)] = f;
      return obj;
    }
    if (nombre === "vehiculos.json") {
      return filas.map((f) => ({
        id: f.vehiculo_id || f.id,
        vehiculoId: f.vehiculo_id,
        discordId: String(f.discord_id),
        placa: f.placa,
        modelo: f.modelo,
        itemId: f.item_id,
        detalles: parsear(f.detalles, {}),
        registradoEn: f.registrado_en,
      }));
    }
    if (nombre === "tienda.json" || nombre === "items.json") {
      return filas.map((f) => ({ ...f, id: f.producto_id, producto_id: f.producto_id, payload: parsear(f.payload, null) }));
    }
    if (nombre === "inventario.json") {
      const obj = {};
      for (const f of filas) {
        const id = String(f.discord_id);
        (obj[id] = obj[id] || []).push({ ...f, itemId: f.item_id });
      }
      return obj;
    }
    if (nombre === "arrestos.json") return filas.map((f) => ({ ...f, id: f.registro_id, discordId: f.discord_id, delitos: parsear(f.payload, {})?.delitos || [] }));
    if (nombre === "antecedentes.json") return filas.map((f) => ({ ...f, id: f.registro_id, discordId: f.discord_id }));
    if (nombre === "multas.json") return filas.map((f) => ({ ...f, id: f.registro_id, discordId: f.discord_id }));
    if (nombre === "comportamiento.json") {
      const obj = {};
      for (const f of filas) {
        const id = String(f.discord_id);
        obj[id] = obj[id] || { notas: [], sanciones: [] };
        obj[id].notas.push({ contenido: f.contenido, autorId: f.autor_id, autorTag: f.autor_tag, fecha: f.fecha });
      }
      return obj;
    }
    if (nombre === "trabajos.json") return filas.map((f) => ({ ...f, id: f.rol_id }));
    if (nombre === "alertas.json") return filas.map((f) => ({ ...f, id: f.id }));
    if (nombre === "encuestas.json") {
      const obj = { version: 1, encuestas: filas.map((f) => ({ ...f, id: f.id, payload: parsear(f.payload, {}) })) };
      return obj;
    }
    if (nombre === "cooldowns_trabajo.json") return filas.map((f) => ({ ...f, id: f.id }));
    if (nombre === "modelos-vehiculos.json") return filas.map((f) => ({ ...f, payload: parsear(f.payload, {}) }));
    return filas;
  } catch (e) {
    console.error(`[DATA-STORE] Error leyendo ${nombre} (${tabla}):`, e.message);
    return fallback;
  }
}

async function escribirTabla(nombre, datos) {
  const tabla = TABLA[nombre];
  if (!tabla || !pool) return;
  try {
    if (nombre === "saldo.json" || nombre === "saldos.json") {
      for (const s of (datos || [])) {
        await pool.execute(
          `INSERT INTO saldos (discord_id, billetera, banco, numero_tarjeta, actualizado_en)
           VALUES (?, ?, ?, ?, NOW())
           ON DUPLICATE KEY UPDATE billetera=VALUES(billetera), banco=VALUES(banco), numero_tarjeta=VALUES(numero_tarjeta), actualizado_en=NOW()`,
          [String(s.discordId), Number(s.billetera || 0), Number(s.banco || 0), s.numeroTarjeta || null],
        );
      }
    } else {
      // Para el resto de tablas, la sincronización ya la hacen las funciones
      // sincronizar* del index.js. Aquí solo se actualiza la caché.
    }
  } catch (e) {
    console.error(`[DATA-STORE] Error guardando ${nombre} (${tabla}):`, e.message);
  }
}

async function getAsync(nombre, fallback) {
  if (cache.has(nombre)) return cache.get(nombre) ?? fallback;
  const valor = await leerTabla(nombre, fallback);
  cache.set(nombre, valor);
  return valor ?? fallback;
}

async function iniciar() {
  if (!pool) return 0;
  cache.clear();
  for (const nombre of Object.keys(TABLA)) {
    try { cache.set(nombre, await leerTabla(nombre, null)); } catch {}
  }
  iniciado = true;
  console.log(`[DATA-STORE] ${cache.size} fuentes cargadas desde tablas MySQL reales.`);
  return cache.size;
}

async function sembrarSiFalta() { return false; }

function get(nombre, fallback) {
  if (!cache.has(nombre)) return fallback;
  return cache.get(nombre) ?? fallback;
}

async function set(nombre, datos) {
  cache.set(nombre, datos);
  await escribirTabla(nombre, datos);
}

function setCache(nombre, datos) { cache.set(nombre, datos); }
function tiene(nombre) { return cache.has(nombre); }
function todos() { return [...cache.keys()]; }
function isIniciado() { return iniciado; }

/* Parche fs: redirige data/*.json a la caché (por si algún comando lo usa) */
function instalarParcheFs() {
  const fs = require("fs");
  const clave = (r) => {
    const s = String(r).replace(/\\/g, "/");
    const m = s.match(/(?:^|\/)data\/([^/]+?\.json)(?:\.[^/]*)?$/);
    return m ? m[1] : null;
  };
  const origExists = fs.existsSync.bind(fs);
  const origRead = fs.readFileSync.bind(fs);
  const origWrite = fs.writeFileSync.bind(fs);
  fs.existsSync = (r, ...a) => { const k = clave(r); return k ? cache.has(k) : origExists(r, ...a); };
  fs.readFileSync = (r, ...a) => {
    const k = clave(r);
    if (k && cache.has(k)) {
      const txt = JSON.stringify(cache.get(k));
      return String(a[0]) === "utf8" ? txt : Buffer.from(txt, "utf8");
    }
    return origRead(r, ...a);
  };
  fs.writeFileSync = (r, d, ...a) => {
    const k = clave(r);
    if (k) {
      let v = Buffer.isBuffer(d) ? d.toString("utf8") : d;
      try { v = JSON.parse(v); } catch {}
      set(k, v);
      return undefined;
    }
    return origWrite(r, d, ...a);
  };
  console.log("[DATA-STORE] Parche fs instalado (tablas reales).");
}

async function iniciarWatcher() {
  if (!pool) return;
  setInterval(async () => {
    for (const nombre of Object.keys(TABLA)) {
      try {
        const remoto = await leerTabla(nombre, null);
        if (JSON.stringify(remoto) !== JSON.stringify(cache.get(nombre))) cache.set(nombre, remoto);
      } catch {}
    }
  }, 3000);
  console.log("[DATA-STORE] Watcher remoto iniciado (tablas reales).");
}

async function esperarEscrituras() {}

module.exports = {
  setPool, iniciar, sembrarSiFalta, get, getAsync, set, setCache, tiene, todos,
  isIniciado, instalarParcheFs, iniciarWatcher, esperarEscrituras,
};
