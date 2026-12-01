/**
 * Comando /mostrar-cedula.
 * Genera la cédula del ciudadano indicado, la publica en Discord y guarda
 * el PNG en MySQL ( cedula_imagen ) para que la web muestre LA MISMA cédula.
 *
 * CORRECCIONES:
 *  - Lee los datos DIRECTO de MySQL ( WHERE discord_id = ? ) en vez de
 *    data/usuarios.json: nunca más muestra la cédula de otro usuario.
 *  - Descarga el avatar de Roblox con timeout + reintentos y, si falla,
 *    usa un avatar por defecto sin red (evita UND_ERR_SOCKET / "other side closed").
 */
const {
  SlashCommandBuilder,
  AttachmentBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  MessageFlags,
} = require("discord.js");
const { createCanvas, loadImage } = require("canvas");
const fs = require("fs");
const path = require("path");
const { pool } = require("../database/mysql");
const { generarPlantilla } = require("../utils/generar-plantilla-cedula");

const EMOJI_ESPERA = "<:8810datetime:1538599244678692934>";
const EMOJI_ACEPTADO = "<:1507611843198451915:1538596251879219371>";
const EMOJI_DENEGADO = "<a:1485274567520948324:1549034139456380978>";
const EMOJI_ADMIN = "<a:1334651531206856755:1548832195400040488>";
const EMOJI_FORMULARIO = "<:1543355584793813002:1549408007610302527>";
const EMOJI_COPIAR = "<:1520299804050198628:1549034399905882172>";
const NOMBRE_SERVIDOR = "「ME:RP」Medellín RP︱ER:LC";

// Plantilla 1x1 transparente (data URI) para no depender de la red si Roblox falla
const AVATAR_POR_DEFECTO =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l6cAAAAASUVORK5CYII=";

