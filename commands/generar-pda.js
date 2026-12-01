const {
  SlashCommandBuilder,
  AttachmentBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} = require("discord.js");
const { Canvas, loadImage } = require("skia-canvas");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { pool } = require("../database/mysql");
let ROL_BOMBEROS = "";
let ROLES_POLICIA = [
  "1561032118975598743", // Policía Nacional de Colombia
  "1561032118975598744", // COPES
  "1561032118975598745", // Ejército Nacional
  "1561032118975598746", // Fiscalía General
  "1561032118966947904", // INPEC
  "1561032118966947905", // Cruz Roja
  "1561032118966947906", // Defensa Civil
  "1500310263960834200", // legacy
  "1500310124181323786",
  "1500310980675244112",
  "1500310467254423552",
];
let leerAlertasVigentes = () => [];
try {
  ({
    ROL_BOMBEROS,
    ROLES_POLICIA,
    leerAlertasVigentes,
  } = require("../utils/alertas"));
} catch {
  console.warn(
    "[PDA] utils/alertas.js no disponible; se usarán los roles policiales integrados.",
  );
}

const ROL_POLICIA = "1500310263960834200";
const ROL_FISCALIA = "1500310980675244112";
const DB_PATH = path.join(__dirname, "../data/usuarios.json");
const PDA_PATH = path.join(__dirname, "../assets/dashboard.webp");
const CEDULA_PATH = path.join(__dirname, "../assets/cedula.png");
const CANAL_ARRESTOS = "1539310402289016842";
const ROL_ARRESTADO = "1508701842861985883";
const ARRESTOS_PATH = path.join(__dirname, "../data/arrestos.json");
const ANTECEDENTES_PATH = path.join(__dirname, "../data/antecedentes.json");
const VEHICULOS_PATH = path.join(__dirname, "../data/vehiculos.json");
const EMOJI_CEDULA = { id: "1538595450326614086", name: "1507612116742438992" };
const EMOJI_ARRESTAR = {
  id: "1538595451094310913",
  name: "1529167307576705024",
};
const EMOJI_ARRESTAR_TEXT = "<:1529167307576705024:1538595451094310913>";
const EMOJI_CAMARA_TEXT = "<:95178camera:1538597785882992740>";
const EMOJI_SELECCION = "<:1527688469466448022:1538595862211465248>";
const EMOJI_CONFIRMAR = "<:1507611843198451915:1538596251879219371>";
const EMOJI_ANTECEDENTES = "<a:1507612226654175295:1538595454034509884>";
const EMOJI_CEDULA_TEXT = "<:1507612116742438992:1538595450326614086>";
const EMOJI_MULTA_TEXT = "<:1529167307576705024:1538595451094310913>";

// Máximo de caracteres que Discord permite en el "value" de un field de embed.
// Se usa un margen de seguridad (1000 en vez de 1024) para no rozar el límite exacto.
const LIMITE_FIELD_EMBED = 1000;

const pendientesArresto =
  global.__pendientesArresto || (global.__pendientesArresto = new Map());
function crearArrestoPendiente(oficialId, datos) {
  const clave = String(oficialId);
  const pendiente = {
    ...datos,
    oficialId: clave,
    creadoEn: Date.now(),
    expiraEn: Date.now() + 5 * 60 * 1000,
  };
  pendientesArresto.set(clave, pendiente);
  setTimeout(
    () => {
      if (pendientesArresto.get(clave) === pendiente)
        pendientesArresto.delete(clave);
    },
    5 * 60 * 1000,
  ).unref?.();
  return pendiente;
}
const CONVERSION_PRISION = 300;
const ARTICULOS = {
  "AC-01": ["Homicidio simple", 10, true],
  "AC-02": ["Homicidio culposo", 4.5, true],
  "AC-03": ["Lesiones personales graves", 6, true],
  "AC-04": ["Lesiones leves", 2, false],
  "AC-05": ["Amenazas de muerte", 1.5, true],
  "AC-2.1": ["Intento de homicidio", 8, true],
  "AC-06": ["Hurto simple", 3, true],
  "AC-07": ["Hurto calificado", 6.5, true],
  "AC-08": ["Estafa", 4.5, true],
  "AC-09": ["Daño en bien ajeno", 2, true],
  "AC-10": ["Extorsión", 8, true],
  "AC-11": ["Secuestro simple", 10, true],
  "AC-12": ["Privación ilegal de la libertad", 4.5, true],
  "AC-13": ["Amenaza", 1.5, false],
  "AC-14": ["Chantaje", 3.5, true],
  "AC-15": ["Acoso", 1.5, true],
  "AC-16": ["Porte ilegal de armas", 6, true],
  "AC-17": ["Fabricación o tráfico de armas", 8, true],
  "AC-18": ["Explosivos no autorizados", 6.5, true],
  "AC-19": ["Concierto para delinquir", 8, true],
  "AC-20": ["Perturbación del orden público", 3.5, true],
  "AC-21": ["Cohecho (soborno)", 4.5, true],
  "AC-22": ["Peculado", 6.5, true],
  "AC-23": ["Abuso de autoridad", 3.5, true],
  "AC-24": ["Prevaricato", 6, true],
  "AC-25": ["Falsedad en documento público", 6, true],
  "AC-26": ["Conducción en estado de embriaguez", 2, true],
  "AC-27": ["Transporte de contrabando", 8, true],
  "AC-28": ["Conducción temeraria", 2, true],
  "AC-29": ["Fuga en accidente de tránsito", 3, true],
  "AC-29.1": ["Fuga de la justicia", 6, true],
  "AC-30": ["Transporte ilegal de armas o drogas", 8, true],
  "AC-31": ["Tráfico de estupefacientes", 10, true],
  "AC-32": ["Porte de estupefacientes", 4.5, true],
  "AC-32.1": ["Porte de prendas militares", 6, true],
  "AC-33": ["Cultivo ilícito", 6, true],
  "AC-34": ["Distribución de drogas", 7.5, true],
  "AC-35": ["Consumo en vía pública", 1.5, false],
  "AC-36": ["Acceso no autorizado a sistemas", 3.5, true],
  "AC-37": ["Hurto de datos personales", 4.5, true],
  "AC-38": ["Estafa electrónica", 6, true],
  "AC-39": ["Daño informático", 3.5, true],
  "AC-40": ["Suplantación de identidad", 2, true],
  "AC-41": ["Desacato a la autoridad", 1.5, false],
  "AC-42": ["Fuga de presos", 5, true],
  "AC-43": ["Obstrucción a la justicia", 4.5, true],
  "AC-44": ["Soborno a testigos", 3.5, true],
  "AC-45": ["Asociación ilícita", 6, true],
};

