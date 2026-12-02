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
const NOMBRE_SERVIDOR = "ã€ŒME:RPã€MedellÃ­n RPï¸±ER:LC";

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

async function responder(interaction, opciones) {
  try {
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply(opciones);
    } else if (interaction.isRepliable()) {
      await responder(interaction, opciones);
    }
  } catch (error) {
    // 40060 = ya fue contestada: se ignora, no es un fallo real.
    if (error.code !== 40060) console.error("[WHITELIST] responder:", error.message);
  }
}
const CANAL_REVISION = "1575310969679380673";
const PREGUNTAS_WHITELIST = [
  "Â¿CuÃ¡l es tu Discord?",
  "Â¿QuÃ© edad tienes?",
  "Â¿CuÃ¡nto tiempo llevas jugando ER:LC?",
  "Â¿Has jugado RP anteriormente?",
  "Â¿QuÃ© significa RP?",
  "Â¿QuÃ© es FRP?",
  "Â¿QuÃ© es RDM?",
  "Â¿QuÃ© es VDM?",
  "Â¿QuÃ© es Meta Gaming?",
  "Un policÃ­a te detiene, Â¿quÃ© haces?",
  "Quedas herido en un tiroteo, Â¿cÃ³mo actÃºas?",
  "Tu vehÃ­culo queda averiado durante una persecuciÃ³n, Â¿quÃ© haces?",
  "Ves un accidente con heridos, Â¿cÃ³mo reaccionas?",
];
const formulariosActivos = global.__formulariosWhitelist || (global.__formulariosWhitelist = new Map());

/* Una sola fila por usuario: reutiliza la ultima si ya existe. */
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

function filaCancelarWhitelist(discordId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`whitelist:cancelar:${discordId}`)
      .setLabel("Cancelar formulario")
      .setStyle(ButtonStyle.Danger),
  );
}

