/** Artigo da base de conhecimento com o passo a passo e as imagens (chat das empresas e portal do suporte). */
import { useEffect, useState } from 'react';
import { doc } from 'firebase/firestore';
import { X, ThumbsUp, ThumbsDown, ImageOff } from 'lucide-react';
import { db, api } from './fb';
import { useDoc } from './dados';

const cache = new Map<string, Promise<string>>();
/** Imagem da base (data URL), com cache por sessão. */
export function urlImagemBase(id: string) {
  if (!cache.has(id)) cache.set(id, api<{ base64: string }>('imagemBase', { id }).then((r) => {
    const b = r.base64, tipo = b.startsWith('iVBOR') ? 'image/png' : b.startsWith('UklGR') ? 'image/webp' : b.startsWith('R0lGOD') ? 'image/gif' : 'image/jpeg';
    return `data:${tipo};base64,${b}`;
  }).catch((e) => { cache.delete(id); throw e; }));
  return cache.get(id)!;
}
export function ImagemBase({ id, alt, onClick, style }: { id: string; alt?: string; onClick?: (url: string) => void; style?: React.CSSProperties }) {
  const [url, setUrl] = useState<string | null>(null), [erro, setErro] = useState(false);
  useEffect(() => { let vivo = true; setUrl(null); setErro(false); urlImagemBase(id).then((u) => vivo && setUrl(u)).catch(() => vivo && setErro(true)); return () => { vivo = false; }; }, [id]);
  if (erro) return <div className="kb-img vaz"><ImageOff size={18} /> Imagem indisponível</div>;
  if (!url) return <div className="kb-img vaz">Carregando a imagem…</div>;
  return <img className="kb-img" src={url} alt={alt || ''} style={{ cursor: onClick ? 'zoom-in' : undefined, ...style }} onClick={() => onClick?.(url)} />;
}

export function ArtigoVisor({ id, aoFechar, avaliar = true }: { id: string; aoFechar: () => void; avaliar?: boolean }) {
  const a = useDoc(doc(db, 'baseConhecimento', id), [id]), [zoom, setZoom] = useState<string | null>(null), [votou, setVotou] = useState<boolean | null>(null);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && (zoom ? setZoom(null) : aoFechar()); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [zoom, aoFechar]);
  const passos: any[] = a?.passos?.length ? a.passos : String(a?.texto || '').split('\n').filter(Boolean).map((t: string) => ({ texto: t.replace(/^\s*\d+[.)]\s*/, '') }));
  return <div className="kb-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
    <div className="kb-visor" role="dialog" aria-label={a?.titulo || 'Artigo'}>
      <header><b>{a === undefined ? 'Carregando…' : a ? a.titulo : 'Artigo não encontrado'}</b><button onClick={aoFechar} aria-label="Fechar"><X size={18} /></button></header>
      <div className="kb-corpo">
        {a?.resumo && <p className="kb-resumo">{a.resumo}</p>}
        {a && <ol className="kb-passos">{passos.map((p, i) => <li key={i}><span className="kb-n">{i + 1}</span><div>{p.texto && <p>{p.texto}</p>}{p.imagem?.id && <ImagemBase id={p.imagem.id} alt={`Passo ${i + 1}`} onClick={setZoom} />}</div></li>)}</ol>}
        {a && avaliar && <div className="kb-util">{votou === null ? <><span>Isso ajudou?</span>
          <button onClick={() => { setVotou(true); api('avaliarArtigoBase', { id, util: true }).catch(() => null); }}><ThumbsUp size={15} /> Sim</button>
          <button onClick={() => { setVotou(false); api('avaliarArtigoBase', { id, util: false }).catch(() => null); }}><ThumbsDown size={15} /> Não</button></>
          : <span>{votou ? 'Que bom! Obrigado pelo retorno.' : 'Obrigado! Se precisar, chame um atendente pelo chat.'}</span>}</div>}
      </div>
    </div>
    {zoom && <div className="kb-zoom" onClick={() => setZoom(null)}><img src={zoom} alt="" /></div>}
  </div>;
}

/** Reduz a imagem antes de enviar (máx. 1600 px, JPEG ~82%). GIF vai como está. */
export async function prepararImagem(f: File): Promise<{ nome: string; base64: string }> {
  if (!f.type.startsWith('image/')) throw new Error('Escolha uma imagem (JPG, PNG, WEBP ou GIF).');
  const ler = (b: Blob) => new Promise<string>((ok, nok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => nok(new Error('Não foi possível ler a imagem.')); r.readAsDataURL(b); });
  if (f.type === 'image/gif') { if (f.size > 5 * 1024 * 1024) throw new Error('A imagem precisa ter até 5 MB.'); return { nome: f.name, base64: (await ler(f)).replace(/^data:[^,]*,/, '') }; }
  const url = await ler(f), img = new Image(); await new Promise((ok, nok) => { img.onload = ok; img.onerror = () => nok(new Error('Imagem inválida.')); img.src = url; });
  const k = Math.min(1, 1600 / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
  const g = cv.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
  return { nome: f.name.replace(/\.\w+$/, '') + '.jpg', base64: cv.toDataURL('image/jpeg', 0.82).replace(/^data:[^,]*,/, '') };
}