function leerLista(ruta) {
  if (!fs.existsSync(ruta)) return [];
  const texto = fs.readFileSync(ruta, "utf8").trim();
  if (!texto) return [];
  const datos = JSON.parse(texto);
  if (Array.isArray(datos))
    return datos.flatMap((item) => (Array.isArray(item) ? item : [item]));
  return Object.values(datos).flatMap((item) =>
    Array.isArray(item) ? item : [item],
  );
}
function guardarArrestoCompleto(registro) {
  const arrestos = leerLista(ARRESTOS_PATH);
  arrestos.push(registro);
  fs.mkdirSync(path.dirname(ARRESTOS_PATH), { recursive: true });
  fs.writeFileSync(ARRESTOS_PATH, JSON.stringify(arrestos, null, 2));
  const antecedentes = leerLista(ANTECEDENTES_PATH);
  antecedentes.push({
    arrestoId: registro.id,
    discordId: registro.discordId,
    nuip: registro.nuip,
    ciudadano: registro.ciudadano,
    delitos: registro.delitos,
    fecha: registro.fecha,
    fotoUrl: registro.fotoUrl,
  });
  fs.writeFileSync(ANTECEDENTES_PATH, JSON.stringify(antecedentes, null, 2));
}
async function iniciarBusquedaVehiculo(boton, usuarios, oficialId) {
  const modal = new ModalBuilder()
    .setCustomId(`pda_vehiculo_${boton.id}`)
    .setTitle("Buscar vehículo por placa");
  const campo = new TextInputBuilder()
    .setCustomId("placa")
    .setLabel("Placa del vehículo")
    .setPlaceholder("Ejemplo: ABC-123")
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(10);
  modal.addComponents(new ActionRowBuilder().addComponents(campo));
  await boton.showModal(modal);
  const enviado = await boton
    .awaitModalSubmit({
      time: 60000,
      filter: (i) =>
        i.customId === `pda_vehiculo_${boton.id}` && i.user.id === oficialId,
    })
    .catch(() => null);
  if (!enviado) return;
  await enviado.deferReply({ flags: [MessageFlags.Ephemeral] });
  const placa = enviado.fields.getTextInputValue("placa").trim().toUpperCase();
  const vehiculo = leerLista(VEHICULOS_PATH).find(
    (registro) =>
      String(registro.placa || "")
        .trim()
        .toUpperCase() === placa,
  );
  if (!vehiculo)
    return enviado.editReply({
      content: `❌ No existe un vehículo registrado con la placa **${placa}**.`,
    });
  const propietarioId = String(
    vehiculo.discordId || vehiculo.propietarioId || vehiculo.ownerId || "",
  );
  const propietario = usuarios[propietarioId] || {};
  const nombre =
    `${propietario.nombres || ""} ${propietario.apellidos || ""}`.trim() ||
    "Sin propietario vinculado";
  const embed = new EmbedBuilder()
    .setColor(0x1976d2)
    .setTitle("🚘 Consulta policial de vehículo")
    .setDescription("**Resultado de búsqueda por placa**")
    .addFields(
      {
        name: "👤 Propietario",
        value: `${nombre}${propietarioId ? `\n<@${propietarioId}>` : ""}`,
        inline: true,
      },
      { name: "🪪 NUIP", value: String(propietario.nuip || "—"), inline: true },
      {
        name: "🔖 Placa",
        value: `**${vehiculo.placa || placa}**`,
        inline: true,
      },
      {
        name: "🚗 Modelo",
        value: String(vehiculo.modelo || vehiculo.nombre || "No registrado"),
        inline: true,
      },
      {
        name: "📋 Detalles",
        value: Object.keys(vehiculo.detalles || {}).length
          ? JSON.stringify(vehiculo.detalles).slice(0, 1024)
          : "Sin detalles adicionales.",
        inline: false,
      },
    )
    .setFooter({ text: "PDA Fuerza Pública • Consulta de placa" })
    .setTimestamp();
  return enviado.editReply({ embeds: [embed] });
}

