import { Resend } from 'resend';
import 'dotenv/config';
import { escapeHtml } from '../utils/escapeHtml';

const resend = new Resend(process.env.RESEND_API_KEY);

export async function sendContactEmail(name: string, email: string, message: string) {
   try {
    const { data, error } = await resend.emails.send({
      from: 'onboarding@resend.dev',
      to: ['portafolioandr3so7alvaro@gmail.com'],
      subject: 'Nuevo mensaje desde el portafolio ✉️',
      // Todo lo que escribe el visitante se escapa: no debe poder inyectar HTML en el correo.
      html: `
        <p><strong>Nombre:</strong> ${escapeHtml(name)}</p>
        <p><strong>Email:</strong> ${escapeHtml(email)}</p>
        <p><strong>Mensaje:</strong><br/>${escapeHtml(message).replace(/\r?\n/g, '<br/>')}</p>
      `,
    });

    if (error) {
      console.error('❌ Error al enviar correo:', error);
      return { success: false, error };
    }

    return { success: true, data };
  } catch (err) {
    console.error('❗ Excepción inesperada:', err);
    return { success: false, error: err };
  }
}