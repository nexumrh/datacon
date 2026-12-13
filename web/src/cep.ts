/** Busca rua, bairro, cidade e UF pelo CEP (ViaCEP, gratuito). Sem resposta, devolve null e a pessoa digita. */
export type EnderecoCep = { logradouro: string; bairro: string; cidade: string; uf: string };
const cache = new Map<string, EnderecoCep | null>();
export async function buscarCep(v: string): Promise<EnderecoCep | null> {
  const c = String(v || '').replace(/\D/g, '');
  if (c.length !== 8) return null;
  if (cache.has(c)) return cache.get(c)!;
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
    const j = await (await fetch(`https://viacep.com.br/ws/${c}/json/`, { signal: ctl.signal })).json(); clearTimeout(t);
    const r = j && !j.erro ? { logradouro: String(j.logradouro || ''), bairro: String(j.bairro || ''), cidade: String(j.localidade || ''), uf: String(j.uf || '') } : null;
    cache.set(c, r); return r;
  } catch { return null; }
}
export const mascaraCep = (v: string) => { const d = String(v || '').replace(/\D/g, '').slice(0, 8); return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d; };
