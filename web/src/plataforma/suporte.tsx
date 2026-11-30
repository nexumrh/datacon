import { useEffect, useState } from 'react';
import { api } from '../fb';
import { Aviso, Campo, BotaoAcao, useToast } from '../ui';

export function IntegracaoCrm() {
  const toast = useToast(), [st, setSt] = useState<any>(null), [f, setF] = useState<any>(null), [n, setN] = useState(0);
  useEffect(() => { api('statusIntegracaoCrm').then((x) => { setSt(x); setF({ ativo: x.ativo, url: x.url, segredo: '' }); }); }, [n]);
  if (!st || !f) return null;
  return <div className="card col"><b>Integração com o CRM de suporte da NexumCell</b>
    <span className="peq mut">Os chamados que passam para a equipe entram no CRM como "Chat dos portais" (perfil DATACON). As respostas da equipe voltam ao DATACON a cada 2 minutos e na hora em que o usuário abre o chamado. Notas internas do CRM nunca saem de lá.</span>
    <div className="grade g3"><label className="linha"><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Ligada</label>
      <Campo rotulo="Endereço"><input className="inp" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://SEU-SERVIDOR/api/datacon-suporte" /></Campo>
      <Campo rotulo={st.temSegredo ? 'Segredo (deixe vazio para manter)' : 'Segredo compartilhado (32+ caracteres)'}><input className="inp" type="password" autoComplete="new-password" value={f.segredo} onChange={(e) => setF({ ...f, segredo: e.target.value })} /></Campo></div>
    {st.teste && <Aviso tipo={st.teste.ok ? 'ok' : 'erro'}>{st.teste.mensagem}</Aviso>}
    <div className="linha"><BotaoAcao acao={async () => { await api('salvarIntegracaoCrm', f); toast('Integração salva'); setN(n + 1); }}>Salvar</BotaoAcao>
      {st.ativo && <BotaoAcao classe="btn sec" acao={async () => setSt(await api('statusIntegracaoCrm', { testar: true }))}>Testar conexão</BotaoAcao>}</div></div>;
}
