export { solicitarCadastroEmpresa, aprovarEmpresa, reprovarEmpresa, alterarSituacaoEmpresa, salvarPlano, definirAssinatura, salvarMembroPlataforma, bloquearAcessoPlataforma, salvarConfigPlataforma } from './plataforma';
export { salvarConfiguracoes, salvarLoja, alterarSituacaoLoja } from './empresa';
export { cadastrarUsuario, aprovarConvite, aprovarUsuarioPlataforma, novoLinkAtivacao, verAtivacao, ativarConta, alterarUsuario, bloquearUsuario, minhasEmpresas, selecionarEmpresa, linkNovaSenha, listarEquipeLoja } from './usuarios';
export { concederAcessoSuporte, revogarAcessoSuporte, consultaDelegada, expirarAcessosDelegados } from './delegado';
export { verificarAuditoria, verificarAuditoriaPlataforma, antesDoLogin } from './seguranca';
export { salvarFornecedor, entradaAparelhos, movimentarAparelho, alterarAparelho, salvarAcessorio, movimentarAcessorio, localizarItem, historicoItem, registrarEtiquetas } from './estoque';
