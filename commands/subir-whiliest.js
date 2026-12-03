const {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  PermissionFlagsBits,
  MessageFlags,
} = require("discord.js");

const CANAL_PANEL = "1561032119524786388";
const NOMBRE_SERVIDOR = "「ME:RP」Medellín RP︱ER:LC";
const URL_WHITELIST_WEB = "https://medellinrp.com";

const EMOJI_ESPERA = "<:8810datetime:1538599244678692934>";
const EMOJI_ADMIN = "<a:1334651531206856755:1548832195400040488>";
const EMOJI_FORMULARIO = "<:1543355584793813002:1549408007610302527>";
const EMOJI_FORMULARIO_2 = "<:1543355638636220526:1549408009212403763>";

module.exports = {
  data: new SlashCommandBuilder()
    .setName("subir-whitelist")
    .setDescription("Publica el panel oficial de verificación de ME:RP.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    if (interaction.channelId !== CANAL_PANEL) {
      return interaction.reply({
        content: `❌ Este panel únicamente puede publicarse en <#${CANAL_PANEL}>.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    // Responder de inmediato para evitar "La aplicación no ha respondido a tiempo".
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const panel = new ContainerBuilder()
      .setAccentColor(0xFFFFFF) // blanco

      // ENCABEZADO INSTITUCIONAL
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `# ${EMOJI_FORMULARIO} CENTRO DE VERIFICACIÓN`,
        ),
        new TextDisplayBuilder().setContent(
          `### ${NOMBRE_SERVIDOR}\n` +
          `-# SISTEMA OFICIAL DE INGRESO Y ACCESO A LA CIUDAD`,
        ),
      )

      .addSeparatorComponents(
        new SeparatorBuilder().setSpacing(1).setDivider(true),
      )

      // BIENVENIDA
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `## ${EMOJI_FORMULARIO_2} ¡TU HISTORIA COMIENZA AQUÍ!\n\n` +
          `Te damos la bienvenida a **${NOMBRE_SERVIDOR}**. Este es el primer paso para formar parte de nuestra comunidad y comenzar a construir tu propia historia en Medellín.\n\n` +
          `Para obtener acceso a la ciudad, deberás completar nuestro proceso de **Whitelist**, una evaluación diseñada para conocer tus conocimientos sobre Roleplay, tu interpretación de situaciones y tu compromiso con una experiencia de juego seria y respetuosa.`
        ),
      )

      .addSeparatorComponents(
        new SeparatorBuilder().setSpacing(1).setDivider(true),
      )

      // MÉTODO 1
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `## ${EMOJI_ADMIN} MÉTODO 01 · VERIFICACIÓN POR DISCORD\n` +
          `-# Proceso automatizado mediante nuestro sistema de verificación.\n\n` +
          `${EMOJI_FORMULARIO} **01.** Selecciona el botón de inicio ubicado al final de este panel.\n` +
          `${EMOJI_FORMULARIO_2} **02.** Nuestro sistema te enviará el formulario directamente por mensaje privado.\n` +
          `${EMOJI_FORMULARIO} **03.** Responde cada pregunta con claridad, criterio y honestidad.\n` +
          `${EMOJI_FORMULARIO_2} **04.** Espera la revisión correspondiente de tu solicitud.\n\n` +
          `${EMOJI_ESPERA} **IMPORTANTE:** Mantén habilitados los mensajes directos para recibir correctamente el formulario y las notificaciones del sistema.`
        ),
      )

      .addSeparatorComponents(
        new SeparatorBuilder().setSpacing(1).setDivider(true),
      )

      // MÉTODO 2
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `## 💻 MÉTODO 02 · WHITELIST DESDE NUESTRA WEB\n` +
          `-# Alternativa de acceso mediante nuestra plataforma oficial.\n\n` +
          `Si prefieres realizar el proceso desde un computador, también tienes disponible nuestro portal web.\n\n` +
          `**¿Cómo acceder?**\n` +
          `1. Ingresa a nuestra página oficial.\n` +
          `2. Inicia sesión utilizando tu cuenta de Discord.\n` +
          `3. Completa el formulario de verificación.\n\n` +
          `🔗 **Portal oficial:** ${URL_WHITELIST_WEB}`
        ),

        new TextDisplayBuilder().setContent(
          `> ✦ **AMBOS MÉTODOS SON VÁLIDOS.** Puedes elegir el que mejor se adapte a ti. Las solicitudes se gestionan mediante nuestro sistema de verificación.`
        ),
      )

      .addSeparatorComponents(
        new SeparatorBuilder().setSpacing(1).setDivider(true),
      )

      // RECOMENDACIONES
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `## ${EMOJI_ESPERA} RECOMENDACIONES ANTES DE COMENZAR\n\n` +
          `• Lee cuidadosamente cada pregunta antes de responder.\n` +
          `• Evita respuestas apresuradas o sin justificación.\n` +
          `• Mantén un lenguaje respetuoso durante todo el proceso.\n` +
          `• Asegúrate de completar correctamente tu solicitud.\n\n` +
          `Una buena experiencia de Roleplay comienza con el compromiso de cada integrante.`
        ),
      )

      .addSeparatorComponents(
        new SeparatorBuilder().setSpacing(1).setDivider(true),
      )

      // CIERRE INSTITUCIONAL
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `### ${EMOJI_FORMULARIO_2} EL SIGUIENTE PASO ESTÁ EN TUS MANOS.\n\n` +
          `Te esperamos en las calles de Medellín. Prepárate para vivir, interpretar y construir una historia dentro de nuestra ciudad.\n\n` +
          `> **${NOMBRE_SERVIDOR}**\n` +
          `> Dirección de Comunidad · Sistema de Verificación`
        ),
      );

    // BOTONES DE ACCESO
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("iniciar_wl")
        .setLabel("INICIAR VERIFICACIÓN")
        .setEmoji(EMOJI_FORMULARIO)
        .setStyle(ButtonStyle.Primary),

      new ButtonBuilder()
        .setLabel("PORTAL WEB OFICIAL")
        .setEmoji("🌐")
        .setStyle(ButtonStyle.Link)
        .setURL(URL_WHITELIST_WEB),
    );

    await interaction.channel.send({
      components: [panel, row],
      flags: MessageFlags.IsComponentsV2,
    });

    await interaction.editReply("✅ Panel oficial de verificación publicado correctamente.");
  },
};