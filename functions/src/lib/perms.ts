/**
 * Matriz de permissões do DATACON (documento master, itens 8 e 9).
 * A mesma matriz é aplicada nas Cloud Functions (toda escrita) e espelhada nas regras do Firestore (leitura).
 * O administrador da empresa pode ajustar a matriz por papel (overrides), exceto as travas fixas abaixo.
 */

export const PAPEIS_EMPRESA = ['ADMIN', 'GERENTE', 'VENDEDOR', 'CAIXA', 'FINANCEIRO', 'SUPORTE_INT'] as const;
export type PapelEmpresa = (typeof PAPEIS_EMPRESA)[number];
export const PAPEIS_PLATAFORMA = ['OWNER', 'SUPORTE'] as const;
export type PapelPlataforma = (typeof PAPEIS_PLATAFORMA)[number];

export const NOME_PAPEL: Record<PapelEmpresa, string> = {
  ADMIN: 'Administrador da empresa', GERENTE: 'Gerente', VENDEDOR: 'Vendedor',
  CAIXA: 'Operador de caixa', FINANCEIRO: 'Financeiro', SUPORTE_INT: 'Suporte interno',
};

export const ACOES = ['ver', 'cadastrar', 'alterar', 'excluir', 'aprovar', 'transferir', 'receber', 'relatorios', 'cancelar'] as const;
export type Acao = (typeof ACOES)[number];

/** Módulos do menu geral (item 48). As chaves são estáveis: não renomear. */
export const MODULOS: Record<string, string> = {
  vendas: 'Vendas', estoque: 'Estoque (aparelhos, capas, películas e acessórios)', custos: 'Custos dos produtos', etiquetas: 'Etiquetas',
  movimentacoes: 'Movimentações', inventario: 'Inventário', transferencias: 'Transferências',
  protocolos: 'Ordens e protocolos', devolucoes: 'Trocas, devoluções e estornos', caixa: 'DATACON CAIXA', clientes: 'Clientes', garantias: 'Garantias e assistência',
  lojas: 'Lojas', usuarios: 'Gerentes e vendedores', fornecedores: 'Fornecedores', compras: 'Compras',
  financeiro: 'Financeiro', comissoes: 'Comissões', metas: 'Minhas Metas', campanhas: 'Campanhas', ranking: 'Ranking',
  suporte: 'SOLUTION', relatorios: 'Relatórios', auditoria: 'Auditoria', intelligence: 'DATACON Intelligence',
  administracao: 'Administração empresarial', configuracoes: 'Configurações', acessoSuporte: 'Acesso do suporte aos dados', documentos: 'Documentos digitais',
  restaurante: 'Restaurante (mesas, comandas, cozinha e delivery)',
};

export type Chave = `${string}.${Acao}`;
type Matriz = Partial<Record<PapelEmpresa, Chave[]>>;

/** Escopo do dado: 'todas' as lojas, só as 'lojas' autorizadas do usuário, ou só o que é 'proprio' dele. */
export type Escopo = 'todas' | 'lojas' | 'proprio';

const P = (mod: string, ...a: Acao[]) => a.map((x) => `${mod}.${x}` as Chave);

export const PADRAO: Matriz = {
  GERENTE: [
    ...P('lojas', 'ver'), ...P('usuarios', 'ver', 'cadastrar'), ...P('fornecedores', 'ver'), ...P('compras', 'ver', 'cadastrar', 'receber'),
    ...P('estoque', 'ver', 'cadastrar', 'alterar'), ...P('etiquetas', 'ver', 'cadastrar'),
    ...P('movimentacoes', 'ver', 'cadastrar'), ...P('inventario', 'ver', 'cadastrar'),
    ...P('transferencias', 'ver', 'cadastrar', 'transferir'), ...P('vendas', 'ver', 'cadastrar', 'aprovar', 'relatorios'), ...P('devolucoes', 'ver', 'cadastrar'),
    // na loja o gerente também abre, cobra e fecha o DATACON CAIXA (inclusive o caixa esquecido aberto, pelo DATACON Gestor)
    ...P('caixa', 'ver', 'cadastrar', 'receber', 'relatorios', 'aprovar'),
    ...P('protocolos', 'ver'), ...P('clientes', 'ver', 'cadastrar', 'alterar'), ...P('garantias', 'ver', 'cadastrar'),
    ...P('metas', 'ver'), ...P('campanhas', 'ver'), ...P('ranking', 'ver'), ...P('comissoes', 'ver'),
    ...P('suporte', 'ver', 'cadastrar'), ...P('relatorios', 'ver'), ...P('intelligence', 'ver'), ...P('documentos', 'ver', 'cadastrar'),
    ...P('restaurante', 'ver', 'cadastrar', 'alterar', 'cancelar', 'receber'),
  ],
  VENDEDOR: [
    ...P('lojas', 'ver'), ...P('vendas', 'ver', 'cadastrar'), ...P('estoque', 'ver'), ...P('protocolos', 'ver'),
    // o vendedor também abre, cobra e fecha o DATACON CAIXA (o administrador pode desligar em Configurações)
    ...P('caixa', 'ver', 'cadastrar', 'receber'),
    ...P('clientes', 'ver', 'cadastrar'), ...P('garantias', 'ver'), ...P('metas', 'ver'), ...P('comissoes', 'ver'),
    ...P('campanhas', 'ver'), ...P('suporte', 'ver', 'cadastrar'),
    // no restaurante o vendedor é o garçom: abre comanda e lança pedidos
    ...P('restaurante', 'ver', 'cadastrar'),
  ],
  CAIXA: [
    ...P('lojas', 'ver'), ...P('caixa', 'ver', 'cadastrar', 'receber'), ...P('estoque', 'ver'), ...P('vendas', 'ver'), ...P('protocolos', 'ver'), ...P('clientes', 'ver'),
    ...P('suporte', 'ver', 'cadastrar'), ...P('restaurante', 'ver', 'cadastrar', 'receber'),
  ],
  FINANCEIRO: [
    ...P('financeiro', 'ver', 'cadastrar', 'alterar', 'aprovar', 'relatorios'), ...P('custos', 'ver'), ...P('estoque', 'ver'), ...P('movimentacoes', 'ver'), ...P('caixa', 'ver', 'relatorios'),
    ...P('vendas', 'ver', 'relatorios'), ...P('protocolos', 'ver'), ...P('fornecedores', 'ver', 'cadastrar', 'alterar'),
    ...P('compras', 'ver', 'cadastrar', 'alterar', 'receber'), ...P('comissoes', 'ver', 'aprovar'), ...P('lojas', 'ver'),
    ...P('relatorios', 'ver'), ...P('suporte', 'ver', 'cadastrar'), ...P('documentos', 'ver', 'cadastrar'),
  ],
  SUPORTE_INT: [...P('suporte', 'ver', 'cadastrar', 'alterar'), ...P('protocolos', 'ver'), ...P('usuarios', 'ver'), ...P('lojas', 'ver')],
};

