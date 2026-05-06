require('dotenv').config();
const { Resend } = require('resend');
const resend = new Resend(process.env.RESEND_API_KEY);

resend.emails.send({
  from: 'Centro Regional de Hemoterapia <onboarding@resend.dev>',
  to: 'eli.riverosale@gmail.com',
  subject: 'Juan, podés donar sangre pronto',
  html: `
    <!DOCTYPE html>
    <html lang="es">
    <head><meta charset="UTF-8"></head>
    <body style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; color: #333;">
      <div style="border-top: 4px solid #c0392b; padding-top: 20px;">
        <h2 style="color: #c0392b; margin-bottom: 16px;">Centro Regional de Hemoterapia</h2>
        <p style="font-size: 16px; line-height: 1.6; margin-bottom: 24px;">
          Hola Juan! Te recordamos que en 7 días (el 13/05/2026) podrás volver a donar sangre 
          en el Centro Regional de Hemoterapia. Tu donación salva vidas. ¡Te esperamos!
        </p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
        <p style="font-size: 12px; color: #999;">
          Este mensaje fue enviado automáticamente. Si no deseas recibir más notificaciones, 
          contactate con el centro para actualizar tus preferencias.
        </p>
      </div>
    </body>
    </html>
  `
}).then(r => console.log('Enviado:', JSON.stringify(r)))
  .catch(e => console.error('Error:', e));