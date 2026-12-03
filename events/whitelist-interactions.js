const {
  Events,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
  EmbedBuilder,
} = require("discord.js");
const { pool } = require("../mysql-helper");

const ROL_APROBADA = "1561032118962880570";
const ROL_PENDIENTE = "1561032118962880569";
const ROL_STAFF_GESTION = "1561032119013351437";
const EMOJI_ESPERA = "<:8810datetime:1538599244678692934>";
const EMOJI_ACEPTADO = "<:1507611843198451915:1538596251879219371>";
const EMOJI_DENEGADO = "<a:1485274567520948324:1549034139456380978>";
const EMOJI_FORMULARIO = "<:1543355584793813002:1549408007610302527>";
const EMOJI_ADMIN = "<a:1334651531206756855:1548832195400040488>";
const CANAL_REVISION = "1575310969679380673";
const NOMBRE_SERVIDOR = "「ME:RP」Medellín RP | ER:LC";

const PREGUNTAS_WHITELIST = [
  "¿Cuál es tu Discord?",
  "¿Qué edad tienes?",
  "¿Cuánto tiempo llevas jugando ER:LC?",
  "¿Has jugado RP anteriormente?",
  "¿Qué significa RP?",
  "¿Qué es FRP?",
  "¿Qué es RDM?",
  "¿Qué es VDM?",
  "¿Qué es Meta Gaming?",
  "Un policía te detiene, ¿qué haces?",
  "Quedas herido en un tiroteo, ¿cómo actúas?",
  "Tu vehículo queda averiado durante una persecución, ¿qué haces?",
  "Ves un accidente con heridos, ¿cómo reaccionas?",
];

const formulariosActivos = global.__formulariosWhitelist || (global.__formulariosWhitelist = new Map());

function filaCancelarWhitelist(discordId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`whitelist:cancelar:${discordId}`)
      .setLabel("Cancelar formulario")
      .setStyle(ButtonStyle.Danger),
  );
}

/* Evita el error 40060 "Interaction has already been acknowledged":
   una misma interacción nunca se contesta dos veces, aunque llegue duplicada. */
const interaccionesProcesadas = new Set();

function yaProcesada(interaction) {
  const id = interaction && interaction.id;
  if (!id) return false;
  if (interaccionesProcesadas.has(id)) return true;
  interaccionesProcesadas.add(id);
  const temporizador = setTimeout(() => interaccionesProcesadas.delete(id), 60000);
  if (temporizador.unref) temporizador.unref();
  return false;
}

async function deferir(interaction, opciones = {}) {
  try {
    if (!interaction.deferred && !interaction.replied) {
      await interaction.deferReply(opciones);
      return true;
    }
    return true;
  } catch (error) {
    if (error.code === 40060 || error.code === 10062) return false;
    throw error;
  }
}

async function responder(interaction, opciones) {
  try {
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply(opciones);
    } else if (interaction.isRepliable()) {
      await interaction.reply(opciones);
    }
    return true;
  } catch (error) {
    if (error.code === 40060 || error.code === 10062) return false;
    if (error.code !== 50278) console.error("[WHITELIST] responder:", error.message);
    return false;
  }
}
/* Avisar al usuario por DM; si no se puede, escribir en el canal. */
async function dmFallback(interaction, texto) {
  const mensaje = texto || 'No pude enviarte el formulario por mensaje directo. Activa tus DMs e inténtalo de nuevo.';
  try { await interaction.user.send(mensaje); }
  catch (e) {
    try { if (interaction.channel) await interaction.channel.send({ content: '<@' + interaction.user.id + '> ' + mensaje }); }
    catch (e2) { console.error('[WHITELIST] dmFallback:', e2.message); }
  }
}


/* Una sola fila por usuario: reutiliza la última si ya existe. */
async function guardarSolicitudWhitelist(discordId, username, respuestas) {
  const [filas] = await pool.execute(
    `SELECT id FROM whitelist_solicitudes WHERE discord_id = ? ORDER BY id DESC LIMIT 1`,
    [discordId],
  );
  if (filas.length) {
    await pool.execute(
      `UPDATE whitelist_solicitudes
          SET discord_username = ?, respuestas = ?, estado = 'pendiente',
              revisado_por = NULL, motivo_denegacion = NULL
        WHERE id = ?`,
      [username, JSON.stringify(respuestas), filas[0].id],
    );
    return filas[0].id;
  }
  const [resultado] = await pool.execute(
    `INSERT INTO whitelist_solicitudes (discord_id, discord_username, respuestas, estado)
     VALUES (?, ?, ?, 'pendiente')`,
    [discordId, username, JSON.stringify(respuestas)],
  );
  return resultado.insertId;
}

