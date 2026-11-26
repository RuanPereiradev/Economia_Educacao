# Retornos da Educação no Brasil

Página interativa para aulas de Economia da Educação, ligada ao projeto de pesquisa "Quanto vale um ano a mais de estudo no Brasil? Retornos da educação e o problema da habilidade omitida".

## Módulos

| Módulo | Link direto | Conteúdo |
|---|---|---|
| Equação de Mincer | `index.html#mincer` | Perfis salário-idade por escolaridade, fórmula com valores ao vivo, jogo "Adivinhe o salário" |
| Decisão de estudar (Becker) | `index.html#becker` | Fluxo de caixa, VPL e TIR de fazer faculdade, prêmio real da OCDE, jogo "Vale a pena?" |
| Sinalização (Spence) | `index.html#spence` | Equilíbrio separador com e* arrastável, jogo "Você é o empregador" |
| Viés de habilidade omitida | `index.html#vies` | Simulação com MQO, VI e erro de medida, jogo "Acerte o β" |
| Dados do Brasil | `index.html#brasil` | Tabela editável com estimativas da literatura brasileira e da OCDE/IBGE, com fonte |

## Como usar

Abra `index.html` no navegador. As bibliotecas (D3 e KaTeX) estão em `vendor/`, então a página funciona sem internet; só as fontes tipográficas vêm do Google Fonts. O botão "Modo aula" aumenta letras e controles para o projetor.

Instruções detalhadas para a professora estão em [LEIA-ME.md](LEIA-ME.md).

## Arquivos

- `index.html`: estrutura da página
- `style.css`: visual (tema claro e escuro)
- `app.js`: modelos, gráficos, jogos e dados com fontes
- `vendor/`: D3 7.8.5 (licença ISC) e KaTeX 0.16.9 (licença MIT)

Autor: Ruan.
