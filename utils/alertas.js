const fs = require('fs');
const path = require('path');

const ALERTAS_PATH = path.join(__dirname, '../data/alertas.json');

// Rol que recibe las emergencias de tipo incendio / médicas / accidentes.
const ROL_BOMBEROS = '1561032118966947907'; // Departamento Bomberos Medellín

// Roles que reciben las emergencias de tipo policial (robos, disturbios, etc.).
// IDs actuales del servidor 「ME:RP」Medellín RP (confirmados en el log de Discord).
const ROLES_POLICIA = [
    '1561032118975598743', // Policía Nacional de Colombia
    '1561032118975598744', // COPES
    '1561032118975598745', // Ejército Nacional
    '1561032118975598746', // Fiscalía General
    '1561032118966947904', // INPEC
    '1561032118966947905', // Cruz Roja
    '1561032118966947906', // Defensa Civil
    '1500310263960834200', // legacy (por si algún usuario aún lo tiene)
    '1500310467254423552',
    '1500310124181323786',
    '1500310980675244112',
];

// Las alertas se eliminan automáticamente 10 minutos después de creadas.
const DURACION_ALERTA_MS = 10 * 60 * 1000;

// Catálogo de emergencias disponibles en /911. `categoria` decide a quién se notifica.
const EMERGENCIAS = {
    incendio: { label: 'Incendio', emoji: '🔥', categoria: 'bomberos' },
    accidente_transito: { label: 'Accidente de tránsito', emoji: '🚑', categoria: 'bomberos' },
    persona_herida: { label: 'Persona herida / Emergencia médica', emoji: '🩹', categoria: 'bomberos' },
    robo: { label: 'Robo', emoji: '🚨', categoria: 'policia' },
    disturbio: { label: 'Disturbio / Alteración del orden', emoji: '📣', categoria: 'policia' },
    amenaza: { label: 'Amenaza / Violencia', emoji: '⚠️', categoria: 'policia' },
    otro: { label: 'Otra emergencia', emoji: '❗', categoria: 'policia' },
};

function leerAlertasCrudo() {
    if (!fs.existsSync(ALERTAS_PATH)) return [];
    const texto = fs.readFileSync(ALERTAS_PATH, 'utf8').trim();
    if (!texto) return [];
    try {
        const datos = JSON.parse(texto);
        return Array.isArray(datos) ? datos : Object.values(datos);
    } catch {
        return [];
    }
}

function guardarAlertasCrudo(alertas) {
    fs.mkdirSync(path.dirname(ALERTAS_PATH), { recursive: true });
    fs.writeFileSync(ALERTAS_PATH, JSON.stringify(alertas, null, 2));
}

/**
 * Devuelve solo las alertas que todavía no han expirado (menos de 10 minutos)
 * y de paso elimina del archivo las que ya vencieron.
 */
function leerAlertasVigentes() {
    const ahora = Date.now();
    const todas = leerAlertasCrudo();
    const vigentes = todas.filter(a => a.expiraEn > ahora);
    if (vigentes.length !== todas.length) guardarAlertasCrudo(vigentes);
    return vigentes.sort((a, b) => b.creadoEn - a.creadoEn);
}

function guardarAlerta(alerta) {
    const alertas = leerAlertasCrudo();
    alertas.push(alerta);
    guardarAlertasCrudo(alertas);
}

module.exports = {
    ALERTAS_PATH,
    ROL_BOMBEROS,
    ROLES_POLICIA,
    DURACION_ALERTA_MS,
    EMERGENCIAS,
    leerAlertasVigentes,
    guardarAlerta,
};