/* Sincroniza el estado de whitelist_solicitudes con los roles actuales de Discord.
   - Rol Verificado (1561032118962880570) -> estado 'verificado'.
   - Rol No Verificado (1561032118962880569) -> estado 'no_verificado'.
   - Sin ninguno -> 'no_verificado'.
   Siempre reutiliza la última fila del usuario (nunca duplica). */
async function sincronizarEstadoWhitelist(discordId, username, roles) {
  const verificado = roles.includes(ROL_APROBADA);
  const noVerificado = roles.includes(ROL_PENDIENTE);

  let nuevoEstado;
  if (verificado) nuevoEstado = "verificado";
  else if (noVerificado) nuevoEstado = "no_verificado";
  else nuevoEstado = "no_verificado";

  const [filas] = await pool.execute(
    `SELECT id, estado FROM whitelist_solicitudes WHERE discord_id = ? ORDER BY id DESC LIMIT 1`,
    [discordId],
  );
  const fila = filas[0];

  if (fila) {
    // Si ya está aprobada por staff, no la sobrescribimos automáticamente
    // solo porque falte el rol; el staff decide cuándo volver a poner pendiente.
    if (fila.estado === "aceptada" && nuevoEstado !== "verificado") {
      return fila.estado;
    }
    await pool.execute(
      `UPDATE whitelist_solicitudes
          SET estado = ?, discord_username = ?
        WHERE id = ?`,
      [nuevoEstado, username || null, fila.id],
    );
    return nuevoEstado;
  }

  await pool.execute(
    `INSERT INTO whitelist_solicitudes
       (discord_id, discord_username, respuestas, estado, revisado_por, motivo_denegacion)
     VALUES (?, ?, NULL, ?, NULL, NULL)`,
    [discordId, username || null, nuevoEstado],
  );
  return nuevoEstado;
}

