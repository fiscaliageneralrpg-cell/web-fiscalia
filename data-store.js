/**
 * DATA-STORE directo a MySQL (sin carpeta database/, sin archivos).
 * Reemplaza al antiguo database/data-store.js.
 * Toda lectura/escritura de "archivos" va a la tabla bot_data_archivos.
 * Expone la MISMA interfaz para no tocar las llamadas en index.js.
 */
let pool = null;

function setPool(p) { pool = p; }

function parsear(v, fallback) {
  if (v === null || v === undefined) return fallback;
  if (typeof v === "string") { try { return JSON.parse(v); } catch { return fallback; } }
  return v;
}

function contar(v) {
  if (Array.isArray(v)) return v.length;
  if (v && typeof v === "object") return Object.keys(v).length;
  return 1;
}

async function getAsync(nombre, fallback) {
  if (!pool) return fallback;
  try {
    const [filas] = await pool.execute("SELECT contenido FROM bot_data_archivos WHERE archivo = ?", [nombre]);
    return filas.length ? parsear(filas[0].contenido, fallback) : fallback;
  } catch {
    return fallback;
  }
}

// Caché síncrona (para las llamadas sync de index.js)
const cache = new Map();
let iniciado = false;

async function iniciar() {
  if (!pool) return 0;
  try {
    const [filas] = await pool.execute("SELECT archivo, contenido FROM bot_data_archivos");
    cache.clear();
    for (const f of filas) cache.set(String(f.archivo), parsear(f.contenido, null));
    iniciado = true;
    console.log(`[DATA-STORE] ${cache.size} archivo(s) cargados desde MySQL.`);
  } catch {
    iniciado = true;
    console.log("[DATA-STORE] Tabla bot_data_archivos no disponible; se usan tablas reales (usuarios, saldos, etc.).");
  }
  return cache.size;
}

async function sembrarSiFalta() { return false; }

function get(nombre, fallback) {
  if (!cache.has(nombre)) return fallback;
  return cache.get(nombre) ?? fallback;
}

async function set(nombre, datos) {
  cache.set(nombre, datos);
  if (!pool) return;
  try {
    await pool.execute(
      `INSERT INTO bot_data_archivos (archivo, contenido, registros) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE contenido=VALUES(contenido), registros=VALUES(registros), actualizado_en=NOW()`,
      [nombre, JSON.stringify(datos), contar(datos)],
    );
  } catch (e) {
    console.error(`[DATA-STORE] Error guardando ${nombre}:`, e.message);
  }
}

function setCache(nombre, datos) { cache.set(nombre, datos); }
function tiene(nombre) { return cache.has(nombre); }
function todos() { return [...cache.keys()]; }
function isIniciado() { return iniciado; }

// Parche fs: redirige data/*.json a la caché (por si algún comando lo usa)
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
  console.log("[DATA-STORE] Parche fs instalado (MySQL).");
}

async function iniciarWatcher() {
  if (!pool) return;
  setInterval(async () => {
    try {
      const [filas] = await pool.execute("SELECT archivo, contenido FROM bot_data_archivos");
      for (const f of filas) {
        const nombre = String(f.archivo);
        const remoto = parsear(f.contenido, null);
        if (JSON.stringify(remoto) !== JSON.stringify(cache.get(nombre))) {
          cache.set(nombre, remoto);
          // Sin log: los cambios son normales y repetidos, solo se aplican.
        }
      }
    } catch {}
  }, 3000);
  console.log("[DATA-STORE] Watcher remoto iniciado.");
}

async function esperarEscrituras() {}

module.exports = {
  setPool, iniciar, sembrarSiFalta, get, getAsync, set, setCache, tiene, todos,
  isIniciado, instalarParcheFs, iniciarWatcher, esperarEscrituras,
};
