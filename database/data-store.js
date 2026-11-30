/**
 * CAPA DE DATOS MySQL (reemplaza data/*.json)
 * ---------------------------------------------------------------
 * MySQL es la ÚNICA fuente de verdad. Los JSON de data/ ya no se leen.
 *
 * Diseño:
 *  - Hay una caché en memoria con el contenido de cada "archivo" lógico.
 *    Se carga desde la tabla bot_data_archivos al iniciar el bot.
 *  - Las funciones de LECTURA son síncronas (leen la caché) para no romper
 *    las ~55 llamadas existentes tipo `leerListaDatos("x.json").filter(...)`.
 *  - Las funciones de ESCRITURA actualizan la caché al instante y persisten
 *    en MySQL de forma asíncrona (con cola por archivo para evitar carreras).
 *
 * Si MySQL está vacío la primera vez, se hace un seed ÚNICO desde data/*.json
 * (para no perder nada al migrar). Después de eso, data/ se puede borrar.
 */
const fs = require("fs");
const path = require("path");
const { pool } = require("./mysql");

const DATA_DIR = path.join(__dirname, "..", "data");
const cache = new Map(); // "usuarios.json" -> valor parseado
const colas = new Map(); // nombre -> Promise (serializa escrituras)
let iniciado = false;

function parsear(valor) {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === "string") {
    try { return JSON.parse(valor); } catch { return valor; }
  }
  return valor;
}

function contar(valor) {
  if (Array.isArray(valor)) return valor.length;
  if (valor && typeof valor === "object") return Object.keys(valor).length;
  return 1;
}

/** Carga TODO desde MySQL a la caché. Llamar una vez al iniciar el bot. */
async function iniciar() {
  const [filas] = await pool.execute(
    "SELECT archivo, contenido FROM bot_data_archivos",
  );
  for (const fila of filas) {
    cache.set(String(fila.archivo), parsear(fila.contenido));
  }
  iniciado = true;
  console.log(
    `[DATA-STORE] Caché cargada desde MySQL: ${cache.size} archivo(s) -> ` +
      [...cache.keys()].join(", "),
  );
  return cache.size;
}

/** Si MySQL no tiene un archivo, lo siembra desde el JSON local (solo 1 vez). */
async function sembrarSiFalta(nombre) {
  if (cache.has(nombre)) return false;
  const ruta = path.join(DATA_DIR, nombre);
  if (!fs.existsSync(ruta)) return false;
  try {
    const valor = JSON.parse(fs.readFileSync(ruta, "utf8"));
    cache.set(nombre, valor);
    await persistir(nombre, valor);
    console.log(`[DATA-STORE] Seed inicial desde data/${nombre} -> MySQL.`);
    return true;
  } catch (error) {
    console.error(`[DATA-STORE] No se pudo sembrar ${nombre}:`, error.message);
    return false;
  }
}

async function persistir(nombre, datos) {
  await pool.execute(
    `INSERT INTO bot_data_archivos (archivo, contenido, registros)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE contenido = VALUES(contenido),
                            registros = VALUES(registros),
                            actualizado_en = CURRENT_TIMESTAMP`,
    [nombre, JSON.stringify(datos), contar(datos)],
  );
}

/** Lectura síncrona desde la caché (idéntica a leer el JSON). */
function get(nombre, fallback) {
  if (!cache.has(nombre)) return fallback;
  return cache.get(nombre);
}

/**
 * Escritura: actualiza la caché ya y encola la persistencia a MySQL.
 * Devuelve una Promise para quien quiera esperar; los callers actuales
 * pueden ignorarla (la caché ya quedó actualizada).
 */
function set(nombre, datos) {
  cache.set(nombre, datos);
  const anterior = colas.get(nombre) || Promise.resolve();
  const siguiente = anterior
    .catch(() => {})
    .then(() => persistir(nombre, datos))
    .catch((error) =>
      console.error(`[DATA-STORE] No se pudo persistir ${nombre}:`, error.message),
    );
  colas.set(nombre, siguiente);
  return siguiente;
}

/** Actualiza SOLO la caché (sin escribir en MySQL). Para watchers remotos. */
function setCache(nombre, datos) {
  cache.set(nombre, datos);
}

function tiene(nombre) {
  return cache.has(nombre);
}

function todos() {
  return [...cache.keys()];
}

async function esperarEscrituras() {
  await Promise.all([...colas.values()].map((p) => p.catch(() => {})));
}

/* ============================================================================
 * WATCHER DE CAMBIOS REMOTOS
 * ----------------------------------------------------------------------------
 * La web escribe en bot_data_archivos. Este watcher detecta esos cambios
 * (comparando `actualizado_en`) y recarga la caché para que los comandos
 * del bot vean lo mismo que la web, sin reiniciar.
 * ========================================================================== */
let watcherActivo = false;

async function revisarCambiosRemotos() {
  if (!iniciado) return;
  try {
    const [filas] = await pool.execute(
      "SELECT archivo, contenido FROM bot_data_archivos",
    );
    for (const fila of filas) {
      const nombre = String(fila.archivo);
      const remoto = parsear(fila.contenido);
      const local = cache.get(nombre);
      // Comparar el contenido directamente (más confiable que timestamps:
      // detecta cambios aunque la web escriba dos veces en el mismo segundo).
      if (JSON.stringify(remoto) !== JSON.stringify(local)) {
        cache.set(nombre, remoto);
        console.log(`[DATA-STORE] 🔄 Cambio remoto aplicado: ${nombre}`);
      }
    }
  } catch (error) {
    // Silencioso: se reintenta en el próximo ciclo
  }
}

