const { Resend } = require('resend');
const { query } = require('../config/pool');

const resend = new Resend(process.env.RESEND_API_KEY);

// ============================================================
// Programar notificaciones al registrar una donación
// Se llama dentro de la transacción de registro de donación
// ============================================================
const programarNotificacionesDonacion = async (client, donacion, donante) => {
  const notificaciones = [];
  const { proxima_fecha, id: donacion_id } = donacion;
  const { id: donante_id, email_opt_in, whatsapp_opt_in, nombre, apellido } = donante;

  const canales = [];
  if (email_opt_in) canales.push('email');
  if (whatsapp_opt_in) canales.push('whatsapp');

  for (const canal of canales) {
    // Recordatorio 7 días antes
    const fecha7dias = new Date(proxima_fecha);
    fecha7dias.setDate(fecha7dias.getDate() - 7);
    fecha7dias.setHours(9, 0, 0, 0); // 9am

    // Solo programar si la fecha es futura
    if (fecha7dias > new Date()) {
      notificaciones.push({
        donante_id,
        donacion_id,
        canal,
        tipo: 'recordatorio_7_dias',
        asunto: `${nombre}, podés donar sangre pronto`,
        mensaje: generarMensaje('recordatorio_7_dias', { nombre, proxima_fecha }),
        programado_para: fecha7dias,
      });
    }

    // Recordatorio el día exacto
    const fechaDia = new Date(proxima_fecha);
    fechaDia.setHours(9, 0, 0, 0);

    if (fechaDia > new Date()) {
      notificaciones.push({
        donante_id,
        donacion_id,
        canal,
        tipo: 'recordatorio_dia',
        asunto: `${nombre}, hoy podés donar sangre`,
        mensaje: generarMensaje('recordatorio_dia', { nombre }),
        programado_para: fechaDia,
      });
    }
  }

  if (notificaciones.length === 0) return;

  // Insertar todas las notificaciones programadas
  for (const n of notificaciones) {
    await client.query(
      `INSERT INTO notificaciones
         (donante_id, donacion_id, canal, tipo, asunto, mensaje, programado_para)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [n.donante_id, n.donacion_id, n.canal, n.tipo, n.asunto, n.mensaje, n.programado_para]
    );
  }
};

// ============================================================
// Enviar notificaciones pendientes (llamado por el scheduler)
// ============================================================
const enviarNotificacionesPendientes = async () => {
  // Obtener notificaciones que deben enviarse ahora (con intentos < 3)
  const pendientes = await query(
    `SELECT n.*, d.email, d.telefono, d.nombre, d.apellido
     FROM notificaciones n
     JOIN donantes d ON d.id = n.donante_id
     WHERE n.estado = 'pendiente'
       AND n.programado_para <= NOW()
       AND n.intentos < 3
     ORDER BY n.programado_para ASC
     LIMIT 50`
  );

  if (pendientes.rowCount === 0) return;

  console.log(`[Notificaciones] Procesando ${pendientes.rowCount} notificaciones pendientes`);

  for (const notif of pendientes.rows) {
    await enviarNotificacion(notif);
  }
};

const enviarNotificacion = async (notif) => {
  // Incrementar intentos inmediatamente
  await query(
    'UPDATE notificaciones SET intentos = intentos + 1 WHERE id = $1',
    [notif.id]
  );

  try {
    if (notif.canal === 'email') {
      await enviarEmail(notif);
    } else if (notif.canal === 'whatsapp') {
      await enviarWhatsApp(notif);
    }

    // Marcar como enviada
    await query(
      `UPDATE notificaciones
       SET estado = 'enviada', enviado_at = NOW()
       WHERE id = $1`,
      [notif.id]
    );

  } catch (err) {
    console.error(`[Notificaciones] Error enviando ${notif.id}:`, err.message);

    const nuevoEstado = notif.intentos >= 3 ? 'fallida' : 'pendiente';

    await query(
      `UPDATE notificaciones
       SET estado = $1, error_detalle = $2
       WHERE id = $3`,
      [nuevoEstado, err.message, notif.id]
    );
  }
};

const enviarEmail = async (notif) => {
  if (!notif.email) throw new Error('El donante no tiene email registrado');

  await resend.emails.send({
    from: `${process.env.EMAIL_FROM_NAME} <onboarding@resend.dev>`,
    to: notif.email,
    subject: notif.asunto,
    html: plantillaEmailHTML(notif.mensaje, notif.asunto),
    text: notif.mensaje,
  });
};

const enviarWhatsApp = async (notif) => {
  // Requiere WHATSAPP_TOKEN y WHATSAPP_PHONE_ID en .env
  if (!process.env.WHATSAPP_TOKEN) {
    throw new Error('WhatsApp no configurado');
  }

  const telefono = notif.telefono?.replace(/\D/g, ''); // solo dígitos
  if (!telefono) throw new Error('El donante no tiene teléfono registrado');

  const response = await fetch(
    `https://graph.facebook.com/v18.0/${process.env.WHATSAPP_PHONE_ID}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: `54${telefono}`, // código Argentina
        type: 'text',
        text: { body: notif.mensaje },
      }),
    }
  );

  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error?.message || 'Error en WhatsApp API');
  }
};

// ============================================================
// Generador de mensajes
// ============================================================
const generarMensaje = (tipo, { nombre, proxima_fecha } = {}) => {
  const fecha = proxima_fecha
    ? new Date(proxima_fecha).toLocaleDateString('es-AR')
    : '';

  const mensajes = {
    recordatorio_7_dias: `Hola ${nombre}! Te recordamos que en 7 días (el ${fecha}) podrás volver a donar sangre en el Centro Regional de Hemoterapia. Tu donación salva vidas. ¡Te esperamos!`,
    recordatorio_dia:    `Hola ${nombre}! Hoy es el día en que podés volver a donar sangre. Acercate al Centro Regional de Hemoterapia y ayudá a salvar vidas. ¡Gracias por tu generosidad!`,
    bienvenida:          `Hola ${nombre}! Gracias por registrarte como donante en el Centro Regional de Hemoterapia. Tu compromiso es muy valioso para nuestra comunidad.`,
  };

  return mensajes[tipo] || '';
};

// ============================================================
// Plantilla HTML de email (simple y limpia)
// ============================================================
const plantillaEmailHTML = (mensaje, titulo) => `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${titulo}</title>
</head>
<body style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; color: #333;">
  <div style="border-top: 4px solid #c0392b; padding-top: 20px;">
    <h2 style="color: #c0392b; margin-bottom: 16px;">Centro Regional de Hemoterapia</h2>
    <p style="font-size: 16px; line-height: 1.6; margin-bottom: 24px;">${mensaje}</p>
    <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
    <p style="font-size: 12px; color: #999;">
      Este mensaje fue enviado automáticamente. Si no deseas recibir más notificaciones, 
      contactate con el centro para actualizar tus preferencias.
    </p>
  </div>
</body>
</html>
`;

module.exports = {
  programarNotificacionesDonacion,
  enviarNotificacionesPendientes,
};