async function iniciarArrestoDentroPda(boton, usuarios, oficialId) {
  const modal = new ModalBuilder()
    .setCustomId(`arresto_nuip_${boton.id}`)
    .setTitle("Registrar arresto");
  const campo = new TextInputBuilder()
    .setCustomId("nuip")
    .setLabel("NUIP del ciudadano")
    .setPlaceholder("Ejemplo: 1000")
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(20);
  modal.addComponents(new ActionRowBuilder().addComponents(campo));
  await boton.showModal(modal);
  const enviado = await boton
    .awaitModalSubmit({
      time: 60000,
      filter: (i) =>
        i.customId === `arresto_nuip_${boton.id}` && i.user.id === oficialId,
    })
    .catch(() => null);
  if (!enviado) return;
  await enviado.deferReply({ flags: [MessageFlags.Ephemeral] });
  const nuip = enviado.fields.getTextInputValue("nuip").trim();
  const encontrado = Object.entries(usuarios).find(
    ([, u]) => String(u.nuip ?? "").trim() === nuip,
  );
  if (!encontrado)
    return enviado.editReply({
      content: "❌ No existe una persona con ese NUIP.",
    });
  const [discordId, ciudadano] = encontrado;
  const opciones = Object.entries(ARTICULOS).map(([codigo, [delito]]) =>
    new StringSelectMenuOptionBuilder()
      .setLabel(`${codigo} - ${delito}`.slice(0, 100))
      .setValue(codigo),
  );
  const filas = [];
  for (let i = 0; i < opciones.length; i += 25)
    filas.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`arresto_delitos_${boton.id}_${i}`)
          .setPlaceholder("Selecciona uno o varios delitos")
          .setMinValues(0)
          .setMaxValues(Math.min(25, opciones.length - i))
          .addOptions(opciones.slice(i, i + 25)),
      ),
    );
  const confirmar = new ButtonBuilder()
    .setCustomId(`arresto_confirmar_${boton.id}`)
    .setLabel("Confirmar arresto")
    .setEmoji(EMOJI_CONFIRMAR)
    .setStyle(ButtonStyle.Danger);
  const agregar = new ButtonBuilder()
    .setCustomId(`arresto_agregar_${boton.id}`)
    .setLabel("Agregar otro antecedente")
    .setEmoji(EMOJI_SELECCION)
    .setStyle(ButtonStyle.Success);
  const botonesArresto = new ActionRowBuilder().addComponents(
    confirmar,
    agregar,
  );
  const seleccionEmbed = new EmbedBuilder()
    .setColor(0xb71c1c)
    .setTitle(`${EMOJI_SELECCION} Selección de antecedentes`)
    .setDescription(
      `**Ciudadano:** ${ciudadano.nombres || ""} ${ciudadano.apellidos || ""}\n**NUIP:** ${nuip}\n\nElige los delitos que deseas registrar. Puedes agregar más antes de confirmar.`,
    )
    .setFooter({ text: "Registro policial • Selección protegida" });
  const respuesta = await enviado.editReply({
    content: "",
    embeds: [seleccionEmbed],
    components: [...filas, botonesArresto],
  });
  const seleccionados = new Set();
  let seleccionFinalizada = false;
  const colector = respuesta.createMessageComponentCollector({
    time: 180000,
    filter: (i) =>
      i.user.id === oficialId &&
      (i.customId.startsWith(`arresto_delitos_${boton.id}_`) ||
        i.customId === `arresto_confirmar_${boton.id}` ||
        i.customId === `arresto_agregar_${boton.id}`),
  });
  colector.on("collect", async (c) => {
    if (c.customId.startsWith(`arresto_delitos_${boton.id}_`)) {
      if (seleccionFinalizada)
        return c.reply({
          content:
            "ℹ️ Los antecedentes ya fueron seleccionados. Continúa con la confirmación del arresto.",
          flags: [MessageFlags.Ephemeral],
        });
      const repetidos = c.values.filter((v) => seleccionados.has(v));
      const nuevos = c.values.filter((v) => !seleccionados.has(v));
      if (repetidos.length && !nuevos.length)
        return c.reply({
          content: `⚠️ Este delito ya está agregado: **${repetidos.join(", ")}**. Elige otro diferente.`,
          flags: [MessageFlags.Ephemeral],
        });
      nuevos.forEach((v) => seleccionados.add(v));
      seleccionFinalizada = true;
      const resumen = [...seleccionados]
        .map((codigo) => `• **${codigo}** — ${ARTICULOS[codigo][0]}`)
        .join("\n");
      const resumenEmbed = new EmbedBuilder()
        .setColor(0xb71c1c)
        .setTitle(`${EMOJI_CONFIRMAR} Antecedentes seleccionados`)
        .setDescription(
          `${resumen}\n\nPuedes confirmar el arresto o agregar otro antecedente.`,
        )
        .setFooter({ text: "La selección se conservará hasta confirmar" });
      await c.update({
        content: "",
        embeds: [resumenEmbed],
        components: [new ActionRowBuilder().addComponents(confirmar, agregar)],
      });
      if (repetidos.length)
        return c.followUp({
          content: `⚠️ Este delito ya está agregado: **${repetidos.join(", ")}**. Los delitos nuevos sí fueron añadidos.`,
          flags: [MessageFlags.Ephemeral],
        });
      return;
    }
    if (c.customId === `arresto_agregar_${boton.id}`) {
      seleccionFinalizada = false;
      const resumen = seleccionados.size
        ? [...seleccionados]
            .map((codigo) => `• **${codigo}** — ${ARTICULOS[codigo][0]}`)
            .join("\n")
        : "Todavía no has seleccionado antecedentes.";
      const agregarEmbed = new EmbedBuilder()
        .setColor(0xb71c1c)
        .setTitle(`${EMOJI_SELECCION} Agregar otro antecedente`)
        .setDescription(
          `${resumen}\n\nSelecciona otro delito. Los anteriores se conservarán.`,
        );
      return c.update({
        content: "",
        embeds: [agregarEmbed],
        components: [
          ...filas,
          new ActionRowBuilder().addComponents(confirmar, agregar),
        ],
      });
    }
    if (!seleccionados.size)
      return c.reply({
        content: "❌ Selecciona al menos un antecedente antes de confirmar.",
        flags: [MessageFlags.Ephemeral],
      });
    const esperaEmbed = new EmbedBuilder()
      .setColor(0xb71c1c)
      .setTitle(`${EMOJI_ARRESTAR_TEXT} Arresto en proceso`)
      .setDescription(
        "Usa **/subir-foto-arresto** para adjuntar la evidencia. El arresto quedará pendiente hasta recibir la foto.",
      );
    await c.update({ content: "", embeds: [esperaEmbed], components: [] });
    const delitos = [...seleccionados].map((codigo) => ({
      codigo,
      delito: ARTICULOS[codigo][0],
      prision: ARTICULOS[codigo][1] * CONVERSION_PRISION,
      antecedente: ARTICULOS[codigo][2],
    }));
    const pendiente = crearArrestoPendiente(oficialId, {
      id: `AR-${Date.now()}`,
      discordId,
      nuip,
      ciudadano:
        `${ciudadano.nombres || ""} ${ciudadano.apellidos || ""}`.trim(),
      oficialId,
      delitos,
      prisionSegundos: delitos.reduce((s, d) => s + d.prision, 0),
      canalId: boton.channelId,
      guildId: boton.guildId,
    });
    const pendienteEmbed = new EmbedBuilder()
      .setColor(0xb71c1c)
      .setTitle(`${EMOJI_ARRESTAR_TEXT} Arresto en proceso`)
      .setDescription(
        `${EMOJI_CAMARA_TEXT} **Evidencia fotográfica pendiente**\n\nAhora usa el comando **/subir-foto-arresto** y adjunta la evidencia. Este mensaje solo lo puedes ver tú. El arresto vence en 5 minutos.`,
      )
      .addFields(
        {
          name: "Ciudadano",
          value: `**${pendiente.ciudadano}**`,
          inline: true,
        },
        { name: "NUIP", value: `**${nuip}**`, inline: true },
        {
          name: `${EMOJI_SELECCION} Delitos registrados`,
          value: delitos
            .map((d) => `• ${d.delito}`)
            .join("\n")
            .slice(0, 1024),
          inline: false,
        },
      )
      .setFooter({
        text: "Sistema PDA • El arresto se completará al recibir la evidencia",
      });
    await enviado.editReply({
      content: "",
      embeds: [pendienteEmbed],
      components: [],
    });
  });
}

// ---------------------------------------------------------------------------
// Consulta de antecedentes/comparendos por NUIP (botón "Antecedentes" de la PDA)
// ---------------------------------------------------------------------------
const MULTAS_PATH = path.join(__dirname, "../data/multas.json");