async function iniciarWhitelistDiscord(interaction) {
  const diferido = await deferir(interaction, { flags: MessageFlags.Ephemeral });
  if (!diferido) return false;

  if (formulariosActivos.has(interaction.user.id)) {
    return responder(interaction, { content: `${EMOJI_ESPERA} Ya tienes un formulario abierto en tus mensajes directos. Usa el botón **Cancelar formulario** para detenerlo.`, flags: MessageFlags.Ephemeral });
  }

  const [pendientes] = await pool.execute(
    `SELECT id FROM whitelist_solicitudes WHERE discord_id = ? AND estado = 'pendiente' ORDER BY id DESC LIMIT 1`,
    [interaction.user.id],
  );
  if (pendientes.length) {
    return responder(interaction, { content: `${EMOJI_ESPERA} Ya tienes una whitelist pendiente. Espera la revisión del equipo.`, flags: MessageFlags.Ephemeral });
  }

  if (interaction.member?.roles.cache.has(ROL_APROBADA)) {
    return responder(interaction, { content: `${EMOJI_ACEPTADO} Tu whitelist ya está aprobada.`, flags: MessageFlags.Ephemeral });
  }

  // Solo se puede iniciar la whitelist con el rol No Verificado.
  if (!interaction.member?.roles.cache.has(ROL_PENDIENTE)) {
    return responder(interaction, {
      content: `${EMOJI_DENEGADO} Solo puedes hacer la verificación si tienes el rol <@&${ROL_PENDIENTE}>. Solicítalo al staff e inténtalo de nuevo.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  // Confirmar YA, antes de cualquier DM, para evitar 'no respondió a tiempo'.
  await responder(interaction, { content: EMOJI_ESPERA + ' Formulario iniciado. Revisa tus mensajes directos.', flags: MessageFlags.Ephemeral });

  let dm;
  try {
    dm = await interaction.user.createDM();
  } catch (e) {
    await dmFallback(interaction);
    return false;
  }
  const formularioActivo = { cancelado: false, resolverCancelacion: null };
  formulariosActivos.set(interaction.user.id, formularioActivo);
  const respuestas = {};

  try {
    try {
      await dm.send({ content: `📋 **Whitelist de ${NOMBRE_SERVIDOR}**\nResponde las siguientes preguntas. Tienes 5 minutos por pregunta.`, components: [filaCancelarWhitelist(interaction.user.id)] });
    } catch (error) {
      if (error.code === 50278) {
        return responder(interaction, { content: `${EMOJI_DENEGADO} No puedo enviarte la whitelist por DM porque tu cuenta no tiene un servidor en común con el bot. Únete al servidor oficial: https://discord.gg/BcHQFm4Pc y vuelve a pulsar el botón del panel.`, flags: MessageFlags.Ephemeral });
      }
      throw error;
    }

    for (let i = 0; i < PREGUNTAS_WHITELIST.length; i += 1) {
      const pregunta = PREGUNTAS_WHITELIST[i];
      await dm.send({ content: `**${i + 1}/${PREGUNTAS_WHITELIST.length}** ${pregunta}`, components: [filaCancelarWhitelist(interaction.user.id)] });
      const respuestasDM = dm.awaitMessages({
        filter: (mensaje) => mensaje.author.id === interaction.user.id,
        max: 1,
        time: 300000,
        errors: ["time"],
      }).catch(() => null);
      const cancelacion = new Promise((resolve) => { formularioActivo.resolverCancelacion = resolve; });
      const resultadoFormulario = await Promise.race([respuestasDM, cancelacion]);
      if (formularioActivo.cancelado || !resultadoFormulario?.first) {
        await dm.send(`${EMOJI_DENEGADO} El formulario fue cancelado. Puedes iniciar uno nuevo cuando quieras.`).catch(() => null);
        return;
      }
      respuestas[`respuesta_${i + 1}`] = resultadoFormulario.first().content.trim().slice(0, 1000);
    }

    const solicitudId = await guardarSolicitudWhitelist(interaction.user.id, interaction.user.username, respuestas);
    await interaction.guild.members.fetch(interaction.user.id).then((miembro) => miembro.roles.add(ROL_PENDIENTE, "Whitelist pendiente")).catch(() => null);
    const campos = PREGUNTAS_WHITELIST.map((pregunta, indice) => ({ name: pregunta.slice(0, 256), value: respuestas[`respuesta_${indice + 1}`] || "Sin respuesta", inline: false }));
    const embed = new EmbedBuilder()
      .setColor(0xffd166)
      .setTitle(`${EMOJI_FORMULARIO || "📋"} NUEVA SOLICITUD DE WHITELIST`)
      .setDescription(`${EMOJI_ESPERA} El usuario <@${interaction.user.id}> envió una solicitud desde Discord.\n**Estado:** Pendiente de revisión`)
      .addFields({ name: `${EMOJI_ADMIN} Usuario`, value: `<@${interaction.user.id}>`, inline: true }, { name: "🆔 Discord ID", value: interaction.user.id, inline: true }, ...campos)
      .setFooter({ text: `${NOMBRE_SERVIDOR} • Whitelist Discord` })
      .setTimestamp();
    const fila = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`whitelist:aceptar:${solicitudId}:${interaction.user.id}`).setLabel("ACEPTAR").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`whitelist:denegar:${solicitudId}:${interaction.user.id}`).setLabel("DENEGAR").setStyle(ButtonStyle.Danger),
    );
    try {
      await interaction.guild.channels.fetch(CANAL_REVISION).then((canal) => canal.send({ content: `<@&${ROL_STAFF_GESTION}> Nueva whitelist enviada desde Discord.`, embeds: [embed], components: [fila] }));
      // La interacción ya expiró (pasaron minutos): confirmar SIEMPRE por DM.
      await dm.send(`${EMOJI_ACEPTADO} Tu whitelist fue enviada correctamente. El equipo la revisará.`).catch(() => {});
      await responder(interaction, { content: `${EMOJI_ACEPTADO} Tu whitelist fue enviada correctamente. El equipo la revisará.`, flags: MessageFlags.Ephemeral }).catch(() => {});
      console.log('[WHITELIST] Formulario completado y enviado:', interaction.user.id, 'solicitud', solicitudId);
      formularioActivo.cancelado = true;
      formulariosActivos.delete(interaction.user.id);
    } catch (error) {
      console.error('[WHITELIST] Error enviando al canal de revisión:', error.message);
      await dm.send(`${EMOJI_DENEGADO} No se pudo enviar la whitelist al canal de revisión. Inténtalo otra vez.`).catch(() => {});
      await responder(interaction, { content: `${EMOJI_DENEGADO} No se pudo enviar la whitelist al canal de revisión.`, flags: MessageFlags.Ephemeral }).catch(() => null);
      await pool.execute("DELETE FROM whitelist_solicitudes WHERE id = ? AND estado = 'pendiente'", [solicitudId]).catch(() => null);
      formularioActivo.cancelado = true;
      formulariosActivos.delete(interaction.user.id);
    }
  } catch (error) {
    if (error.code === 40060 || error.code === 10062) return false;
    await responder(interaction, { content: `${EMOJI_DENEGADO} Ocurrió un error inesperado durante el formulario. Inténtalo de nuevo.`, flags: MessageFlags.Ephemeral }).catch(() => {});
    console.error("[WHITELIST] iniciar error:", error.message);
    formularioActivo.cancelado = true;
    formulariosActivos.delete(interaction.user.id);
    return false;
  }
  return true;
}

