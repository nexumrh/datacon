import { useEffect, useState } from 'react';
import { BadgeCheck, Check, ArrowRight, FileText, Smartphone, ShieldCheck } from 'lucide-react';
import { useSessao } from '../sessao';
import { Topo, Aviso } from '../ui';

/**
 * Plano Fidelidade do DATACON (21/12/2026): mostra o desconto e o prazo (definidos no Portal do Dono do NEXUM PAY)
 * e leva ao NEXUM PAY para contratar, onde o administrador lê e assina o contrato e o desconto vale na hora.
 */
const PAY = 'https://pay.nexumdp.com.br/';
const API_PADRAO = 'https://nexumpay.wevellenerrera21.workers.dev';
type Nivel = { k: string; nome: string; meses: number; descontoPct: number; licencas?: number };
const PADRAO: Nivel[] = [{ k: 'atual', nome: 'Plano Fidelidade', meses: 12, descontoPct: 10, licencas: 0 }];
const brl = (n: number) => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pct = (n: number) => String(n).replace('.', ',');

const CSS = `.dcf{display:flex;flex-direction:column;gap:18px;max-width:1040px}
.dcf-hero{position:relative;overflow:hidden;border-radius:18px;padding:30px 32px;color:#fff;background:radial-gradient(110% 140% at 100% 0%,rgba(14,165,233,.35) 0%,rgba(14,165,233,0) 55%),linear-gradient(135deg,#0B1F3A 0%,#13305A 70%,#164274 100%);box-shadow:0 18px 50px rgba(11,31,58,.22)}
.dcf-hero:after{content:"";position:absolute;right:-70px;bottom:-90px;width:300px;height:300px;border-radius:50%;border:1px solid rgba(255,255,255,.08)}
.dcf-tag{display:inline-flex;align-items:center;gap:8px;font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:#BAE6FD;background:rgba(14,165,233,.16);border:1px solid rgba(186,230,253,.28);padding:6px 12px;border-radius:999px}
.dcf-hero h1{margin:14px 0 6px;font-size:30px;line-height:1.15;letter-spacing:-.02em;color:#fff}
.dcf-hero p{margin:0;max-width:620px;color:rgba(255,255,255,.8);font-size:15px;line-height:1.55}
.dcf-k{display:flex;gap:30px;flex-wrap:wrap;margin-top:22px}.dcf-k div{display:flex;flex-direction:column}.dcf-k b{font-size:22px}.dcf-k small{color:rgba(255,255,255,.65);font-size:12.5px}
.dcf-oferta{display:grid;grid-template-columns:1.1fr 1fr;gap:0;background:#fff;border:1.5px solid #0EA5E9;border-radius:18px;overflow:hidden;box-shadow:0 18px 44px rgba(14,165,233,.14)}
.dcf-o1{padding:26px;display:flex;flex-direction:column;gap:14px}.dcf-o2{padding:26px;background:linear-gradient(180deg,#F0F9FF,#fff);border-left:1px solid #E0F2FE;display:flex;flex-direction:column;gap:12px;justify-content:center}
.dcf-big{display:flex;align-items:baseline;gap:8px}.dcf-big b{font-size:46px;line-height:1;letter-spacing:-.03em;color:var(--texto)}.dcf-big span{color:var(--mut);font-size:14px}
.dcf-li{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:9px}.dcf-li li{display:flex;gap:10px;font-size:14px;align-items:flex-start}.dcf-li svg{flex:none;color:var(--ok);margin-top:2px}
.dcf-preco small{display:block;color:var(--mut);font-size:12.5px}.dcf-preco s{color:var(--mut);font-size:15px}.dcf-preco b{display:block;font-size:30px;letter-spacing:-.02em;color:var(--texto)}
.dcf-bt{display:inline-flex;justify-content:center;align-items:center;gap:8px;border-radius:12px;padding:14px 18px;font-weight:700;font-size:15px;text-decoration:none;color:#fff;background:linear-gradient(135deg,#0EA5E9,#0369A1);box-shadow:0 10px 24px rgba(3,105,161,.25);transition:transform .15s}
.dcf-bt:hover{transform:translateY(-1px)}
.dcf-sec{background:#fff;border:1px solid var(--linha);border-radius:16px;padding:24px}.dcf-sec h2{margin:0 0 14px;font-size:17px;display:flex;align-items:center;gap:10px}
.dcf-ps{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px}.dcf-p{display:flex;gap:12px}.dcf-n{flex:none;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:#0B1F3A;color:#fff;font-weight:700}.dcf-p b{display:block;font-size:14.5px}.dcf-p span{font-size:13.5px;color:var(--mut);line-height:1.5}
.dcf-ct{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}.dcf-ct div{border:1px solid var(--linha2);border-radius:12px;padding:14px;background:#FAFBFD}.dcf-ct b{display:block;font-size:13.5px;margin-bottom:4px}.dcf-ct span{font-size:13px;color:var(--mut);line-height:1.5}
@media(max-width:760px){.dcf-oferta{grid-template-columns:1fr}.dcf-o2{border-left:0;border-top:1px solid #E0F2FE}.dcf-hero{padding:24px 20px}.dcf-hero h1{font-size:24px}}`;