function esMultaAntecedente(registro) {
  return (
    registro.tipo === "multa" ||
    registro.tipo === "comparendo" ||
    Boolean(
      registro.multaId ||
      registro.placa ||
      registro.saldoPendiente !== undefined,
    )
  );
}
function valorPendienteAntecedente(registro) {
  const valor =
    registro.saldoPendiente !== undefined
      ? registro.saldoPendiente
      : registro.totalMulta;
  return Math.max(0, Number(valor || 0));
}
function fechaBonitaAntecedente(fecha) {
  const valor = new Date(fecha);
  if (Number.isNaN(valor.getTime())) return String(fecha || "No registrada");
  return valor.toLocaleString("es-CO", {
    dateStyle: "long",
    timeStyle: "short",
  });
}
function obtenerRegistrosPorNuip(nuip) {
  const nuipTexto = String(nuip ?? "").trim();
  let discordId = null;
  try {
    const usuarios = fs.existsSync(DB_PATH)
      ? JSON.parse(fs.readFileSync(DB_PATH, "utf8"))
      : {};
    const encontrado = Object.entries(usuarios).find(
      ([, usuario]) => String(usuario?.nuip ?? "").trim() === nuipTexto,
    );
    discordId = encontrado?.[0] || null;
  } catch (error) {
    console.error(
      "[PDA ANTECEDENTES] No se pudo leer usuarios.json:",
      error.message,
    );
  }
  const pertenece = (registro) =>
    String(registro.nuip ?? "").trim() === nuipTexto ||
    (discordId &&
      String(
        registro.discordId ||
          registro.discord_id ||
          registro.userId ||
          registro.usuarioId ||
          "",
      ) === String(discordId));
  const arrestos = leerLista(ARRESTOS_PATH).filter(pertenece);
  const antecedentes = leerLista(ANTECEDENTES_PATH).filter(
    (registro) =>
      pertenece(registro) &&
      (!registro.arrestoId ||
        !arrestos.some(
          (arresto) => String(arresto.id) === String(registro.arrestoId),
        )),
  );
  return [...arrestos, ...antecedentes];
}

/**
 * Construye la línea de texto (con formato) de un registro individual.
 */
function construirLineaAntecedente(registro, indiceGlobal) {
  const delitos =
    (registro.delitos || []).map((d) => d.delito || d.codigo).join(", ") ||
    "Registro administrativo";
  const etiqueta = esMultaAntecedente(registro)
    ? `${EMOJI_MULTA_TEXT} Comparendo`
    : `${EMOJI_ANTECEDENTES} Arresto`;
  const pago = esMultaAntecedente(registro)
    ? `\n> Estado: **${valorPendienteAntecedente(registro) > 0 ? "Pendiente de pago" : "Pagada"}**`
    : "";
  return `**${indiceGlobal + 1}.** ${etiqueta}\n> ${delitos.slice(0, 180)}\n> Fecha: ${fechaBonitaAntecedente(registro.fecha)}${pago}`;
}

/**
 * Agrupa los registros en "páginas" de forma dinámica: cada página cabe
 * completa dentro del límite de un field de embed (1024 caracteres),
 * sin importar cuántos delitos tenga cada registro. Esto evita el error
 * "CombinedPropertyError / lengthLessThanOrEqual" cuando registros con
 * muchos delitos concatenados hacen que el texto supere el límite de Discord.
 */
function paginarRegistrosAntecedentes(registros) {
  const lineas = registros.map((registro, indiceGlobal) => ({
    registro,
    indiceGlobal,
    texto: construirLineaAntecedente(registro, indiceGlobal),
  }));

  const paginas = [];
  let paginaActual = [];
  let longitudActual = 0;

  for (const linea of lineas) {
    // +2 por el separador "\n\n" que se usa al unir las líneas de una página.
    const costo = linea.texto.length + (paginaActual.length ? 2 : 0);

    if (paginaActual.length && longitudActual + costo > LIMITE_FIELD_EMBED) {
      paginas.push(paginaActual);
      paginaActual = [];
      longitudActual = 0;
    }

    // Si una sola línea ya excede el límite (caso extremo), se trunca
    // para que nunca rompa la validación de Discord.
    if (linea.texto.length > LIMITE_FIELD_EMBED) {
      linea.texto = linea.texto.slice(0, LIMITE_FIELD_EMBED - 1) + "…";
    }

    paginaActual.push(linea);
    longitudActual += linea.texto.length + (paginaActual.length > 1 ? 2 : 0);
  }

  if (paginaActual.length || !paginas.length) paginas.push(paginaActual);
  return paginas;
}

function construirEmbedAntecedentesNuip(
  registros,
  pagina,
  nuipBuscado,
  paginasPrecalculadas,
) {
  const paginas =
    paginasPrecalculadas || paginarRegistrosAntecedentes(registros);
  const totalPaginas = paginas.length;
  const paginaSegura = Math.min(Math.max(pagina, 1), totalPaginas);
  const itemsPagina = paginas[paginaSegura - 1] || [];

  const embed = new EmbedBuilder()
    .setColor(0x7f1d1d)
    .setTitle(`${EMOJI_ANTECEDENTES} Antecedentes del NUIP ${nuipBuscado}`)
    .setDescription(
      "Consulta policial de antecedentes y comparendos del ciudadano.",
    )
    .setFooter({
      text: `Total de registros: ${registros.length} • Página ${paginaSegura}/${totalPaginas}`,
    })
    .setTimestamp();

  if (!registros.length) {
    embed.addFields({
      name: `${EMOJI_CEDULA_TEXT} Registros`,
      value: "No se encontraron registros.",
    });
  } else {
    const valorField = itemsPagina
      .map((l) => l.texto)
      .join("\n\n")
      .slice(0, 1024);
    embed.addFields(
      {
        name: `${EMOJI_CEDULA_TEXT} Registros encontrados (página ${paginaSegura}/${totalPaginas})`,
        value: valorField || "Sin datos.",
      },
      {
        name: `${EMOJI_ANTECEDENTES} Menú de consulta`,
        value:
          "Elige un registro en el menú desplegable para abrir sus detalles.",
      },
    );
  }

  return { embed, paginaSegura, totalPaginas, itemsPagina, paginas };
}

function construirComponentesAntecedentesNuip(
  customIdBase,
  itemsPagina,
  paginaSegura,
  totalPaginas,
) {
  const filas = [];

  if (itemsPagina.length) {
    const opcionesMenu = itemsPagina.map(({ registro, indiceGlobal }) => {
      const delitos =
        (registro.delitos || []).map((d) => d.delito || d.codigo).join(", ") ||
        "Registro administrativo";
      return new StringSelectMenuOptionBuilder()
        .setLabel(
          `${indiceGlobal + 1}. ${esMultaAntecedente(registro) ? "Comparendo" : "Arresto"} — ${delitos.slice(0, 70)}`.slice(
            0,
            100,
          ),
        )
        .setDescription(
          `${fechaBonitaAntecedente(registro.fecha).slice(0, 70)}${esMultaAntecedente(registro) ? ` • ${valorPendienteAntecedente(registro) > 0 ? "Pendiente" : "Pagada"}` : ""}`.slice(
            0,
            100,
          ),
        )
        .setValue(String(indiceGlobal));
    });
    const menu = new StringSelectMenuBuilder()
      .setCustomId(`${customIdBase}_info`)
      .setPlaceholder("Selecciona un registro para ver detalles")
      .addOptions(opcionesMenu);
    filas.push(new ActionRowBuilder().addComponents(menu));
  }

  if (totalPaginas > 1) {
    const anterior = new ButtonBuilder()
      .setCustomId(`${customIdBase}_prev`)
      .setLabel("◀ Anterior")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(paginaSegura <= 1);
    const siguiente = new ButtonBuilder()
      .setCustomId(`${customIdBase}_next`)
      .setLabel("Siguiente ▶")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(paginaSegura >= totalPaginas);
    filas.push(new ActionRowBuilder().addComponents(anterior, siguiente));
  }

  return filas;
}

