/** Empresa de teste do Admin Master: entra nos portais das empresas (Administrador, Gerente, Vendedor, Caixa) sem tocar em dados de clientes. */
import { useState } from 'react';
import { api } from '../fb';
import { useSessao } from '../sessao';
import { Topo, Aviso, Campo, BotaoAcao, useToast } from '../ui';
import { PORTAIS, ChavePortal } from '../portal';
import { RAMOS, ramoDe } from '@nucleo/ramos';

const PERFIS: { papel: string; portal: ChavePortal; nome: string; texto: string }[] = [
  { papel: 'ADMIN', portal: 'admin', nome: 'Administrador', texto: 'Configurações, lojas, usuários, estoque, relatórios e tudo da empresa.' },
  { papel: 'GERENTE', portal: 'gerente', nome: 'Gerente', texto: 'Aprovações, estoque e vendas da loja.' },
  { papel: 'VENDEDOR', portal: 'vendedor', nome: 'Vendedor', texto: 'Vendas, orçamentos, clientes e, no restaurante, mesas e comandas.' },
  { papel: 'CAIXA', portal: 'caixa', nome: 'Caixa', texto: 'DATACON CAIXA: recebimentos, abertura e fechamento.' },
];

export function EmpresaTeste() {
  const s = useSessao(), toast = useToast();
  const [ramo, setRamo] = useState<string>(ramoDe(s.empresa?.config?.ramo));
  async function entrar(p: (typeof PERFIS)[number]) {
    // abre a aba antes da chamada (o navegador bloqueia janela aberta depois de esperar o servidor)
    const aba = window.open('about:blank', '_blank');
    try {
      await api('entrarEmpresaTeste', { papel: p.papel, ramo });
      await s.recarregar();
      const url = p.portal === 'caixa' ? PORTAIS.caixa.url + '?teste' : PORTAIS[p.portal].url + 'app';
      if (aba) aba.location.href = url; else location.assign(url);
      toast(`Entrando como ${p.nome}`);
    } catch (e) { aba?.close(); throw e; }
  }
  return <div className="col">
    <Topo titulo="Empresa de teste" sub="Sua empresa própria para testar e demonstrar os portais. As empresas clientes continuam fora do alcance do Admin Master." />
    <Aviso>Os dados desta empresa são só de teste e não entram em mensalidades nem no Nexum Pay. Para trocar de perfil, volte aqui e escolha outro.</Aviso>
    <div className="card col">
      <h2>Ramo da empresa de teste</h2>
      <p className="peq mut" style={{ margin: 0 }}>O ramo muda o menu, os nomes e as regras. Troque para ver como cada tipo de cliente usa o sistema.</p>
      <div className="grade g3" role="radiogroup" aria-label="Ramo">
        {(Object.keys(RAMOS) as (keyof typeof RAMOS)[]).map((k) => <button type="button" key={k} role="radio" aria-checked={ramo === k} className={'btn ' + (ramo === k ? '' : 'sec')} style={{ justifyContent: 'flex-start' }} onClick={() => setRamo(k)}>{RAMOS[k].nome}</button>)}
      </div>
    </div>
    <div className="grade g2">
      {PERFIS.map((p) => <div key={p.papel} className="card col" style={{ gap: 8 }}>
        <h2 style={{ margin: 0 }}>{p.nome}</h2><p className="peq mut" style={{ margin: 0 }}>{p.texto}</p>
        <div className="linha fim"><BotaoAcao acao={() => entrar(p)}>{`Entrar como ${p.nome}`}</BotaoAcao></div>
      </div>)}
    </div>
    {s.tid && <div className="linha"><BotaoAcao classe="btn sec" acao={async () => { await api('sairEmpresaTeste', {}); await s.recarregar(); toast('Saiu da empresa de teste'); }}>Sair da empresa de teste</BotaoAcao></div>}
    <Campo rotulo="Como funciona"><p className="peq mut" style={{ margin: 0 }}>O portal abre numa aba nova já com a sua conta, no perfil escolhido. Tudo o que fizer lá fica na auditoria da empresa de teste.</p></Campo>
  </div>;
}
