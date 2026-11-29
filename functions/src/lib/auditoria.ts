import { Firestore, Transaction, DocumentReference } from 'firebase-admin/firestore';
import { GENESE, RegistroAuditoria, hashDo } from './cadeia';

export type DadosAuditoria = Omit<RegistroAuditoria, 'seq' | 'em' | 'escopo' | 'prevHash' | 'hash'>;

/**
 * Prepara o registro de auditoria dentro de uma transação. Precisa ser chamado ANTES de qualquer escrita da transação
 * (o Firestore exige ler antes de escrever). Depois, registrar() pode ser chamado quantas vezes forem necessárias.
 * escopo: 'plataforma' ou 'tenants/TENANT-0001'.
 */
export async function prepararAuditoria(db: Firestore, tx: Transaction, escopo: string) {
  const base = escopo === 'plataforma' ? db.collection('plataforma').doc('auditoria') : db.doc(escopo);
  const meta: DocumentReference = escopo === 'plataforma' ? db.collection('plataforma').doc('auditoriaMeta') : base.collection('meta').doc('auditoria');
  const col = escopo === 'plataforma' ? db.collection('plataforma').doc('auditoria').collection('registros') : base.collection('auditoria');
  const snap = await tx.get(meta);
  let seq: number = snap.exists ? Number(snap.get('seq')) || 0 : 0;
  let prev: string = snap.exists ? String(snap.get('ultimoHash') || GENESE) : GENESE;
  let usado = false;
  return {
    registrar(d: DadosAuditoria): RegistroAuditoria {
      seq += 1;
      const r: RegistroAuditoria = {
        seq, em: Date.now(), escopo, operacao: d.operacao, uid: d.uid, nome: d.nome ?? '', papel: d.papel ?? '',
        loja: d.loja ?? null, alvo: d.alvo ?? null, motivo: d.motivo ?? null, protocolo: d.protocolo ?? null,
        autorizacao: d.autorizacao ?? null, antes: d.antes ?? null, depois: d.depois ?? null, prevHash: prev,
      };
      r.hash = hashDo(r);
      prev = r.hash;
      tx.create(col.doc(String(seq).padStart(10, '0')), r as unknown as Record<string, unknown>);
      usado = true;
      return r;
    },
    /** Grava o ponteiro da cadeia. Chamar uma vez, no fim da transação. */
    fechar() { if (usado) tx.set(meta, { seq, ultimoHash: prev, atualizadoEm: Date.now() }); },
  };
}

export function colecaoAuditoria(db: Firestore, escopo: string) {
  return escopo === 'plataforma' ? db.collection('plataforma').doc('auditoria').collection('registros') : db.doc(escopo).collection('auditoria');
}