function construirDetalleEmbedAntecedente(registro) {
  const delitos =
    (registro.delitos || [])
      .map((d) => `• ${d.codigo || ""} ${d.delito || "Sin descripción"}`)
      .join("\n") || "No especificados";
  const multa = esMultaAntecedente(registro);
  const pendiente = valorPendienteAntecedente(registro);
  const detalle = new EmbedBuilder()
    .setColor(multa ? 0xb71c1c : 0x8b0000)
    .setTitle(
      `${multa ? EMOJI_MULTA_TEXT : "🚨"} ${multa ? "Información completa del comparendo" : "Arresto registrado"}`,
    )
    .setDescription(
      multa
        ? "Registro oficial de tránsito."
        : "Se ha registrado oficialmente un nuevo arresto en el sistema de la policía metropolitana de aburra.",
    )
    .addFields(
      {
        name: `${EMOJI_CEDULA_TEXT} Ciudadano`,
        value: `${registro.discordId ? `<@${registro.discordId}>\n` : ""}${registro.ciudadano || "No registrado"}`,
        inline: true,
      },
      {
        name: "NUIP",
        value: String(registro.nuip || "No registrado"),
        inline: true,
      },
      {
        name: "Fecha y hora",
        value: fechaBonitaAntecedente(registro.fecha),
        inline: false,
      },
      ...(multa
        ? [
            {
              name: "Placa",
              value: registro.placa || "Sin placa",
              inline: true,
            },
            {
              name: "Vehículo",
              value: registro.vehiculo || "No registrado",
              inline: true,
            },
            {
              name: "Valor total",
              value: `$${Number(registro.totalMulta || pendiente).toLocaleString("es-CO")}`,
              inline: true,
            },
            {
              name: "Saldo pendiente",
              value: `$${pendiente.toLocaleString("es-CO")}`,
              inline: true,
            },
            {
              name: "Estado",
              value: pendiente > 0 ? "Pendiente de pago" : "Pagada",
              inline: true,
            },
          ]
        : [
            {
              name: "🛡️ Oficial",
              value: registro.oficialId
                ? `<@${registro.oficialId}>`
                : "No registrado",
              inline: true,
            },
            {
              name: "⏱️ Tiempo de prisión",
              value: `${Math.ceil(Number(registro.prisionSegundos || 0) / 60)} minutos`,
              inline: true,
            },
            {
              name: "🆔 Registro",
              value: String(registro.id || registro.arrestoId || "No registrado"),
              inline: true,
            },
          ]),
      {
        name: `${EMOJI_ANTECEDENTES} Infracciones y antecedentes`,
        value: delitos.slice(0, 1024),
        inline: false,
      },
    )
    .setFooter({
      text: multa
        ? "Sistema judicial y de tránsito"
        : "Sistema judicial • Evidencia adjunta al registro",
    })
    .setTimestamp();
  if (registro.fotoUrl) detalle.setImage(registro.fotoUrl);
  return detalle;
}

/** Modal + consulta paginada (dinámica, respetando el límite de 1024 por field) de antecedentes/comparendos por NUIP. */
async function iniciarConsultaAntecedentesPorNuip(boton, oficialId) {
  const modal = new ModalBuilder()
    .setCustomId(`antecedentes_nuip_modal_${boton.id}`)
    .setTitle("Consultar antecedentes por NUIP");
  const campoNuip = new TextInputBuilder()
    .setCustomId("nuip")
    .setLabel("NUIP del ciudadano")
    .setPlaceholder("Ejemplo: 1000")
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(20);
  modal.addComponents(new ActionRowBuilder().addComponents(campoNuip));
  await boton.showModal(modal);

  const enviado = await boton
    .awaitModalSubmit({
      time: 60000,
      filter: (i) =>
        i.customId === `antecedentes_nuip_modal_${boton.id}` &&
        i.user.id === oficialId,
    })
    .catch(() => null);
  if (!enviado) return;

  await enviado.deferReply({ flags: [MessageFlags.Ephemeral] });
  const nuipBuscado = enviado.fields.getTextInputValue("nuip").trim();
  const registros = obtenerRegistrosPorNuip(nuipBuscado);
  if (!registros.length) {
    return enviado.editReply({
      content: `❌ No se encontraron antecedentes ni comparendos para el NUIP **${nuipBuscado}**.`,
    });
  }

  const customIdBase = `antecedentes_pda_${boton.id}`;
  // Las páginas se calculan una sola vez: el agrupado depende del contenido
  // de los registros, no de la página que se esté mostrando.
  const paginas = paginarRegistrosAntecedentes(registros);
  let pagina = 1;
  const render = (paginaSolicitada) => {
    const { embed, paginaSegura, totalPaginas, itemsPagina } =
      construirEmbedAntecedentesNuip(
        registros,
        paginaSolicitada,
        nuipBuscado,
        paginas,
      );
    pagina = paginaSegura;
    const componentes = construirComponentesAntecedentesNuip(
      customIdBase,
      itemsPagina,
      paginaSegura,
      totalPaginas,
    );
    return { embed, componentes };
  };

  const primero = render(pagina);
  await enviado.editReply({
    content: "",
    embeds: [primero.embed],
    components: primero.componentes,
  });
  const mensajeConsulta = await enviado.fetchReply();

  const colectorConsulta = mensajeConsulta.createMessageComponentCollector({
    time: 180000,
    filter: (i) =>
      i.user.id === oficialId &&
      (i.customId === `${customIdBase}_prev` ||
        i.customId === `${customIdBase}_next` ||
        i.customId === `${customIdBase}_info`),
  });

  colectorConsulta.on("collect", async (i) => {
    if (
      i.customId === `${customIdBase}_prev` ||
      i.customId === `${customIdBase}_next`
    ) {
      pagina += i.customId.endsWith("_next") ? 1 : -1;
      const resultado = render(pagina);
      return i.update({
        embeds: [resultado.embed],
        components: resultado.componentes,
      });
    }
    const registro = registros[Number(i.values?.[0])];
    if (!registro)
      return i.reply({
        content: "❌ Ese registro ya no está disponible.",
        flags: [MessageFlags.Ephemeral],
      });
    return i.update({
      embeds: [construirDetalleEmbedAntecedente(registro)],
      components: [],
    });
  });

  colectorConsulta.on("end", () => {
    mensajeConsulta.edit({ components: [] }).catch(() => {});
  });
}

