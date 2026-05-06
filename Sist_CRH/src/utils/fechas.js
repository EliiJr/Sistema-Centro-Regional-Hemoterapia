// ============================================================
// Lógica de negocio: cálculos de fechas de donación
// ============================================================

// Días mínimos entre donaciones según tipo y sexo
const INTERVALOS = {
  sangre_total: { M: 90, F: 120 },
  plaquetas:    { M: 14, F: 14 },
  plasma:       { M: 14, F: 14 },
  globulos_rojos: { M: 120, F: 120 },
};

/**
 * Calcula la próxima fecha habilitada para donar.
 * @param {Date|string} fechaDonacion - Fecha de la donación realizada
 * @param {string} tipoDonacion - Tipo de donación (sangre_total, plaquetas, etc.)
 * @param {string} sexo - 'M' o 'F'
 * @returns {Date} Próxima fecha habilitada
 */
const calcularProximaFecha = (fechaDonacion, tipoDonacion, sexo) => {
  const dias = INTERVALOS[tipoDonacion]?.[sexo];

  if (!dias) {
    throw new Error(`Tipo de donación o sexo inválido: ${tipoDonacion} / ${sexo}`);
  }

  const fecha = new Date(fechaDonacion);
  fecha.setDate(fecha.getDate() + dias);
  return fecha;
};

/**
 * Verifica si un donante puede donar hoy considerando su última donación.
 * @param {Date|null} ultimaDonacion
 * @param {string} tipoDonacion
 * @param {string} sexo
 * @returns {{ apto: boolean, mensaje: string, proximaFecha: Date|null }}
 */
const verificarAptitud = (ultimaDonacion, tipoDonacion, sexo) => {
  if (!ultimaDonacion) {
    return { apto: true, mensaje: 'Sin donaciones previas registradas', proximaFecha: null };
  }

  const proxima = calcularProximaFecha(ultimaDonacion, tipoDonacion, sexo);
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);

  if (proxima <= hoy) {
    return { apto: true, mensaje: 'Habilitado para donar', proximaFecha: proxima };
  }

  const diasRestantes = Math.ceil((proxima - hoy) / (1000 * 60 * 60 * 24));
  return {
    apto: false,
    mensaje: `No habilitado. Puede donar en ${diasRestantes} días`,
    proximaFecha: proxima,
  };
};

/**
 * Formatea una fecha como DD/MM/YYYY (formato argentino).
 */
const formatearFecha = (fecha) => {
  if (!fecha) return null;
  return new Date(fecha).toLocaleDateString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'America/Argentina/Salta',
  });
};

module.exports = { calcularProximaFecha, verificarAptitud, formatearFecha, INTERVALOS };
