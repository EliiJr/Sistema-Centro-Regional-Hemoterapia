const express = require('express');
const { query } = require('../config/pool');
const { autenticar } = require('../middleware/autenticar');

const router = express.Router();
router.use(autenticar);

// GET /api/notificaciones - Lista con filtros
router.get('/', async (req, res, next) => {
  try {
    const { estado, canal, donante_id, limite = 50, pagina = 1 } = req.query;
    const offset = (pagina - 1) * limite;

    const condiciones = ['1=1'];
    const params = [];
    let idx = 1;

    if (estado)     { condiciones.push(`n.estado = $${idx++}`);     params.push(estado); }
    if (canal)      { condiciones.push(`n.canal = $${idx++}`);      params.push(canal); }
    if (donante_id) { condiciones.push(`n.donante_id = $${idx++}`); params.push(donante_id); }

    const result = await query(
      `SELECT n.*, d.nombre, d.apellido, d.email
       FROM notificaciones n
       JOIN donantes d ON d.id = n.donante_id
       WHERE ${condiciones.join(' AND ')}
       ORDER BY n.programado_para DESC
       LIMIT $${idx++} OFFSET $${idx}`,
      [...params, limite, offset]
    );

    res.json({ datos: result.rows });
  } catch (err) {
    next(err);
  }
});

// POST /api/notificaciones/:id/reenviar - Reintentar notificación fallida
router.post('/:id/reenviar', async (req, res, next) => {
  try {
    const result = await query(
      `UPDATE notificaciones
       SET estado = 'pendiente', intentos = 0, error_detalle = NULL
       WHERE id = $1 AND estado = 'fallida'
       RETURNING id`,
      [req.params.id]
    );

    if (!result.rows[0]) {
      return res.status(404).json({ error: 'Notificación no encontrada o no está en estado fallida' });
    }

    res.json({ mensaje: 'Notificación programada para reenvío' });
  } catch (err) {
    next(err);
  }
});

// Solo disponible en desarrollo — fuerza el envío inmediato
if (process.env.NODE_ENV !== 'production') {
  const { enviarNotificacionesPendientes } = require('../services/notificaciones.service');

  router.post('/enviar-ahora', async (req, res, next) => {
    try {
      await enviarNotificacionesPendientes();
      res.json({ mensaje: 'Envío completado. Revisá tu bandeja de entrada.' });
    } catch (err) {
      next(err);
    }
  });
}

module.exports = router;
