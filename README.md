# HT-RUN

Editor e visualizador de HTML ao vivo. Abra `index.html` no navegador: não há instalação nem servidor.

- O resultado atualiza enquanto você digita, com HTML, CSS e JavaScript no mesmo arquivo.
- **Clique no resultado**: o código do elemento aparece selecionado no editor, e a página continua funcionando.
- **Inspecionar**: destaca os elementos sob o mouse e pausa os cliques da página; mover o cursor no código destaca o elemento.
- Para isso, o resultado (nunca o seu arquivo) recebe atributos `data-ht-src` nas tags.
- **Régua**: arraste para testar larguras, ou escolha celular, tablet ou desktop.
- **Console**: mensagens, erros com link para a linha e avaliação de expressões.
- Vários arquivos em abas, abrir por arrastar e soltar, salvar, formatar, localizar e substituir, autocompletar.
- O trabalho fica guardado no navegador (localStorage).

| Atalho | Ação |
| --- | --- |
| Ctrl+Enter | Executar |
| Ctrl+S | Salvar arquivo |
| Shift+Alt+F | Formatar |
| Ctrl+F / Ctrl+H | Localizar / substituir |
| Ctrl+G | Ir para a linha |
| Ctrl+Espaço | Autocompletar |
| Ctrl+/ | Comentar |
| Esc | Sair do editor (o Tab volta a navegar) |

## Segurança

O código editado roda num iframe isolado (`sandbox` sem `allow-same-origin`): não acessa o editor nem os arquivos guardados. Por isso, `localStorage` dentro do resultado é uma versão em memória, zerada a cada execução.

## Arquivos

`app.js` (interface), `bridge.js` (código injetado no resultado), `html.js` (leitura das tags), `templates.js` (modelos), `vendor/` (CodeMirror 5 e js-beautify, licença MIT).