/** Escopo padrão por papel (o administrador e o financeiro veem a empresa toda). */
export const ESCOPO: Record<PapelEmpresa, Escopo> = {
  ADMIN: 'todas', FINANCEIRO: 'todas', GERENTE: 'lojas', CAIXA: 'lojas', SUPORTE_INT: 'todas', VENDEDOR: 'proprio',
};

/**
 * Travas fixas: não podem ser liberadas por override (documento master, itens 2, 8 e 13).
 * Vendedor nunca cancela ordem aberta nem exclui protocolo. Gerente só com autorização específica
 * (override explícito "protocolos.cancelar"/"protocolos.excluir" gravado pelo administrador).
 */
export const NUNCA: Partial<Record<PapelEmpresa, Chave[]>> = {
  // só o administrador da empresa cadastra lojas, gerentes e vendedores
  GERENTE: ['usuarios.cadastrar', 'usuarios.alterar', 'lojas.cadastrar', 'lojas.alterar'],
  VENDEDOR: ['custos.ver', 'protocolos.cancelar', 'protocolos.excluir', 'vendas.excluir', 'auditoria.ver', 'financeiro.ver', 'administracao.ver', 'acessoSuporte.ver', 'configuracoes.ver', 'ranking.ver'],
};

/** Ações que nenhum papel faz: a auditoria é imutável. */
export const NINGUEM: Chave[] = ['auditoria.alterar', 'auditoria.excluir', 'auditoria.cadastrar'];

export type Overrides = Partial<Record<PapelEmpresa, Record<string, boolean>>>;

export function pode(papel: string, chave: Chave, overrides?: Overrides): boolean {
  if (NINGUEM.includes(chave)) return false;
  if (papel === 'ADMIN') return true;
  if (!(PAPEIS_EMPRESA as readonly string[]).includes(papel)) return false;
  const p = papel as PapelEmpresa;
  if (NUNCA[p]?.includes(chave)) return false;
  const ov = overrides?.[p]?.[chave];
  if (typeof ov === 'boolean') return ov;
  return PADRAO[p]?.includes(chave) ?? false;
}

/** Valida um override recebido do navegador antes de gravar: só chaves conhecidas, nunca ADMIN, nunca travas. */
export function limparOverrides(entrada: unknown): Overrides {
  const out: Overrides = {};
  if (!entrada || typeof entrada !== 'object') return out;
  for (const [papel, mapa] of Object.entries(entrada as Record<string, unknown>)) {
    if (papel === 'ADMIN' || !(PAPEIS_EMPRESA as readonly string[]).includes(papel) || !mapa || typeof mapa !== 'object') continue;
    const p = papel as PapelEmpresa;
    for (const [chave, v] of Object.entries(mapa as Record<string, unknown>)) {
      const [mod, acao] = chave.split('.');
      if (!(mod in MODULOS) || !(ACOES as readonly string[]).includes(acao) || typeof v !== 'boolean') continue;
      if (v && (NUNCA[p]?.includes(chave as Chave) || NINGUEM.includes(chave as Chave))) continue;
      (out[p] ??= {})[chave] = v;
    }
  }
  return out;
}

/** Quem pode cadastrar qual papel. Gerente só cadastra vendedor (item 8). */
export function podeCadastrarPapel(quem: string, alvo: string, overrides?: Overrides): boolean {
  if (!(PAPEIS_EMPRESA as readonly string[]).includes(alvo)) return false;
  if (quem === 'ADMIN') return true;
  if (quem === 'GERENTE') return alvo === 'VENDEDOR' && pode(quem, 'usuarios.cadastrar', overrides);
  return false;
}