/**
 * Construye el embed paginado de alertas 911 (10 por página) para un
 * conjunto de alertas ya filtrado según los roles del oficial que consulta.
 */
function construirEmbedAlertas(alertas, pagina) {
  const POR_PAGINA = 10;
  const totalPaginas = Math.max(1, Math.ceil(alertas.length / POR_PAGINA));
  const paginaSegura = Math.min(Math.max(pagina, 1), totalPaginas);
  const inicio = (paginaSegura - 1) * POR_PAGINA;
  const items = alertas.slice(inicio, inicio + POR_PAGINA);

  const embed = new EmbedBuilder()
    .setColor(0xc0392b)
    .setTitle("🚨 Alertas recientes")
    .setFooter({
      text: `Página ${paginaSegura}/${totalPaginas} • Las alertas se eliminan automáticamente a los 10 minutos`,
    });

  if (!items.length) {
    embed.setDescription("No hay alertas activas en este momento.");
  } else {
    embed.setDescription(
      items
        .map((alerta) => {
          const restante = Math.max(
            0,
            Math.round((alerta.expiraEn - Date.now()) / 60000),
          );
          return [
            `**${alerta.tipoLabel}**`,
            `📍 Código postal: **${alerta.codigoPostal}**`,
            `📝 ${alerta.descripcion}`,
            `👤 Reportado por: <@${alerta.usuarioId}>`,
            `⏳ Se elimina en ~${restante} min`,
          ].join("\n");
        })
        .join("\n\n"),
    );
  }
  return { embed, paginaSegura, totalPaginas };
}

const FONT = "Arial";
const COLOR = "#FFFFFF";
const MIN_FONT_SIZE = 22;

function mostrar(valor, defecto = "NO REGISTRADO") {
  return String(valor ?? defecto).toUpperCase();
}

/**
 * Obtiene la división que debe aparecer en la PDA.
 * Si el usuario posee ambos roles, gana el rol situado más arriba
 * en la jerarquía del servidor de Discord.
 */
function obtenerDivisionSegunRoles(miembro) {
  const rolPolicia = miembro.roles.cache.get(ROL_POLICIA);
  const rolFiscalia = miembro.roles.cache.get(ROL_FISCALIA);
  const tieneRolPolicial = ROLES_POLICIA.some((rolId) =>
    miembro.roles.cache.has(rolId),
  );

  if (!tieneRolPolicial && !rolFiscalia) return null;
  if (tieneRolPolicial && !rolFiscalia) return "POLICÍA METROPOLITANA";
  if (rolFiscalia && !tieneRolPolicial) return "FISCALÍA GENERAL DE LA NACIÓN";

  return rolFiscalia.position > (rolPolicia?.position || 0)
    ? "FISCALÍA GENERAL DE LA NACIÓN"
    : "POLICÍA METROPOLITANA";
}

function configurarFuente(ctx, tamano, peso = "bold", color = COLOR) {
  ctx.font = `${peso} ${tamano}px "${FONT}"`;
  ctx.fillStyle = color;
  ctx.shadowColor = "rgba(0, 0, 0, 0.85)";
  ctx.shadowBlur = 3;
  ctx.shadowOffsetX = 2;
  ctx.shadowOffsetY = 2;
}

function escribir(ctx, valor, x, y, maxWidth, tamano = 50, color = COLOR) {
  const texto = mostrar(valor);
  let fuente = tamano;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  do {
    configurarFuente(ctx, fuente, "bold", color);
    fuente -= 1;
  } while (ctx.measureText(texto).width > maxWidth && fuente > MIN_FONT_SIZE);

  ctx.fillText(texto, x, y);
}

function limpiarEstilos(ctx) {
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
}

async function obtenerAvatarRoblox(robloxId) {
  if (!robloxId) return null;

  const endpoint = `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${encodeURIComponent(robloxId)}&size=720x720&format=Png&isCircular=false`;
  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), 8000);

  try {
    const respuesta = await fetch(endpoint, { signal: controlador.signal });
    if (!respuesta.ok) throw new Error(`Roblox respondió ${respuesta.status}`);
    const json = await respuesta.json();
    return json?.data?.[0]?.imageUrl || null;
  } finally {
    clearTimeout(temporizador);
  }
}

