import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buscarAjuda, respostaAutomatica, ARTIGOS } from '../lib/ajuda';
import { silenciaveis, TIPOS_AVISO } from '../lib/avisos';
import { situacaoGarantia } from '../garantias';
import { tipoReal } from '../documentos';

test('assistente: acha a resposta certa e não inventa quando não sabe', () => {
  assert.equal(buscarAjuda('esqueci minha senha, como redefinir?')[0].artigo.id, 'senha');
  assert.equal(buscarAjuda('não consigo entrar no sistema')[0].artigo.id, 'login');
  assert.equal(buscarAjuda('como faço a transferência de aparelho para outra loja')[0].artigo.id, 'transferencia');
  assert.equal(buscarAjuda('IMEI duplicado na entrada')[0].artigo.id, 'estoque');
  assert.equal(buscarAjuda('a NFC-e deu rejeição')[0].artigo.id, 'nota');
  assert.equal(buscarAjuda('cliente voltou com defeito na garantia')[0].artigo.id, 'garantia');
  assert.equal(respostaAutomatica('quero falar sobre o tempo em Curitiba'), null);
  assert.ok(respostaAutomatica('como abrir o caixa')!.texto.includes('Falar com um atendente'));
  assert.equal(new Set(ARTIGOS.map((a) => a.id)).size, ARTIGOS.length);
});

test('garantia: em garantia, vencida e sem venda', () => {
  const agora = Date.parse('2026-06-01T12:00:00Z');
  assert.deepEqual(situacaoGarantia({ status: 'VENDIDO', garantiaAte: agora + 10 * 864e5 }, agora), { situacao: 'EM_GARANTIA', diasRestantes: 10 });
  assert.equal(situacaoGarantia({ status: 'VENDIDO', garantiaAte: agora - 864e5 }, agora).situacao, 'VENCIDA');
  assert.equal(situacaoGarantia({ status: 'DISPONIVEL', garantiaAte: agora + 864e5 }, agora).situacao, 'SEM_GARANTIA');
});

test('documentos: tipo pelo conteúdo, não pela extensão', () => {
  assert.equal(tipoReal(Buffer.from('%PDF-1.7\n...')), 'application/pdf');
  assert.equal(tipoReal(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0])), 'image/jpeg');
  assert.equal(tipoReal(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), 'image/png');
  assert.equal(tipoReal(Buffer.from('RIFF\0\0\0\0WEBPVP8 ')), 'image/webp');
  assert.equal(tipoReal(Buffer.from('<?xml version="1.0"?><nfeProc/>')), 'application/xml');
  assert.equal(tipoReal(Buffer.from('MZ\x90\0executavel')), null);
  assert.equal(tipoReal(Buffer.from('<html><script>')), null);
});

test('avisos: críticos não podem ser silenciados', () => {
  assert.deepEqual(silenciaveis(['NOVA_VENDA', 'DIVERGENCIA_CAIXA', 'INVENTADO', 'ATIVIDADE_SUSPEITA', 'META_ATINGIDA']), ['NOVA_VENDA', 'META_ATINGIDA']);
  assert.ok(TIPOS_AVISO.ATIVIDADE_SUSPEITA.critico);
});
