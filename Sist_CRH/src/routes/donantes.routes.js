const express = require('express');
const { body, param, query: queryValidator } = require('express-validator');
const { query } = require('../config/pool');
const { autenticar } = require('../middleware/autenticar');
const { validar } = require('../middleware/errores');

const router = express.Router();

// Todas las rutas requieren autenticación
router.use(autenticar);

// ============================================================
// GET /api/donantes
// Lista paginada con búsqueda
// ============================================================
router.get(
  '/',
  [
    queryValidator('pagina').optional().isInt({ min: 1 }).toInt(),
    queryValidator('limite').optional().isInt({ min: 1, max: 100 }).toInt(),
    queryValidator('buscar').optional().isString().trim().escape(),
    queryValidator('tipo_sangre').optional().isIn(['A', 'B', 'AB', 'O']),
    queryValidator('activo').optional().isBoolean().toBoolean(),
  ],
  validar,
  async (req, res, next) => {
    try {
      const pagina = req.query.pagina || 1;
      const limite = req.query.limite || 20;
      const offset = (pagina - 1) * limite;
      const { buscar, tipo_sangre, activo = true } = req.query;

      // Construir WHERE dinámico
      const condiciones = ['d.activo = $1'];
      const params = [activo];
      let idx = 2;

      if (buscar) {
        condiciones.push(
          `(d.nombre ILIKE $${idx} OR d.apellido ILIKE $${idx} OR d.dni LIKE $${idx})`
        );
        params.push(`%${buscar}%`);
        idx++;
      }

      if (tipo_sangre) {
        condiciones.push(`d.tipo_sangre = $${idx}`);
        params.push(tipo_sangre);
        idx++;
      }

      const where = condiciones.join(' AND ');

      // Query principal con última donación
      const sql = `
        SELECT
          d.id,
          d.dni,
          d.nombre,
          d.apellido,
          d.fecha_nacimiento,
          d.sexo,
          d.tipo_sangre,
          d.factor_rh,
          d.telefono,
          d.email,
          d.whatsapp_opt_in,
          d.email_opt_in,
          d.activo,
          d.created_at,
          -- Última donación
          ultima.fecha_donacion  AS ultima_donacion,
          ultima.proxima_fecha   AS proxima_fecha,
          ultima.tipo_donacion   AS ultimo_tipo_donacion,
          -- Total de donaciones
          (SELECT COUNT(*) FROM donaciones don WHERE don.donante_id = d.id AND don.estado = 'completada')
            AS total_donaciones
        FROM donantes d
        LEFT JOIN LATERAL (
          SELECT fecha_donacion, proxima_fecha, tipo_donacion
          FROM donaciones
          WHERE donante_id = d.id AND estado = 'completada'
          ORDER BY fecha_donacion DESC
          LIMIT 1
        ) ultima ON true
        WHERE ${where}
        ORDER BY d.apellido ASC, d.nombre ASC
        LIMIT $${idx} OFFSET $${idx + 1}
      `;

      params.push(limite, offset);

      // Query de total para paginación
      const sqlCount = `
        SELECT COUNT(*) FROM donantes d WHERE ${where}
      `;

      const [resultado, conteo] = await Promise.all([
        query(sql, params),
        query(sqlCount, params.slice(0, idx - 1)), // sin límite y offset
      ]);

      const total = parseInt(conteo.rows[0].count);

      res.json({
        datos: resultado.rows,
        paginacion: {
          total,
          pagina,
          limite,
          paginas: Math.ceil(total / limite),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// GET /api/donantes/:id
// Detalle de un donante con historial completo
// ============================================================
router.get(
  '/:id',
  [param('id').isUUID().withMessage('ID inválido')],
  validar,
  async (req, res, next) => {
    try {
      const { id } = req.params;

      const [donante, donaciones, exclusiones] = await Promise.all([
        query('SELECT * FROM donantes WHERE id = $1', [id]),
        query(
          `SELECT * FROM donaciones WHERE donante_id = $1 ORDER BY fecha_donacion DESC`,
          [id]
        ),
        query(
          `SELECT * FROM exclusiones WHERE donante_id = $1 ORDER BY fecha_inicio DESC`,
          [id]
        ),
      ]);

      if (!donante.rows[0]) {
        return res.status(404).json({ error: 'Donante no encontrado' });
      }

      res.json({
        ...donante.rows[0],
        donaciones: donaciones.rows,
        exclusiones: exclusiones.rows,
      });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// POST /api/donantes
// Crear nuevo donante
// ============================================================
const validacionesDonante = [
  body('dni').notEmpty().withMessage('El DNI es requerido').trim(),
  body('nombre').notEmpty().withMessage('El nombre es requerido').trim(),
  body('apellido').notEmpty().withMessage('El apellido es requerido').trim(),
  body('fecha_nacimiento').isDate().withMessage('Fecha de nacimiento inválida'),
  body('sexo').isIn(['M', 'F']).withMessage('Sexo debe ser M o F'),
  body('tipo_sangre').isIn(['A', 'B', 'AB', 'O']).withMessage('Tipo de sangre inválido'),
  body('factor_rh').isIn(['+', '-']).withMessage('Factor RH debe ser + o -'),
  body('email').optional({ nullable: true }).isEmail().withMessage('Email inválido'),
  body('telefono').optional({ nullable: true }).trim(),
  body('whatsapp_opt_in').optional().isBoolean().toBoolean(),
  body('email_opt_in').optional().isBoolean().toBoolean(),
];

router.post('/', validacionesDonante, validar, async (req, res, next) => {
  try {
    const {
      dni, nombre, apellido, fecha_nacimiento, sexo,
      tipo_sangre, factor_rh, telefono, email,
      whatsapp_opt_in = false, email_opt_in = false,
    } = req.body;

    const result = await query(
      `INSERT INTO donantes
         (dni, nombre, apellido, fecha_nacimiento, sexo, tipo_sangre, factor_rh,
          telefono, email, whatsapp_opt_in, email_opt_in, creado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       RETURNING *`,
      [dni, nombre, apellido, fecha_nacimiento, sexo, tipo_sangre, factor_rh,
       telefono, email, whatsapp_opt_in, email_opt_in, req.usuario.id]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

// ============================================================
// PUT /api/donantes/:id
// Actualizar donante
// ============================================================
router.put(
  '/:id',
  [param('id').isUUID(), ...validacionesDonante],
  validar,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const {
        dni, nombre, apellido, fecha_nacimiento, sexo,
        tipo_sangre, factor_rh, telefono, email,
        whatsapp_opt_in, email_opt_in,
      } = req.body;

      const result = await query(
        `UPDATE donantes SET
           dni=$1, nombre=$2, apellido=$3, fecha_nacimiento=$4, sexo=$5,
           tipo_sangre=$6, factor_rh=$7, telefono=$8, email=$9,
           whatsapp_opt_in=$10, email_opt_in=$11
         WHERE id=$12
         RETURNING *`,
        [dni, nombre, apellido, fecha_nacimiento, sexo, tipo_sangre, factor_rh,
         telefono, email, whatsapp_opt_in, email_opt_in, id]
      );

      if (!result.rows[0]) {
        return res.status(404).json({ error: 'Donante no encontrado' });
      }

      res.json(result.rows[0]);
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// DELETE /api/donantes/:id  (soft delete)
// ============================================================
router.delete(
  '/:id',
  [param('id').isUUID()],
  validar,
  async (req, res, next) => {
    try {
      const result = await query(
        'UPDATE donantes SET activo = false WHERE id = $1 RETURNING id',
        [req.params.id]
      );

      if (!result.rows[0]) {
        return res.status(404).json({ error: 'Donante no encontrado' });
      }

      res.json({ mensaje: 'Donante desactivado correctamente' });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// GET /api/donantes/:id/aptitud
// Verifica si el donante puede donar hoy
// ============================================================
router.get(
  '/:id/aptitud',
  [param('id').isUUID()],
  validar,
  async (req, res, next) => {
    try {
      const { verificarAptitud } = require('../../utils/fechas');

      const [donante, ultimaDonacion, exclusionActiva] = await Promise.all([
        query('SELECT id, nombre, apellido, sexo FROM donantes WHERE id = $1', [req.params.id]),
        query(
          `SELECT fecha_donacion, tipo_donacion, proxima_fecha
           FROM donaciones
           WHERE donante_id = $1 AND estado = 'completada'
           ORDER BY fecha_donacion DESC LIMIT 1`,
          [req.params.id]
        ),
        query(
          `SELECT motivo, fecha_fin, permanente
           FROM exclusiones
           WHERE donante_id = $1
             AND (permanente = true OR fecha_fin >= CURRENT_DATE)
           ORDER BY fecha_inicio DESC LIMIT 1`,
          [req.params.id]
        ),
      ]);

      if (!donante.rows[0]) {
        return res.status(404).json({ error: 'Donante no encontrado' });
      }

      // Si tiene exclusión activa, no puede donar
      if (exclusionActiva.rows[0]) {
        const excl = exclusionActiva.rows[0];
        return res.json({
          apto: false,
          razon: 'exclusion',
          mensaje: excl.permanente
            ? `Excluido permanentemente: ${excl.motivo}`
            : `Excluido hasta ${excl.fecha_fin}: ${excl.motivo}`,
        });
      }

      const ultima = ultimaDonacion.rows[0];
      const { apto, mensaje, proximaFecha } = verificarAptitud(
        ultima?.fecha_donacion || null,
        ultima?.tipo_donacion || 'sangre_total',
        donante.rows[0].sexo
      );

      res.json({ apto, mensaje, proxima_fecha: proximaFecha });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
