require('dotenv').config();
const express = require('express');
const cors = require('cors');

const authRoutes           = require('./src/routes/auth.routes');
const donantesRoutes       = require('./src/routes/donantes.routes');
const donacionesRoutes     = require('./src/routes/donaciones.routes');
const notificacionesRoutes = require('./src/routes/notificaciones.routes');
const dashboardRoutes      = require('./src/routes/dashboard.routes');
const { manejarError }     = require('./src/middleware/errores');
const { iniciarScheduler } = require('./src/index');

const app = express();

// ── Middleware global ──────────────────────────────────────
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3001',
  credentials: true,
}));
app.use(express.json());

// Log de requests en desarrollo
if (process.env.NODE_ENV !== 'production') {
  app.use((req, _res, next) => {
    console.log(`${req.method} ${req.url}`);
    next();
  });
}

// ── Health check ───────────────────────────────────────────
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ── Rutas de la API ────────────────────────────────────────
app.use('/api/auth',           authRoutes);
app.use('/api/donantes',       donantesRoutes);
app.use('/api/donaciones',     donacionesRoutes);
app.use('/api/notificaciones', notificacionesRoutes);
app.use('/api/dashboard',      dashboardRoutes);

// 404
app.use((_req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' });
});

// Error handler (siempre al final)
app.use(manejarError);

// ── Iniciar servidor ───────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\nServidor iniciado en puerto ${PORT}`);
  console.log(`Entorno: ${process.env.NODE_ENV || 'development'}\n`);
  iniciarScheduler();
});

module.exports = app;