async function crearCedula(data) {
  const fondo = await loadImage(CEDULA_PATH);
  const canvas = new Canvas(fondo.width, fondo.height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(fondo, 0, 0, fondo.width, fondo.height);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";

  const avatarUrl = await obtenerAvatarRoblox(data.robloxId).catch(() => null);
  if (avatarUrl) {
    const avatar = await loadImage(avatarUrl);
    ctx.drawImage(avatar, 40, 120, 520, 520);
  }

  configurarFuente(ctx, 38, "bold", "#000000");
  ctx.shadowColor = "transparent";
  ctx.fillText(mostrar(data.apellidos, "SIN APELLIDO"), 630, 210);
  ctx.fillText(mostrar(data.nombres, "SIN NOMBRE"), 630, 350);

  configurarFuente(ctx, 44, "bold", "#A81E1E");
  ctx.shadowColor = "transparent";
  ctx.fillText(mostrar(data.nuip, "0000000000"), 1200, 150);

  configurarFuente(ctx, 28, "normal", "#1A1A1A");
  ctx.fillText(mostrar(data.nacionalidad, "COLOMBIANA"), 630, 470);
  ctx.fillText(mostrar(data.fecha_nac, "01/01/2000"), 630, 560);
  ctx.fillText(mostrar(data.lugar_nac, "NO ASIGNADO"), 640, 670);

  configurarFuente(ctx, 22, "bold", "#333333");
  ctx.fillText(mostrar(data.sexo, "M"), 1100, 500);

  configurarFuente(ctx, 18, "normal", "#1A1A1A");
  ctx.fillText(mostrar(data.fecha_exp, "01/01/2026"), 640, 780);
  ctx.fillText(mostrar(data.lugar_exp, "MEDELLÍN"), 640, 810);

  limpiarEstilos(ctx);
  return canvas.toBuffer("png");
}

async function responder(interaction, payload) {
  if (interaction.deferred || interaction.replied) {
    const { flags, ...editPayload } = payload;
    return interaction.editReply(editPayload);
  }
  return interaction.reply(payload);
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("pda-fuerza-publica")
    .setDescription(
      "Genera la PDA de la Fuerza Pública con avatar de Roblox y datos registrados.",
    ),

  async execute(interaction) {
    // Confirmar la interacción inmediatamente. Si index.js ya la aplazó,
    // no se vuelve a responder para evitar 40060.
    if (!interaction.deferred && !interaction.replied) {
      try {
        await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
      } catch (error) {
        console.error(
          "[PDA] No se pudo confirmar la interacción:",
          error.code || error.message,
        );
        return;
      }
    }

    if (!interaction.inGuild()) {
      return responder(interaction, {
        content: "❌ Este comando solo puede usarse dentro del servidor.",
        flags: [MessageFlags.Ephemeral],
      });
    }

    const miembro = await interaction.guild.members.fetch(interaction.user.id);
    const division = obtenerDivisionSegunRoles(miembro);
    if (!division) {
      console.warn(
        `[PDA] Acceso rechazado para ${interaction.user.tag} (${interaction.user.id}). Roles: ${miembro.roles.cache.map((rol) => `${rol.name}:${rol.id}`).join(", ")}`,
      );
      return responder(interaction, {
        content: "❌ No tienes el rol autorizado para usar este comando.",
        flags: [MessageFlags.Ephemeral],
      });
    }
    if (!fs.existsSync(DB_PATH) || !fs.existsSync(PDA_PATH)) {
      return responder(interaction, {
        content: "❌ Falta data/usuarios.json o assets/dashboard.webp.",
        flags: [MessageFlags.Ephemeral],
      });
    }

    let usuarios;
    try {
      usuarios = JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
    } catch (error) {
      console.error("[PDA] Error leyendo usuarios.json:", error);
      return responder(interaction, {
        content: "❌ data/usuarios.json no es válido.",
        flags: [MessageFlags.Ephemeral],
      });
    }

    const data = usuarios[interaction.user.id];
    if (!data) {
      return responder(interaction, {
        content: "❌ No tienes una cédula registrada.",
        flags: [MessageFlags.Ephemeral],
      });
    }

    try {
      const fondo = await loadImage(PDA_PATH);
      const canvas = new Canvas(fondo.width, fondo.height);
      const ctx = canvas.getContext("2d");
      ctx.drawImage(fondo, 0, 0, fondo.width, fondo.height);

      let avatar = null;
      try {
        const avatarUrl = await obtenerAvatarRoblox(data.robloxId);
        if (avatarUrl) avatar = await loadImage(avatarUrl);
      } catch (error) {
        // Roblox puede cerrar la conexión. La PDA debe generarse sin avatar.
        console.warn(
          "[PDA] Avatar de Roblox no disponible; se continuará sin avatar:",
          error.code || error.message,
        );
      }

      if (avatar) {
        const areaX = 1523;
        const areaY = 640;
        const areaWidth = Math.min(2166, fondo.width) - areaX;
        const areaHeight = Math.min(1393, fondo.height) - areaY;
        if (areaWidth > 0 && areaHeight > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(areaX, areaY, areaWidth, areaHeight);
          ctx.clip();
          ctx.drawImage(avatar, areaX, areaY, areaWidth, areaHeight);
          ctx.restore();
        }
      }

      const nombre = `${data.nombres || ""} ${data.apellidos || ""}`.trim();
      escribir(ctx, division, 656, 942, 368, 50);
      escribir(ctx, nombre, 613, 596, 375, 58);
      escribir(ctx, "0", 488, 772, 350, 58);
      escribir(ctx, "MEDELLÍN, ANTIOQUIA", 732, 1114, 386, 50);
      escribir(ctx, nombre, 2734, 626, 478, 58);
      escribir(ctx, data.nuip || "0", 2658, 847, 382, 58);
      escribir(ctx, data.nacionalidad, 2794, 1029, 379, 52);
      escribir(ctx, data.fecha_nac, 2939, 1232, 287, 50);
      escribir(ctx, data.sexo, 2619, 1446, 396, 52);

      limpiarEstilos(ctx);
      const bufferPda = await canvas.toBuffer("png");
      const datosPda = JSON.stringify({
        data,
        division,
        oficialId: interaction.user.id,
      });
      const hashPda = crypto
        .createHash("sha256")
        .update(datosPda)
        .digest("hex");
      const [pdaExistente] = await pool.execute(
        "SELECT hash_imagen FROM pda_fuerza_publica WHERE discord_id = ? LIMIT 1",
        [interaction.user.id],
      );
      if (pdaExistente[0]?.hash_imagen !== hashPda) {
        await pool.execute(
          `INSERT INTO pda_fuerza_publica (discord_id, hash_imagen, imagen_png, datos_json, actualizado_en) VALUES (?, ?, ?, ?, NOW()) ON DUPLICATE KEY UPDATE hash_imagen=VALUES(hash_imagen), imagen_png=VALUES(imagen_png), datos_json=VALUES(datos_json), actualizado_en=NOW()`,
          [interaction.user.id, hashPda, bufferPda, datosPda],
        );
        console.log(
          `[PDA] Imagen guardada/actualizada para ${interaction.user.id}.`,
        );
      } else {
        console.log(
          `[PDA] Imagen sin cambios para ${interaction.user.id}; se conserva la existente.`,
        );
      }
      const botonCedula = new ButtonBuilder()
        .setCustomId(`ver_cedula_${interaction.id}`)
        .setLabel("Ver cédula")
        .setEmoji(EMOJI_CEDULA)
        .setStyle(ButtonStyle.Success);
      const botonArrestar = new ButtonBuilder()
        .setCustomId(`arrestar_${interaction.id}`)
        .setLabel("Arrestar")
        .setEmoji(EMOJI_ARRESTAR)
        .setStyle(ButtonStyle.Danger);
      const botonAlertas = new ButtonBuilder()
        .setCustomId(`alertas_${interaction.id}`)
        .setLabel("Alertas")
        .setEmoji("🚨")
        .setStyle(ButtonStyle.Primary);
      const botonAntecedentes = new ButtonBuilder()
        .setCustomId(`antecedentes_nuip_${interaction.id}`)
        .setLabel("Antecedentes")
        .setEmoji(EMOJI_ANTECEDENTES)
        .setStyle(ButtonStyle.Secondary);
      const botonVehiculo = new ButtonBuilder()
        .setCustomId(`vehiculo_placa_${interaction.id}`)
        .setLabel("Buscar placa")
        .setEmoji("🚘")
        .setStyle(ButtonStyle.Primary);
      const fila = new ActionRowBuilder().addComponents(
        botonCedula,
        botonArrestar,
        botonAlertas,
        botonAntecedentes,
        botonVehiculo,
      );

      const respuesta = await interaction.editReply({
        content: `✅ PDA generada para **${nombre}**.`,
        files: [new AttachmentBuilder(bufferPda, { name: "pda.png" })],
        components: [fila],
      });

      const colector = respuesta.createMessageComponentCollector({
        time: 120000,
      });
      colector.on("collect", async (componente) => {
        if (componente.customId === `arrestar_${interaction.id}`) {
          await iniciarArrestoDentroPda(
            componente,
            usuarios,
            interaction.user.id,
          );
          return;
        }

        if (componente.customId === `vehiculo_placa_${interaction.id}`) {
          await iniciarBusquedaVehiculo(
            componente,
            usuarios,
            interaction.user.id,
          );
          return;
        }

        if (componente.customId === `antecedentes_nuip_${interaction.id}`) {
          await iniciarConsultaAntecedentesPorNuip(
            componente,
            interaction.user.id,
          );
          return;
        }

        if (componente.customId === `alertas_${interaction.id}`) {
          const miembroActual = await interaction.guild.members
            .fetch(componente.user.id)
            .catch(() => null);
          if (!miembroActual) {
            return componente.reply({
              content: "❌ No se pudo verificar tus roles.",
              flags: [MessageFlags.Ephemeral],
            });
          }

          const tieneBomberos = miembroActual.roles.cache.has(ROL_BOMBEROS);
          const tienePolicia = ROLES_POLICIA.some((id) =>
            miembroActual.roles.cache.has(id),
          );
          if (!tieneBomberos && !tienePolicia) {
            return componente.reply({
              content: "❌ No tienes un rol autorizado para ver las alertas.",
              flags: [MessageFlags.Ephemeral],
            });
          }

          const obtenerAlertasFiltradas = () =>
            leerAlertasVigentes().filter(
              (alerta) =>
                (alerta.categoria === "bomberos" && tieneBomberos) ||
                (alerta.categoria === "policia" && tienePolicia),
            );

          const construirFilaBotones = (
            paginaActual,
            totalPaginas,
            deshabilitar = false,
          ) => {
            const anterior = new ButtonBuilder()
              .setCustomId(`alertas_prev_${interaction.id}`)
              .setLabel("◀ Anterior")
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(deshabilitar || paginaActual <= 1);
            const siguiente = new ButtonBuilder()
              .setCustomId(`alertas_next_${interaction.id}`)
              .setLabel("Siguiente ▶")
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(deshabilitar || paginaActual >= totalPaginas);
            return [new ActionRowBuilder().addComponents(anterior, siguiente)];
          };

          let pagina = 1;
          const primerResultado = construirEmbedAlertas(
            obtenerAlertasFiltradas(),
            pagina,
          );
          pagina = primerResultado.paginaSegura;

          await componente.reply({
            embeds: [primerResultado.embed],
            components: construirFilaBotones(
              pagina,
              primerResultado.totalPaginas,
            ),
            flags: [MessageFlags.Ephemeral],
          });
          const mensajeAlertas = await componente.fetchReply();

          const colectorAlertas =
            mensajeAlertas.createMessageComponentCollector({
              time: 300000,
              filter: (i) =>
                i.user.id === componente.user.id &&
                (i.customId === `alertas_prev_${interaction.id}` ||
                  i.customId === `alertas_next_${interaction.id}`),
            });

          colectorAlertas.on("collect", async (i) => {
            pagina += i.customId === `alertas_next_${interaction.id}` ? 1 : -1;
            const resultado = construirEmbedAlertas(
              obtenerAlertasFiltradas(),
              pagina,
            );
            pagina = resultado.paginaSegura;
            await i.update({
              embeds: [resultado.embed],
              components: construirFilaBotones(pagina, resultado.totalPaginas),
            });
          });

          colectorAlertas.on("end", () => {
            const totalPaginasFinal = Math.max(
              1,
              Math.ceil(obtenerAlertasFiltradas().length / 10),
            );
            mensajeAlertas
              .edit({
                components: construirFilaBotones(
                  pagina,
                  totalPaginasFinal,
                  true,
                ),
              })
              .catch(() => {});
          });
          return;
        }

        if (componente.customId !== `ver_cedula_${interaction.id}`) return;

        const modal = new ModalBuilder()
          .setCustomId(`buscar_cedula_${interaction.id}`)
          .setTitle("Buscar cédula");
        const campoId = new TextInputBuilder()
          .setCustomId("nuip")
          .setLabel("NUIP de la cédula")
          .setPlaceholder("Ejemplo: 1000")
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMinLength(1)
          .setMaxLength(20);
        modal.addComponents(new ActionRowBuilder().addComponents(campoId));
        await componente.showModal(modal);

        const enviado = await componente
          .awaitModalSubmit({
            time: 60000,
            filter: (modalInteraction) =>
              modalInteraction.customId === `buscar_cedula_${interaction.id}` &&
              modalInteraction.user.id === componente.user.id,
          })
          .catch(() => null);
        if (!enviado) return;

        // Discord exige confirmar el modal en pocos segundos.
        // Aplazamos la respuesta antes de consultar Roblox y renderizar la imagen.
        await enviado.deferReply({ flags: [MessageFlags.Ephemeral] });

        const nuipBuscado = enviado.fields.getTextInputValue("nuip").trim();
        const datosBuscados = Object.values(usuarios).find(
          (usuario) => String(usuario.nuip ?? "").trim() === nuipBuscado,
        );
        if (!datosBuscados) {
          return enviado.editReply({
            content: "❌ No existe una cédula con ese NUIP.",
          });
        }
        if (!fs.existsSync(CEDULA_PATH)) {
          return enviado.editReply({
            content: "❌ No se encontró assets/cedula.png.",
          });
        }

        try {
          const cedula = await crearCedula(datosBuscados);
          await enviado.editReply({
            content: "",
            embeds: [
              new EmbedBuilder()
                .setColor(0x2ecc71)
                .setTitle(`${EMOJI_CEDULA.id ? "✅" : "✅"} Cédula encontrada`)
                .setDescription(
                  `**${datosBuscados.nombres || ""} ${datosBuscados.apellidos || ""}**\n\nLa cédula fue generada correctamente.`,
                )
                .setImage("attachment://cedula.png")
                .setFooter({ text: "Sistema PDA • Documento consultado" }),
            ],
            files: [new AttachmentBuilder(cedula, { name: "cedula.png" })],
          });
        } catch (error) {
          console.error("[PDA] Error generando cédula buscada:", error);
          await enviado.editReply({
            content: "❌ No fue posible generar esa cédula.",
          });
        }
      });

      colector.on("end", async () => {
        botonCedula.setDisabled(true);
        botonArrestar.setDisabled(true);
        botonAlertas.setDisabled(true);
        botonAntecedentes.setDisabled(true);
        await interaction
          .editReply({
            components: [
              new ActionRowBuilder().addComponents(
                botonCedula,
                botonArrestar,
                botonAlertas,
                botonAntecedentes,
              ),
            ],
          })
          .catch(() => {});
      });
    } catch (error) {
      console.error("[PDA] Error generando PDA:", error);
      await interaction
        .editReply({ content: "❌ Error al generar la imagen de la PDA." })
        .catch(() => {});
    }
  },
};
