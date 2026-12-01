/**
 * WhatsApp de Medellín RP (MySQL)
 * ---------------------------------------------------------------
 * whatsapp_cuentas: número + perfil de cada usuario (fuente de números registrados)
 * whatsapp_chats:   chats y mensajes de cada usuario
 *
 * REGLA: solo se puede crear un chat con un número que ya esté
 * registrado en whatsapp_cuentas.
 */
const { pool } = require("./db");

function parse(valor, fallback) {
  if (valor === null || valor === undefined) return fallback;
  if (typeof valor === "string") {
    try { return JSON.parse(valor); } catch { return fallback; }
  }
  return valor;
}

async function asegurarTablas() {
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS whatsapp_cuentas (
      numero VARCHAR(20) NOT NULL PRIMARY KEY,
      discord_id VARCHAR(32) NULL,
      nombre VARCHAR(80) NOT NULL DEFAULT '',
      foto TEXT NULL,
      creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS whatsapp_chats (
      discord_id VARCHAR(32) NOT NULL,
      chat_id VARCHAR(80) NOT NULL,
      numero VARCHAR(20) NOT NULL,
      nombre VARCHAR(80) NULL,
      foto TEXT NULL,
      datos JSON NOT NULL,
      creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (discord_id, chat_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
}

/** Normaliza a 10 dígitos colombianos (sin +57 ni espacios). */
function normalizarNumero(valor) {
  let n = String(valor || "").replace(/\D/g, "");
  if (n.startsWith("57") && n.length === 12) n = n.slice(2);
  return n;
}
function numeroValido(n) {
  return /^3\d{9}$/.test(String(n || ""));
}

/**
 * Limpia contactos cuyo número ya no existe en whatsapp_cuentas.
 * Se ejecuta al leer/guardar para que la lista siempre esté depurada.
 */
async function limpiarContactosHuérfanos() {
  await asegurarTablas();
  const [huérfanos] = await pool.execute(`
    SELECT ch.discord_id, ch.chat_id, ch.numero
    FROM whatsapp_chats ch
    LEFT JOIN whatsapp_cuentas c ON c.numero = ch.numero
    WHERE c.numero IS NULL
  `);
  for (const h of huérfanos) {
    await pool.execute(
      "DELETE FROM whatsapp_chats WHERE discord_id = ? AND chat_id = ?",
      [h.discord_id, h.chat_id],
    );
  }
  return huérfanos.length;
}

async function obtenerEstado(discordId) {
  await asegurarTablas();
  await limpiarContactosHuérfanos();
  const [cuenta] = await pool.execute(
    "SELECT numero, nombre, foto FROM whatsapp_cuentas WHERE discord_id = ? LIMIT 1",
    [String(discordId)],
  );
  const [chats] = await pool.execute(
    "SELECT datos FROM whatsapp_chats WHERE discord_id = ? ORDER BY creado_en",
    [String(discordId)],
  );
  return {
    cuenta: cuenta.length ? {
      numero: cuenta[0].numero,
      nombre: cuenta[0].nombre || "",
      foto: cuenta[0].foto || "",
    } : null,
    chats: chats.map((f) => parse(f.datos, {})),
  };
}

async function guardarEstado(discordId, cuenta, chats) {
  await asegurarTablas();
  await limpiarContactosHuérfanos();
  if (cuenta && numeroValido(normalizarNumero(cuenta.numero))) {
    const numero = normalizarNumero(cuenta.numero);
    await pool.execute(
      `INSERT INTO whatsapp_cuentas (numero, discord_id, nombre, foto)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE discord_id=VALUES(discord_id), nombre=VALUES(nombre),
                              foto=VALUES(foto), actualizado_en=NOW()`,
      [numero, String(discordId), String(cuenta.nombre || "").slice(0, 80), cuenta.foto || null],
    );
  }
  // Reemplazar los chats del usuario
  await pool.execute("DELETE FROM whatsapp_chats WHERE discord_id = ?", [String(discordId)]);
  for (const chat of (Array.isArray(chats) ? chats : [])) {
    const numero = normalizarNumero(chat.numero);
    if (!numeroValido(numero)) continue;
    await pool.execute(
      `INSERT INTO whatsapp_chats (discord_id, chat_id, numero, nombre, foto, datos)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        String(discordId),
        String(chat.id || numero),
        numero,
        String(chat.nombre || "").slice(0, 80),
        chat.foto || null,
        JSON.stringify(chat),
      ],
    );
  }
  return { correcto: true };
}

/** ¿Existe una cuenta registrada con este número? */
async function numeroRegistrado(numero) {
  await asegurarTablas();
  const n = normalizarNumero(numero);
  if (!numeroValido(n)) return null;
  const [filas] = await pool.execute(
    "SELECT numero, discord_id, nombre, foto FROM whatsapp_cuentas WHERE numero = ? LIMIT 1",
    [n],
  );
  return filas.length ? filas[0] : null;
}

/** Números registrados (para validar contactos desde el bot/web). */
async function numerosRegistrados() {
  await asegurarTablas();
  const [filas] = await pool.execute("SELECT numero, nombre FROM whatsapp_cuentas ORDER BY numero");
  return filas;
}

async function borrarEstado(discordId) {
  await asegurarTablas();
  const [cuenta] = await pool.execute("SELECT numero FROM whatsapp_cuentas WHERE discord_id = ?", [String(discordId)]);
  if (cuenta.length) await pool.execute("DELETE FROM whatsapp_cuentas WHERE numero = ?", [cuenta[0].numero]);
  await pool.execute("DELETE FROM whatsapp_chats WHERE discord_id = ?", [String(discordId)]);
  return { correcto: true };
}

module.exports = {
  asegurarTablas,
  normalizarNumero,
  numeroValido,
  obtenerEstado,
  guardarEstado,
  numeroRegistrado,
  numerosRegistrados,
  limpiarContactosHuérfanos,
  borrarEstado,
};
