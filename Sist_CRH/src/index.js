const cron = require('node-cron');
const { enviarNotificacionesPendientes } = require('./services/notificaciones.service');

const iniciarScheduler = () => {
  // Ejecutar todos los días a las 8:00 AM (hora Argentina = UTC-3)
  // En UTC son las 11:00 AM
  cron.schedule('0 11 * * *', async () => {
    console.log(`[Scheduler] ${new Date().toISOString()} - Iniciando envío de notificaciones`);
    try {
      await enviarNotificacionesPendientes();
      console.log(`[Scheduler] Ciclo completado`);
    } catch (err) {
      console.error('[Scheduler] Error en el ciclo de notificaciones:', err);
    }
  }, {
    timezone: 'America/Argentina/Salta',
  });

  console.log('[Scheduler] Iniciado - notificaciones se enviarán a las 8:00 AM');
};

module.exports = { iniciarScheduler };
