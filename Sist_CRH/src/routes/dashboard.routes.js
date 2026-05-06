const express = require('express');
const { query } = require('../config/pool');
const { autenticar } = require('../middleware/autenticar');

const router = express.Router();
router.use(autenticar);

// GET /api/dashboard/resumen
// Métricas clave para la pantalla principal del panel
router.get('/resumen', async (req, res, next) => {
  try {
    const [
      totalDonantes,
      donacionesEsteMes,
      proximosSemana,
      notifPendientes,
      donacionesPorTipo,
    ] = await Promise.all([
      // Total donantes activos
      query(`SELECT COUNT(*) FROM donantes WHERE activo = true`),

      // Donaciones este mes
      query(`
        SELECT COUNT(*) FROM donaciones
        WHERE estado = 'completada'
          AND DATE_TRUNC('month', fecha_donacion) = DATE_TRUNC('month', CURRENT_DATE)
      `),

      // Donantes habilitados en los próximos 7 días
      query(`
        SELECT COUNT(DISTINCT don.donante_id)
        FROM donaciones don
        JOIN donantes d ON d.id = don.donante_id
        WHERE d.activo = true
          AND don.estado = 'completada'
          AND don.proxima_fecha BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '7 days'
          AND don.fecha_donacion = (
            SELECT MAX(d2.fecha_donacion) FROM donaciones d2
            WHERE d2.donante_id = don.donante_id AND d2.estado = 'completada'
          )
      `),

      // Notificaciones pendientes
      query(`SELECT COUNT(*) FROM notificaciones WHERE estado = 'pendiente'`),

      // Donaciones por tipo (últimos 30 días)
      query(`
        SELECT tipo_donacion, COUNT(*) AS cantidad
        FROM donaciones
        WHERE estado = 'completada'
          AND fecha_donacion >= CURRENT_DATE - INTERVAL '30 days'
        GROUP BY tipo_donacion
        ORDER BY cantidad DESC
      `),
    ]);

    res.json({
      total_donantes:        parseInt(totalDonantes.rows[0].count),
      donaciones_este_mes:   parseInt(donacionesEsteMes.rows[0].count),
      proximos_7_dias:       parseInt(proximosSemana.rows[0].count),
      notificaciones_pendientes: parseInt(notifPendientes.rows[0].count),
      donaciones_por_tipo:   donacionesPorTipo.rows,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/dashboard/exportar-csv
// Exporta listado de donantes a CSV
router.get('/exportar-csv', async (req, res, next) => {
  try {
    const result = await query(`
      SELECT
        d.dni,
        d.apellido,
        d.nombre,
        d.fecha_nacimiento,
        d.sexo,
        d.tipo_sangre || d.factor_rh AS grupo_sanguineo,
        d.telefono,
        d.email,
        d.email_opt_in,
        d.whatsapp_opt_in,
        ultima.fecha_donacion AS ultima_donacion,
        ultima.proxima_fecha
      FROM donantes d
      LEFT JOIN LATERAL (
        SELECT fecha_donacion, proxima_fecha
        FROM donaciones
        WHERE donante_id = d.id AND estado = 'completada'
        ORDER BY fecha_donacion DESC LIMIT 1
      ) ultima ON true
      WHERE d.activo = true
      ORDER BY d.apellido, d.nombre
    `);

    const encabezado = [
      'DNI', 'Apellido', 'Nombre', 'Fecha nacimiento', 'Sexo',
      'Grupo sanguíneo', 'Teléfono', 'Email',
      'Notif. email', 'Notif. WhatsApp',
      'Última donación', 'Próxima fecha',
    ].join(',');

    const filas = result.rows.map((r) =>
      [
        r.dni, r.apellido, r.nombre, r.fecha_nacimiento, r.sexo,
        r.grupo_sanguineo, r.telefono || '', r.email || '',
        r.email_opt_in ? 'Sí' : 'No',
        r.whatsapp_opt_in ? 'Sí' : 'No',
        r.ultima_donacion || '', r.proxima_fecha || '',
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(',')
    );

    const csv = [encabezado, ...filas].join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="donantes.csv"');
    res.send('\ufeff' + csv); // BOM para Excel en español
  } catch (err) {
    next(err);
  }
});

module.exports = router;
