import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../fb';
import { useSessao } from '../sessao';
import { Aviso, Marca, SeloStatus, BotaoAcao, codigoEmpresa } from '../ui';

/** Escolha da empresa (quem trabalha em mais de uma). A empresa escolhida é gravada na identidade pelo servidor. */
export default function Empresas() {
  const s = useSessao(), nav = useNavigate();
  const [l, setL] = useState<any[] | null>(null); const [erro, setErro] = useState('');
  async function escolher(tid: string) { await api('selecionarEmpresa', { tenantId: tid }); await s.recarregar(); nav('/app', { replace: true }); }
  useEffect(() => {
    if (s.plat) { nav('/plataforma', { replace: true }); return; }
    api<{ empresas: any[] }>('minhasEmpresas').then(async (r) => {
      setL(r.empresas);
      const ok = r.empresas.filter((e) => e.situacao === 'ATIVA' && e.status === 'ATIVO');
      if (ok.length === 1 && r.empresas.length === 1) await escolher(ok[0].tenantId).catch((e) => setErro(e.message));
    }).catch((e) => setErro(e.message));
  }, []);
  return <div className="acesso"><div className="card col">
    <Marca sub="Escolha a empresa" />
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    {!l && !erro && <p className="mut">Carregando…</p>}
    {l && !l.length && <Aviso tipo="alerta">Seu acesso ainda não está ligado a nenhuma empresa. Se você cadastrou a sua empresa, aguarde a aprovação; se é funcionário, peça o link de ativação a quem fez o seu cadastro.</Aviso>}
    {l?.map((e) => <div key={e.tenantId} className="card linha entre" style={{ padding: 14, boxShadow: 'none' }}>
      <div><b>{e.nome}</b><div className="peq mut">{e.papelNome} · código {codigoEmpresa(e.tenantId, e.codigo)}</div></div>
      {e.bloqueio ? <div className="linha" style={{ gap: 6 }}><span className="selo erro">Bloqueado · {e.bloqueio}</span><BotaoAcao classe="btn sm sec" acao={() => escolher(e.tenantId)}>Ver detalhes</BotaoAcao></div>
        : e.situacao !== 'ATIVA' ? <SeloStatus s={e.situacao} /> : e.status !== 'ATIVO' ? <SeloStatus s={e.status} /> : <BotaoAcao classe="btn sm" acao={() => escolher(e.tenantId)}>Entrar</BotaoAcao>}
    </div>)}
    <button className="btn sec" onClick={s.sair}>Sair</button>
  </div></div>;
}