async function aceptarWhitelist(interaction, solicitudId, staffId) {
  // Obtener el discord_id del SOLICITANTE (no del staff que hace clic)
  const [filas] = await pool.execute(
    `SELECT discord_id FROM whitelist_solicitudes WHERE id = ? AND estado = 'pendiente' LIMIT 1`,
    [solicitudId],
  );
  if (!filas.length) {
    return responder(interaction, { content: "Esta solicitud ya no existe o fue revisada.", flags: MessageFlags.Ephemeral });
  }
  const solicitanteId = filas[0].discord_id;

  const [resultado] = await pool.execute(
    `UPDATE whitelist_solicitudes
     SET estado = 'aceptada', revisado_por = ?, motivo_denegacion = NULL
     WHERE id = ? AND estado = 'pendiente'`,
    [staffId, solicitudId],
  );

  if (resultado.affectedRows === 0) {
    return responder(interaction, { content: "Esta solicitud ya fue revisada.", flags: MessageFlags.Ephemeral });
  }

  const miembro = await interaction.guild.members.fetch(solicitanteId);
  await miembro.roles.add(ROL_APROBADA, "Whitelist aprobada");
  await miembro.roles.remove(ROL_PENDIENTE, "Whitelist aprobada");

  await miembro.send("✅ Tu whitelist de Medellín RP fue aprobada. Ya puedes registrar tu cédula.").catch(() => null);

  await responder(interaction, { content: `✅ Whitelist aprobada para <@${solicitanteId}>.`, flags: MessageFlags.Ephemeral });

  await actualizarMensajeOriginal(
    interaction,
    `✅ **Whitelist aprobada** por <@${interaction.user.id}> para <@${solicitanteId}>.`,
    0x2eaf68,
    "✅ WHITELIST ACEPTADA",
  );
}

async function mostrarModalDenegacion(interaction, solicitudId, discordId) {
  const modal = new ModalBuilder()
    .setCustomId(`whitelist:denegar_modal:${solicitudId}:${discordId}:${interaction.message.id}`)
    .setTitle("Denegar whitelist")
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("motivo")
          .setLabel("Motivo de la denegación")
          .setPlaceholder("Escribe el motivo que verá el usuario...")
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true),
      ),
    );

  await interaction.showModal(modal);
}

async function denegarWhitelist(interaction, solicitudId, staffId, mensajeIdOriginal) {
  // Obtener el discord_id del SOLICITANTE (no del staff que hace clic)
  const [filas] = await pool.execute(
    `SELECT discord_id FROM whitelist_solicitudes WHERE id = ? AND estado = 'pendiente' LIMIT 1`,
    [solicitudId],
  );
  if (!filas.length) {
    return responder(interaction, { content: "Esta solicitud ya no existe o fue revisada.", flags: MessageFlags.Ephemeral });
  }
  const solicitanteId = filas[0].discord_id;
  const motivo = interaction.fields.getTextInputValue("motivo");

  const [resultado] = await pool.execute(
    `UPDATE whitelist_solicitudes
     SET estado = 'denegada', revisado_por = ?, motivo_denegacion = ?
     WHERE id = ? AND estado = 'pendiente'`,
    [staffId, motivo, solicitudId],
  );

  if (resultado.affectedRows === 0) {
    return responder(interaction, { content: "Esta solicitud ya fue revisada.", flags: MessageFlags.Ephemeral });
  }

  const miembro = await interaction.guild.members.fetch(solicitanteId).catch(() => null);
  // Al denegar se MANTIENE el rol No Verificado para que pueda volver a intentarlo.
  if (miembro) {
    await miembro.send(`❌ Tu whitelist de Medellín RP fue denegada.\n**Motivo:** ${motivo}\n\nPuedes volver a enviarla cuando quieras.`).catch(() => null);
  }

  await responder(interaction, { content: `❌ Whitelist denegada para <@${solicitanteId}>.`, flags: MessageFlags.Ephemeral });

  await actualizarMensajeOriginal(
    interaction,
    `❌ **Whitelist denegada** por <@${interaction.user.id}> para <@${solicitanteId}>.\n**Motivo:** ${motivo}`,
    0xd84a4a,
    "❌ WHITELIST DENEGADA",
  );
}

