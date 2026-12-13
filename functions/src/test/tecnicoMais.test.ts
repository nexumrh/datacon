import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explicarRejeicao } from '../lib/rejeicaoNfce';

test('Rejeição da NFC-e explicada em português simples', () => {
  assert.match(explicarRejeicao('Rejeicao: NCM inexistente'), /NCM/);
  assert.match(explicarRejeicao('Rejeição: IE do emitente não cadastrada'), /Inscrição estadual/);
  assert.match(explicarRejeicao('Rejeicao: CNPJ do emitente invalido'), /CNPJ/);
  assert.match(explicarRejeicao('Certificado do emitente vencido'), /Certificado/);
  assert.match(explicarRejeicao('Rejeicao: CSC invalido'), /CSC/);
  assert.match(explicarRejeicao('Rejeicao: Duplicidade de NF-e'), /duplicidade/);
  assert.match(explicarRejeicao('Rejeicao: CPF do destinatario invalido'), /CPF/);
  assert.match(explicarRejeicao('Rejeição 999 qualquer'), /mensagem da SEFAZ/);
});
