/**
 * Acciones Discord que la web puede hacer directamente con el BOT_TOKEN:
 *  - Publicar el arresto en el canal policial
 *  - Dar el rol de "Antecedentes" al ciudadano
 * No depende de NEQUI_API_URL ni de que el bot esté con código nuevo.
 */
const DISCORD = "https://discord.com/api/v10";
const CANAL_ARRESTOS = process.env.CANAL_ARRESTOS || "1561032121454305380";
const ROL_ANTECEDENTES = process.env.ROL_ANTECEDENTES || "1561032118962880563";
const GUILD_ID = process.env.DISCORD_GUILD_ID || process.env.GUILD_ID || "1561032118941917224";

function token() {
  return process.env.DISCORD_BOT_TOKEN || process.env.BOT_TOKEN || "";
}

async function api(ruta, opciones = {}) {
  const t = token();
  if (!t) throw new Error("Falta DISCORD_BOT_TOKEN en la web.");
  const respuesta = await fetch(`${DISCORD}${ruta}`, {
    ...opciones,
    headers: {
      Authorization: `Bot ${t}`,
      "Content-Type": "application/json",
      "User-Agent": "Medellin-RP-Web/1.0",
      ...(opciones.headers || {}),
    },
    signal: AbortSignal.timeout(10000),
  });
  if (!respuesta.ok) {
    const detalle = await respuesta.text().catch(() => "");
    throw new Error(`Discord ${respuesta.status}: ${detalle.slice(0, 200)}`);
  }
  return respuesta.json().catch(() => ({}));
}

/** Publica el embed del arresto en el canal policial. Devuelve la URL de la foto. */
async function publicarArresto({ discordId, nombre, nuip, delitos, oficial, oficialId, registroId, fecha, imagenBase64 }) {
  const embed = {
    title: "🚨 Arresto registrado",
    description: "Se ha registrado oficialmente un nuevo arresto en el sistema de la policía metropolitana.",
    color: 0xb71c1c,
    fields: [
      { name: "👤 Ciudadano", value: `<@${discordId}>\n${nombre || "Ciudadano"}`.slice(0, 1024), inline: true },
      { name: "🪪 NUIP", value: String(nuip || "No registrado"), inline: true },
      { name: "🛡️ Oficial", value: `<@${oficialId}> ${oficial || ""}`.slice(0, 1024), inline: true },
      { name: "⚖️ Antecedentes", value: (Array.isArray(delitos) ? delitos : []).map((d) => `• ${d}`).join("\n").slice(0, 1024) || "—", inline: false },
      { name: "🆔 Registro", value: String(registroId || ""), inline: true },
      { name: "🗓️ Fecha", value: fecha ? new Date(fecha).toLocaleString("es-CO", { timeZone: "America/Bogota" }) : "—", inline: true },
    ],
    footer: { text: "Sistema de Datos Policiales · Medellín RP" },
    timestamp: new Date().toISOString(),
  };

  const cuerpo = {
    embeds: [embed],
    content: `<@&${process.env.ROL_PING_POLICIA || "1561032118975598743"}>`,
    allowed_mentions: { roles: [process.env.ROL_PING_POLICIA || "1561032118975598743"] },
  };
  if (imagenBase64) {
    embed.image = { url: "attachment://evidencia-arresto.png" };
    cuerpo.embeds = [embed];
    cuerpo.attachments = [{ id: 0, filename: "evidencia-arresto.png" }];
    // multipart: se construye abajo
    const t = token();
    const formData = new FormData();
    formData.append("payload_json", JSON.stringify(cuerpo));
    formData.append("files[0]", new Blob([Buffer.from(imagenBase64, "base64")], { type: "image/png" }), "evidencia-arresto.png");
    const respuesta = await fetch(`${DISCORD}/channels/${CANAL_ARRESTOS}/messages`, {
      method: "POST",
      headers: { Authorization: `Bot ${t}`, "User-Agent": "Medellin-RP-Web/1.0" },
      body: formData,
      signal: AbortSignal.timeout(15000),
    });
    if (!respuesta.ok) throw new Error(`Discord ${respuesta.status}: ${(await respuesta.text()).slice(0, 200)}`);
    const mensaje = await respuesta.json();
    return {
      fotoUrl: mensaje.attachments?.[0]?.url || null,
      mensajeId: mensaje.id || null,
      canal: CANAL_ARRESTOS,
    };
  }
  const mensaje = await api(`/channels/${CANAL_ARRESTOS}/messages`, { method: "POST", body: JSON.stringify(cuerpo) });
  return { fotoUrl: null, mensajeId: mensaje.id || null, canal: CANAL_ARRESTOS };
}

/** Da el rol de Antecedentes al ciudadano. */
async function darRolAntecedentes(discordId) {
  try {
    await api(`/guilds/${GUILD_ID}/members/${discordId}/roles/${ROL_ANTECEDENTES}`, { method: "PUT" });
    return { correcto: true, rol: ROL_ANTECEDENTES };
  } catch (error) {
    return { correcto: false, error: error.message };
  }
}

module.exports = { publicarArresto, darRolAntecedentes, CANAL_ARRESTOS, ROL_ANTECEDENTES };
