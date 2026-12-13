/** Entrada do player para páginas sem React (DATACON CAIXA): vira window.TreinoPlayer. */
import { abrirPlayer, escolherVoz, vozEhFeminina } from './player';
(window as any).TreinoPlayer = { abrirPlayer, escolherVoz, vozEhFeminina };