async function asegurarTablaUsuarios() {
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS usuarios (
      id INT AUTO_INCREMENT PRIMARY KEY,
      discord_id VARCHAR(32) NOT NULL,
      nuip VARCHAR(32) NULL,
      nombre VARCHAR(190) NULL,
      nombres VARCHAR(190) NULL,
      apellidos VARCHAR(190) NULL,
      sexo VARCHAR(20) NULL,
      nacionalidad VARCHAR(64) NULL,
      fecha_nacimiento VARCHAR(64) NULL,
      fecha_nac VARCHAR(64) NULL,
      lugar_nac VARCHAR(190) NULL,
      fecha_exp VARCHAR(32) NULL,
      lugar_exp VARCHAR(190) NULL,
      roblox_id VARCHAR(64) NULL,
      roblox_name VARCHAR(100) NULL,
      cedula_imagen LONGBLOB NULL,
      cedula_imagen_url VARCHAR(500) NULL,
      creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      actualizado_en DATETIME NULL,
      UNIQUE KEY usuarios_discord (discord_id),
      KEY usuarios_nuip (nuip)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
}

/** Descarga el avatar de Roblox con timeout y reintentos. Nunca lanza error. */
async function cargarAvatarRoblox(robloxId) {
  if (!robloxId) return { imagen: null, url: null };
  const endpoint =
    `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${robloxId}` +
    "&size=420x420&format=Png&isCircular=false";

  let imageUrl = null;
  for (let intento = 0; intento < 2 && !imageUrl; intento++) {
    try {
      const respuesta = await fetch(endpoint, {
        signal: AbortSignal.timeout(5000),
        headers: { "User-Agent": "MedellinRP-Bot/1.0" },
      });
      if (!respuesta.ok) continue;
      const thumbnail = await respuesta.json();
      imageUrl = thumbnail?.data?.[0]?.imageUrl || null;
    } catch (error) {
      console.warn(`[CEDULA] Roblox thumbnail intento ${intento + 1} falló: ${error.message}`);
    }
  }
  if (!imageUrl) return { imagen: null, url: null };

  // Descargar la imagen con timeout y reintentos
  for (let intento = 0; intento < 2; intento++) {
    try {
      const respuesta = await fetch(imageUrl, {
        signal: AbortSignal.timeout(8000),
        headers: { "User-Agent": "MedellinRP-Bot/1.0" },
      });
      if (!respuesta.ok) continue;
      const buffer = Buffer.from(await respuesta.arrayBuffer());
      const imagen = await loadImage(buffer);
      return { imagen, url: imageUrl };
    } catch (error) {
      console.warn(`[CEDULA] Descarga de avatar intento ${intento + 1} falló: ${error.message}`);
    }
  }
  return { imagen: null, url: imageUrl };
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("mostrar-cedula")
    .setDescription("Visualiza la cédula de un ciudadano registrado")
    .addUserOption((option) =>
      option
        .setName("usuario")
        .setDescription("Ciudadano que quieres consultar")
        .setRequired(false),
    ),

  async execute(interaction) {
    await interaction.deferReply();

    const target = interaction.options.getUser("usuario") || interaction.user;

    try {
      await asegurarTablaUsuarios();

      // ✅ DATOS DEL USUARIO CORRECTO DESDE MYSQL
      const [filas] = await pool.execute(
        `SELECT discord_id, nuip, nombre, nombres, apellidos, sexo,
                nacionalidad, fecha_nacimiento, fecha_nac, lugar_nac,
                fecha_exp, lugar_exp, roblox_id, roblox_name
         FROM usuarios WHERE discord_id = ? LIMIT 1`,
        [target.id],
      );

      if (!filas.length) {
        return interaction.editReply({
          content: `${EMOJI_DENEGADO} ${target} no tiene una cédula registrada.`,
        });
      }
      const data = filas[0];

      // Avatar de Roblox (con fallback, sin red si falla)
      const { imagen: avatar } = await cargarAvatarRoblox(data.roblox_id);

      // Plantilla (real si existe, sino se genera)
      const assetCedula = path.join(__dirname, "../assets/cedula.png");
      if (!fs.existsSync(assetCedula)) generarPlantilla(assetCedula);
      const fondo = await loadImage(assetCedula);

      const canvas = createCanvas(fondo.width, fondo.height);
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(fondo, 0, 0, canvas.width, canvas.height);

      if (avatar) {
        try { ctx.drawImage(avatar, 40, 120, 520, 520); }
        catch (e) { console.warn("[CEDULA] No se pudo dibujar el avatar:", e.message); }
      } else {
        ctx.fillStyle = "#1b262f";
        ctx.fillRect(40, 120, 520, 520);
      }

      ctx.textBaseline = "middle";
      ctx.fillStyle = "#000000";
      ctx.font = "bold 38px Times New Roman";
      ctx.fillText((data.apellidos || "SIN APELLIDO").toUpperCase(), 630, 210);
      ctx.fillText((data.nombres || "SIN NOMBRE").toUpperCase(), 630, 350);

      ctx.fillStyle = "#A81E1E";
      ctx.font = "bold 44px Courier New";
      ctx.fillText(data.nuip || "0000000000", 1200, 150);

      ctx.fillStyle = "#1A1A1A";
      ctx.font = "28px Arial";
      ctx.fillText((data.nacionalidad || "COLOMBIANA").toUpperCase(), 630, 470);
      ctx.fillText(data.fecha_nac || "01/01/2000", 630, 560);

      ctx.font = "bold 28px Arial";
      ctx.fillText((data.lugar_nac || "NO ASIGNADO").toUpperCase(), 640, 670);

      ctx.font = "bold 22px Arial";
      ctx.fillStyle = "#333333";
      ctx.fillText((data.sexo || "M").toUpperCase(), 1100, 500);

      ctx.font = "18px Arial";
      ctx.fillStyle = "#1A1A1A";
      ctx.fillText(data.fecha_exp || "01/01/2026", 640, 780);
      ctx.fillText((data.lugar_exp || "MEDELLÍN").toUpperCase(), 640, 810);

      const buffer = canvas.toBufferSync ? canvas.toBufferSync("image/png") : await canvas.toBuffer();
      const archivo = new AttachmentBuilder(buffer, { name: "cedula.png" });

      const botonCopiar = new ButtonBuilder()
        .setCustomId(`copiar_id_${interaction.id}`)
        .setLabel("Copiar NUIP")
        .setEmoji(EMOJI_COPIAR)
        .setStyle(ButtonStyle.Secondary);
      const botonRoblox = new ButtonBuilder()
        .setLabel("Perfil de Roblox")
        .setURL(`https://www.roblox.com/users/${data.roblox_id || 1}/profile`)
        .setStyle(ButtonStyle.Link)
        .setDisabled(!data.roblox_id);
      const fila = new ActionRowBuilder().addComponents(botonCopiar, botonRoblox);

      const embed = new EmbedBuilder()
        .setTitle(`${EMOJI_FORMULARIO} CÉDULA DE CIUDADANÍA DE COLOMBIA`)
        .setColor("#2F3136")
        .setDescription(
          `${EMOJI_ADMIN} **Ciudadano:** ${data.nombres || ""} ${data.apellidos || ""}\n` +
            `${EMOJI_ACEPTADO} **NUIP:** \`${data.nuip || "N/A"}\`\n` +
            `${EMOJI_ESPERA} **Discord:** ${target}`,
        )
        .setImage("attachment://cedula.png")
        .setFooter({ text: `${NOMBRE_SERVIDOR} • Sistema de identificación` })
        .setTimestamp();

      if (!interaction.channel?.isTextBased?.()) {
        throw new Error("El canal actual no permite enviar mensajes de texto.");
      }

      const mensaje = await interaction.channel.send({
        embeds: [embed],
        files: [archivo],
        components: [fila],
      });
      await interaction.deleteReply().catch(() => null);

      // Guardar el PNG SOLO si todavía no existe (evita llenar la BD con
      // 2.4 MB cada vez que se ejecuta el comando).
      const [yaGuardada] = await pool.execute(
        `SELECT cedula_imagen IS NOT NULL AS existe FROM usuarios WHERE discord_id = ? LIMIT 1`,
        [target.id],
      );
      if (yaGuardada.length && !yaGuardada[0].existe) {
        const [resultado] = await pool.execute(
          `UPDATE usuarios SET cedula_imagen = ?, cedula_imagen_url = NULL
           WHERE discord_id = ? AND cedula_imagen IS NULL`,
          [buffer, target.id],
        );
        if (resultado.affectedRows > 0) {
          console.log(`[CEDULA] PNG guardado por primera vez en MySQL para ${target.id} (${buffer.length} bytes).`);
        } else {
          console.log(`[CEDULA] Otro proceso guardó la imagen primero; no se sobrescribió.`);
        }
      } else {
        console.log(`[CEDULA] PNG ya existente; NO se vuelve a guardar para ${target.id} (ahorra ${Math.round(buffer.length/1024)} KB).`);
      }

      const colector = mensaje.createMessageComponentCollector({
        componentType: ComponentType.Button,
        time: 60000,
      });
      colector.on("collect", async (buttonInteraction) => {
        if (buttonInteraction.customId !== `copiar_id_${interaction.id}`) return;
        await buttonInteraction.reply({
          content: `${EMOJI_COPIAR} **NUIP:**\n\`\`\`text\n${data.nuip || "N/A"}\n\`\`\``,
          flags: MessageFlags.Ephemeral,
        }).catch(() => {});
      });
      colector.on("end", async () => {
        botonCopiar.setDisabled(true);
        await mensaje.edit({ components: [new ActionRowBuilder().addComponents(botonCopiar, botonRoblox)] }).catch(() => null);
      });
    } catch (error) {
      console.error("[CEDULA] Error generando o guardando imagen:", error);
      await interaction.editReply({
        content: `${EMOJI_DENEGADO} Ocurrió un error al generar la cédula: ${error.message}`,
      }).catch(() => {});
    }
  },
};
