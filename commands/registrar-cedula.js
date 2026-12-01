const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags,
} = require("discord.js");
const fs = require("fs");
const path = require("path");
const { pool } = require("../database/mysql");

const DATA_DIR = path.join(__dirname, "../data");
const JSON_PATH = path.join(DATA_DIR, "usuarios.json");
const CANAL_LOGS_ID = "1576771860454965428";
const EMOJI_ESPERA = "<:8810datetime:1538599244678692934>";
const EMOJI_ACEPTADO = "<:1507611843198451915:1538596251879219371>";
const EMOJI_DENEGADO = "<a:1485274567520948324:1549034139456380978>";
const EMOJI_ADMIN = "<a:1334651531206856755:1548832195400040488>";
const EMOJI_FORMULARIO = "<:1543355584793813002:1549408007610302527>";
const EMOJI_FORMULARIO_2 = "<:1543355638636220526:1549408009212403763>";
const NOMBRE_SERVIDOR = "「ME:RP」Medellín RP︱ER:LC";

function leerUsuariosJson() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (!fs.existsSync(JSON_PATH)) {
    return {};
  }

  try {
    return JSON.parse(fs.readFileSync(JSON_PATH, "utf8"));
  } catch (error) {
    console.error("[REGISTRAR] usuarios.json inválido:", error);
    return {};
  }
}

function guardarUsuariosJson(usuarios) {
  fs.writeFileSync(JSON_PATH, `${JSON.stringify(usuarios, null, 4)}\n`, "utf8");
}

