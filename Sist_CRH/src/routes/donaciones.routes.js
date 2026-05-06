const express = require('express');
const { body, param } = require('express-validator');
const { query, withTransaction } = require('../config/pool');
const { autenticar } = require('../middleware/autenticar');
const { validar } = require('../middleware/errores');
const { calcularProximaFecha } = require('../utils/fechas');
const { programarNotificacionesDonacion } = require('../services/notificaciones.service');

const router = express.Router();
router.use(autenticar);

// ============================================================
// POST /api/donaciones
// Registrar nueva donación — endpoint central del sistema
// ============================================================
router.post(
  '/',
  [
    body('donante_id').isUUID().withMessage('ID de donante inválido'),
    body('fecha_donacion').isDate().withMessage('Fecha de donación inválida'),
    body('tipo_donacion')
      .isIn(['sangre_total', 'plaquetas', 'plasma', 'globulos_rojos'])
      .withMessage('Tipo de donación inválido'),
    body('estado')
      .optional()
      .isIn(['completada', 'diferida', 'rechazada']),
    body('peso_kg').optional().isFloat({ min: 40, max: 200 }),
    body('hemoglobina_gd').optional().isFloat({ min: 5, max: 25 }),
    body('tension_sistol').optional().isInt({ min: 60, max: 200 }),
    body('tension_diast').optional().isInt({ min: 40, max: 130 }),
    body('pulso_bpm').optional().isInt({ min: 40, max: 180 }),
    body('volumen_ml').optional().isInt({ min: 100, max: 600 }),
    body('observaciones').optional().isString().trim(),
  ],
  validar,
  async (req, res, next) => {
    try {
      const {
        donante_id, fecha_donacion, tipo_donacion,
        estado = 'completada',
        peso_kg, hemoglobina_gd, tension_sistol, tension_diast,
        pulso_bpm, volumen_ml, observaciones,
      } = req.body;

      // Verificar que el donante existe y está activo
      const donante = await query(
        'SELECT id, nombre, apellido, sexo, email, telefono, email_opt_in, whatsapp_opt_in FROM donantes WHERE id = $1 AND activo = true',
        [donante_id]
      );

      if (!donante.rows[0]) {
        return res.status(404).json({ error: 'Donante no encontrado o inactivo' });
      }

      // Calcular próxima fecha solo si la donación fue completada
      let proxima_fecha = null;
      if (estado === 'completada') {
        proxima_fecha = calcularProximaFecha(fecha_donacion, tipo_donacion, donante.rows[0].sexo);
      }

      // Registrar donación y programar notificaciones en una transacción
      const donacion = await withTransaction(async (client) => {
        const result = await client.query(
          `INSERT INTO donaciones
             (donante_id, fecha_donacion, tipo_donacion, estado,
              peso_kg, hemoglobina_gd, tension_sistol, tension_diast,
              pulso_bpm, volumen_ml, observaciones, proxima_fecha, registrado_por)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
           RETURNING *`,
          [donante_id, fecha_donacion, tipo_donacion, estado,
           peso_kg, hemoglobina_gd, tension_sistol, tension_diast,
           pulso_bpm, volumen_ml, observaciones, proxima_fecha,
           req.usuario.id]
        );

        const donacionCreada = result.rows[0];

        // Programar notificaciones si hay próxima fecha y el donante tiene contacto
        if (proxima_fecha && (donante.rows[0].email_opt_in || donante.rows[0].whatsapp_opt_in)) {
          await programarNotificacionesDonacion(client, donacionCreada, donante.rows[0]);
        }

        return donacionCreada;
      });

      res.status(201).json({
        ...donacion,
        proxima_fecha_formato: proxima_fecha
          ? proxima_fecha.toLocaleDateString('es-AR')
          : null,
      });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// GET /api/donaciones
// Lista general con filtros (para el panel admin)
// ============================================================
router.get('/', async (req, res, next) => {
  try {
    const { desde, hasta, tipo_donacion, limite = 50, pagina = 1 } = req.query;
    const offset = (pagina - 1) * limite;

    const condiciones = ['1=1'];
    const params = [];
    let idx = 1;

    if (desde) {
      condiciones.push(`don.fecha_donacion >= $${idx++}`);
      params.push(desde);
    }
    if (hasta) {
      condiciones.push(`don.fecha_donacion <= $${idx++}`);
      params.push(hasta);
    }
    if (tipo_donacion) {
      condiciones.push(`don.tipo_donacion = $${idx++}`);
      params.push(tipo_donacion);
    }

    const where = condiciones.join(' AND ');

    const sql = `
      SELECT
        don.*,
        d.nombre, d.apellido, d.dni,
        d.tipo_sangre, d.factor_rh
      FROM donaciones don
      JOIN donantes d ON d.id = don.donante_id
      WHERE ${where}
      ORDER BY don.fecha_donacion DESC
      LIMIT $${idx++} OFFSET $${idx}
    `;

    params.push(limite, offset);
    const result = await query(sql, params);

    res.json({ datos: result.rows });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// GET /api/donaciones/proximas
// Donantes que pueden donar en los próximos N días
// ============================================================
router.get('/proximas', async (req, res, next) => {
  try {
    const dias = parseInt(req.query.dias) || 7;

    const result = await query(
      `SELECT
         d.id AS donante_id,
         d.nombre,
         d.apellido,
         d.dni,
         d.tipo_sangre,
         d.factor_rh,
         d.email,
         d.telefono,
         don.proxima_fecha,
         don.tipo_donacion
       FROM donaciones don
       JOIN donantes d ON d.id = don.donante_id
       WHERE d.activo = true
         AND don.estado = 'completada'
         AND don.proxima_fecha BETWEEN CURRENT_DATE AND CURRENT_DATE + $1::integer * INTERVAL '1 day'
         -- Solo la donación más reciente por donante
         AND don.fecha_donacion = (
           SELECT MAX(d2.fecha_donacion)
           FROM donaciones d2
           WHERE d2.donante_id = don.donante_id AND d2.estado = 'completada'
         )
       ORDER BY don.proxima_fecha ASC`,
      [dias]
    );

    res.json({ datos: result.rows, total: result.rowCount });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// GET /api/donaciones/:id
// ============================================================
router.get('/:id', [param('id').isUUID()], validar, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT don.*, d.nombre, d.apellido, d.dni, d.tipo_sangre, d.factor_rh
       FROM donaciones don
       JOIN donantes d ON d.id = don.donante_id
       WHERE don.id = $1`,
      [req.params.id]
    );

    if (!result.rows[0]) {
      return res.status(404).json({ error: 'Donación no encontrada' });
    }

    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
