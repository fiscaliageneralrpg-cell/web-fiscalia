const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags,
} = require("discord.js");
const fs = require("fs");
const path = require("path");
const { pool } = require("../mysql-helper");

const ROL_AUTORIZADO = "1561032119013351437";
const CANAL_LOGS_ID = "1576771860454965428";
const DB_PATH = path.join(__dirname, "../data/usuarios.json");

const EMOJI_ESPERA = "<:8810datetime:1538599244678692934>";
const EMOJI_ACEPTADO = "<:1507611843198451915:1538596251879219371>";
const EMOJI_DENEGADO = "<a:1485274567520948324:1549034139456380978>";
const EMOJI_ADMIN = "<a:1334651531206856755:1548832195400040488>";
const EMOJI_FORMULARIO = "<:1543355584793813002:1549408007610302527>";
const NOMBRE_SERVIDOR = "「ME:RP」Medellín RP︱ER:LC";

function normalizarId(valor) {
  return String(valor ?? "").trim();
}

function valorDiscordDelRegistro(registro) {
  if (!registro || typeof registro !== "object") return "";

  for (const campo of [
    "discordId",
    "discord_id",
    "idDiscord",
    "userId",
    "usuarioId",
    "discord",
  ]) {
    if (registro[campo] !== undefined && registro[campo] !== null) {
      return normalizarId(registro[campo]);
    }
  }

  return "";
}

function buscarRegistro(db, discordId) {
  const idBuscado = normalizarId(discordId);

  if (Array.isArray(db)) {
    const indice = db.findIndex(
      (registro) => valorDiscordDelRegistro(registro) === idBuscado,
    );

    return indice === -1
      ? null
      : { tipo: "arreglo", indice, registro: db[indice] };
  }

  if (!db || typeof db !== "object") return null;

  for (const [clave, registro] of Object.entries(db)) {
    if (
      normalizarId(clave) === idBuscado ||
      valorDiscordDelRegistro(registro) === idBuscado
    ) {
      return { tipo: "objeto", clave, registro };
    }
  }

  return null;
}

function eliminarRegistro(db, encontrado) {
  if (encontrado.tipo === "arreglo") {
    db.splice(encontrado.indice, 1);
  } else {
    delete db[encontrado.clave];
  }
}