async function crearRegistroEnMySQL(datos) {
  const conexion = await pool.getConnection();

  try {
    await conexion.beginTransaction();

    const [existentes] = await conexion.execute(
      `SELECT id, nuip
       FROM usuarios
       WHERE discord_id = ?
       LIMIT 1
       FOR UPDATE`,
      [datos.discordId],
    );

    if (existentes.length > 0) {
      return {
        existente: true,
        registro: existentes[0],
      };
    }

    const [ultimo] = await conexion.execute(
      `SELECT COALESCE(MAX(CAST(nuip AS UNSIGNED)), 1000) AS ultimo
       FROM usuarios
       FOR UPDATE`,
    );

    const nuip = String(Number(ultimo[0].ultimo) + 1);
    const fechaExpedicion = new Date();
    const dia = String(fechaExpedicion.getDate()).padStart(2, "0");
    const mes = String(fechaExpedicion.getMonth() + 1).padStart(2, "0");
    const anio = fechaExpedicion.getFullYear();
    const nombreCompleto = `${datos.nombres} ${datos.apellidos}`.trim();

    await conexion.execute(
      `INSERT INTO usuarios
        (discord_id, nuip, nombre, nombres, apellidos, sexo,
         nacionalidad, fecha_nacimiento, fecha_nac, lugar_nac,
         fecha_exp, lugar_exp, roblox_id, roblox_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        datos.discordId,
        nuip,
        nombreCompleto,
        datos.nombres,
        datos.apellidos,
        datos.sexo,
        datos.nacionalidad,
        datos.fechaNac,
        datos.fechaNac,
        datos.lugarNac,
        `${dia}/${mes}/${anio}`,
        "MEDELLÍN",
        datos.robloxId,
        datos.robloxName,
      ],
    );

    await conexion.commit();

    return {
      existente: false,
      registro: {
        discord_id: datos.discordId,
        nuip,
        nombre: nombreCompleto,
        nombres: datos.nombres,
        apellidos: datos.apellidos,
        sexo: datos.sexo,
        nacionalidad: datos.nacionalidad,
        fecha_nac: datos.fechaNac,
        lugar_nac: datos.lugarNac,
        fecha_exp: `${dia}/${mes}/${anio}`,
        lugar_exp: "MEDELLÍN",
        roblox_id: datos.robloxId,
        roblox_name: datos.robloxName,
      },
    };
  } catch (error) {
    await conexion.rollback();
    throw error;
  } finally {
    conexion.release();
  }
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("registrar-cedula")
    .setDescription("Registrar una cédula ciudadana")
    .addStringOption((option) =>
      option.setName("nombres").setDescription("Nombres").setRequired(true),
    )
    .addStringOption((option) =>
      option.setName("apellidos").setDescription("Apellidos").setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName("sexo")
        .setDescription("Sexo")
        .setRequired(true)
        .addChoices(
          { name: "Masculino", value: "MASCULINO" },
          { name: "Femenino", value: "FEMENINO" },
        ),
    )
    .addStringOption((option) =>
      option
        .setName("nacionalidad")
        .setDescription("Nacionalidad")
        .setRequired(true)
        .addChoices(
          { name: "Colombiana", value: "COLOMBIANA" },
          { name: "Extranjera", value: "EXTRANJERA" },
        ),
    )
    .addStringOption((option) =>
      option
        .setName("lugar_nac")
        .setDescription("Ciudad de nacimiento")
        .setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName("fecha_nac")
        .setDescription("Fecha de nacimiento DD/MM/AAAA")
        .setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName("roblox")
        .setDescription("Usuario de Roblox")
        .setRequired(true),
    ),

  async execute(interaction) {
    if (!interaction.deferred && !interaction.replied) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    }

    const datos = {
      discordId: interaction.user.id,
      nombres: interaction.options.getString("nombres").trim(),
      apellidos: interaction.options.getString("apellidos").trim(),
      sexo: interaction.options.getString("sexo"),
      nacionalidad: interaction.options.getString("nacionalidad"),
      lugarNac: interaction.options.getString("lugar_nac").trim(),
      fechaNac: interaction.options.getString("fecha_nac").trim(),
      robloxName: interaction.options.getString("roblox").trim(),
      robloxId: null,
    };

    try {
      const respuestaRoblox = await fetch(
        "https://users.roblox.com/v1/usernames/users",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ usernames: [datos.robloxName] }),
        },
      );

      const roblox = await respuestaRoblox.json();

      if (!roblox.data || roblox.data.length === 0) {
        return interaction.editReply({
          content: `${EMOJI_DENEGADO} No se encontró ese usuario de Roblox.`,
        });
      }

      datos.robloxId = String(roblox.data[0].id);

      const resultado = await crearRegistroEnMySQL(datos);

      if (resultado.existente) {
        return interaction.editReply({
          content: `${EMOJI_ESPERA} Ya tienes una cédula registrada en el sistema. NUIP: **${resultado.registro.nuip}**`,
        });
      }

      const registro = resultado.registro;
      const usuarios = leerUsuariosJson();

      // Se conserva temporalmente el JSON para que los comandos antiguos del bot sigan funcionando.
      usuarios[interaction.user.id] = {
        discordId: interaction.user.id,
        nombres: registro.nombres,
        apellidos: registro.apellidos,
        nuip: registro.nuip,
        sexo: registro.sexo,
        nacionalidad: registro.nacionalidad,
        lugar_nac: registro.lugar_nac,
        fecha_nac: registro.fecha_nac,
        fecha_exp: registro.fecha_exp,
        lugar_exp: registro.lugar_exp,
        robloxId: registro.roblox_id,
        robloxName: registro.roblox_name,
      };
      guardarUsuariosJson(usuarios);

      const canalLogs = interaction.client.channels.cache.get(CANAL_LOGS_ID);
      if (canalLogs) {
        await canalLogs.send({
          embeds: [
            new EmbedBuilder()
              .setTitle(`${EMOJI_FORMULARIO} NUEVO REGISTRO CIVIL`)
              .setColor("#00aaff")
              .addFields(
                {
                  name: `${EMOJI_ADMIN} Ciudadano`,
                  value: `${registro.nombres} ${registro.apellidos}`,
                },
                {
                  name: `${EMOJI_FORMULARIO_2} NUIP`,
                  value: `CC ${registro.nuip}`,
                  inline: true,
                },
                {
                  name: `${EMOJI_ACEPTADO} Discord`,
                  value: `<@${interaction.user.id}>`,
                  inline: true,
                },
                {
                  name: `${EMOJI_FORMULARIO_2} Roblox`,
                  value: registro.roblox_name,
                  inline: true,
                },
              )
              .setFooter({ text: `${NOMBRE_SERVIDOR} • Registro Civil` })
              .setTimestamp(),
          ],
        });
      }

      return interaction.editReply({
        content:
          `${EMOJI_ACEPTADO} **REGISTRO CIVIL COMPLETADO**\n\n` +
          `**Ciudadano:** ${registro.nombres} ${registro.apellidos}\n` +
          `**NUIP:** CC ${registro.nuip}\n` +
          `**Roblox:** ${registro.roblox_name}\n\n` +
          `Tu cédula ya está vinculada con la página web.`,
      });
    } catch (error) {
      console.error("[REGISTRAR] Error sincronizando cédula:", error);

      if (error.code === "ER_DUP_ENTRY") {
        return interaction.editReply({
          content: `${EMOJI_DENEGADO} Ya existe una cédula con esta cuenta de Discord o NUIP.`,
        });
      }

      return interaction.editReply({
        content: `${EMOJI_DENEGADO} No se pudo sincronizar la cédula con la base de datos. Inténtalo nuevamente.`,
      });
    }
  },
};