async function iniciarWhitelistDiscord(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  if (formulariosActivos.has(interaction.user.id)) {
    return interaction.editReply(`${EMOJI_ESPERA} Ya tienes un formulario abierto en tus mensajes directos. Usa el botÃ³n **Cancelar formulario** para detenerlo.`);
  }
  const [pendientes] = await pool.execute(
    `SELECT id FROM whitelist_solicitudes WHERE discord_id = ? AND estado = 'pendiente' ORDER BY id DESC LIMIT 1`,
    [interaction.user.id],
  );
  if (pendientes.length) {
    return interaction.editReply(`${EMOJI_ESPERA} Ya tienes una whitelist pendiente. Espera la revisiÃ³n del equipo.`);
  }
  if (interaction.member?.roles.cache.has(ROL_APROBADA)) {
    return interaction.editReply(`${EMOJI_ACEPTADO} Tu whitelist ya estÃ¡ aprobada.`);
  }
  let dm;
  try { dm = await interaction.user.createDM(); }
  catch { return interaction.editReply(`${EMOJI_DENEGADO} No pude enviarte mensajes directos. Activa tus MD e intÃ©ntalo otra vez.`); }

  const formularioActivo = { cancelado: false, resolverCancelacion: null };
  formulariosActivos.set(interaction.user.id, formularioActivo);
  const respuestas = {};
  try {
    try {
      await dm.send({ content: `ðŸ“‹ **Whitelist de ${NOMBRE_SERVIDOR}**\nResponde las siguientes preguntas. Tienes 5 minutos por pregunta.`, components: [filaCancelarWhitelist(interaction.user.id)] });
    } catch (error) {
      if (error.code === 50278) {
        return interaction.editReply(`${EMOJI_DENEGADO} No puedo enviarte la whitelist por DM porque tu cuenta no tiene un servidor en comÃºn con el bot. Ãšnete al servidor oficial: https://discord.gg/BcHQFm4Pc y vuelve a pulsar el botÃ³n del panel.`);
      }
      throw error;
    }
    await interaction.editReply(`${EMOJI_ESPERA} Formulario iniciado. Revisa tus mensajes directos de Discord.`);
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

    const solicitudId = await guardarSolicitudWhitelist(
      interaction.user.id,
      interaction.user.username,
      respuestas,
    );
    await interaction.guild.members.fetch(interaction.user.id).then((miembro) => miembro.roles.add(ROL_PENDIENTE, "Whitelist pendiente")).catch(() => null);
    const campos = PREGUNTAS_WHITELIST.map((pregunta, indice) => ({ name: pregunta.slice(0, 256), value: respuestas[`respuesta_${indice + 1}`] || "Sin respuesta", inline: false }));
    const embed = new EmbedBuilder()
    .setColor(0xffd166)
    .setTitle(`${EMOJI_FORMULARIO || "ðŸ“‹"} NUEVA SOLICITUD DE WHITELIST`)
    .setDescription(`${EMOJI_ESPERA} El usuario <@${interaction.user.id}> enviÃ³ una solicitud desde Discord.\n**Estado:** Pendiente de revisiÃ³n`)
    .addFields({ name: `${EMOJI_ADMIN} Usuario`, value: `<@${interaction.user.id}>`, inline: true }, { name: "ðŸ†” Discord ID", value: interaction.user.id, inline: true }, ...campos)
    .setFooter({ text: `${NOMBRE_SERVIDOR} â€¢ Whitelist Discord` })
    .setTimestamp();
  const fila = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`whitelist:aceptar:${solicitudId}:${interaction.user.id}`).setLabel("ACEPTAR").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`whitelist:denegar:${solicitudId}:${interaction.user.id}`).setLabel("DENEGAR").setStyle(ButtonStyle.Danger),
  );
    let canal;
    try {
      canal = await interaction.guild.channels.fetch(CANAL_REVISION);
      if (!canal?.isTextBased()) throw new Error(`El canal ${CANAL_REVISION} no es de texto.`);
      await canal.send({
        content: `<@&${ROL_STAFF_GESTION}> **Nueva whitelist enviada desde Discord.**`,
        allowedMentions: { roles: [ROL_STAFF_GESTION] },
        embeds: [embed],
        components: [fila],
      });
    } catch (error) {
      console.error(`[WHITELIST] No se pudo enviar al canal ${CANAL_REVISION}:`, error);
      await pool.execute("DELETE FROM whitelist_solicitudes WHERE id = ? AND estado = 'pendiente'", [solicitudId]).catch(() => null);
      await dm.send(`${EMOJI_DENEGADO} No se pudo enviar la whitelist al canal de revisiÃ³n. Tu solicitud no quedÃ³ pendiente; verifica los permisos del bot e intÃ©ntalo otra vez.`).catch(() => null);
      return;
    }
    await dm.send(`${EMOJI_ACEPTADO} Tu whitelist fue enviada correctamente. El equipo la revisarÃ¡.`).catch(() => null);
  } finally {
    formulariosActivos.delete(interaction.user.id);
  }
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

async function actualizarMensajeOriginal(interaction, texto, color, titulo) {
  if (!interaction.message) return;

  await interaction.message
    .edit({
      content: texto,
      embeds: [embedRevisado(interaction.message, color, titulo)],
      components: botonesDesactivados(),
    })
    .catch((error) => {
      console.error(
        "[WHITELIST] No se pudo desactivar botones:",
        error.message,
      );
    });
}

async function aceptarWhitelist(interaction, solicitudId, discordId) {
  const [resultado] = await pool.execute(
    `UPDATE whitelist_solicitudes
     SET estado = 'aceptada', revisado_por = ?, motivo_denegacion = NULL
     WHERE id = ? AND estado = 'pendiente'`,
    [interaction.user.id, solicitudId],
  );

  if (resultado.affectedRows === 0) {
    return responder(interaction, {
      content: "Esta solicitud ya fue revisada.",
      flags: MessageFlags.Ephemeral,
    });
  }

  const miembro = await interaction.guild.members.fetch(discordId);
  await miembro.roles.add(ROL_APROBADA, "Whitelist aprobada");
  await miembro.roles.remove(ROL_PENDIENTE, "Whitelist aprobada");

  await miembro
    .send(
      "âœ… Tu whitelist de MedellÃ­n RP fue aprobada. Ya puedes registrar tu cÃ©dula.",
    )
    .catch(() => null);

  await responder(interaction, {
    content: `âœ… Whitelist aprobada para <@${discordId}>.`,
    flags: MessageFlags.Ephemeral,
  });

  await actualizarMensajeOriginal(
    interaction,
    `âœ… **Whitelist aprobada** por <@${interaction.user.id}> para <@${discordId}>.`,
    0x2eaf68,
    "âœ… WHITELIST ACEPTADA",
  );
}

