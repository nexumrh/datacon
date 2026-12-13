"""Grava os áudios do treinamento do DATACON com a mesma voz humana do treinamento da NexumCell
(voz neural feminina pt-BR-ThalitaMultilingualNeural, pelo edge-tts, sem chave e sem custo).
uso: python gerar-audio.py <pasta>   (lê <pasta>/roteiro.json; grava <pasta>/<id>.mp3 e <pasta>/versao.json)
Só grava de novo o que mudou (hash da voz + texto). Áudio que falhar fica de fora: o player usa a voz do aparelho."""
import asyncio, json, os, sys, hashlib
import edge_tts

PASTA = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else '.')
VOZ = os.environ.get('VOZ', 'pt-BR-ThalitaMultilingualNeural')
roteiro = json.load(open(os.path.join(PASTA, 'roteiro.json'), encoding='utf-8'))
vpath = os.path.join(PASTA, 'versao.json')
versao = json.load(open(vpath, encoding='utf-8')) if os.path.exists(vpath) else {}

async def main():
    novo, gerados, falhas = {}, 0, 0
    for item in roteiro:
        h = hashlib.md5((VOZ + item['texto']).encode()).hexdigest()[:10]
        mp3 = os.path.join(PASTA, item['id'] + '.mp3')
        if versao.get(item['id'], {}).get('h') != h or not os.path.exists(mp3):
            ok = False
            for tentativa in range(5):  # o serviço de voz às vezes recusa por excesso de pedidos: espera e tenta de novo
                try:
                    await edge_tts.Communicate(item['texto'], VOZ, rate='+0%').save(mp3)
                    ok = os.path.getsize(mp3) > 1000
                    if ok: break
                except Exception as e:
                    print('tentativa', tentativa + 1, item['id'], e)
                await asyncio.sleep(4 * (tentativa + 1))
            if not ok:
                falhas += 1
                print('pulado (fica com a voz do aparelho)', item['id'])
                if os.path.exists(mp3) and os.path.getsize(mp3) < 1000: os.remove(mp3)
                continue
            gerados += 1
            print('gravado', item['id'])
            await asyncio.sleep(0.6)
        novo[item['id']] = {'h': h, 'texto': item['texto']}
    # tira os áudios de telas que não existem mais
    ids = {i['id'] for i in roteiro}
    for f in os.listdir(PASTA):
        if f.endswith('.mp3') and f[:-4] not in ids: os.remove(os.path.join(PASTA, f))
    json.dump(novo, open(vpath, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f'áudios: {len(novo)} prontos, {gerados} gravados agora, {falhas} com falha')

asyncio.run(main())
