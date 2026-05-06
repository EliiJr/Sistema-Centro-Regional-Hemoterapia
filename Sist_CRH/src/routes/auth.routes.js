const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { body } = require('express-validator');
const { query } = require('../config/pool');
const { validar } = require('../middleware/errores');
const { autenticar } = require('../middleware/autenticar');

const router = express.Router();

// ============================================================
// POST /api/auth/login
// ============================================================
router.post(
  '/login',
  [
    body('email').isEmail().withMessage('Email inválido').normalizeEmail(),
    body('password').notEmpty().withMessage('La contraseña es requerida'),
  ],
  validar,
  async (req, res, next) => {
    try {
      const { email, password } = req.body;

      const result = await query(
        'SELECT id, email, password_hash, nombre, apellido, activo FROM usuarios WHERE email = $1',
        [email]
      );

      const usuario = result.rows[0];

      // Mismo mensaje para email no encontrado o contraseña incorrecta
      // (evita enumerar usuarios válidos)
      if (!usuario || !usuario.activo) {
        return res.status(401).json({ error: 'Credenciales inválidas' });
      }

      const passwordOk = await bcrypt.compare(password, usuario.password_hash);
      if (!passwordOk) {
        return res.status(401).json({ error: 'Credenciales inválidas' });
      }

      // Actualizar último login
      await query('UPDATE usuarios SET ultimo_login = NOW() WHERE id = $1', [usuario.id]);

      const token = jwt.sign(
        { id: usuario.id, email: usuario.email, nombre: usuario.nombre },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
      );

      res.json({
        token,
        usuario: {
          id: usuario.id,
          email: usuario.email,
          nombre: usuario.nombre,
          apellido: usuario.apellido,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// GET /api/auth/me  -  Datos del usuario logueado
// ============================================================
router.get('/me', autenticar, async (req, res, next) => {
  try {
    const result = await query(
      'SELECT id, email, nombre, apellido, ultimo_login FROM usuarios WHERE id = $1',
      [req.usuario.id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

// ============================================================
// POST /api/auth/cambiar-password
// ============================================================
router.post(
  '/cambiar-password',
  autenticar,
  [
    body('passwordActual').notEmpty().withMessage('La contraseña actual es requerida'),
    body('passwordNueva')
      .isLength({ min: 8 })
      .withMessage('La nueva contraseña debe tener al menos 8 caracteres'),
  ],
  validar,
  async (req, res, next) => {
    try {
      const { passwordActual, passwordNueva } = req.body;

      const result = await query('SELECT password_hash FROM usuarios WHERE id = $1', [req.usuario.id]);
      const ok = await bcrypt.compare(passwordActual, result.rows[0].password_hash);

      if (!ok) {
        return res.status(400).json({ error: 'La contraseña actual es incorrecta' });
      }

      const nuevoHash = await bcrypt.hash(passwordNueva, 10);
      await query('UPDATE usuarios SET password_hash = $1 WHERE id = $2', [nuevoHash, req.usuario.id]);

      res.json({ mensaje: 'Contraseña actualizada correctamente' });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