async function mostrarModalDenegacion(interaction, solicitudId, discordId) {
  const modal = new ModalBuilder()
    .setCustomId(
      `whitelist:denegar_modal:${solicitudId}:${discordId}:${interaction.message.id}`,
    )
    .setTitle("Denegar whitelist");

  const motivo = new TextInputBuilder()
    .setCustomId("motivo")
    .setLabel("Motivo de la denegaciÃ³n")
    .setPlaceholder("Escribe el motivo que verÃ¡ el usuario...")
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true)
    .setMaxLength(1000);

  modal.addComponents(new ActionRowBuilder().addComponents(motivo));
  return interaction.showModal(modal);
}

async function denegarWhitelist(
  interaction,
  solicitudId,
  discordId,
  messageId,
) {
  const motivo = interaction.fields.getTextInputValue("motivo").trim();

  const [resultado] = await pool.execute(
    `UPDATE whitelist_solicitudes
     SET estado = 'denegada', revisado_por = ?, motivo_denegacion = ?
     WHERE id = ? AND estado = 'pendiente'`,
    [interaction.user.id, motivo, solicitudId],
  );

  if (resultado.affectedRows === 0) {
    return responder(interaction, {
      content: "Esta solicitud ya fue revisada.",
      flags: MessageFlags.Ephemeral,
    });
  }

  const miembro = await interaction.guild.members
    .fetch(discordId)
    .catch(() => null);

  if (miembro) {
    await miembro
      .send(
        `âŒ Tu whitelist de MedellÃ­n RP fue denegada.\n**Motivo:** ${motivo}`,
      )
      .catch(() => null);
  }

  await responder(interaction, {
    content: `âŒ Whitelist denegada para <@${discordId}>.`,
    flags: MessageFlags.Ephemeral,
  });

  const mensaje = await interaction.channel.messages
    .fetch(messageId)
    .catch(() => null);
  if (mensaje) {
    await mensaje
      .edit({
        content: `âŒ **Whitelist denegada** por <@${interaction.user.id}> para <@${discordId}>.\n**Motivo:** ${motivo}`,
        embeds: [embedRevisado(mensaje, 0xd84a4a, "âŒ WHITELIST DENEGADA")],
        components: botonesDesactivados("Whitelist denegada"),
      })
      .catch(() => null);
  }
}

async function manejarInteraccionWhitelist(interaction) {
  if (interaction.isButton() && interaction.customId.startsWith("whitelist:cancelar:")) {
    const discordId = interaction.customId.split(":")[2];
    const formulario = formulariosActivos.get(discordId);
    if (!formulario) {
      await responder(interaction, { content: "Este formulario ya terminÃ³ o expirÃ³.", flags: MessageFlags.Ephemeral });
      return true;
    }
    formulario.cancelado = true;
    formulario.resolverCancelacion?.(null);
    await responder(interaction, { content: "ðŸ›‘ Formulario cancelado. No se creÃ³ ninguna solicitud de whitelist.", flags: MessageFlags.Ephemeral });
    return true;
  }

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

    await denegarWhitelist(interaction, partes[2], partes[3], partes[4]);
    return true;
  }

  return false;
}

module.exports = {
  name: Events.InteractionCreate,

  async execute(interaction) {
    if (yaProcesada(interaction)) return;
    try {
      await manejarInteraccionWhitelist(interaction);
    } catch (error) {
      console.error("[WHITELIST] Error procesando interacciÃ³n:", error);
      const mensaje = error.code === 50278
        ? `${EMOJI_DENEGADO} No puedo enviarte mensajes directos porque tu cuenta no tiene un servidor en comÃºn con el bot. Ãšnete al servidor oficial y vuelve a intentarlo.`
        : "âŒ No se pudo procesar la whitelist. Revisa la consola del bot y los permisos del canal.";
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply({ content: mensaje, embeds: [], components: [] }).catch(() => {});
      } else if (interaction.isRepliable()) {
        await responder(interaction, { content: mensaje, flags: MessageFlags.Ephemeral }).catch(() => {});
      }
    }
  },

  manejarInteraccionWhitelist,
};