async function buscarPrecos(): Promise<any> {
  let base = API_PADRAO;
  try { const j = await (await fetch(PAY + 'api.json', { cache: 'no-store' })).json(); if (j && /^https:\/\//.test(j.api)) base = String(j.api).replace(/\/+$/, ''); } catch { /* usa o padrão */ }
  const r = await fetch(base + '/api/fidelidadePrecos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ origem: 'DATACON' }) });
  const d = await r.json(); if (!r.ok) throw new Error(d.erro || 'sem resposta');
  return d;
}

export function PlanoFidelidade() {
  const s = useSessao();
  const [d, setD] = useState<any>(null), [aviso, setAviso] = useState(''), [ok, setOk] = useState(false);
  useEffect(() => { buscarPrecos().then(setD).catch(() => setAviso('Não consegui buscar os valores atualizados agora. Abaixo estão os do plano padrão; no NEXUM PAY aparecem os valores certos antes de você assinar.')).finally(() => setOk(true)); }, []);
  const n: Nivel = (d?.niveis?.[0]) || PADRAO[0];
  const mensal = Number((s.empresa as any)?.assinatura?.valor) || 0, fiel = Math.round(mensal * (1 - n.descontoPct / 100) * 100) / 100;
  const link = `${PAY}?fidelidade=1&sistema=datacon&plano=${encodeURIComponent(n.k || 'atual')}`;
  return <div className="col">
    <style>{CSS}</style>
    <Topo titulo="Plano Fidelidade" sub="Desconto na mensalidade do DATACON em troca de permanência. Você contrata e assina no NEXUM PAY." />
    {!ok ? <p className="mut">Carregando o Plano Fidelidade…</p> : d?.disponivel === false ? <div className="dcf-sec"><h2><BadgeCheck size={20} />Plano Fidelidade</h2><p className="mut" style={{ margin: 0 }}>O Plano Fidelidade do DATACON está pausado no momento. Fale com o SOLUTION para saber quando volta.</p></div> :
    <div className="dcf">
      <section className="dcf-hero"><span className="dcf-tag"><BadgeCheck size={14} />Para clientes DATACON</span>
        <h1>Plano Fidelidade DATACON</h1>
        <p>Fique com o DATACON pelo prazo do plano e pague menos em todas as mensalidades desse período. O desconto já vale na primeira fatura depois da assinatura.</p>
        <div className="dcf-k"><div><b>{pct(n.descontoPct)}%</b><small>de desconto na mensalidade</small></div><div><b>{n.meses} meses</b><small>de prazo de permanência</small></div>{mensal > 0 && <div><b>{brl((mensal - fiel) * n.meses)}</b><small>de economia no período</small></div>}</div>
      </section>
      {aviso && <Aviso>{aviso}</Aviso>}
      <div className="dcf-oferta">
        <div className="dcf-o1"><h3 style={{ margin: 0, fontSize: 19 }}>{n.nome && n.k !== 'atual' ? n.nome : 'Plano Fidelidade'}</h3>
          <div className="dcf-big"><b>{pct(n.descontoPct)}%</b><span>de desconto por {n.meses} meses</span></div>
          <ul className="dcf-li">
            <li><Check size={16} /><span>Mensalidade com desconto já na próxima fatura do NEXUM PAY</span></li>
            <li><Check size={16} /><span>Ao fim do prazo, a mensalidade volta ao preço do plano sozinha</span></li>
            <li><Check size={16} /><span>Se a mensalidade mudar (mais lojas ou outro plano), o mesmo percentual vale sobre o valor novo</span></li>
            <li><Check size={16} /><span>Contrato assinado no app, com cópia em PDF no e-mail da empresa</span></li>
          </ul></div>
        <div className="dcf-o2">
          {mensal > 0 ? <div className="dcf-preco"><small>Sua mensalidade hoje</small><s>{brl(mensal)}</s><small style={{ marginTop: 8 }}>Com o Plano Fidelidade</small><b>{brl(fiel)}<span style={{ fontSize: 14, color: 'var(--mut)', fontWeight: 500 }}> por mês</span></b></div>
            : <div className="dcf-preco"><small>Valor com desconto</small><b>{pct(n.descontoPct)}% a menos</b><small>O valor exato aparece no NEXUM PAY antes de assinar.</small></div>}
          <a className="dcf-bt" href={link} target="_blank" rel="noopener noreferrer">Contratar no NEXUM PAY <ArrowRight size={16} /></a>
          <span className="peq mut">Abre o NEXUM PAY já no Plano Fidelidade do DATACON. Entre com o CNPJ da empresa.</span>
        </div>
      </div>
      <section className="dcf-sec"><h2><Smartphone size={20} />Como contratar</h2><div className="dcf-ps">
        <div className="dcf-p"><span className="dcf-n">1</span><div><b>Abra o NEXUM PAY</b><span>Toque em Contratar e entre com o CNPJ da empresa e a senha do app.</span></div></div>
        <div className="dcf-p"><span className="dcf-n">2</span><div><b>Leia o contrato</b><span>O contrato completo aparece na tela, com o desconto, o prazo e a multa.</span></div></div>
        <div className="dcf-p"><span className="dcf-n">3</span><div><b>Assine no app</b><span>O desconto vale na hora e o contrato assinado chega em PDF no e-mail.</span></div></div>
      </div></section>
      <section className="dcf-sec"><h2><FileText size={20} />O que diz o contrato</h2><div className="dcf-ct">
        <div><b>Prazo de permanência</b><span>A empresa fica com o DATACON por {n.meses} meses. Ao fim, o desconto termina e a mensalidade volta ao preço do plano.</span></div>
        <div><b>Se sair antes</b><span>A multa são as mensalidades que faltam até o fim do prazo, já com o desconto. O valor exato aparece no contrato antes de assinar.</span></div>
        <div><b>Assinatura eletrônica</b><span>Feita no NEXUM PAY por quem representa a empresa, com data, hora e cópia em PDF no e-mail.</span></div>
      </div>
      <p className="peq mut linha" style={{ gap: 6, margin: '14px 0 0' }}><ShieldCheck size={14} />Se a sua empresa já estiver no Plano Fidelidade, o NEXUM PAY mostra o contrato ativo.</p></section>
    </div>}
  </div>;
}
