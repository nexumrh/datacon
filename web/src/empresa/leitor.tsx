import { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';
import { api } from '../fb';
import { useSessao } from '../sessao';
import { Topo, Aviso, BotaoAcao, brl, fmtData, useToast, Modal } from '../ui';
import { ScanLine } from 'lucide-react';
import { SeloAparelho, NOME_TIPO, Historico, imprimir, etiquetaAparelho, etiquetaAcessorio } from './estoque';
import { useLojas } from './paginas';

/**
 * Leitor de código de barras e QR Code (item 19): câmera do celular ou tablet, ou leitor físico (USB/Bluetooth, que digita
 * no campo e tecla Enter). Localiza por código APA/CAP/PEL/ACE, IMEI, serial ou código de barras do fabricante.
 */
export function Leitor({ embutido }: { embutido?: boolean } = {}) {
  const s = useSessao(), toast = useToast(), lojas = useLojas() || [];
  const video = useRef<HTMLVideoElement>(null), ctrl = useRef<IScannerControls | null>(null), campo = useRef<HTMLInputElement>(null);
  const [camera, setCamera] = useState(false); const [termo, setTermo] = useState(''); const [res, setRes] = useState<any[] | null>(null); const [lido, setLido] = useState(''); const [erroCam, setErroCam] = useState('');
  const nomeLoja = (id: string) => lojas.find((l) => l.id === id)?.nome || '';

  async function buscar(t: string) {
    const x = t.trim(); if (!x) return;
    setLido(x); setRes(null);
    try { setRes((await api<{ itens: any[] }>('localizarItem', { termo: x })).itens); } catch (e: any) { toast(e.message, true); setRes([]); }
    setTermo(''); campo.current?.focus();
  }
  async function ligar() {
    setErroCam('');
    try {
      const r = new BrowserMultiFormatReader();
      ctrl.current = await r.decodeFromVideoDevice(undefined, video.current!, (resultado) => {
        if (resultado) { navigator.vibrate?.(80); ctrl.current?.stop(); setCamera(false); buscar(resultado.getText()); }
      });
      setCamera(true);
    } catch (e: any) { setErroCam(/Permission|NotAllowed/i.test(e?.name + e?.message) ? 'Permita o uso da câmera no navegador para ler os códigos.' : 'Não foi possível abrir a câmera neste aparelho.'); }
  }
  useEffect(() => () => ctrl.current?.stop(), []);

  return <div className="col">
    {!embutido && <Topo titulo="Leitor QR Code e código de barras" sub="Aponte a câmera ou use o leitor físico. Funciona com o código da etiqueta, o IMEI, o serial ou o código de barras do fabricante." />}
    <div className="grade g2">
      <div className="card col">
        <div style={{ background: '#0B1F3A', borderRadius: 10, overflow: 'hidden', aspectRatio: '4/3', display: 'grid', placeItems: 'center' }}>
          <video ref={video} style={{ width: '100%', height: '100%', objectFit: 'cover', display: camera ? 'block' : 'none' }} muted playsInline />
          {!camera && <span style={{ color: '#8FA3C0' }}>Câmera desligada</span>}
        </div>
        {erroCam && <Aviso tipo="erro">{erroCam}</Aviso>}
        {!camera ? <button className="btn" onClick={ligar}>Ler com a câmera</button> : <button className="btn sec" onClick={() => { ctrl.current?.stop(); setCamera(false); }}>Desligar a câmera</button>}
        <form className="linha" onSubmit={(e) => { e.preventDefault(); buscar(termo); }}>
          <input ref={campo} autoFocus className="inp mono" style={{ flex: 1 }} placeholder="Leitor físico ou digitação" value={termo} onChange={(e) => setTermo(e.target.value)} />
          <button className="btn sec">Localizar</button>
        </form>
      </div>
      <div className="col">
        {lido && <div className="peq mut">Lido: <span className="mono">{lido}</span></div>}
        {res === null && lido && <p className="mut">Localizando…</p>}
        {res && !res.length && <Aviso tipo="alerta">Nenhum produto encontrado para este código.</Aviso>}
        {res?.map((i) => i.itemTipo === 'APARELHO' ? <div key={i.id} className="card col">
          <div className="linha entre"><div><span className="mono">{i.codigo}</span><h2 style={{ margin: 0 }}>{i.marca} {i.modelo}</h2><div className="peq mut">{[i.capacidade, i.cor].filter(Boolean).join(' · ')}</div></div><SeloAparelho s={i.status} /></div>
          {i.foraDasSuasLojas ? <Aviso>Este aparelho está na loja {i.lojaNome}, fora das suas lojas.</Aviso> : <>
            <div className="grade g2"><div><span className="peq mut">IMEI</span><div className="mono">{i.imei}{i.imei2 && <><br />{i.imei2}</>}</div></div><div><span className="peq mut">Serial</span><div className="mono">{i.serial || '—'}</div></div>
              <div><span className="peq mut">Loja</span><div>{i.lojaNome}</div></div><div><span className="peq mut">Preço</span><div>{brl(i.preco)}</div></div><div><span className="peq mut">Entrada</span><div>{fmtData(i.entradaEm)}</div></div></div>
            {s.pode('etiquetas.cadastrar') && <div><BotaoAcao classe="btn sec sm" acao={() => imprimir([etiquetaAparelho(i, i.lojaNome)], '50x30', i.lojaId)}>Reimprimir etiqueta</BotaoAcao></div>}
            <Historico itemId={i.id} /></>}
        </div> : <div key={i.id} className="card col">
          <div><span className="mono">{i.codigo}</span><h2 style={{ margin: 0 }}>{i.descricao || `${NOME_TIPO[i.tipo as 'CAPA'] || ''} ${i.tipoProduto || ''}`}</h2><div className="peq mut">{[i.marca, i.modeloCompativel, i.cor, i.tamanho].filter(Boolean).join(' · ')}</div></div>
          <div><span className="peq mut">Quantidade por loja</span>{!i.saldos.length ? <div>Sem saldo nas suas lojas.</div> : i.saldos.map((x: any) => <div key={x.lojaId} className="linha entre"><span>{nomeLoja(x.lojaId) || x.lojaId}</span><b>{x.qtd}</b></div>)}</div>
          <div><span className="peq mut">Preço</span> <b>{brl(i.preco)}</b></div>
          {s.pode('etiquetas.cadastrar') && <div><BotaoAcao classe="btn sec sm" acao={() => imprimir([etiquetaAcessorio(i)], '50x30')}>Reimprimir etiqueta</BotaoAcao></div>}
          <Historico itemId={i.id} />
        </div>)}
        {!lido && <Aviso>Para registrar entradas e saídas, use o estoque do produto lido. A conferência de inventário fica em Inventário e a conferência de transferências em Transferências.</Aviso>}
      </div>
    </div>
  </div>;
}

/** Botão "Ler código" das telas de estoque: abre o leitor (câmera ou leitor físico) numa janela. */
export function BotaoLeitor() {
  const [a, setA] = useState(false);
  return <><button className="btn sec" onClick={() => setA(true)}><ScanLine size={16} />Ler código</button>
    {a && <Modal xl titulo="Ler código" sub="Câmera ou leitor físico: etiqueta, IMEI, serial ou código de barras" icone={<ScanLine />} aoFechar={() => setA(false)}><Leitor embutido /></Modal>}</>;
}
