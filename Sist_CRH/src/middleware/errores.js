const { validationResult } = require('express-validator');

// Ejecutar validaciones de express-validator y responder si hay errores
const validar = (req, res, next) => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    return res.status(400).json({
      error: 'Datos inválidos',
      detalle: errores.array().map((e) => ({ campo: e.path, mensaje: e.msg })),
    });
  }
  next();
};

// Manejador global de errores (va al final de app.js)
const manejarError = (err, req, res, next) => {
  console.error(`[${new Date().toISOString()}] ERROR:`, err);

  // Errores de clave única de PostgreSQL
  if (err.code === '23505') {
    const campo = err.detail?.match(/\((.+)\)/)?.[1] || 'campo';
    return res.status(409).json({ error: `Ya existe un registro con ese ${campo}` });
  }

  // Errores de FK (intentar borrar algo referenciado)
  if (err.code === '23503') {
    return res.status(409).json({ error: 'No se puede eliminar: existen registros relacionados' });
  }

  const status = err.status || 500;
  const mensaje = process.env.NODE_ENV === 'production'
    ? 'Error interno del servidor'
    : err.message;

  res.status(status).json({ error: mensaje });
};

module.exports = { validar, manejarError };
