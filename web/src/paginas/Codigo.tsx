import { useState } from 'react';
import { auth } from '../fb';
import { api } from '../fb';
import { Aviso, Marca } from '../ui';

/** Pede o código do aplicativo autenticador depois da senha (verificação em duas etapas própria do DATACON). */
export default function Codigo({ sub = 'Verificação em duas etapas', aoConfirmar, aoVoltar }: { sub?: string; aoConfirmar?: () => void; aoVoltar?: () => void }) {
  const [codigo, setCodigo] = useState(''), [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false);
  async function enviar(e: React.FormEvent) {
    e.preventDefault(); setErro(''); setOcupado(true);
    try { await api('verificar2fa', { codigo }); await auth.currentUser!.getIdToken(true); aoConfirmar?.(); }
    catch (er: any) { setErro(er.message); setCodigo(''); } finally { setOcupado(false); }
  }
  return <div className="acesso"><div className="card col">
    <Marca sub={sub} />
    <form className="col" onSubmit={enviar}>
      <h2>Verificação em duas etapas</h2>
      <p className="mut" style={{ margin: 0 }}>Digite o código de 6 números do seu aplicativo autenticador.</p>
      <input className="inp" inputMode="numeric" autoFocus autoComplete="one-time-code" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))} aria-label="Código" />
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <button className="btn larg" disabled={ocupado || codigo.length !== 6}>{ocupado ? 'Verificando…' : 'Confirmar'}</button>
      <button type="button" className="btn sec larg" onClick={async () => { aoVoltar?.(); await auth.signOut(); }}>Sair</button>
    </form>
  </div></div>;
}