function iniciarWatcher(intervaloMs = 3000) {
  if (watcherActivo) return;
  watcherActivo = true;
  // Primera pasada inmediata para sincronizar al arrancar
  revisarCambiosRemotos();
  setInterval(revisarCambiosRemotos, intervaloMs);
  console.log(`[DATA-STORE] 👁️ Watcher remoto iniciado (cada ${intervaloMs} ms).`);
}

/**
 * PARCHE TRANSPARENTE DE fs
 * -------------------------
 * Redirige TODAS las operaciones sobre data/*.json a la caché/MySQL.
 * Así, los ~35 comandos que hacen fs.readFileSync / writeFileSync sobre
 * data/ siguen funcionando sin Cambios, aunque la carpeta no exista.
 *
 * Solo intercepta rutas dentro de un directorio `data/` que terminen en
 * `.json` (o en un archivo temporal tipo `saldo.json.123.tmp`).
 * Cualquier otra ruta (assets/, logs, etc.) usa fs normal.
 */
function claveDeRuta(ruta) {
  const s = String(ruta).replace(/\\/g, "/");
  const m = s.match(/(?:^|\/)data\/([^/]+?\.json)(?:\.[^/]*)?$/);
  return m ? m[1] : null;
}

function esDirectorioData(ruta) {
  return /(?:^|\/)data\/?$/i.test(String(ruta).replace(/\\/g, "/"));
}

let parcheInstalado = false;
function instalarParcheFs() {
  if (parcheInstalado) return;
  parcheInstalado = true;

  const originales = {
    existsSync: fs.existsSync.bind(fs),
    readFileSync: fs.readFileSync.bind(fs),
    writeFileSync: fs.writeFileSync.bind(fs),
    readdirSync: fs.readdirSync.bind(fs),
    statSync: fs.statSync.bind(fs),
    renameSync: fs.renameSync.bind(fs),
    mkdirSync: fs.mkdirSync.bind(fs),
    unlinkSync: fs.unlinkSync.bind(fs),
  };

  fs.existsSync = (ruta, ...args) => {
    const clave = claveDeRuta(ruta);
    if (clave) return cache.has(clave) || originales.existsSync(ruta, ...args);
    if (esDirectorioData(ruta)) return true; // la carpeta lógica siempre existe
    return originales.existsSync(ruta, ...args);
  };

  fs.readFileSync = (ruta, ...args) => {
    const clave = claveDeRuta(ruta);
    if (clave && cache.has(clave)) {
      const texto = JSON.stringify(cache.get(clave), null, 2);
      const encoding = args[0];
      if (encoding === "utf8" || encoding === "utf-8") return texto;
      if (typeof encoding === "object" && encoding?.encoding === "utf8") return texto;
      return Buffer.from(texto, "utf8");
    }
    return originales.readFileSync(ruta, ...args);
  };

  fs.writeFileSync = (ruta, datos, ...args) => {
    const clave = claveDeRuta(ruta);
    if (clave) {
      let valor = datos;
      if (Buffer.isBuffer(valor)) valor = valor.toString("utf8");
      if (typeof valor === "string") {
        try { valor = JSON.parse(valor); } catch { /* texto plano: se guarda tal cual */ }
      }
      set(clave, valor); // caché al instante + persistencia MySQL en cola
      return undefined;
    }
    return originales.writeFileSync(ruta, datos, ...args);
  };

  fs.readdirSync = (ruta, ...args) => {
    if (esDirectorioData(ruta)) {
      const nombres = new Set([...cache.keys()]);
      try {
        for (const nombre of originales.readdirSync(ruta, ...args)) {
          if (String(nombre).endsWith(".json")) nombres.add(String(nombre));
        }
      } catch { /* la carpeta data/ puede no existir: es normal */ }
      return [...nombres];
    }
    return originales.readdirSync(ruta, ...args);
  };

  fs.statSync = (ruta, ...args) => {
    const clave = claveDeRuta(ruta);
    if (clave && cache.has(clave)) {
      const ahora = new Date();
      return {
        isFile: () => true,
        isDirectory: () => false,
        size: JSON.stringify(cache.get(clave)).length,
        mtimeMs: ahora.getTime(),
        mtime: ahora,
      };
    }
    if (esDirectorioData(ruta)) {
      const ahora = new Date();
      return { isFile: () => false, isDirectory: () => true, mtimeMs: ahora.getTime(), mtime: ahora };
    }
    return originales.statSync(ruta, ...args);
  };

  // Los comandos escriben en un .tmp y luego renombran: la caché ya se
  // actualizó en writeFileSync, así que el rename no hace nada.
  fs.renameSync = (origen, destino, ...args) => {
    if (claveDeRuta(origen) || claveDeRuta(destino)) return undefined;
    return originales.renameSync(origen, destino, ...args);
  };

  fs.mkdirSync = (ruta, ...args) => {
    if (esDirectorioData(ruta)) return undefined;
    return originales.mkdirSync(ruta, ...args);
  };

  fs.unlinkSync = (ruta, ...args) => {
    const clave = claveDeRuta(ruta);
    if (clave) { cache.delete(clave); return undefined; }
    return originales.unlinkSync(ruta, ...args);
  };

  console.log("[DATA-STORE] Parche fs instalado: data/*.json -> MySQL.");
}

module.exports = {
  iniciar,
  sembrarSiFalta,
  get,
  set,
  tiene,
  todos,
  esperarEscrituras,
  instalarParcheFs,
  setCache,
  iniciarWatcher,
  isIniciado: () => iniciado,
};
