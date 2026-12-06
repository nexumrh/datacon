/**
 * E-mail automático pelo Brevo (brevo.com). Variáveis do Worker: BREVO_API_KEY (segredo), BREVO_REMETENTE
 * (e-mail remetente verificado no Brevo) e BREVO_REMETENTE_NOME (padrão: DATACON). Sem a chave, nada é enviado
 * e o site continua oferecendo o envio pelo WhatsApp e pelo programa de e-mail.
 */
import { db, erro, exigirPlataforma, agora } from './contexto';
import { chamada, APP_URL } from './comum';
import { emailValido, texto as limpar } from './lib/valida';
import { mensagem, linksDe, Modelo, Destino } from './lib/mensagens';

const env = (k: string) => String(process.env[k] || '');
export const emailLigado = () => !!(env('BREVO_API_KEY') && env('BREVO_REMETENTE'));
export const links = () => linksDe(APP_URL.value(), env('URL_CAIXA') || undefined);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

function html(titulo: string, corpo: string) {
  const ps = corpo.split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px">${esc(p).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#1D4ED8;font-weight:bold">$1</a>').replace(/\n/g, '<br>')}</p>`).join('');
  return `<!doctype html><html><body style="margin:0;background:#EEF2F8;font-family:Arial,Helvetica,sans-serif;color:#13213D">
<div style="max-width:580px;margin:0 auto;padding:24px 14px"><div style="background:linear-gradient(115deg,#0B3A86,#011D46);color:#fff;border-radius:14px 14px 0 0;padding:18px 22px;font-size:20px;font-weight:bold;letter-spacing:.04em">DATACON<div style="font-size:14px;font-weight:normal;color:#9CC3FF;margin-top:4px">${esc(titulo)}</div></div>
<div style="background:#fff;border-radius:0 0 14px 14px;padding:22px;font-size:15px;line-height:1.55">${ps}</div>
<p style="font-size:12px;color:#7A86A3;text-align:center;margin-top:14px">Mensagem enviada pelo DATACON · Soluções que impulsionam seu negócio</p></div></body></html>`;
}

/** Envia e registra o resultado (plataforma/tecnico/emails). Nunca derruba a operação que chamou. */
export async function enviarEmail(para: string, assunto: string, corpo: string, origem: string, anexos: { nome: string; base64: string }[] = []): Promise<{ ok: boolean; erro?: string }> {
  let res: { ok: boolean; erro?: string } = { ok: false, erro: 'Envio automático de e-mail não configurado (Brevo).' };
  if (emailLigado() && emailValido(para)) {
    try {
      const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': env('BREVO_API_KEY'), 'Content-Type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ sender: { email: env('BREVO_REMETENTE'), name: env('BREVO_REMETENTE_NOME') || 'DATACON' }, to: [{ email: para }], subject: assunto, htmlContent: html(assunto, corpo), textContent: corpo, ...(anexos.length ? { attachment: anexos.map((a) => ({ name: a.nome, content: a.base64 })) } : {}) }) });
      const j: any = await r.json().catch(() => ({}));
      res = r.ok ? { ok: true } : { ok: false, erro: `Brevo ${r.status}: ${j.message || j.code || 'erro'}` };
    } catch (e: any) { res = { ok: false, erro: String(e?.message || e).slice(0, 200) }; }
  } else if (emailLigado()) res = { ok: false, erro: 'E-mail do destinatário inválido.' };
  await db.collection('plataforma').doc('tecnico').collection('emails').add({ para, assunto, origem, ok: res.ok, erro: res.erro || null, em: agora() }).catch(() => null);
  return res;
}
/** Mensagem pronta enviada sozinha (cadastro recebido, aprovado, reprovado). */
export const enviarModelo = (m: Modelo, d: Destino, origem: string) => { const x = mensagem(m, links(), d); return d.email ? enviarEmail(d.email, x.assunto, x.texto, origem) : Promise.resolve({ ok: false, erro: 'sem e-mail' }); };

export const statusEmail = chamada('statusEmail', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  const ult = await db.collection('plataforma').doc('tecnico').collection('emails').orderBy('em', 'desc').limit(20).get();
  return { ligado: emailLigado(), remetente: env('BREVO_REMETENTE') || null, ultimos: ult.docs.map((d) => d.data()) };
});
/** Botão "Enviar e-mail agora" do site (mensagem pronta editada pelo proprietário). */
export const enviarEmailCliente = chamada('enviarEmailCliente', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  const para = String(req.data?.para || '').trim().toLowerCase(), assunto = limpar(req.data?.assunto, 150), corpo = String(req.data?.texto || '').slice(0, 8000);
  if (!emailValido(para)) throw erro('invalid-argument', 'Informe um e-mail válido.');
  if (assunto.length < 3 || corpo.trim().length < 10) throw erro('invalid-argument', 'Escreva o assunto e a mensagem.');
  if (!emailLigado()) throw erro('failed-precondition', 'O envio automático de e-mail ainda não foi configurado (Brevo).');
  const r = await enviarEmail(para, assunto, corpo, 'manual:' + p.uid);
  if (!r.ok) throw erro('failed-precondition', 'Não foi possível enviar: ' + r.erro);
  return { ok: true };
});
