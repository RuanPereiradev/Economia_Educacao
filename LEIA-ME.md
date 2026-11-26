# Retornos da Educação no Brasil: página interativa

Página de apoio às aulas de Economia da Educação, ligada ao projeto "Quanto vale um ano a mais de estudo no Brasil? Retornos da educação e o problema da habilidade omitida". Ela reúne cinco módulos com controles, gráficos animados, fórmulas que mudam com os valores escolhidos, uma pergunta para a turma e um jogo curto em cada módulo.

## O que cada módulo mostra

| Endereço | Módulo | O que mostra | Jogo |
|---|---|---|---|
| `#mincer` | 1. Equação de Mincer | Perfis côncavos salário-idade para 4, 8, 12 e 16 anos de estudo, o pico X* = −β₂/(2β₃) e a leitura de β₁ (aproximação log e valor exato e^β₁ − 1). | Adivinhe o salário |
| `#becker` | 2. Decisão de estudar | Fluxo de caixa ano a ano de quem faz faculdade em relação a quem para no ensino médio, VPL acumulado e TIR calculada na hora. Botões aplicam o prêmio real do Brasil (148%) e da OCDE (54%). Compara ln(1 + TIR) com o coeficiente "tipo Mincer" (ponto de Heckman, Lochner e Todd, 2006). | Vale a pena? |
| `#spence` | 3. Sinalização | Salário em degrau e ganho líquido de cada tipo; faixa de e* que separa os tipos e indicador de equilíbrio (separador, agrupador ou não é equilíbrio). O e* pode ser arrastado no gráfico. Quadro com Zimmerman (2014). | Você é o empregador |
| `#vies` | 4. Viés de habilidade omitida | Simulação de uma população com β verdadeiro conhecido: nuvem de pontos, retas do β verdadeiro, do MQO e da VI, fórmula do viés (plim), atenuação por erro de medida e alerta de instrumento fraco (F < 10). Quadro com valores da literatura. | Acerte o β |
| `#brasil` | 5. Dados do Brasil | Gráficos de dados reais com fonte: Ribeiro, Nakabashi e Barros Jr. (2025), Ueda e Hoffmann (2002), comparação de estimativas da literatura, OCDE e IBGE. A tabela é editável. | Tabela editável |
| `#referencias` | Referências | Referências completas em ABNT. | |

O endereço sem `#` (ou `#inicio`) abre a visão geral com os cinco módulos.

## Como usar em aula

- **Links diretos.** Acrescente o nome do módulo ao endereço da página para abrir direto nele, por exemplo `index.html#vies`. Isso vale também para o link publicado.
- **Modo aula.** O botão no canto superior direito aumenta letras, controles e gráficos para o projetor. A página lembra a escolha neste navegador.
- **Restaurar padrão.** Cada módulo tem um botão que volta os parâmetros aos valores iniciais e encerra o jogo em andamento.
- **Valores ilustrativos e dados reais.** Cada grupo de parâmetros de exemplo traz a marca "∗ valores ilustrativos" no título. Números reais aparecem sempre com a fonte ao lado.
- **Roteiro sugerido para cada módulo:** mexer nos controles com a turma, ler o quadro "O que observar", abrir a discussão com a "Pergunta para a turma" e fechar com o jogo (5 rodadas).

## Como editar os dados (módulo 5)

1. Escolha o conjunto de dados no seletor "Conjunto de dados no gráfico".
2. Edite as células da tabela. O gráfico se atualiza enquanto você digita. Valores aceitam vírgula decimal (0,09).
3. **Adicionar linha** cria uma linha nova; o ✕ exclui a linha.
4. **Colar de uma planilha:** copie as células no Excel, LibreOffice ou Google Planilhas e cole (Ctrl+V) na caixa "Colar de uma planilha". Escolha antes se a colagem substitui as linhas ou acrescenta ao fim. Formatos aceitos:
   - formato longo: categoria, série, valor, valor máx. (opcional), nota (opcional);
   - formato largo: categoria na primeira coluna e uma série por coluna, com cabeçalho.
   Colar várias células direto na tabela também funciona: elas substituem as linhas a partir da linha onde o cursor está.
5. **Copiar como CSV** copia o conjunto com ponto e vírgula e vírgula decimal, pronto para colar no Excel em português. Se o navegador bloquear a cópia, a página mostra o texto selecionado para copiar com Ctrl+C.
6. **Novo conjunto** cria um conjunto seu (nome, unidade, tipo de gráfico e fonte). Conjuntos criados por você podem ser excluídos.
7. **Restaurar dados originais** apaga todas as edições e os conjuntos novos (pede um segundo clique para confirmar).

As edições ficam salvas **só no navegador em que foram feitas**. Elas não aparecem para os alunos nem em outro computador. Para levar uma versão editada para outra máquina, use "Copiar como CSV" e cole lá.

Para mudar os dados originais de forma permanente, edite a lista `DADOS_ORIGINAIS` no início de `app.js` (seção 2).

## Como abrir sem publicar

- Abra `index.html` direto da pasta (duplo clique). As bibliotecas de gráficos e fórmulas estão em `vendor/`, então a página funciona sem internet. Sem internet, só as fontes tipográficas mudam para as do sistema.
- Para hospedar em qualquer servidor, copie a pasta inteira: `index.html`, `app.js`, `style.css` e `vendor/`.

## Arquivos

| Arquivo | Função |
|---|---|
| `index.html` | Documento completo para abrir da pasta ou hospedar; usa as bibliotecas locais de `vendor/`. |
| `artifact.html` | Mesma página para publicar como Artifact no claude.ai (sem `<html>`, `<head>` e `<body>`; bibliotecas pelo cdnjs). Publicar junto com `app.js` e `style.css`. |
| `app.js` | Todo o código, organizado por módulo, com os dados reais e as referências. |
| `style.css` | Estilos, temas claro e escuro e modo aula. |
| `vendor/d3.min.js`, `vendor/katex.min.js` | Cópias de D3 7.8.5 e KaTeX 0.16.9. |

## Observações sobre os números

- Os números reais vêm de `pesquisa/verificacao-fontes.md`. Itens ainda não conferidos no original (volume e local de edição de alguns Handbooks, local de publicação do WP 53 de Mincer) estão marcados na seção Referências.
- Nos grupos de escolaridade de Ribeiro, Nakabashi e Barros Jr. (2025), a página só traz a definição dos grupos da PNADC (0–5, 6–9, 10–12 e 13 ou mais anos). Para os grupos da PNAD, consultar a Tabela C1 do artigo.
- O prêmio de 148% (OCDE) é uma diferença média entre adultos de 25 a 64 anos. No módulo 2 ele é usado como prêmio constante ao longo da vida, o que é uma simplificação para fins de aula.
