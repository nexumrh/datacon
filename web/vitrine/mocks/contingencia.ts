// Vitrine: sem fila offline (não toca no armazenamento do aparelho).
export const NA_FILA = new Set<string>();
export type ItemFila = any;
export const remover = async (_id: string) => {};
export function useFila(_tid?: string | null): any[] { return []; }
export function useOnline() { return true; }
export const novaChave = () => 'demo-' + Math.random().toString(36).slice(2, 18).padEnd(16, '0');
export async function enfileirar() { return null as any; }
export async function sincronizar() { return { enviados: 0, conflitos: 0 }; }
export function iniciarContingencia() {}
export async function pendentesDoUsuario() { return 0; }