function textoSeguro(valor, predeterminado = "N/A") {
  const texto = String(valor ?? "").trim();
  return texto || predeterminado;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("eliminar")
    .setDescription("Elimina la cédula de un ciudadano (solo Registraduría)")
    .addUserOption((option) =>
      option
        .setName("usuario")
        .setDescription("Usuario al que se le eliminará la cédula")
        .setRequired(true),
    ),

  async execute(interaction) {
    if (!interaction.deferred && !interaction.replied) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    }

    if (!interaction.member?.roles?.cache?.has(ROL_AUTORIZADO)) {
      return interaction.editReply({
        content: `${EMOJI_DENEGADO} **Acceso denegado:** no tienes el rol autorizado de la Registraduría.`,
      });
    }

    const target = interaction.options.getUser("usuario", true);
    let db = null;
    let dbOriginal = null;
    let encontrado = null;

    if (fs.existsSync(DB_PATH)) {
      try {
        db = JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
        dbOriginal = JSON.stringify(db, null, 4);
        encontrado = buscarRegistro(db, target.id);
      } catch (error) {
        console.error("[ELIMINAR] JSON inválido:", error);
        return interaction.editReply({
          content: `${EMOJI_DENEGADO} No se pudo leer \`data/usuarios.json\`.`,
        });
      }
    }

    let mysqlRegistro = null;

    try {
      const [filas] = await pool.execute(
        `SELECT * FROM usuarios WHERE discord_id = ? LIMIT 1`,
        [target.id],
      );
      mysqlRegistro = filas[0] || null;
    } catch (error) {
      console.error("[ELIMINAR] No se pudo consultar MySQL:", error);
      return interaction.editReply({
        content: `${EMOJI_DENEGADO} No se pudo consultar la base de datos MySQL.`,
      });
    }

    if (!encontrado && !mysqlRegistro) {
      return interaction.editReply({
        content: `${EMOJI_DENEGADO} **Búsqueda fallida:** ${target} no tiene una cédula registrada en JSON ni en MySQL.`,
      });
    }

    const datosEliminados = encontrado?.registro || mysqlRegistro || {};
    const nuipEliminado = textoSeguro(
      datosEliminados.nuip || datosEliminados.cedula,
    );
    const nombreCiudadano =
      `${textoSeguro(datosEliminados.nombres, "")} ${textoSeguro(datosEliminados.apellidos, "")}`.trim() ||
      datosEliminados.nombre ||
      target.username;

    // Primero se elimina de MySQL, que es la base que consulta la web.
    try {
      await pool.execute(`DELETE FROM usuarios WHERE discord_id = ?`, [
        target.id,
      ]);
    } catch (error) {
      console.error("[ELIMINAR] No se pudo eliminar de MySQL:", error);
      return interaction.editReply({
        content: `${EMOJI_DENEGADO} No se pudo eliminar la cédula de MySQL. No se modificó el JSON.`,
      });
    }

    // Después se elimina del JSON para mantener funcionando los comandos antiguos.
    if (encontrado) {
      eliminarRegistro(db, encontrado);

      try {
        fs.writeFileSync(DB_PATH, `${JSON.stringify(db, null, 4)}\n`, "utf8");
      } catch (error) {
        console.error("[ELIMINAR] No se pudo guardar el JSON:", error);

        // Intento de restauración del JSON si MySQL ya fue eliminado.
        if (dbOriginal !== null) {
          fs.writeFileSync(DB_PATH, `${dbOriginal}\n`, "utf8");
        }

        return interaction.editReply({
          content: `${EMOJI_DENEGADO} MySQL fue actualizado, pero no se pudo guardar el JSON. Revisa el archivo antes de repetir.`,
        });
      }
    }

    const embedRespuesta = new EmbedBuilder()
      .setTitle(`${EMOJI_DENEGADO} REGISTRO CIVIL ANULADO`)
      .setDescription(
        `${EMOJI_ACEPTADO} Se removió la cédula de **${target.username}** de MySQL y JSON.`,
      )
      .addFields(
        {
          name: `${EMOJI_FORMULARIO} NUIP anulado`,
          value: `\`CC ${nuipEliminado}\``,
          inline: true,
        },
        {
          name: `${EMOJI_ADMIN} Responsable`,
          value: interaction.user.toString(),
          inline: true,
        },
      )
      .setColor("#EB001B")
      .setFooter({ text: `${NOMBRE_SERVIDOR} • Registraduría` })
      .setTimestamp();

    await interaction.editReply({ embeds: [embedRespuesta] });

    try {
      const canalLogs = await interaction.client.channels
        .fetch(CANAL_LOGS_ID)
        .catch(() => null);

      if (!canalLogs || typeof canalLogs.send !== "function") return;

      const embedLog = new EmbedBuilder()
        .setTitle(`${EMOJI_ESPERA} ALERTA: CÉDULA ANULADA`)
        .setColor("#720000")
        .setThumbnail(target.displayAvatarURL({ dynamic: true, size: 256 }))
        .addFields(
          {
            name: `${EMOJI_ADMIN} Ciudadano`,
            value: `\`${nombreCiudadano.toUpperCase()}\``,
            inline: true,
          },
          {
            name: `${EMOJI_FORMULARIO} NUIP eliminado`,
            value: `\`CC ${nuipEliminado}\``,
            inline: true,
          },
          {
            name: "🎮 Roblox ID",
            value: `\`${textoSeguro(datosEliminados.robloxId || datosEliminados.roblox_id)}\``,
            inline: true,
          },
          {
            name: `${EMOJI_ADMIN} Staff responsable`,
            value: `${interaction.user} (\`${interaction.user.id}\`)`,
          },
          {
            name: `${EMOJI_FORMULARIO} Discord ID ciudadano`,
            value: `\`${target.id}\``,
          },
        )
        .setFooter({ text: `${NOMBRE_SERVIDOR} • Auditoría de Registro Civil` })
        .setTimestamp();

      await canalLogs.send({ embeds: [embedLog] });
    } catch (error) {
      console.error("[ELIMINAR] Error enviando log:", error);
    }
  },
};
