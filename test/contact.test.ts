import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const send = vi.fn();
vi.mock('resend', () => ({
  Resend: class {
    emails = { send };
  },
}));

const { escapeHtml } = await import('../src/utils/escapeHtml');
const { sendContactEmail } = await import('../src/services/resend');
const { contactSchema } = await import('../src/schemas/contact.schema');
const { app } = await import('../src/app');

const sentHtml = () => send.mock.calls[0][0].html as string;
const valid = { name: 'Ana', email: 'ana@example.com', message: 'Hola, me interesa tu trabajo.' };

describe('escapeHtml', () => {
  it('escapes every HTML special character', () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe('&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  });

  it('leaves normal text untouched', () => {
    expect(escapeHtml('Hola, ¿cómo estás? Ñandú 100%')).toBe('Hola, ¿cómo estás? Ñandú 100%');
  });
});

describe('sendContactEmail', () => {
  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue({ data: { id: '1' }, error: null });
  });

  it.each([
    ['<script>alert(1)</script>', '<script'],
    ['<a href="https://phishing.example">Verifica tu cuenta</a>', '<a '],
    ['<img src=x onerror="alert(1)">', '<img'],
    ['"><svg onload=alert(1)>', '<svg'],
    ['<p style="display:none">oculto</p>', '<p style'],
  ])('does not inject HTML from the message: %s', async (payload, forbidden) => {
    await sendContactEmail(payload, payload, payload);

    expect(sentHtml()).not.toContain(forbidden);
    expect(sentHtml()).toContain(escapeHtml(payload));
  });

  it('keeps the email layout and turns line breaks into <br/>', async () => {
    await sendContactEmail('Ana', 'ana@example.com', 'Línea 1\nLínea 2\r\nLínea 3');

    expect(sentHtml()).toContain('<p><strong>Nombre:</strong> Ana</p>');
    expect(sentHtml()).toContain('<p><strong>Email:</strong> ana@example.com</p>');
    expect(sentHtml()).toContain('Línea 1<br/>Línea 2<br/>Línea 3');
  });

  it('reports the Resend error without throwing', async () => {
    send.mockResolvedValue({ data: null, error: { message: 'fail' } });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(await sendContactEmail('Ana', 'ana@example.com', 'mensaje')).toMatchObject({ success: false });
  });
});

describe('contactSchema', () => {
  it('accepts the same valid data as before', () => {
    expect(contactSchema.safeParse(valid).success).toBe(true);
  });

  it.each([
    ['name', 'a'.repeat(101)],
    ['email', `${'a'.repeat(250)}@example.com`],
    ['message', 'a'.repeat(5001)],
  ])('rejects a %s that is too long', (field, value) => {
    expect(contactSchema.safeParse({ ...valid, [field]: value }).success).toBe(false);
  });

  it('accepts values at the limit', () => {
    expect(contactSchema.safeParse({ ...valid, name: 'a'.repeat(100), message: 'a'.repeat(5000) }).success).toBe(true);
  });
});

describe('POST /contact', () => {
  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue({ data: { id: '1' }, error: null });
  });

  it('sends the email with the escaped content', async () => {
    const res = await request(app).post('/contact').send({ ...valid, message: '<b>Hola</b> desde el formulario' });

    expect(res.status).toBe(200);
    expect(sentHtml()).toContain('&lt;b&gt;Hola&lt;/b&gt; desde el formulario');
  });

  it('rejects an oversized message without sending anything', async () => {
    const res = await request(app).post('/contact').send({ ...valid, message: 'a'.repeat(5001) });

    expect(res.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });
});