async function actualizarMensajeOriginal(interaction, texto, color, titulo) {
  if (!interaction.message) return;

  await interaction.message
    .edit({
      content: texto,
      embeds: [embedRevisado(interaction.message, color, titulo)],
      components: botonesDesactivados(),
    })
    .catch((error) => {
      console.error("[WHITELIST] No se pudo desactivar botones:", error.message);
    });
}

function botonesDesactivados(texto) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("whitelist_bloqueada_aceptada")
        .setLabel(texto || "Solicitud revisada")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(true),
    ),
  ];
}

function embedRevisado(mensaje, color, titulo) {
  const original = mensaje?.embeds?.[0]?.data || {};
  return new EmbedBuilder(original)
    .setColor(color)
    .setTitle(titulo || original.title || "Solicitud de whitelist revisada");
}

async function manejarInteraccionWhitelist(interaction) {

  if (interaction.isButton() && interaction.customId === "iniciar_wl") {
    await iniciarWhitelistDiscord(interaction);
    return true;
  }

  if (interaction.isButton()) {
    const partes = interaction.customId.split(":");

    if (partes[0] !== "whitelist") return false;

    const accion = partes[1];
    const solicitudId = partes[2];
    const discordId = partes[3];

    if (!interaction.member?.roles.cache.has(ROL_STAFF_GESTION)) {
      await responder(interaction, {
        content: `${EMOJI_DENEGADO} No tienes permiso para gestionar whitelists.`,
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    if (accion === "aceptar") {
      await aceptarWhitelist(interaction, solicitudId, discordId);
      return true;
    }

    if (accion === "denegar") {
      await mostrarModalDenegacion(interaction, solicitudId, discordId);
      return true;
    }
  }

  if (interaction.isModalSubmit()) {
    const partes = interaction.customId.split(":");

    if (partes[0] !== "whitelist" || partes[1] !== "denegar_modal") {
      return false;
    }

    if (!interaction.member?.roles.cache.has(ROL_STAFF_GESTION)) {
      await responder(interaction, {
        content: `${EMOJI_DENEGADO} No tienes permiso para gestionar whitelists.`,
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    const solicitudId = partes[2];
    const discordId = partes[3];

    await denegarWhitelist(interaction, solicitudId, discordId, partes[4]);
    return true;
  }

  return false;
}

async function cancelarFormularioDiscord(interaction) {
  const discordId = interaction.user.id;
  const formularioActivo = formulariosActivos.get(discordId);

  if (!formularioActivo) {
    return responder(interaction, { content: "Este formulario ya terminó o expiró.", flags: MessageFlags.Ephemeral });
  }

  formularioActivo.cancelado = true;
  formularioActivo.resolverCancelacion?.(null);
  await responder(interaction, { content: "🚫 Formulario cancelado. No se creó ninguna solicitud de whitelist.", flags: MessageFlags.Ephemeral });
  return true;
}

async function sincronizarRolesMiembro(miembro) {
  try {
    const roles = miembro.roles.cache.map((r) => r.id);
    await sincronizarEstadoWhitelist(miembro.id, miembro.user.username, roles);
  } catch (error) {
    console.error("[WHITELIST] sincronizarRolesMiembro:", error.message);
  }
}

module.exports = {
  name: Events.InteractionCreate,
  manejarInteraccionWhitelist,
  cancelarFormularioDiscord,
  sincronizarRolesMiembro,

  async execute(interaction) {
    console.log("[WHITELIST] Interacción recibida:", interaction.customId || interaction.commandName || "(sin id)");
    if (yaProcesada(interaction)) return;
    try {
      await manejarInteraccionWhitelist(interaction);
    } catch (error) {
      console.error("[WHITELIST] Error procesando interacción:", error);
      const mensaje = error.code === 50278
        ? `${EMOJI_DENEGADO} No puedo enviarte mensajes directos porque tu cuenta no tiene un servidor en común con el bot. Únete al servidor oficial y vuelve a intentarlo.`
        : `❌ Error: ${error.message}`;
      await responder(interaction, { content: mensaje, flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  },
};
