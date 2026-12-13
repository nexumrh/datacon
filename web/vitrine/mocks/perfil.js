// Perfil da demonstração (vitrine): definido pelo portal montado.
const PORTAL = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_PORTAL) || (globalThis.__VIT_PORTAL__ || 'vendedor');
const PAPEL = { vendedor: 'VENDEDOR', gerente: 'GERENTE', admin: 'ADMIN', caixa: 'CAIXA' }[PORTAL] || null;
const PLAT = { master: 'OWNER', suporte: 'SUPORTE' }[PORTAL] || null;
const NOME = { vendedor: 'Ana Souza', gerente: 'Carlos Lima', admin: 'Mariana Alves', caixa: 'Bruno Costa', master: 'Admin Master', suporte: 'Júlia Ramos' }[PORTAL] || 'Ana Souza';
export const PERFIL = { portal: PORTAL, papel: PAPEL, plat: PLAT, nome: NOME, uid: 'u-demo', tid: PLAT ? null : 'EMP-1', email: 'demo@exemplo.com.br' };
