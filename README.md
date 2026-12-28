# HT-RUN

Editor e visualizador de HTML ao vivo. Abra `index.html` no navegador: não há instalação nem servidor.

- O resultado atualiza enquanto você digita, com HTML, CSS e JavaScript no mesmo arquivo.
- **Clique no resultado**: o código do elemento aparece selecionado no editor, e a página continua funcionando.
- **Dois cliques num texto** do resultado: edite ali mesmo e o código muda a cada tecla. Enter ou clicar fora termina, Esc cancela.
- **Botão direito num item** (ou a bolinha que aparece ao clicar): abre o círculo de cores para fundo, texto, borda ou desenho SVG. A cor vai para a tag do item. Shift+botão direito mostra o menu do navegador.
- **Mover**: arraste os itens do resultado. *Livre* desloca o item (`translate`; Shift trava o eixo, setas ajustam 1 px); *Reordenar* muda o lugar da tag no HTML. Esc cancela.
- **Peça uma mudança**: escreva em português o que quer: "título vermelho e botão pulsando", "as imagens aparecem de baixo ao rolar". Um motor local entende animações, cores, tamanho, texto, alinhamento, sombra, cantos, negrito, adicionar e remover. Não usa internet nem IA. Sem citar o item, vale para o que estiver selecionado.
- **Inspecionar**: destaca os elementos sob o mouse e pausa os cliques da página; mover o cursor no código destaca o elemento.
- Para isso, o resultado (nunca o seu arquivo) recebe atributos `data-ht-src` nas tags.
- **Régua**: arraste para testar larguras, ou escolha celular, tablet ou desktop.
- **Imagens**: anexe, arraste ou cole; clique numa imagem do resultado para trocá-la. No código ela aparece como `imagens/nome.webp`. Fotos acima de 500 KB são reduzidas (até 2000 px).
- **Exportar**: gera um único HTML com as imagens embutidas, pronto para publicar. Ao abrir esse arquivo de novo, as imagens voltam para a lista.
- **Console**: mensagens, erros com link para a linha e avaliação de expressões.
- Vários arquivos em abas, abrir por arrastar e soltar, formatar, localizar e substituir, autocompletar.
- O trabalho fica guardado no navegador (localStorage; imagens no IndexedDB).

| Atalho | Ação |
| --- | --- |
| Ctrl+Enter | Executar |
| Ctrl+S | Exportar o site |
| Shift+Alt+F | Formatar |
| Ctrl+F / Ctrl+H | Localizar / substituir |
| Ctrl+G | Ir para a linha |
| Ctrl+Espaço | Autocompletar |
| Ctrl+/ | Comentar |
| Esc | Sair do editor (o Tab volta a navegar) |

## Segurança

O código editado roda num iframe isolado (`sandbox` sem `allow-same-origin`): não acessa o editor nem os arquivos guardados. Por isso, `localStorage` dentro do resultado é uma versão em memória, zerada a cada execução.

## Arquivos

`app.js` (interface), `bridge.js` (código injetado no resultado), `html.js` (leitura das tags), `images.js` (imagens), `motor.js` (pedidos em texto), `templates.js` (modelos), `vendor/` (CodeMirror 5 e js-beautify, licença MIT).
