/* Retornos da Educação no Brasil: página interativa para a disciplina Economia da Educação.
 *
 * Organização do arquivo (edite por módulo):
 *   0. Ambiente e utilidades (formatação pt-BR, armazenamento, fórmulas KaTeX, animação)
 *   1. Componentes (controle deslizante, quadro da fórmula, gráfico, eixos)
 *   2. Textos e dados reais (todas as fontes estão aqui, revisáveis em um só lugar)
 *   3. Módulos: Início, Mincer, Becker, Spence, Viés, Brasil, Referências
 *   4. Roteamento por #hash e modo aula
 *
 * Bibliotecas: D3 7.8.5 (gráficos) e KaTeX 0.16.9 (fórmulas, saída MathML, sem CSS).
 * Sem D3 os textos continuam visíveis; sem KaTeX as fórmulas aparecem em texto simples.
 */
(function () {
  'use strict';

  /* ======================================================================
   * 0. AMBIENTE E UTILIDADES
   * ==================================================================== */
  const d3 = window.d3;
  const katex = window.katex;
  const root = document.documentElement;
  const app = document.getElementById('app');
  if (!app) return;
  const mq = (q) => (window.matchMedia ? window.matchMedia(q) : { matches: false });
  const RM = mq('(prefers-reduced-motion: reduce)');

  if (d3) {
    // Formatação pt-BR em todos os eixos do D3 (vírgula decimal, ponto de milhar).
    d3.formatDefaultLocale({ decimal: ',', thousands: '.', grouping: [3], currency: ['R$ ', ''], minus: '−' });
  }

  // localStorage pode estar bloqueado (janela privada, pré-visualização): sempre try/catch.
  const store = {
    get(k, def) { try { const v = window.localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
    set(k, v) { try { window.localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del(k) { try { window.localStorage.removeItem(k); } catch (e) { /* sem armazenamento */ } }
  };

  /** Número em pt-BR com d casas decimais, sinal de menos tipográfico. */
  function nf(x, d = 2) {
    if (x == null || !isFinite(x)) return '—';
    if (Math.abs(x) < 0.5 / Math.pow(10, d)) x = 0;
    return x.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '−');
  }
  const pc = (x, d = 1) => nf(x * 100, d) + '%';                    // fração -> "10,5%"
  const sg = (x, d = 2) => (x >= 0 ? '+' : '−') + nf(Math.abs(x), d);
  const tn = (x, d = 2) => nf(x, d).replace('−', '-').replace(',', '{,}'); // número para TeX
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const randU = (a, b, step) => { const v = a + Math.random() * (b - a); return step ? Math.round(v / step) * step : v; };
  const uniq = (arr) => arr.filter((v, i) => arr.indexOf(v) === i);
  function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }

  /** Converte texto pt-BR ou en em número ("0,09", "12,0%", "1.234,5", "0.077"). */
  function parseNum(s) {
    if (s == null) return null;
    let t = String(s).trim().replace(/[%\s]/g, '').replace('−', '-');
    if (t === '') return null;
    if (t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(',', '.');
    if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return null;
    const v = parseFloat(t);
    return isFinite(v) ? v : null;
  }
  /** Número para a célula editável (sem zeros forçados). */
  const cellNum = (v) => (v == null || !isFinite(v) ? '' : v.toLocaleString('pt-BR', { maximumFractionDigits: 6, useGrouping: false }));

  /** Gerador pseudoaleatório com semente (mulberry32) e normal por Box-Muller. */
  function rng(seed) {
    let a = seed >>> 0;
    const unif = () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    let spare = null;
    const norm = () => {
      if (spare != null) { const s = spare; spare = null; return s; }
      let u = 0, v = 0;
      while (u === 0) u = unif();
      v = unif();
      const r = Math.sqrt(-2 * Math.log(u));
      spare = r * Math.sin(2 * Math.PI * v);
      return r * Math.cos(2 * Math.PI * v);
    };
    return { unif, norm };
  }

  /** Fórmula: KaTeX em MathML (dispensa a folha de estilo do KaTeX); sem KaTeX, texto simples. */
  function tex(el, src, plain) {
    if (katex) {
      try { katex.render('\\displaystyle ' + src, el, { output: 'mathml', throwOnError: false }); return; } catch (e) { /* texto simples */ }
    }
    el.innerHTML = '<span class="plain"></span>';
    el.firstChild.textContent = plain || src;
  }

  /**
   * Animação por interpolação de parâmetros: o gráfico é sempre recalculado a partir
   * do modelo com os parâmetros interpolados, então o que se vê durante a transição
   * continua coerente com as fórmulas.
   */
  function tween(init, draw, dur = 450) {
    let cur = Object.assign({}, init), from = null, to = null, t0 = 0, raf = 0;
    const ease = (k) => 1 - Math.pow(1 - k, 3);
    function step(now) {
      const k = Math.min(1, (now - t0) / dur), e = ease(k);
      for (const key in to) {
        const a = from[key], b = to[key];
        cur[key] = (typeof a === 'number' && typeof b === 'number' && isFinite(a) && isFinite(b)) ? a + (b - a) * e : b;
      }
      draw(cur);
      raf = k < 1 ? requestAnimationFrame(step) : 0;
    }
    return {
      get cur() { return cur; },
      set(target, instant) {
        to = Object.assign({}, target);
        if (instant || RM.matches || document.hidden) {
          if (raf) cancelAnimationFrame(raf);
          raf = 0; cur = Object.assign({}, to); draw(cur); return;
        }
        from = Object.assign({}, cur); t0 = performance.now();
        if (!raf) raf = requestAnimationFrame(step);
      },
      redraw() { draw(cur); }
    };
  }

  /* ======================================================================
   * 1. COMPONENTES
   * ==================================================================== */

  /** Grupo de controles com título curto. */
  function group(parent, title, note) {
    const g = h(`<div class="ctl-group">${title ? `<div class="gh"><span class="gh-t">${title}</span>${note ? `<span class="gh-n">${note}</span>` : ''}</div>` : ''}</div>`);
    parent.appendChild(g);
    return g;
  }

  /** Controle deslizante com valor formatado. O aviso "valores ilustrativos" fica no título do grupo. */
  function slider(parent, o) {
    const el = h(`<div class="ctl">
      <div class="ctl-top"><label for="${o.id}">${o.label}</label><output id="${o.id}-out" for="${o.id}"></output></div>
      <input type="range" id="${o.id}" min="${o.min}" max="${o.max}" step="${o.step}" value="${o.value}">
      ${o.hint ? `<p class="ctl-hint">${o.hint}</p>` : ''}</div>`);
    parent.appendChild(el);
    const input = $('input', el), out = $('output', el);
    let masked = false;
    function show() {
      const txt = masked ? '?' : o.format(+input.value);
      out.textContent = txt;
      input.setAttribute('aria-valuetext', txt);
    }
    input.addEventListener('input', () => { show(); if (o.onInput) o.onInput(); });
    show();
    return {
      el, input,
      get value() { return +input.value; },
      set(v, silent) { input.value = v; show(); if (!silent && o.onInput) o.onInput(); },
      reset() { input.value = o.value; show(); },
      mask(m) { masked = m; show(); }
    };
  }

  /** Quadro da fórmula: linhas com legenda e espaço para a equação. */
  function board(el, caps) {
    el.innerHTML = caps.map((c) => `<div class="fx"><span class="cap">${c}</span><div class="eq"></div></div>`).join('');
    return $$('.eq', el);
  }

  /** Cria o SVG de um gráfico que acompanha a largura do contêiner (texto sempre em px reais). */
  const frames = [];
  function frame(container, o) {
    const svg = d3.select(container).append('svg').attr('class', 'chart').attr('role', 'img').attr('aria-label', o.label || '');
    const f = { svg, w: 0, h: 0, fs: 13, ok: false };
    f.measure = function () {
      const w = Math.floor(container.clientWidth);
      if (w < 60) { f.ok = false; return false; }
      const aula = root.classList.contains('aula');
      const hgt = o.height ? o.height(w, aula)
        : Math.round(Math.max(o.minH || 290, Math.min(aula ? (o.maxHA || 640) : (o.maxH || 470), w * (o.ratio || 0.6))));
      f.w = w; f.h = hgt; f.fs = aula ? 17 : (w < 520 ? 12 : 13); f.ok = true;
      svg.attr('width', w).attr('height', hgt).attr('viewBox', `0 0 ${w} ${hgt}`);
      return true;
    };
    f.redraw = o.redraw;
    let lastW = -1;
    if (window.ResizeObserver) {
      new ResizeObserver(() => {
        const w = Math.floor(container.clientWidth);
        if (w !== lastW) { lastW = w; if (f.measure()) f.redraw(); }
      }).observe(container);
    } else {
      window.addEventListener('resize', () => { if (f.measure()) f.redraw(); });
    }
    f.measure();
    frames.push(f);
    return f;
  }

  /** Seleciona (ou cria) um filho direto com essas classes; evita recriar elementos a cada quadro. */
  function ensure(sel, tag, cls) {
    const q = ':scope > ' + tag + '.' + cls.trim().split(/\s+/).join('.');
    let s = sel.select(q);
    if (s.empty()) s = sel.append(tag).attr('class', cls);
    return s;
  }

  /** Eixos com grade horizontal e rótulos em português. box = {l, r, t, b} em px. */
  function axes(g, key, x, y, box, o) {
    const fs = o.fs, iw = box.r - box.l, ih = box.b - box.t;
    const yt = o.yTicks || Math.max(2, Math.floor(ih / 46));
    const xt = o.xTicks || Math.max(3, Math.floor(iw / 80));
    ensure(g, 'g', 'grid gy-' + key).attr('transform', `translate(${box.l},0)`)
      .call(d3.axisLeft(y).ticks(yt).tickSize(-iw).tickFormat(''));
    if (!o.noX) {
      const ax = ensure(g, 'g', 'axis ax-' + key).attr('transform', `translate(0,${box.b})`)
        .call(d3.axisBottom(x).ticks(xt).tickFormat(o.xFmt || null).tickSizeOuter(0));
      ax.selectAll('text').style('font-size', fs + 'px');
      ensure(g, 'text', 'ax-label xl-' + key).attr('x', box.r).attr('y', box.b + fs * 2.55)
        .attr('text-anchor', 'end').style('font-size', fs + 'px').text(o.xLabel || '');
    }
    const ay = ensure(g, 'g', 'axis ay-' + key).attr('transform', `translate(${box.l},0)`)
      .call(d3.axisLeft(y).ticks(yt).tickFormat(o.yFmt || null).tickSizeOuter(0));
    ay.selectAll('text').style('font-size', fs + 'px');
    ensure(g, 'text', 'ax-label yl-' + key).attr('x', box.l - fs * 0.4).attr('y', box.t - fs * 0.8)
      .attr('text-anchor', o.yLabelAnchor || 'start').style('font-size', fs + 'px').text(o.yLabel || '');
  }

  /** Afasta rótulos verticais que colidem (lista de {y}). */
  function dodge(items, gap, minY, maxY) {
    items.sort((a, b) => a.y - b.y);
    for (let i = 1; i < items.length; i++) if (items[i].y - items[i - 1].y < gap) items[i].y = items[i - 1].y + gap;
    const over = items.length ? items[items.length - 1].y - maxY : 0;
    if (over > 0) items.forEach((it) => { it.y -= over; });
    for (let i = items.length - 2; i >= 0; i--) if (items[i + 1].y - items[i].y < gap) items[i].y = items[i + 1].y - gap;
    items.forEach((it) => { it.y = Math.max(minY, it.y); });
    return items;
  }

  /** Quebra texto em linhas que caibam em maxW px (estimativa pela largura média do caractere). */
  function wrapText(s, maxW, fs) {
    const maxC = Math.max(5, Math.floor(maxW / (fs * 0.56)));
    const words = String(s).split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    words.forEach((wd) => {
      if (!cur) cur = wd;
      else if ((cur + ' ' + wd).length <= maxC) cur += ' ' + wd;
      else { lines.push(cur); cur = wd; }
    });
    if (cur) lines.push(cur);
    if (lines.length > 4) { lines.length = 4; lines[3] += '…'; }
    return lines.length ? lines : [''];
  }

  /** Estrutura comum de um módulo. */
  function shell(o) {
    return `
      <div class="sec sec--cream"><div class="wrap head-grid">
        <header class="mod-head">
          <p class="eyebrow">${o.eyebrow}</p>
          <h1 tabindex="-1">${o.title}</h1>
          <p class="lede">${o.lede}</p>
        </header>
        ${o.before || ''}
      </div></div>
      <div class="sec sec--soft"><div class="wrap bench">
        <section class="controls" aria-label="Parâmetros do modelo">
          <div class="panel-head"><h2>Parâmetros</h2><button class="btn btn-ghost btn-sm js-reset" type="button">Restaurar padrão</button></div>
          <div class="ctls js-ctls"></div>
        </section>
        <section class="window" aria-label="Gráfico">
          <div class="win-bar" aria-hidden="true"><i></i><i></i><i></i><span>${o.fig || ''}</span></div>
          <div class="win-body">
            <div class="legend js-legend">${o.legend || ''}</div>
            <div class="plot js-plot"></div>
            <div class="js-status"></div>
            <div class="readouts js-read"></div>
          </div>
        </section>
      </div></div>
      <div class="sec sec--cream"><div class="wrap stack">
        <section class="formulas js-fx" aria-label="Fórmulas com os valores atuais"></section>
        <div class="notes">
          <aside class="note observe"><h3>O que observar</h3>${o.observe}</aside>
          <aside class="note ask"><h3>Pergunta para a turma</h3>${o.ask}</aside>
          ${o.notes || ''}
        </div>
      </div></div>
      <div class="sec sec--dark"><div class="wrap"><section class="game js-game" aria-label="Jogo"></section></div></div>
      ${o.after || ''}`;
  }
  function parts(sec) {
    return {
      ctls: $('.js-ctls', sec), legend: $('.js-legend', sec), plot: $('.js-plot', sec),
      status: $('.js-status', sec), read: $('.js-read', sec), fx: $('.js-fx', sec),
      game: $('.js-game', sec), reset: $('.js-reset', sec)
    };
  }
  function fact(lab, val, sub, hl) {
    return `<div class="fact${hl ? ' hl' : ''}"><span class="lab">${lab}</span><span class="val">${val}</span>${sub ? `<span class="sub">${sub}</span>` : ''}</div>`;
  }
  function gameHead(title, score) {
    return `<div class="game-head"><h2>Jogo: ${title}</h2><span class="score">${score || ''}</span></div>`;
  }
  /** Barras de comparação animadas (palpite x real). rows: [{lab, v, cls}] com v >= 0. */
  function cmpBars(rows, fmt) {
    const max = Math.max.apply(null, rows.map((r) => r.v).concat([1e-9]));
    const html = `<div class="cmp">${rows.map((r) => `<div class="cmp-row"><span>${r.lab}</span><span class="cmp-bar"><i class="${r.cls || ''}" data-w="${(100 * r.v / max).toFixed(1)}"></i></span><span class="num">${fmt(r)}</span></div>`).join('')}</div>`;
    return html;
  }
  function animateBars(el) {
    requestAnimationFrame(() => requestAnimationFrame(() => { $$('.cmp-bar i', el).forEach((i) => { i.style.width = i.dataset.w + '%'; }); }));
  }

  /* ======================================================================
   * 2. DADOS REAIS E FONTES (conferidos em pesquisa/verificacao-fontes.md)
   * ==================================================================== */
  const FONTES = {
    eag25: 'OECD, Education at a Glance 2025, Tabela A4.1',
    ibge25: 'IBGE, PNAD Contínua: Educação 2025',
    mp14: 'Montenegro e Patrinos (2014)'
  };

  // Conjuntos originais do módulo 5. Valores exatamente como nas fontes.
  // Formato longo: cat (categoria do eixo), serie, v (valor), vmax (fim de intervalo, opcional), nota.
  const DADOS_ORIGINAIS = [
    {
      id: 'ribeiro2025', original: true, tipo: 'barras', decimais: 2,
      nome: 'Retornos médios por grupo de escolaridade, 1995–2023',
      fonte: 'Ribeiro, Nakabashi e Barros Jr. (2025), Estudos Econômicos, v. 55, n. 2, Tabela C1 (médias por grupo de escolaridade).',
      unidade: 'coeficiente por ano de estudo',
      obs: 'Nos dois períodos o retorno cresce com o nível de escolaridade (convexidade). Em todos os grupos, o retorno da PNADC 2016–2023 é menor que o da PNAD 1995–2015. Entre 1995 e 2023, os autores estimam queda de 29,5% (MQO), 32,5% (Heckman) e 29,8% (Garen). Na PNADC, os grupos são 0–5, 6–9, 10–12 e 13 ou mais anos de estudo; para a definição dos grupos na PNAD, ver a Tabela C1 do artigo.',
      linhas: [
        ['Grupo 1 (PNADC: 0–5 anos)', 'PNAD 1995–2015 · MQO', 0.09], ['Grupo 2 (PNADC: 6–9 anos)', 'PNAD 1995–2015 · MQO', 0.11],
        ['Grupo 3 (PNADC: 10–12 anos)', 'PNAD 1995–2015 · MQO', 0.12], ['Grupo 4 (PNADC: 13+ anos)', 'PNAD 1995–2015 · MQO', 0.13],
        ['Grupo 1 (PNADC: 0–5 anos)', 'PNAD 1995–2015 · Garen', 0.08], ['Grupo 2 (PNADC: 6–9 anos)', 'PNAD 1995–2015 · Garen', 0.11],
        ['Grupo 3 (PNADC: 10–12 anos)', 'PNAD 1995–2015 · Garen', 0.14], ['Grupo 4 (PNADC: 13+ anos)', 'PNAD 1995–2015 · Garen', 0.18],
        ['Grupo 1 (PNADC: 0–5 anos)', 'PNADC 2016–2023 · MQO', 0.05], ['Grupo 2 (PNADC: 6–9 anos)', 'PNADC 2016–2023 · MQO', 0.07],
        ['Grupo 3 (PNADC: 10–12 anos)', 'PNADC 2016–2023 · MQO', 0.10], ['Grupo 4 (PNADC: 13+ anos)', 'PNADC 2016–2023 · MQO', 0.12],
        ['Grupo 1 (PNADC: 0–5 anos)', 'PNADC 2016–2023 · Garen', 0.04], ['Grupo 2 (PNADC: 6–9 anos)', 'PNADC 2016–2023 · Garen', 0.07],
        ['Grupo 3 (PNADC: 10–12 anos)', 'PNADC 2016–2023 · Garen', 0.11], ['Grupo 4 (PNADC: 13+ anos)', 'PNADC 2016–2023 · Garen', 0.14]
      ]
    },
    {
      id: 'queda', original: true, tipo: 'barras', decimais: 1,
      nome: 'Queda dos retornos da escolaridade entre 1995 e 2023',
      fonte: 'Ribeiro, Nakabashi e Barros Jr. (2025), Estudos Econômicos, v. 55, n. 2.',
      unidade: '% de queda do retorno',
      obs: 'Os três métodos apontam queda parecida, perto de 30%. Corrigir a seleção (Heckman) ou a endogeneidade da escolha (Garen) não muda a conclusão de que o retorno caiu.',
      linhas: [['MQO', 'Queda 1995–2023', 29.5], ['Heckman', 'Queda 1995–2023', 32.5], ['Garen', 'Queda 1995–2023', 29.8]]
    },
    {
      id: 'ueda2002', original: true, tipo: 'barras', decimais: 1,
      nome: 'Retorno por nível de ensino (spline), PNAD 1996',
      fonte: 'Ueda e Hoffmann (2002), Economia Aplicada, v. 6, n. 2. Ocupados, PNAD 1996.',
      unidade: '% por ano de estudo',
      obs: 'O retorno não é constante entre os níveis: é alto no primário, cai no ginásio e sobe no colegial e no superior. Controlar o background familiar reduz todos os coeficientes, como esperado se parte do retorno medido for efeito da família.',
      linhas: [
        ['Primário', 'Sem controles', 11.3], ['Ginásio', 'Sem controles', 6.6], ['Colegial', 'Sem controles', 13.0], ['Superior', 'Sem controles', 17.1],
        ['Primário', 'Com background familiar', 9.7], ['Ginásio', 'Com background familiar', 5.2], ['Colegial', 'Com background familiar', 10.6], ['Superior', 'Com background familiar', 13.8]
      ]
    },
    {
      id: 'literatura', original: true, tipo: 'pontos', decimais: 1,
      nome: 'Estimativas da literatura: MQO, VI e outras',
      fonte: 'Angrist e Krueger (1991), Tabela IV; Teixeira e Menezes-Filho (2012), Tabela 4; Ueda e Hoffmann (2002); Resende e Wyllie (2006), Tabela 4; Montenegro e Patrinos (2014).',
      unidade: '% por ano de estudo (coeficiente × 100)',
      obs: 'Nos EUA, Angrist e Krueger encontram VI quase igual ao MQO. No Brasil, Teixeira e Menezes-Filho encontram VI bem abaixo do MQO, o contrário do padrão resumido por Card (1999). Em Ueda e Hoffmann a VI fica acima do MQO, mas os autores alertam que os instrumentos não são bons (escolaridade e ocupação dos pais afetam a renda diretamente).',
      linhas: [
        ['Angrist e Krueger (1991), EUA', 'MQO', 8.0],
        ['Angrist e Krueger (1991), EUA', 'VI / MQ2E', 7.7],
        ['Teixeira e Menezes-Filho (2012), Brasil', 'MQO', 11.6],
        ['Teixeira e Menezes-Filho (2012), Brasil', 'VI / MQ2E', 5.5, null, 'modelo IV, preferido'],
        ['Ueda e Hoffmann (2002), Brasil', 'MQO', 12.0],
        ['Ueda e Hoffmann (2002), Brasil', 'MQO com background familiar', 9.8],
        ['Ueda e Hoffmann (2002), Brasil', 'VI / MQ2E', 16.0, 17.2, 'intervalo; os autores alertam que os instrumentos não são bons'],
        ['Resende e Wyllie (2006), Brasil, mulheres', 'Mincer com correção de seleção', 12.6, null, 'PPV 1996–1997'],
        ['Resende e Wyllie (2006), Brasil, homens', 'Mincer com correção de seleção', 15.9, null, 'PPV 1996–1997'],
        ['Montenegro e Patrinos (2014), média mundial', 'MQO (Mincer padronizada)', 10.0, null, 'cerca de 10%, 139 países']
      ]
    },
    {
      id: 'ocde', original: true, tipo: 'barras', decimais: 0,
      nome: 'Prêmio salarial por nível de ensino: Brasil e OCDE',
      fonte: 'OECD, Education at a Glance 2025: superior vs. ensino médio, Tabela A4.1 (adultos de 25 a 64 anos); ensino médio vs. abaixo do médio, nota do Brasil.',
      unidade: '% a mais de rendimento',
      obs: 'No Brasil, quem tem superior ganha em média 148% a mais que quem tem ensino médio, quase três vezes a média da OCDE (54%). O prêmio do ensino médio sobre quem não o completou é bem menor (26%).',
      linhas: [
        ['Superior vs. ensino médio', 'Brasil', 148], ['Superior vs. ensino médio', 'Média OCDE', 54],
        ['Ensino médio vs. abaixo do médio', 'Brasil', 26]
      ]
    },
    {
      id: 'escolaridade-ocde', original: true, tipo: 'barras', decimais: 0,
      nome: 'Adultos com ensino superior: Brasil e OCDE',
      fonte: 'OECD, Education at a Glance 2026, Tabela A1.1 (25–64 anos, 2024); Education at a Glance 2025, nota do Brasil (25–34 anos).',
      unidade: '% da faixa etária',
      obs: 'A proporção de adultos com superior no Brasil é cerca de metade da média da OCDE, também entre os mais jovens. Oferta pequena de diplomados ajuda a entender um prêmio salarial tão alto.',
      linhas: [
        ['25 a 64 anos (2024)', 'Brasil', 22], ['25 a 64 anos (2024)', 'Média OCDE', 43],
        ['25 a 34 anos', 'Brasil', 24], ['25 a 34 anos', 'Média OCDE', 49]
      ]
    },
    {
      id: 'ibge2025', original: true, tipo: 'barras', decimais: 1,
      nome: 'Escolaridade no Brasil: PNAD Contínua',
      fonte: 'IBGE, PNAD Contínua: Educação 2025 (SIDRA, tabela 7135).',
      unidade: '% das pessoas',
      obs: 'A parcela de pessoas de 25 anos ou mais com superior completo subiu de 15,4% (2016) para 21,4% (2025). Na mesma pesquisa, 57,4% tinham ao menos o ensino médio e a média de anos de estudo era 10,2. OCDE (22%) e IBGE (21,4%) diferem por conceito e ano: cite cada um com sua fonte.',
      linhas: [
        ['Superior completo, 25 anos ou mais', '2016', 15.4], ['Superior completo, 25 anos ou mais', '2025', 21.4],
        ['Pelo menos ensino médio', '2025', 57.4]
      ]
    }
  ];

  /* ======================================================================
   * 3. MÓDULOS
   * ==================================================================== */
  const modules = {};

  /* ---------------------------- Início ---------------------------- */
  function modInicio(sec) {
    const itens = [
      ['mincer', 'Equação de Mincer', 'Como salário, escolaridade e experiência se relacionam?', 'Mincer (1974); Montenegro e Patrinos (2014)', 'Adivinhe o salário'],
      ['becker', 'Decisão de estudar', 'Fazer faculdade compensa como investimento?', 'Becker (1964); Heckman, Lochner e Todd (2006); OCDE (2025)', 'Vale a pena?'],
      ['spence', 'Sinalização', 'O diploma aumenta a produtividade ou só a revela?', 'Spence (1973); Zimmerman (2014)', 'Você é o empregador'],
      ['vies', 'Viés de habilidade omitida', 'Por que a regressão simples pode errar o retorno?', 'Angrist e Krueger (1991); Card (1999); Teixeira e Menezes-Filho (2012)', 'Acerte o β'],
      ['brasil', 'Dados do Brasil', 'O que as estimativas brasileiras mostram?', 'Ribeiro, Nakabashi e Barros Jr. (2025); Ueda e Hoffmann (2002); OCDE; IBGE', 'Tabela editável']
    ];
    const tons = ['teal', 'green', 'amber', 'violet', 'coral'];
    sec.innerHTML = `
      <div class="sec sec--cream"><div class="wrap hero">
        <p class="eyebrow">Economia da Educação · página interativa</p>
        <h1 tabindex="-1">Quanto vale um ano a mais de <em>estudo</em> no Brasil?</h1>
        <p class="lede">Cinco modelos para discutir em aula como a escolaridade se relaciona com o salário, por que essa relação pode não ser causal e o que os dados brasileiros mostram. Cada módulo tem controles, uma fórmula que muda junto com eles, uma pergunta para a turma e um jogo curto.</p>
        <div class="btn-row"><a class="btn" href="#mincer">Começar pela equação de Mincer</a><a class="btn btn-ghost" href="#brasil">Ver os dados do Brasil</a></div>
      </div></div>
      <div class="sec sec--dark"><div class="wrap stack">
        <div class="sec-head"><p class="eyebrow">Percurso da aula</p><h2>Do modelo ao dado, em cinco módulos</h2></div>
        <nav class="map" aria-label="Módulos">
          ${itens.map((it, i) => `
            <a class="node node--${tons[i]}" href="#${it[0]}">
              <span class="n-step">módulo ${i + 1}</span>
              <span class="n-title">${it[1]}</span>
              <span class="n-sub">${it[2]}</span>
              <span class="n-meta">${it[3]}</span>
              <span class="n-game">jogo · ${it[4]}</span>
            </a>`).join('')}
        </nav>
      </div></div>
      <div class="sec sec--soft"><div class="wrap stack">
        <div class="sec-head"><p class="eyebrow">Contexto</p><h2>Três números para abrir a aula</h2></div>
        <div class="stats">
          <div class="stat"><span class="big">148%</span><p>a mais ganham, em média, adultos de 25 a 64 anos com ensino superior em relação aos que têm ensino médio, no Brasil. Média da OCDE: 54%.</p><p class="src">Fonte: ${FONTES.eag25}.</p></div>
          <div class="stat"><span class="big">21,4%</span><p>das pessoas de 25 anos ou mais tinham superior completo em 2025 (15,4% em 2016). Média de anos de estudo: 10,2.</p><p class="src">Fonte: ${FONTES.ibge25}.</p></div>
          <div class="stat"><span class="big">≈ 10%</span><p>por ano de estudo: retorno médio estimado com a equação de Mincer padronizada em 139 países.</p><p class="src">Fonte: ${FONTES.mp14}.</p></div>
        </div>
      </div></div>
      <div class="sec sec--cream"><div class="wrap howto">
        <aside class="note observe"><h3>Para usar em aula</h3>
          <ul>
            <li>Cada módulo tem endereço próprio: <code>#mincer</code>, <code>#becker</code>, <code>#spence</code>, <code>#vies</code>, <code>#brasil</code>, <code>#referencias</code>.</li>
            <li><strong>Modo aula</strong>, no topo, aumenta textos, controles e gráficos para o projetor.</li>
            <li><strong>Restaurar padrão</strong> volta os parâmetros do módulo aos valores iniciais.</li>
          </ul>
        </aside>
        <aside class="note observe"><h3>Como ler os números</h3>
          <ul>
            <li>Grupos de parâmetros marcados <span class="tag">valores ilustrativos</span> são exemplos, para mostrar o mecanismo.</li>
            <li>Dados reais aparecem sempre com a fonte ao lado.</li>
            <li>Coeficientes da equação de Mincer estão em pontos log: 0,10 é cerca de 10% por ano de estudo.</li>
          </ul>
        </aside>
      </div></div>`;
    return {};
  }

  /* ---------------------------- 1. Mincer ----------------------------
   * ln w = β0 + β1·S + β2·X + β3·X², com X = idade − S − 6 (experiência potencial).
   * Pico do perfil: d ln w / dX = β2 + 2β3X = 0  ⇒  X* = −β2 / (2β3).
   * Na mesma idade, +1 ano de estudo = −1 ano de experiência:
   *   Δ ln w = β1 − β2 − β3(2X − 1).
   */
  function modMincer(sec) {
    const DEF = { b0: 1.5, b1: 0.10, b2: 0.04, b3: -0.0006, S: 12, idade: 40 };
    const NIV = [4, 8, 12, 16];
    const A0 = 14, A1 = 65;
    let escala = 'ln';
    sec.innerHTML = shell({
      eyebrow: 'Módulo 1 · Capital humano',
      fig: 'fig. 1 · perfis salário-idade',
      title: 'Equação de Mincer',
      lede: 'Mincer (1974) resume o salário em dois investimentos: anos de escola (S) e experiência no trabalho (X). Como a experiência quase nunca é observada, usa-se a experiência potencial: idade menos anos de estudo menos 6.',
      legend: `<span class="k r0"><i class="sw"></i>S = 4</span><span class="k r1"><i class="sw"></i>S = 8</span><span class="k r2"><i class="sw"></i>S = 12</span><span class="k r3"><i class="sw"></i>S = 16 anos de estudo</span><span class="k hl"><i class="sw"></i>S escolhido</span><span class="k c-ink"><i class="sw dot"></i>pico do perfil (X*)</span>`,
      observe: `<ul>
        <li>As curvas são côncavas: o salário sobe rápido no início da carreira, desacelera e cai depois do pico X*.</li>
        <li>Quem estuda mais começa a trabalhar mais tarde, mas numa curva mais alta.</li>
        <li>Com β₃ = 0 o perfil vira uma reta e não há pico.</li>
        <li>Em ln(w) as curvas têm o mesmo formato, só deslocadas. Em reais, a distância entre elas cresce onde o salário é maior.</li></ul>`,
      ask: '<p>Se β₁ = 0,10, um ano a mais de estudo aumenta o salário em cerca de 10% para qualquer pessoa? O que a equação supõe sobre quem decide estudar mais?</p>'
    });
    const ui = parts(sec);
    const g1 = group(ui.ctls, 'Coeficientes', 'valores ilustrativos');
    const sl = {};
    const upd0 = () => upd();
    sl.b1 = slider(g1, { id: 'm-b1', label: 'β₁ · retorno da escola', min: 0, max: 0.2, step: 0.005, value: DEF.b1, format: (v) => nf(v, 3), onInput: upd0, hint: 'Padrão 0,10: próximo da média mundial de cerca de 10% por ano de estudo (Montenegro e Patrinos, 2014).' });
    sl.b2 = slider(g1, { id: 'm-b2', label: 'β₂ · experiência', min: 0, max: 0.08, step: 0.001, value: DEF.b2, format: (v) => nf(v, 3), onInput: upd0 });
    sl.b3 = slider(g1, { id: 'm-b3', label: 'β₃ · experiência²', min: -0.0015, max: 0, step: 0.0001, value: DEF.b3, format: (v) => nf(v, 4), onInput: upd0 });
    sl.b0 = slider(g1, { id: 'm-b0', label: 'β₀ · intercepto', min: 0, max: 3, step: 0.05, value: DEF.b0, format: (v) => nf(v, 2), onInput: upd0 });
    const g2 = group(ui.ctls, 'Pessoa destacada');
    sl.S = slider(g2, { id: 'm-S', label: 'S · anos de estudo', min: 0, max: 16, step: 1, value: DEF.S, format: (v) => v + ' anos', onInput: upd0, illus: false, hint: 'Na PNAD Contínua, anos de estudo vão de 0 a 16.' });
    sl.idade = slider(g2, { id: 'm-idade', label: 'Idade', min: 18, max: 65, step: 1, value: DEF.idade, format: (v) => v + ' anos', onInput: upd0, illus: false });
    const g3 = group(ui.ctls, 'Eixo vertical');
    const seg = h(`<div class="seg" role="radiogroup" aria-label="Escala do eixo vertical">
      <input type="radio" name="m-esc" id="m-esc-ln" value="ln" checked><label for="m-esc-ln">ln(w)</label>
      <input type="radio" name="m-esc" id="m-esc-w" value="w"><label for="m-esc-w">R$ por hora</label></div>`);
    g3.appendChild(seg);
    $$('input', seg).forEach((r) => r.addEventListener('change', () => { escala = r.value; T.redraw(); }));

    const fx = board(ui.fx, ['Modelo', 'Valores atuais', 'Leitura de β₁', 'Pico do perfil']);
    const f = frame(ui.plot, { label: 'Perfis de salário por idade para vários níveis de escolaridade', redraw: () => T.redraw(), ratio: 0.58 });
    const g = f.svg.append('g');
    const lnwOf = (p, S, a) => { const X = a - S - 6; return p.b0 + p.b1 * S + p.b2 * X + p.b3 * X * X; };

    function draw(c) {
      if (!f.ok) return;
      const fs = f.fs;
      const m = { t: fs * 2.4, r: fs * 4.4, b: fs * 3.4, l: fs * 3.6 };
      const box = { l: m.l, r: f.w - m.r, t: m.t, b: f.h - m.b };
      const val = (S, a) => (escala === 'ln' ? lnwOf(c, S, a) : Math.exp(lnwOf(c, S, a)));
      const curves = NIV.map((S, i) => ({ S, cls: 'r' + i, hl: false })).concat([{ S: c.S, cls: 'hl', hl: true }]);
      curves.forEach((k) => {
        const a0 = Math.max(k.S + 6, A0);
        k.a0 = a0;
        k.pts = d3.range(a0, A1, 0.5).map((a) => [a, val(k.S, a)]);
        k.pts.push([A1, val(k.S, A1)]);
      });
      const all = curves.flatMap((k) => k.pts.map((p) => p[1]));
      const y0 = d3.min(all), y1 = d3.max(all), pad = (y1 - y0) * 0.08 || 0.5;
      const x = d3.scaleLinear().domain([A0, A1]).range([box.l, box.r]);
      const y = d3.scaleLinear().domain([escala === 'ln' ? y0 - pad : Math.max(0, y0 - pad), y1 + pad]).nice().range([box.b, box.t]);
      axes(g, 'm', x, y, box, { fs, xLabel: 'idade (anos)', yLabel: escala === 'ln' ? 'ln(salário-hora)' : 'salário-hora (R$, valor ilustrativo)' });

      const line = d3.line().x((p) => x(p[0])).y((p) => y(p[1]));
      ensure(g, 'g', 'lines').selectAll('path').data(curves).join('path')
        .attr('class', (k) => 'ln ' + k.cls).attr('d', (k) => line(k.pts));

      // Picos X* de cada curva (só existe se β3 < 0)
      const peaks = [];
      if (c.b3 < -1e-7) {
        const Xs = -c.b2 / (2 * c.b3);
        curves.forEach((k) => { const a = k.S + 6 + Xs; if (a >= k.a0 && a <= A1) peaks.push({ k, a, v: val(k.S, a) }); });
      }
      ensure(g, 'g', 'peaks').selectAll('circle').data(peaks).join('circle')
        .attr('class', (p) => 'peak ' + p.k.cls).attr('r', fs * 0.36).attr('cx', (p) => x(p.a)).attr('cy', (p) => y(p.v));
      const hp = peaks.find((p) => p.k.hl);
      const gg = ensure(g, 'g', 'guides');
      gg.selectAll('line').data(hp ? [hp] : []).join('line').attr('class', 'guide')
        .attr('x1', (p) => x(p.a)).attr('x2', (p) => x(p.a)).attr('y1', box.b).attr('y2', (p) => y(p.v));
      gg.selectAll('text').data(hp ? [hp] : []).join('text').attr('class', 'guide-label halo')
        .attr('x', (p) => (x(p.a) - box.l > fs * 14 ? x(p.a) - fs * 0.6 : x(p.a) + fs * 0.6)).attr('y', box.b - fs * 0.7)
        .attr('text-anchor', (p) => (x(p.a) - box.l > fs * 14 ? 'end' : 'start'))
        .style('font-size', fs + 'px').text(() => 'pico: X* = ' + nf(-c.b2 / (2 * c.b3), 1) + ' anos');

      // Rótulos no fim das curvas, afastados para não colidir
      const near = NIV.findIndex((S) => Math.abs(S - c.S) < 0.5);
      const labs = curves.filter((k) => !(k.hl && near >= 0)).map((k) => ({
        k, y: y(k.pts[k.pts.length - 1][1]),
        txt: 'S=' + Math.round(k.S), cls: (k.hl || (near >= 0 && k.S === NIV[near])) ? 'hl' : k.cls
      }));
      dodge(labs, fs * 1.15, box.t, box.b);
      ensure(g, 'g', 'endlabels').selectAll('text').data(labs).join('text')
        .attr('class', (l) => 'end-label ' + l.cls).attr('x', box.r + 6).attr('y', (l) => l.y + fs * 0.35)
        .style('font-size', fs + 'px').text((l) => l.txt);

      // Pessoa destacada
      const pv = val(c.S, c.idade);
      const pt = (c.idade >= c.S + 6) ? [{ a: c.idade, v: pv }] : [];
      ensure(g, 'g', 'sel').selectAll('circle').data(pt).join('circle').attr('class', 'pt-sel').attr('r', fs * 0.5)
        .attr('cx', (p) => x(p.a)).attr('cy', (p) => y(p.v));
      ensure(g, 'g', 'sel-label').selectAll('text').data(pt).join('text').attr('class', 'pt-label')
        .attr('x', (p) => x(p.a) + (x(p.a) > (box.l + box.r) / 2 ? -fs * 0.9 : fs * 0.9))
        .attr('text-anchor', (p) => (x(p.a) > (box.l + box.r) / 2 ? 'end' : 'start'))
        .attr('y', (p) => y(p.v) - fs * 0.9).style('font-size', fs + 'px')
        .text((p) => (escala === 'ln' ? 'ln w = ' + nf(p.v, 2) : 'R$ ' + nf(p.v, 2) + '/h'));
      f.svg.attr('aria-label', `Perfis salário-idade. Pessoa com ${Math.round(c.S)} anos de estudo e ${Math.round(c.idade)} anos de idade: ln w = ${nf(lnwOf(c, c.S, c.idade), 2)}.`);
    }
    const T = tween(DEF, draw);

    function readouts(p) {
      const X = p.idade - p.S - 6;
      const lw = lnwOf(p, p.S, p.idade);
      const hasPeak = p.b3 < -1e-7;
      const Xs = hasPeak ? -p.b2 / (2 * p.b3) : NaN;
      const dSame = p.b1 - p.b2 - p.b3 * (2 * X - 1);
      ui.read.innerHTML =
        fact('Retorno de um ano de estudo (β₁)', '≈ ' + pc(p.b1, 1), 'exato: e<sup>β₁</sup> − 1 = ' + pc(Math.exp(p.b1) - 1, 1), true) +
        fact('Pico do perfil', hasPeak ? 'X* = ' + nf(Xs, 1) + ' anos' : 'sem pico', hasPeak ? `aos ${nf(p.S + 6 + Xs, 1)} anos de idade para S = ${p.S}` : 'β₃ = 0: perfil linear') +
        fact('Salário da pessoa destacada', 'R$ ' + nf(Math.exp(lw), 2) + '/h', `ln w = ${nf(lw, 3)} · X = ${X} anos (valor ilustrativo)`) +
        fact('Mesma idade, +1 ano de estudo', X >= 1 ? sg((Math.exp(dSame) - 1) * 100, 1) + '%' : '—', 'troca 1 ano de experiência por 1 de escola: β₁ − β₂ − β₃(2X − 1)');
      const b3t = `${p.b3 < 0 ? '-' : '+'} ${tn(Math.abs(p.b3), 4)}`;
      tex(fx[0], String.raw`\ln w = \beta_0 + \beta_1 S + \beta_2 X + \beta_3 X^2, \qquad X = \text{idade} - S - 6`,
        'ln w = β0 + β1·S + β2·X + β3·X²,  X = idade − S − 6');
      tex(fx[1], String.raw`X = ${p.idade} - ${p.S} - 6 = ${X};\quad \ln w = ${tn(p.b0, 2)} + ${tn(p.b1, 3)}\cdot ${p.S} + ${tn(p.b2, 3)}\cdot ${X} ${b3t}\cdot ${X}^2 = ${tn(lw, 3)} \;\Rightarrow\; w = e^{${tn(lw, 3)}} \approx ${tn(Math.exp(lw), 2)}`,
        `X = ${X}; ln w = ${nf(lw, 3)}; w ≈ ${nf(Math.exp(lw), 2)}`);
      tex(fx[2], String.raw`\frac{\partial \ln w}{\partial S} = \beta_1 = ${tn(p.b1, 3)} \approx ${tn(p.b1 * 100, 1)}\%\ \text{por ano}; \qquad e^{\beta_1} - 1 = e^{${tn(p.b1, 3)}} - 1 = ${tn((Math.exp(p.b1) - 1) * 100, 1)}\%`,
        `β1 = ${nf(p.b1, 3)} ≈ ${pc(p.b1)} por ano; exato: ${pc(Math.exp(p.b1) - 1)}`);
      tex(fx[3], hasPeak
        ? String.raw`X^* = -\frac{\beta_2}{2\beta_3} = -\frac{${tn(p.b2, 3)}}{2\cdot(${tn(p.b3, 4)})} = ${tn(Xs, 1)}\ \text{anos de experiência}`
        : String.raw`\beta_3 = 0:\ \text{perfil linear, sem pico}`,
        hasPeak ? `X* = −β2/(2β3) = ${nf(Xs, 1)} anos` : 'β3 = 0: sem pico');
    }

    function params() { return { b0: sl.b0.value, b1: sl.b1.value, b2: sl.b2.value, b3: sl.b3.value, S: sl.S.value, idade: sl.idade.value }; }
    function upd(instant) {
      if (sl.idade.value < sl.S.value + 6) sl.idade.set(sl.S.value + 6, true);
      const p = params();
      T.set(p, instant);
      readouts(p);
    }

    /* Jogo: Adivinhe o salário. Compara ln w do perfil sorteado com a referência (S = 12, 40 anos). */
    const REF = { S: 12, idade: 40 };
    const G = { on: false, n: 0, R: 5, total: 0, hist: [], cur: null };
    function gIntro() {
      ui.game.innerHTML = gameHead('Adivinhe o salário') + `
        <p>O jogo sorteia uma pessoa (anos de estudo e idade). Estime quanto ela ganha a mais ou a menos que a referência: alguém com 12 anos de estudo e 40 anos de idade. A resposta usa os coeficientes que estão nos controles. São 5 rodadas de até 100 pontos.</p>
        <div class="btn-row"><button class="btn js-g-start" type="button">Começar</button></div>`;
      $('.js-g-start', ui.game).addEventListener('click', gStart);
    }
    function gStart() { G.on = true; G.n = 0; G.total = 0; G.hist = []; gNext(); }
    function gNext() {
      G.n++;
      const S = randInt(0, 16);
      const idade = randInt(Math.max(S + 6, 18), 65);
      G.cur = { S, idade };
      ui.game.innerHTML = gameHead('Adivinhe o salário', `rodada ${G.n} de ${G.R} · ${G.total} pontos`) + `
        <div class="card"><span>Pessoa sorteada: <strong>S = ${S}</strong> anos de estudo, <strong>${idade}</strong> anos de idade (X = ${idade - S - 6}).</span>
        <span>Referência: <strong>S = ${REF.S}</strong>, <strong>${REF.idade}</strong> anos de idade (X = ${REF.idade - REF.S - 6}).</span></div>
        <div class="ctl js-g-ctl"></div>
        <div class="btn-row"><button class="btn js-g-rev" type="button">Revelar</button></div>
        <div class="result js-g-res"></div>`;
      G.guess = slider($('.js-g-ctl', ui.game), { id: 'm-g-guess', label: 'Seu palpite: diferença em relação à referência', min: -80, max: 300, step: 5, value: 0, illus: false, format: (v) => (v > 0 ? '+' : '') + nf(v, 0) + '%' });
      $('.js-g-rev', ui.game).addEventListener('click', gReveal);
    }
    function gReveal() {
      const p = params();
      const d = lnwOf(p, G.cur.S, G.cur.idade) - lnwOf(p, REF.S, REF.idade);
      const truth = Math.exp(d) - 1, guess = G.guess.value / 100;
      const err = Math.abs(Math.log(1 + guess) - d);
      const pts = Math.round(100 * Math.max(0, 1 - err / 0.35));
      G.total += pts; G.hist.push(pts);
      // Leva o gráfico até a pessoa sorteada
      sl.S.set(G.cur.S, true); sl.idade.set(G.cur.idade, true); upd();
      G.guess.input.disabled = true;
      $('.js-g-rev', ui.game).remove();
      const last = G.n >= G.R;
      const res = $('.js-g-res', ui.game);
      res.innerHTML = cmpBars([
        { lab: 'Referência', v: 1, cls: '' },
        { lab: 'Seu palpite', v: 1 + guess, cls: '' },
        { lab: 'Valor do modelo', v: 1 + truth, cls: 'truth' }
      ], (r) => nf(r.v * 100, 0)) +
        `<p class="verdict ${pts >= 60 ? 'ok' : 'bad'}">${pts} pontos. Pelo modelo, a diferença é ${sg(truth * 100, 1)}% (${sg(d, 3)} em ln w).</p>
        <p class="ctl-hint">Salário relativo com referência = 100. Pontuação: 100 menos a distância em pontos log entre palpite e modelo, com zero a partir de 0,35.</p>
        <div class="history">${G.hist.map((x, i) => `<span>R${i + 1}: ${x}</span>`).join('')}</div>
        <div class="btn-row">${last ? `<span class="verdict">Total: ${G.total} de ${G.R * 100}</span><button class="btn js-g-again" type="button">Jogar de novo</button>` : '<button class="btn js-g-next" type="button">Próxima rodada</button>'}</div>`;
      $('.game-head .score', ui.game).textContent = `rodada ${G.n} de ${G.R} · ${G.total} pontos`;
      animateBars(res);
      if (last) $('.js-g-again', ui.game).addEventListener('click', gStart);
      else $('.js-g-next', ui.game).addEventListener('click', gNext);
    }

    function reset() { Object.values(sl).forEach((s) => s.reset()); $('#m-esc-ln').checked = true; escala = 'ln'; G.on = false; gIntro(); upd(); }
    ui.reset.addEventListener('click', reset);
    gIntro();
    upd(true);
    return { show() { if (f.measure()) T.redraw(); } };
  }

  /* ---------------------------- 2. Becker ----------------------------
   * t = 0 aos 18 anos; trabalho até os 65 (t = 0..46).
   * Caminho A (médio): w0,t = w0·(1+g)^t.
   * Caminho B (superior): t < D estuda (salário 0, custo C); t ≥ D: w1,t = w0·(1+p)·(1+g)^(t−D).
   * Fluxo incremental Δt = w1,t − w0,t − C·1[t<D];  VPL(r) = Σ Δt/(1+r)^t;  TIR: VPL(TIR) = 0.
   * Com C = 0 e horizonte longo, (1+p)/(1+TIR)^D ≈ 1, logo ln(1+TIR) ≈ ln(1+p)/D (coeficiente "tipo Mincer").
   */
  function modBecker(sec) {
    const DEF = { w0: 30, p: 0.6, C: 8, r: 0.05, g: 0.02, D: 4 };
    const T_ANOS = 47; // 18 a 64 anos
    sec.innerHTML = shell({
      eyebrow: 'Módulo 2 · Educação como investimento',
      fig: 'fig. 2 · fluxo de caixa e VPL acumulado',
      title: 'Decisão de estudar',
      lede: 'Para Becker (1964), estudar é investir: paga-se hoje, com mensalidade e com o salário que se deixa de ganhar, para receber um salário maior depois. A decisão compara o valor presente dos dois caminhos.',
      before: `<aside class="note note--intro"><h3>Os dois caminhos</h3><p><strong>A · para no ensino médio:</strong> trabalha dos 18 aos 65 anos com salário w₀, que cresce g ao ano. <strong>B · faz faculdade:</strong> passa D anos estudando, paga C por ano e não tem salário; depois ganha w₁ = w₀(1 + prêmio), que também cresce g ao ano. Valores em R$ mil por ano.</p></aside>`,
      legend: `<span class="k c-neg"><i class="sw box"></i>custo: mensalidade + salário que deixa de ganhar</span><span class="k c-pos"><i class="sw box"></i>ganho: w₁ − w₀</span><span class="k c-ink"><i class="sw"></i>VPL acumulado</span>`,
      observe: `<ul>
        <li>As barras vermelhas são o custo do investimento. Repare que o salário que se deixa de ganhar costuma pesar mais que a mensalidade.</li>
        <li>A linha mostra o VPL acumulado: onde cruza o zero, o investimento se paga, já descontado.</li>
        <li>A TIR é a taxa que zera o VPL. Se a TIR é maior que a taxa de desconto r, vale a pena estudar.</li>
        <li>Zere C e compare ln(1 + TIR) com ln(w₁/w₀)/D: só aí o coeficiente "tipo Mincer" se aproxima da taxa de retorno.</li></ul>`,
      ask: '<p>Dois estudantes esperam o mesmo prêmio, mas um não tem acesso a crédito e desconta o futuro a 12% ao ano. O que muda na decisão dele? Que política pública atacaria esse problema?</p>',
      notes: `<aside class="note evid"><h3>Dado real e uma ressalva</h3>
        <p>No Brasil, adultos de 25 a 64 anos com ensino superior ganham em média <strong>148%</strong> a mais que os com ensino médio. A média da OCDE é <strong>54%</strong>. Use os botões "Brasil" e "Média OCDE" para aplicar esse prêmio.</p>
        <p class="src">Fonte: ${FONTES.eag25}. É uma diferença média entre adultos, não o prêmio do primeiro emprego; usá-la como prêmio constante ao longo da vida é uma simplificação.</p>
        <p>Heckman, Lochner e Todd (2006) testam e rejeitam o modelo de Mincer padrão e mostram que o coeficiente de Mincer só é igual à taxa interna de retorno sob hipóteses fortes: sem custo direto, sem impostos, perfis de salário paralelos e vida útil longa.</p></aside>`
    });
    const ui = parts(sec);
    const sl = {};
    const u0 = () => upd();
    const g1 = group(ui.ctls, 'Salários · R$ mil por ano', 'valores ilustrativos');
    sl.w0 = slider(g1, { id: 'b-w0', label: 'w₀ · salário com ensino médio', min: 10, max: 80, step: 1, value: DEF.w0, format: (v) => 'R$ ' + nf(v, 0) + ' mil', onInput: u0 });
    sl.p = slider(g1, { id: 'b-p', label: 'Prêmio do superior (w₁/w₀ − 1)', min: 0, max: 2, step: 0.01, value: DEF.p, format: (v) => nf(v * 100, 0) + '%', onInput: u0 });
    const pre = h(`<div class="btn-row"><button type="button" class="btn btn-ghost js-pre-br">Brasil: 148%</button><button type="button" class="btn btn-ghost js-pre-oc">Média OCDE: 54%</button></div>`);
    g1.appendChild(pre);
    g1.appendChild(h(`<p class="ctl-hint"><span class="tag tag-real">dado real</span> ${FONTES.eag25}.</p>`));
    $('.js-pre-br', pre).addEventListener('click', () => sl.p.set(1.48));
    $('.js-pre-oc', pre).addEventListener('click', () => sl.p.set(0.54));
    sl.g = slider(g1, { id: 'b-g', label: 'g · crescimento do salário', min: 0, max: 0.05, step: 0.0025, value: DEF.g, format: (v) => pc(v, 2) + ' a.a.', onInput: u0 });
    const g2 = group(ui.ctls, 'Custo e desconto', 'valores ilustrativos');
    sl.C = slider(g2, { id: 'b-C', label: 'C · custo direto por ano', min: 0, max: 40, step: 1, value: DEF.C, format: (v) => 'R$ ' + nf(v, 0) + ' mil', onInput: u0, hint: 'C = 0 representa uma universidade pública sem mensalidade (sem contar outros gastos).' });
    sl.D = slider(g2, { id: 'b-D', label: 'D · duração do curso', min: 1, max: 6, step: 1, value: DEF.D, format: (v) => v + (v === 1 ? ' ano' : ' anos'), onInput: u0 });
    sl.r = slider(g2, { id: 'b-r', label: 'r · taxa de desconto', min: 0, max: 0.15, step: 0.0025, value: DEF.r, format: (v) => pc(v, 2) + ' a.a.', onInput: u0, hint: 'Quanto maior r, menos valem os salários futuros: impaciência ou crédito caro.' });

    const fx = board(ui.fx, ['Fluxos', 'Valor presente', 'Valores atuais', 'Taxa interna']);
    const f = frame(ui.plot, { label: 'Fluxo de caixa anual e VPL acumulado', redraw: () => T.redraw(), ratio: 0.66, minH: 360 });
    const g = f.svg.append('g');

    function fluxo(p) {
      const out = [];
      for (let t = 0; t < T_ANOS; t++) {
        const w0t = p.w0 * Math.pow(1 + p.g, t);
        const study = t < p.D;
        const w1t = study ? 0 : p.w0 * (1 + p.p) * Math.pow(1 + p.g, t - p.D);
        const custo = study ? p.C : 0;
        out.push({ t, idade: 18 + t, w0t, w1t, custo, d: w1t - w0t - custo });
      }
      return out;
    }
    const vpl = (fl, r) => fl.reduce((s, x) => s + x.d / Math.pow(1 + r, x.t), 0);
    /** TIR por bisseção. Com fluxos negativos e depois positivos há no máximo uma raiz. */
    function tir(fl) {
      const fn = (r) => vpl(fl, r);
      let lo = -0.5, hi = 2;
      if (fn(lo) < 0) return NaN;      // nunca se paga
      if (fn(hi) > 0) return Infinity;
      for (let i = 0; i < 90; i++) { const mid = (lo + hi) / 2; if (fn(mid) > 0) lo = mid; else hi = mid; }
      return (lo + hi) / 2;
    }
    function cumul(fl, r) { let s = 0; return fl.map((x) => { s += x.d / Math.pow(1 + r, x.t); return { idade: x.idade, v: s }; }); }

    function draw(c) {
      if (!f.ok) return;
      const fs = f.fs;
      const p = Object.assign({}, c, { D: Math.round(c.D) });
      const fl = fluxo(p);
      const cum = cumul(fl, p.r);
      const m = { t: fs * 2.4, r: fs * 1.2, b: fs * 3.4, l: fs * 3.8 };
      const gap = fs * 4.2;
      const H = f.h - m.t - m.b - gap;
      const boxA = { l: m.l, r: f.w - m.r, t: m.t, b: m.t + H * 0.55 };
      const boxB = { l: m.l, r: f.w - m.r, t: boxA.b + gap, b: f.h - m.b };
      const x = d3.scaleLinear().domain([18, 65]).range([boxA.l, boxA.r]);
      const dmin = Math.min(0, d3.min(fl, (v) => v.d)), dmax = Math.max(0, d3.max(fl, (v) => v.d));
      const yA = d3.scaleLinear().domain([dmin, dmax || 1]).nice().range([boxA.b, boxA.t]);
      const cmin = Math.min(0, d3.min(cum, (v) => v.v)), cmax = Math.max(0, d3.max(cum, (v) => v.v));
      const yB = d3.scaleLinear().domain([cmin, cmax || 1]).nice().range([boxB.b, boxB.t]);
      axes(g, 'a', x, yA, boxA, { fs, noX: true, yLabel: 'diferença anual entre os caminhos (R$ mil)', yTicks: 4 });
      axes(g, 'b', x, yB, boxB, { fs, xLabel: 'idade (anos)', yLabel: 'VPL acumulado, descontado a r (R$ mil)', yTicks: 4 });
      // período de estudo
      ensure(g, 'rect', 'study').attr('x', x(18)).attr('width', Math.max(0, x(18 + p.D) - x(18)))
        .attr('y', boxA.t).attr('height', boxA.b - boxA.t).lower();
      ensure(g, 'text', 'study-label halo').attr('x', x(18) + 4).attr('y', boxA.t + fs).style('font-size', fs + 'px').text('estudando');
      const bw = Math.max(1, (x(19) - x(18)) * 0.78);
      ensure(g, 'g', 'bars').selectAll('rect').data(fl).join('rect')
        .attr('class', (v) => (v.d < 0 ? 'bar-neg' : 'bar-pos'))
        .attr('x', (v) => x(v.idade) + (x(19) - x(18) - bw) / 2).attr('width', bw)
        .attr('y', (v) => yA(Math.max(0, v.d))).attr('height', (v) => Math.abs(yA(v.d) - yA(0)));
      ensure(g, 'line', 'zero za').attr('x1', boxA.l).attr('x2', boxA.r).attr('y1', yA(0)).attr('y2', yA(0));
      ensure(g, 'line', 'zero zb').attr('x1', boxB.l).attr('x2', boxB.r).attr('y1', yB(0)).attr('y2', yB(0));
      // linha do VPL acumulado (ao fim de cada ano)
      const line = d3.line().x((v) => x(v.idade + 1)).y((v) => yB(v.v));
      ensure(g, 'path', 'cum').attr('d', line([{ idade: 17, v: 0 }].concat(cum)));
      const pb = cum.find((v, i) => i >= p.D && v.v >= 0);
      ensure(g, 'g', 'pb').selectAll('circle').data(pb ? [pb] : []).join('circle').attr('class', 'payback')
        .attr('r', fs * 0.42).attr('cx', (v) => x(v.idade + 1)).attr('cy', (v) => yB(v.v));
      ensure(g, 'g', 'pbl').selectAll('text').data(pb ? [pb] : []).join('text').attr('class', 'pt-label')
        .attr('x', (v) => clamp(x(v.idade + 1) + fs * 0.8, boxB.l, boxB.r - fs * 12)).attr('y', (v) => yB(v.v) - fs * 0.8)
        .style('font-size', fs + 'px').text((v) => 'se paga aos ' + (v.idade + 1) + ' anos');
      const last = cum[cum.length - 1];
      ensure(g, 'text', 'pt-label vpl-end').attr('x', boxB.r).attr('y', yB(last.v) + (last.v >= 0 ? -fs * 0.7 : fs * 1.4))
        .attr('text-anchor', 'end').style('font-size', fs + 'px').text('VPL = R$ ' + nf(last.v, 1) + ' mil');
      f.svg.attr('aria-label', `Fluxo de caixa da decisão de estudar. VPL de R$ ${nf(last.v, 1)} mil à taxa de ${pc(p.r, 1)}.`);
    }
    const T = tween(DEF, draw);

    function readouts(p) {
      const fl = fluxo(p);
      const v = vpl(fl, p.r), irr = tir(fl);
      const custoT = fl.filter((x) => x.t < p.D).reduce((s, x) => s + (x.w0t + x.custo) / Math.pow(1 + p.r, x.t), 0);
      const forg = fl.filter((x) => x.t < p.D).reduce((s, x) => s + x.w0t / Math.pow(1 + p.r, x.t), 0);
      const mincer = Math.log(1 + p.p) / p.D;
      const irrTxt = isNaN(irr) ? 'não existe' : (irr === Infinity ? '> 200%' : pc(irr, 1));
      ui.read.innerHTML =
        fact('VPL de fazer faculdade', 'R$ ' + nf(v, 1) + ' mil', v >= 0 ? 'positivo: vale a pena a essa taxa' : 'negativo: não compensa a essa taxa', true) +
        fact('TIR', irrTxt + (isFinite(irr) ? ' a.a.' : ''), isFinite(irr) ? (irr > p.r ? 'maior que r = ' : 'menor que r = ') + pc(p.r, 1) : 'o ganho nunca cobre o custo') +
        fact('Custo do investimento (valor presente)', 'R$ ' + nf(custoT, 1) + ' mil', `dos quais R$ ${nf(forg, 1)} mil são salário que se deixa de ganhar`) +
        fact('Mincer vs. TIR', `${nf(mincer, 3)} vs. ${isFinite(irr) ? nf(Math.log(1 + irr), 3) : '—'}`, 'ln(w₁/w₀)/D comparado com ln(1 + TIR)');
      const D1 = p.D - 1;
      tex(fx[0], String.raw`w_{0,t} = w_0(1+g)^t, \qquad w_{1,t} = \begin{cases} 0, & t < D \\ w_0(1+p)(1+g)^{t-D}, & t \ge D \end{cases}`,
        'w0,t = w0(1+g)^t;  w1,t = 0 se t < D, w0(1+p)(1+g)^(t−D) se t ≥ D');
      tex(fx[1], String.raw`\text{VPL} = \sum_{t=0}^{46} \frac{w_{1,t} - w_{0,t}}{(1+r)^t} - \sum_{t=0}^{D-1} \frac{C}{(1+r)^t}`,
        'VPL = Σ (w1,t − w0,t)/(1+r)^t − Σ C/(1+r)^t');
      tex(fx[2], String.raw`w_0 = ${tn(p.w0, 1)},\ w_1 = ${tn(p.w0 * (1 + p.p), 1)},\ g = ${tn(p.g * 100, 2)}\%:\quad \text{VPL} = \sum_{t=0}^{46} \frac{w_{1,t} - w_{0,t}}{${tn(1 + p.r, 4)}^t} - \sum_{t=0}^{${D1}} \frac{${tn(p.C, 1)}}{${tn(1 + p.r, 4)}^t} = ${tn(v, 1)}\ \text{mil}`,
        `w0 = ${nf(p.w0, 1)}, w1 = ${nf(p.w0 * (1 + p.p), 1)}; VPL = ${nf(v, 1)} mil`);
      tex(fx[3], String.raw`\text{VPL}(\text{TIR}) = 0 \Rightarrow \text{TIR} = ${isFinite(irr) ? tn(irr * 100, 1) + '\\%' : '\\text{' + irrTxt.replace('%', '\\%') + '}'};\qquad \ln(1+\text{TIR}) = ${isFinite(irr) ? tn(Math.log(1 + irr), 3) : '-'} \ \text{vs.}\ \frac{\ln(w_1/w_0)}{D} = \frac{\ln ${tn(1 + p.p, 2)}}{${p.D}} = ${tn(mincer, 3)}`,
        `TIR = ${irrTxt}; ln(1+TIR) vs ln(w1/w0)/D = ${nf(mincer, 3)}`);
      return { v, irr };
    }
    function params() { return { w0: sl.w0.value, p: sl.p.value, C: sl.C.value, r: sl.r.value, g: sl.g.value, D: sl.D.value }; }
    function upd(instant) { const p = params(); T.set(p, instant); return readouts(p); }

    /* Jogo: Vale a pena? Perfis sorteados; o jogador decide antes de ver o VPL. */
    const NOMES = ['Ana', 'Bruno', 'Carla', 'Diego', 'Elisa', 'Fábio', 'Gabriela', 'Heitor', 'Iara', 'João', 'Larissa', 'Mateus'];
    const G = { n: 0, R: 5, ok: 0, hist: [], cur: null };
    function gIntro() {
      ui.game.innerHTML = gameHead('Vale a pena?') + `<p>Cada rodada traz um estudante com custo, duração do curso, prêmio esperado e taxa de desconto diferentes. Decida se a faculdade vale a pena para ele antes de ver o VPL. O salário com ensino médio é R$ 30 mil por ano e cresce 2% ao ano em todos os casos.</p>
        <div class="btn-row"><button class="btn js-g-start" type="button">Começar</button></div>`;
      $('.js-g-start', ui.game).addEventListener('click', gStart);
    }
    function gStart() { G.n = 0; G.ok = 0; G.hist = []; gNext(); }
    function gNext() {
      G.n++;
      const cur = { w0: 30, g: 0.02, p: randU(0.15, 1.5, 0.05), C: randInt(0, 25), r: randU(0.02, 0.14, 0.005), D: randInt(3, 5), nome: NOMES[randInt(0, NOMES.length - 1)] };
      G.cur = cur;
      const perfil = cur.r >= 0.1 ? ' (pouco acesso a crédito)' : (cur.r <= 0.04 ? ' (paciente, com crédito barato)' : '');
      ui.game.innerHTML = gameHead('Vale a pena?', `rodada ${G.n} de ${G.R} · ${G.ok} acertos`) + `
        <div class="card"><span><strong>${cur.nome}</strong> pensa em um curso de <strong>${cur.D} anos</strong>.</span>
        <span>Prêmio esperado depois de formado: <strong>${nf(cur.p * 100, 0)}%</strong>. Custo direto: <strong>R$ ${cur.C} mil</strong> por ano.</span>
        <span>Taxa de desconto: <strong>${pc(cur.r, 1)}</strong> ao ano${perfil}.</span></div>
        <div class="btn-row"><button class="btn js-yes" type="button">Vale a pena</button><button class="btn btn-ghost js-no" type="button">Não vale</button></div>
        <div class="result js-g-res"></div>`;
      $('.js-yes', ui.game).addEventListener('click', () => gReveal(true));
      $('.js-no', ui.game).addEventListener('click', () => gReveal(false));
    }
    function gReveal(sim) {
      const c = G.cur;
      sl.w0.set(c.w0, true); sl.g.set(c.g, true); sl.p.set(c.p, true); sl.C.set(c.C, true); sl.r.set(c.r, true); sl.D.set(c.D, true);
      const { v, irr } = upd();
      const certo = (v >= 0) === sim;
      if (certo) G.ok++;
      G.hist.push(certo ? 'acerto' : 'erro');
      $$('.js-yes, .js-no', ui.game).forEach((b) => { b.disabled = true; });
      const last = G.n >= G.R;
      $('.js-g-res', ui.game).innerHTML = `<p class="verdict ${certo ? 'ok' : 'bad'}">${certo ? 'Acertou.' : 'Errou.'} VPL = R$ ${nf(v, 1)} mil; TIR = ${isFinite(irr) ? pc(irr, 1) : 'não existe'} contra r = ${pc(c.r, 1)}.</p>
        <p>${v >= 0 ? 'A TIR supera a taxa de desconto: o ganho futuro compensa o custo de hoje.' : 'A taxa de desconto supera a TIR: para este estudante, o custo de hoje pesa mais que o ganho futuro.'} O gráfico acima mostra o fluxo deste caso.</p>
        <div class="history">${G.hist.map((x, i) => `<span>R${i + 1}: ${x}</span>`).join('')}</div>
        <div class="btn-row">${last ? `<span class="verdict">${G.ok} de ${G.R} acertos</span><button class="btn js-g-again" type="button">Jogar de novo</button>` : '<button class="btn js-g-next" type="button">Próxima rodada</button>'}</div>`;
      $('.game-head .score', ui.game).textContent = `rodada ${G.n} de ${G.R} · ${G.ok} acertos`;
      if (last) $('.js-g-again', ui.game).addEventListener('click', gStart);
      else $('.js-g-next', ui.game).addEventListener('click', gNext);
    }

    ui.reset.addEventListener('click', () => { Object.values(sl).forEach((s) => s.reset()); gIntro(); upd(); });
    gIntro();
    upd(true);
    return { show() { if (f.measure()) T.redraw(); } };
  }

  /* ---------------------------- 3. Spence ----------------------------
   * Educação não altera a produtividade. Salário: y_H se e ≥ e*, y_L se e < e*.
   * Cada tipo escolhe e = 0 ou e = e*. O tipo i estuda se y_H − c_i·e* ≥ y_L ⇔ e* ≤ (y_H − y_L)/c_i.
   * Separação (só H estuda): (y_H − y_L)/c_L ≤ e* ≤ (y_H − y_L)/c_H, que exige c_L > c_H.
   * Sem sinal, com crenças consistentes, o salário seria a média ȳ = q·y_H + (1 − q)·y_L.
   */
  function modSpence(sec) {
    const DEF = { yL: 1, yH: 2, cL: 1, cH: 0.5, e: 1.5, q: 0.5 };
    let hide = false; // no jogo, esconde a faixa e as linhas de ganho líquido até a revelação
    sec.innerHTML = shell({
      eyebrow: 'Módulo 3 · Informação assimétrica',
      fig: 'fig. 3 · salário e ganho líquido por tipo',
      title: 'Sinalização',
      lede: 'No modelo de Spence (1973), a educação não aumenta a produtividade. Ela funciona como sinal: como estudar custa menos para quem é mais produtivo, só esse tipo aceita pagar o custo, e o empregador passa a distinguir os tipos pelo diploma.',
      before: `<aside class="note note--intro"><h3>Regras do modelo</h3><p>Dois tipos de trabalhador: produtividade baixa y<sub>L</sub> e alta y<sub>H</sub>. O custo por unidade de educação é c<sub>L</sub> para o tipo L e c<sub>H</sub> para o tipo H, com c<sub>L</sub> &gt; c<sub>H</sub>. O empregador paga y<sub>H</sub> a quem tem e ≥ e* e y<sub>L</sub> aos demais. Cada tipo escolhe e = 0 ou e = e*, o que lhe der maior ganho líquido (salário − custo × e). Arraste a linha de e* no gráfico ou use o controle.</p></aside>`,
      legend: `<span class="k c-ink"><i class="sw"></i>salário pago w(e)</span><span class="k c-l"><i class="sw"></i>ganho líquido do tipo L</span><span class="k c-h"><i class="sw"></i>ganho líquido do tipo H</span><span class="k c-band"><i class="sw box"></i>intervalo de e* que separa</span>`,
      observe: `<ul>
        <li>A faixa verde é o intervalo de e* que separa os tipos. Ela só existe porque c<sub>L</sub> &gt; c<sub>H</sub> (condição de cruzamento único).</li>
        <li>O ponto marcado em cada linha é a escolha do tipo: e = 0 ou e = e*.</li>
        <li>O menor e* da faixa, (y<sub>H</sub> − y<sub>L</sub>)/c<sub>L</sub>, separa com o menor desperdício. Educação além disso é custo sem nenhum ganho de produtividade.</li></ul>`,
      ask: '<p>Se todos os empregadores passassem a exigir pós-graduação para a mesma vaga, a produtividade dos trabalhadores mudaria? Quem ganharia e quem perderia com isso?</p>',
      notes: `<aside class="note evid"><h3>Evidência: Zimmerman (2014)</h3>
        <p>Com regressão descontínua na admissão a uma grande universidade pública da Flórida, Zimmerman compara alunos logo acima e logo abaixo da nota mínima de admissão. Para esses alunos marginais, a admissão eleva os rendimentos em cerca de <strong>22%</strong>.</p>
        <p>Como os dois lados do corte têm habilidade praticamente igual, o ganho não vem de diferenças de habilidade pré-existentes. É evidência de que o retorno da educação não é só sinal de habilidade. Ponto para debate: um diploma ainda poderia render mais por funcionar como sinal para o empregador?</p>
        <p class="src">Fonte: Zimmerman (2014), Journal of Labor Economics.</p></aside>`
    });
    const ui = parts(sec);
    const sl = {};
    const u0 = () => upd();
    const g1 = group(ui.ctls, 'Produtividade', 'valores ilustrativos');
    sl.yL = slider(g1, { id: 's-yL', label: 'y<sub>L</sub> · tipo baixo', min: 0.5, max: 3, step: 0.05, value: DEF.yL, format: (v) => nf(v, 2), onInput: u0 });
    sl.yH = slider(g1, { id: 's-yH', label: 'y<sub>H</sub> · tipo alto', min: 0.5, max: 5, step: 0.05, value: DEF.yH, format: (v) => nf(v, 2), onInput: u0 });
    sl.q = slider(g1, { id: 's-q', label: 'q · fração de tipos H', min: 0, max: 1, step: 0.05, value: DEF.q, format: (v) => pc(v, 0), onInput: u0, hint: 'Só entra no salário médio ȳ, usado quando ninguém sinaliza.' });
    const g2 = group(ui.ctls, 'Custo por unidade de educação', 'valores ilustrativos');
    sl.cL = slider(g2, { id: 's-cL', label: 'c<sub>L</sub> · tipo baixo', min: 0.1, max: 3, step: 0.05, value: DEF.cL, format: (v) => nf(v, 2), onInput: u0 });
    sl.cH = slider(g2, { id: 's-cH', label: 'c<sub>H</sub> · tipo alto', min: 0.1, max: 3, step: 0.05, value: DEF.cH, format: (v) => nf(v, 2), onInput: u0 });
    const g3 = group(ui.ctls, 'Regra do empregador', 'valor ilustrativo');
    sl.e = slider(g3, { id: 's-e', label: 'e* · educação exigida', min: 0, max: 6, step: 0.05, value: DEF.e, format: (v) => nf(v, 2), onInput: u0 });

    const fx = board(ui.fx, ['Regra do empregador', 'Escolha de cada tipo', 'Condição de separação', 'Salário médio']);
    const f = frame(ui.plot, { label: 'Salário e ganho líquido por nível de educação', redraw: () => T.redraw(), ratio: 0.6 });
    const g = f.svg.append('g');
    const clipId = 'clip-spence';
    f.svg.append('defs').append('clipPath').attr('id', clipId).append('rect');

    function analyse(p) {
      const dy = p.yH - p.yL;
      const lo = dy / p.cL, hi = dy / p.cH;
      const ybar = p.q * p.yH + (1 - p.q) * p.yL;
      if (dy <= 0) return { lo, hi, ybar, valid: false, L: false, H: false, st: 'bad', label: 'não há o que sinalizar', txt: 'Com y<sub>H</sub> ≤ y<sub>L</sub> o tipo "alto" não é mais produtivo, e o diploma não traz informação útil.' };
      const L = p.yH - p.cL * p.e > p.yL + 1e-9;       // L estuda só se ganhar estritamente mais
      const H = p.yH - p.cH * p.e >= p.yL - 1e-9;      // H estuda se não perder
      let st, label, txt;
      if (H && !L) { st = 'ok'; label = 'equilíbrio separador'; txt = 'Só o tipo H estuda. O diploma revela o tipo e a crença do empregador se confirma: quem tem e* é de fato produtivo.'; }
      else if (!H && !L) { st = 'warn'; label = 'agrupador: ninguém sinaliza'; txt = `e* é alto demais e nenhum tipo estuda. O empregador não distingue os tipos; com crenças consistentes, pagaria a todos a produtividade média ȳ = ${nf(ybar, 2)}.`; }
      else if (H && L) { st = 'bad'; label = 'não é equilíbrio'; txt = `e* é baixo demais e os dois tipos estudam. O empregador paga y<sub>H</sub> = ${nf(p.yH, 2)} a todos, mas a produtividade média é só ȳ = ${nf(ybar, 2)}: ele perde dinheiro e mudaria a regra.`; }
      else { st = 'bad'; label = 'não é equilíbrio'; txt = 'Só o tipo L estuda, o que acontece quando c<sub>L</sub> ≤ c<sub>H</sub>. A regra do empregador fica invertida.'; }
      return { lo, hi, ybar, valid: true, L, H, st, label, txt };
    }

    let dragX = null;
    function draw(c) {
      if (!f.ok) return;
      const fs = f.fs;
      const a = analyse(c);
      const m = { t: fs * 2.4, r: fs * 1.4, b: fs * 3.4, l: fs * 3.2 };
      const box = { l: m.l, r: f.w - m.r, t: m.t, b: f.h - m.b };
      let xmax = clamp(Math.max(3, a.valid ? a.hi * 1.2 : 3, a.valid ? a.lo * 1.2 : 3), 3, 8);
      if (c.e > xmax - 0.3) xmax = Math.min(8, c.e + 0.5);
      if (dragX) xmax = dragX; // trava o eixo enquanto arrasta
      const x = d3.scaleLinear().domain([0, xmax]).range([box.l, box.r]);
      const top = Math.max(c.yH, c.yL) * 1.18;
      const y = d3.scaleLinear().domain([-0.45 * Math.max(c.yH, c.yL), top]).nice().range([box.b, box.t]);
      f.x = x; f.box = box;
      axes(g, 's', x, y, box, { fs, xLabel: 'educação e (unidades)', yLabel: 'salário e ganho líquido' });
      d3.select(`#${clipId} rect`).attr('x', box.l).attr('y', box.t).attr('width', box.r - box.l).attr('height', box.b - box.t);

      const showBand = a.valid && a.hi > a.lo && !hide;
      const bl = clamp(a.lo, 0, xmax), bh = clamp(a.hi, 0, xmax);
      const band = ensure(g, 'g', 'bandg');
      band.selectAll('rect').data(showBand ? [0] : []).join('rect').attr('class', 'band')
        .attr('x', x(bl)).attr('width', Math.max(0, x(bh) - x(bl))).attr('y', box.t).attr('height', box.b - box.t);
      band.selectAll('line').data(showBand ? [bl, bh] : []).join('line').attr('class', 'band-edge')
        .attr('x1', (v) => x(v)).attr('x2', (v) => x(v)).attr('y1', box.t).attr('y2', box.b);
      band.selectAll('text').data(showBand ? [0] : []).join('text').attr('class', 'band-label halo')
        .attr('x', (x(bl) + x(bh)) / 2).attr('y', box.t + fs * 1.1).attr('text-anchor', 'middle').style('font-size', fs + 'px')
        .text(a.hi > xmax ? 'separa (segue além do eixo)' : 'separa');
      band.lower();

      const pl = ensure(g, 'g', 'paths').attr('clip-path', `url(#${clipId})`);
      const seg = (y0, slope, x0, x1) => [[x(x0), y(y0 - slope * x0)], [x(x1), y(y0 - slope * x1)]];
      const lineP = (pts) => 'M' + pts.map((pnt) => pnt.join(',')).join('L');
      const paths = [
        { cls: 'wage', d: lineP(seg(c.yL, 0, 0, c.e)) + lineP(seg(c.yH, 0, c.e, xmax)) },
        { cls: 'jump', d: lineP([[x(c.e), y(c.yL)], [x(c.e), y(c.yH)]]) }
      ];
      if (!hide) {
        paths.push({ cls: 'net-l', d: lineP(seg(c.yL, c.cL, 0, c.e)) + lineP([[x(c.e), y(c.yH - c.cL * c.e)], [x(xmax), y(c.yH - c.cL * xmax)]]) });
        paths.push({ cls: 'net-h', d: lineP(seg(c.yL, c.cH, 0, c.e)) + lineP([[x(c.e), y(c.yH - c.cH * c.e)], [x(xmax), y(c.yH - c.cH * xmax)]]) });
      }
      pl.selectAll('path').data(paths, (d) => d.cls).join('path').attr('class', (d) => d.cls).attr('d', (d) => d.d);
      // Escolhas
      const dots = hide ? [] : [
        { cls: 'dot-l', lab: 'lab-l', e: a.L ? c.e : 0, v: a.L ? c.yH - c.cL * c.e : c.yL, t: 'L' },
        { cls: 'dot-h', lab: 'lab-h', e: a.H ? c.e : 0, v: a.H ? c.yH - c.cH * c.e : c.yL, t: 'H' }
      ];
      pl.selectAll('circle').data(dots, (d) => d.cls).join('circle').attr('class', (d) => d.cls).attr('r', fs * 0.5)
        .attr('cx', (d) => x(d.e)).attr('cy', (d) => y(d.v));
      const same = dots.length === 2 && dots[0].e === dots[1].e && Math.abs(y(dots[0].v) - y(dots[1].v)) < fs * 1.2;
      ensure(g, 'g', 'choice-labels').selectAll('text').data(dots, (d) => d.cls).join('text')
        .attr('class', (d) => d.lab + ' halo').style('font-size', fs + 'px')
        .attr('x', (d) => x(d.e) + fs * 0.8).attr('y', (d, i) => y(d.v) - fs * 0.7 - (same && i === 1 ? fs * 1.2 : 0))
        .text((d) => `${d.t} escolhe e = ${d.e === 0 ? '0' : nf(d.e, 2)}`);
      // linha e* e alça para arrastar
      const ge = ensure(g, 'g', 'estar-g');
      ensure(ge, 'line', 'estar').attr('x1', x(c.e)).attr('x2', x(c.e)).attr('y1', box.t).attr('y2', box.b);
      ensure(ge, 'circle', 'estar-handle').attr('cx', x(c.e)).attr('cy', box.b).attr('r', fs * 0.55);
      ensure(ge, 'text', 'estar-label halo').attr('x', x(c.e) + (x(c.e) > (box.l + box.r) / 2 ? -fs * 0.9 : fs * 0.9)).attr('y', box.b - fs * 0.8)
        .attr('text-anchor', x(c.e) > (box.l + box.r) / 2 ? 'end' : 'start').style('font-size', fs + 'px').text('e* = ' + nf(c.e, 2));
      ensure(g, 'rect', 'drag-zone').attr('x', box.l).attr('y', box.t).attr('width', box.r - box.l).attr('height', box.b - box.t).raise();
      f.svg.attr('aria-label', `Sinalização: e* = ${nf(c.e, 2)}; ${a.label}.`);
    }
    const T = tween(DEF, draw);

    // Arrastar e* no gráfico (mouse, caneta ou toque)
    const dz = () => f.svg.select('rect.drag-zone').node();
    function eFromEvent(ev) {
      const r = f.svg.node().getBoundingClientRect();
      const px = ev.clientX - r.left;
      return clamp(Math.round(f.x.invert(px) / 0.05) * 0.05, 0, 6);
    }
    f.svg.on('pointerdown', (ev) => {
      if (ev.target !== dz() && !ev.target.classList.contains('estar-handle')) return;
      dragX = f.x.domain()[1];
      try { f.svg.node().setPointerCapture(ev.pointerId); } catch (e) { /* ignora */ }
      sl.e.set(eFromEvent(ev), true); upd(true);
    });
    f.svg.on('pointermove', (ev) => { if (dragX == null) return; sl.e.set(eFromEvent(ev), true); upd(true); });
    const endDrag = () => { if (dragX == null) return; dragX = null; upd(); };
    f.svg.on('pointerup', endDrag); f.svg.on('pointercancel', endDrag);

    function readouts(p) {
      const a = analyse(p);
      ui.status.innerHTML = `<div class="status"><span class="pill ${hide ? 'warn' : a.st}">${hide ? 'resultado oculto até contratar' : a.label}</span>${hide ? '' : `<p>${a.txt}</p>`}</div>`;
      if (hide) { ui.read.innerHTML = fact('e* escolhido', nf(p.e, 2), 'a faixa de separação aparece depois de contratar'); }
      else {
        ui.read.innerHTML =
          fact('Intervalo que separa', a.valid && a.hi >= a.lo ? `[${nf(a.lo, 2)}; ${nf(a.hi, 2)}]` : 'vazio', a.valid && a.hi >= a.lo ? 'menor custo: e* = ' + nf(a.lo, 2) : 'exige c_L > c_H e y_H > y_L', true) +
          fact('Tipo L', a.L ? 'estuda' : 'não estuda', `sem estudar: ${nf(p.yL, 2)}; estudando: ${nf(p.yH, 2)} − ${nf(p.cL, 2)}·${nf(p.e, 2)} = ${nf(p.yH - p.cL * p.e, 2)}`) +
          fact('Tipo H', a.H ? 'estuda' : 'não estuda', `sem estudar: ${nf(p.yL, 2)}; estudando: ${nf(p.yH, 2)} − ${nf(p.cH, 2)}·${nf(p.e, 2)} = ${nf(p.yH - p.cH * p.e, 2)}`) +
          fact('Produtividade média ȳ', nf(a.ybar, 2), 'q·y_H + (1 − q)·y_L');
      }
      tex(fx[0], String.raw`w(e) = \begin{cases} y_H = ${tn(p.yH, 2)}, & e \ge e^* = ${tn(p.e, 2)} \\ y_L = ${tn(p.yL, 2)}, & e < e^* \end{cases}`,
        `w(e) = ${nf(p.yH, 2)} se e ≥ ${nf(p.e, 2)}; ${nf(p.yL, 2)} se e < e*`);
      tex(fx[1], String.raw`\text{tipo } i \text{ estuda se } y_H - c_i\, e^* \ge y_L \iff e^* \le \frac{y_H - y_L}{c_i}`,
        'tipo i estuda se yH − ci·e* ≥ yL, ou seja, e* ≤ (yH − yL)/ci');
      if (hide) tex(fx[2], String.raw`\frac{y_H - y_L}{c_L} \le e^* \le \frac{y_H - y_L}{c_H}\quad(\text{valores ocultos durante o jogo})`, '(yH − yL)/cL ≤ e* ≤ (yH − yL)/cH');
      else {
        const r1 = a.lo <= p.e + 1e-9 ? '\\le' : '>';
        const r2 = p.e <= a.hi + 1e-9 ? '\\le' : '>';
        tex(fx[2], String.raw`\frac{${tn(p.yH, 2)} - ${tn(p.yL, 2)}}{${tn(p.cL, 2)}} = ${tn(a.lo, 2)} \;${r1}\; e^* = ${tn(p.e, 2)} \;${r2}\; ${tn(a.hi, 2)} = \frac{${tn(p.yH, 2)} - ${tn(p.yL, 2)}}{${tn(p.cH, 2)}}`,
          `${nf(a.lo, 2)} ≤ e* = ${nf(p.e, 2)} ≤ ${nf(a.hi, 2)}?`);
      }
      tex(fx[3], String.raw`\bar y = q\,y_H + (1-q)\,y_L = ${tn(p.q, 2)}\cdot ${tn(p.yH, 2)} + ${tn(1 - p.q, 2)}\cdot ${tn(p.yL, 2)} = ${tn(a.ybar, 2)}`,
        `ȳ = ${nf(a.ybar, 2)}`);
      return a;
    }
    function params() { return { yL: sl.yL.value, yH: sl.yH.value, cL: sl.cL.value, cH: sl.cH.value, e: sl.e.value, q: sl.q.value }; }
    function upd(instant) { const p = params(); T.set(p, instant); return readouts(p); }

    /* Jogo: Você é o empregador. Escolha e* que separe os tipos; pontos maiores perto do e* de menor custo. */
    const G = { n: 0, R: 5, total: 0, hist: [], cur: null };
    function gIntro() {
      hide = false;
      ui.game.innerHTML = gameHead('Você é o empregador') + `<p>Você conhece a produtividade e o custo de estudar de cada tipo, mas não sabe quem é quem. Escolha a educação exigida e* para que só o tipo H estude. Separar vale pontos, e separar com pouco desperdício vale mais. Durante a rodada, a faixa e as linhas de ganho líquido ficam ocultas.</p>
        <div class="btn-row"><button class="btn js-g-start" type="button">Começar</button></div>`;
      $('.js-g-start', ui.game).addEventListener('click', gStart);
    }
    function gStart() { G.n = 0; G.total = 0; G.hist = []; gNext(); }
    function gNext() {
      G.n++;
      const yL = randU(0.8, 1.6, 0.05), yH = yL + randU(0.6, 2, 0.05), cH = randU(0.3, 0.8, 0.05), cL = cH + randU(0.3, 1.2, 0.05);
      G.cur = { yL, yH, cL, cH };
      hide = true;
      sl.yL.set(yL, true); sl.yH.set(yH, true); sl.cL.set(cL, true); sl.cH.set(cH, true); sl.e.set(0.2, true);
      upd();
      ui.game.innerHTML = gameHead('Você é o empregador', `rodada ${G.n} de ${G.R} · ${G.total} pontos`) + `
        <div class="card"><span>Produtividade: <strong>y<sub>L</sub> = ${nf(yL, 2)}</strong>, <strong>y<sub>H</sub> = ${nf(yH, 2)}</strong>.</span>
        <span>Custo por unidade de educação: <strong>c<sub>L</sub> = ${nf(cL, 2)}</strong>, <strong>c<sub>H</sub> = ${nf(cH, 2)}</strong>.</span>
        <span>Ajuste e* no gráfico ou no controle "e* · educação exigida" e clique em Contratar.</span></div>
        <div class="btn-row"><button class="btn js-hire" type="button">Contratar</button></div>
        <div class="result js-g-res"></div>`;
      $('.js-hire', ui.game).addEventListener('click', gReveal);
    }
    function gReveal() {
      hide = false;
      const a = upd();
      const p = params();
      let pts = 0;
      if (a.st === 'ok') pts = Math.round(50 + 50 * (1 - (p.e - a.lo) / Math.max(1e-9, a.hi - a.lo)));
      G.total += pts; G.hist.push(pts);
      $('.js-hire', ui.game).disabled = true;
      const last = G.n >= G.R;
      $('.js-g-res', ui.game).innerHTML = `<p class="verdict ${pts > 0 ? 'ok' : 'bad'}">${a.st === 'ok' ? 'Separou' : 'Não separou'}: ${pts} pontos.</p>
        <p>O intervalo que separa era [${nf(a.lo, 2)}; ${nf(a.hi, 2)}]. O e* de menor custo era ${nf(a.lo, 2)} = (y<sub>H</sub> − y<sub>L</sub>)/c<sub>L</sub>.</p>
        <div class="history">${G.hist.map((x, i) => `<span>R${i + 1}: ${x}</span>`).join('')}</div>
        <div class="btn-row">${last ? `<span class="verdict">Total: ${G.total} de ${G.R * 100}</span><button class="btn js-g-again" type="button">Jogar de novo</button>` : '<button class="btn js-g-next" type="button">Próxima rodada</button>'}</div>`;
      $('.game-head .score', ui.game).textContent = `rodada ${G.n} de ${G.R} · ${G.total} pontos`;
      if (last) $('.js-g-again', ui.game).addEventListener('click', gStart);
      else $('.js-g-next', ui.game).addEventListener('click', gNext);
    }

    ui.reset.addEventListener('click', () => { Object.values(sl).forEach((s) => s.reset()); gIntro(); upd(); });
    gIntro();
    upd(true);
    return { show() { if (f.measure()) T.redraw(); } };
  }

  /* ---------------------------- 4. Viés de habilidade omitida ----------------------------
   * População simulada (semente fixa):
   *   A ~ N(0,1);  Z binário (Bernoulli 0,5) ou contínuo N(0,1);  u ~ N(0, 2²);  ε ~ N(0, 0,35²)
   *   S = s0 + γA + πZ + u;   ln w = β0 + βS + δA + ε;   S observado = S + σv·v (erro de medida clássico)
   * MQO de ln w em S observado:  plim = (β·Var(S) + δγ) / (Var(S) + σv²) = λ(β + δ·Cov(S,A)/Var(S)),
   *   com Cov(S,A) = γ, Var(S) = γ² + π²Var(Z) + σu², λ = Var(S)/(Var(S) + σv²).
   * VI (Wald/MQ2E com um instrumento): β̂_VI = Cov(Z, ln w) / Cov(Z, S observado).
   * F do primeiro estágio = (π̂ / ep(π̂))².
   */
  function modVies(sec) {
    const NMAX = 2000, S0 = 9, SU = 2, B0 = 1, SE = 0.35;
    const DEF = { N: 500, beta: 0.08, delta: 0.1, gamma: 1, pi: 1, sv: 0 };
    let zbin = true, seed = 20261126, game = null;
    let drNew = makeDraws(seed), drOld = drNew;
    sec.innerHTML = shell({
      eyebrow: 'Módulo 4 · Econometria',
      fig: 'fig. 4 · população simulada',
      title: 'Viés de habilidade omitida',
      lede: 'Pessoas mais hábeis tendem a estudar mais e também a ganhar mais. Como a habilidade não aparece nos dados, a regressão de ln(w) em S atribui à escola parte do efeito da habilidade. Aqui você gera uma população artificial, sabe qual é o β verdadeiro e compara o MQO com a variável instrumental (VI).',
      legend: `<span class="k a-lo"><i class="sw dot"></i>habilidade baixa</span><span class="k a-mid"><i class="sw dot"></i>média</span><span class="k a-hi"><i class="sw dot"></i>alta</span><span class="k c-true js-leg-true"><i class="sw dash"></i>β verdadeiro</span><span class="k c-ols"><i class="sw"></i>MQO</span><span class="k c-iv"><i class="sw"></i>VI</span>`,
      observe: `<ul>
        <li>Aumente γ (habilidade → escola) ou δ (habilidade → salário): a reta do MQO fica mais inclinada que a verdadeira.</li>
        <li>Zere γ: o viés some, mesmo com δ alto. A habilidade afeta o salário, mas deixa de estar ligada à escolaridade.</li>
        <li>Ligue o erro de medida: o MQO é puxado para baixo (atenuação) e pode até ficar abaixo do β verdadeiro. A VI não sofre esse problema.</li>
        <li>Reduza π: a reta da VI passa a pular muito a cada nova amostra e o alerta de instrumento fraco aparece.</li></ul>`,
      ask: '<p>Teixeira e Menezes-Filho (2012) encontram, no Brasil, VI menor que o MQO (0,055 contra 0,116), o contrário do padrão resumido por Card (1999). Que explicações vocês dariam? Pensem em quem é afetado pelo instrumento (Card, 2001).</p>',
      notes: `<aside class="note evid"><h3>Valores de referência da literatura</h3><div class="evid-list">
        <div><strong>Angrist e Krueger (1991), EUA:</strong> MQO 0,080 contra MQ2E 0,077 (Tabela IV), com trimestre de nascimento como instrumento. VI próximo do MQO: pouco viés de habilidade.</div>
        <div><strong>Card (1999):</strong> estimativas de VI baseadas em mudanças institucionais ficam de 20% a 40% acima do MQO.</div>
        <div><strong>Teixeira e Menezes-Filho (2012), Brasil:</strong> MQO 0,116 contra MQ2E 0,055 no modelo preferido, com a legislação educacional como instrumento.</div>
        <div><strong>Ueda e Hoffmann (2002), Brasil:</strong> MQO de 12,0% por ano de estudo cai para 9,8% com controles de background familiar (PNAD 1996).</div>
        </div></aside>`
    });
    const ui = parts(sec);
    const sl = {};
    const u0 = () => upd();
    const g1 = group(ui.ctls, 'Efeitos na população', 'valores ilustrativos');
    sl.beta = slider(g1, { id: 'v-beta', label: 'β · efeito causal da escola', min: 0, max: 0.2, step: 0.005, value: DEF.beta, format: (v) => nf(v, 3), onInput: u0 });
    sl.delta = slider(g1, { id: 'v-delta', label: 'δ · habilidade → salário', min: 0, max: 0.3, step: 0.01, value: DEF.delta, format: (v) => nf(v, 2), onInput: u0 });
    sl.gamma = slider(g1, { id: 'v-gamma', label: 'γ · habilidade → anos de estudo', min: 0, max: 2, step: 0.05, value: DEF.gamma, format: (v) => nf(v, 2) + ' anos', onInput: u0 });
    const g2 = group(ui.ctls, 'Instrumento e dados', 'π e σᵥ ilustrativos');
    const seg = h(`<div class="seg" role="radiogroup" aria-label="Tipo de instrumento">
      <input type="radio" name="v-z" id="v-z-bin" value="bin" checked><label for="v-z-bin">Faculdade perto de casa (0/1)</label>
      <input type="radio" name="v-z" id="v-z-cont" value="cont"><label for="v-z-cont">Oferta de escolas (contínuo)</label></div>`);
    g2.appendChild(seg);
    g2.appendChild(h('<p class="ctl-hint">Na simulação, Z não está ligado à habilidade e só afeta o salário via S: as duas condições de um bom instrumento valem por construção.</p>'));
    $$('input', seg).forEach((r) => r.addEventListener('change', () => { zbin = r.value === 'bin'; upd(); }));
    sl.pi = slider(g2, { id: 'v-pi', label: 'π · força do instrumento', min: 0, max: 3, step: 0.05, value: DEF.pi, format: (v) => nf(v, 2) + ' anos', onInput: u0 });
    sl.sv = slider(g2, { id: 'v-sv', label: 'σ<sub>v</sub> · erro de medida em S', min: 0, max: 3, step: 0.1, value: DEF.sv, format: (v) => nf(v, 1) + ' anos', onInput: u0 });
    sl.N = slider(g2, { id: 'v-N', label: 'N · tamanho da amostra', min: 50, max: 2000, step: 50, value: DEF.N, format: (v) => nf(v, 0), onInput: u0, illus: false });
    const nb = h('<div class="btn-row"><button type="button" class="btn btn-ghost js-new">Nova amostra</button></div>');
    g2.appendChild(nb);
    $('.js-new', nb).addEventListener('click', () => { drOld = drNew; seed = (seed * 1103515245 + 12345) >>> 0; drNew = makeDraws(seed); upd(false, true); });

    const weak = h('<aside class="note warnbox" hidden><h3>Instrumento fraco</h3><p class="js-weak"></p></aside>');
    ui.status.appendChild(weak);
    const fx = board(ui.fx, ['Modelo simulado', 'Viés do MQO', 'Estimador VI']);
    const f = frame(ui.plot, { label: 'Dispersão de anos de estudo e log do salário com retas MQO, VI e verdadeira', redraw: () => T.redraw(), ratio: 0.62 });
    const g = f.svg.append('g');
    const clipId = 'clip-vies';
    f.svg.append('defs').append('clipPath').attr('id', clipId).append('rect');

    function makeDraws(s) {
      const r = rng(s);
      const d = { a: new Float64Array(NMAX), uz: new Float64Array(NMAX), zc: new Float64Array(NMAX), u: new Float64Array(NMAX), e: new Float64Array(NMAX), v: new Float64Array(NMAX) };
      for (let i = 0; i < NMAX; i++) { d.a[i] = r.norm(); d.uz[i] = r.unif(); d.zc[i] = r.norm(); d.u[i] = r.norm(); d.e[i] = r.norm(); d.v[i] = r.norm(); }
      return d;
    }
    function gen(dr, P, N) {
      const So = new Float64Array(N), Y = new Float64Array(N), Z = new Float64Array(N);
      for (let i = 0; i < N; i++) {
        const A = dr.a[i];
        const z = zbin ? (dr.uz[i] < 0.5 ? 1 : 0) : dr.zc[i];
        const s = S0 + P.gamma * A + P.pi * z + SU * dr.u[i];
        So[i] = s + P.sv * dr.v[i];
        Y[i] = B0 + P.beta * s + P.delta * A + SE * dr.e[i];
        Z[i] = z;
      }
      return { So, Y, Z, N };
    }
    function estimate(d) {
      const n = d.N;
      let mS = 0, mY = 0, mZ = 0;
      for (let i = 0; i < n; i++) { mS += d.So[i]; mY += d.Y[i]; mZ += d.Z[i]; }
      mS /= n; mY /= n; mZ /= n;
      let vS = 0, vZ = 0, cSY = 0, cZS = 0, cZY = 0;
      for (let i = 0; i < n; i++) {
        const s = d.So[i] - mS, y = d.Y[i] - mY, z = d.Z[i] - mZ;
        vS += s * s; vZ += z * z; cSY += s * y; cZS += z * s; cZY += z * y;
      }
      const k = n - 1; vS /= k; vZ /= k; cSY /= k; cZS /= k; cZY /= k;
      const bO = cSY / vS, bI = cZY / cZS, pih = cZS / vZ;
      let rO = 0, rI = 0, rF = 0;
      for (let i = 0; i < n; i++) {
        const s = d.So[i] - mS, y = d.Y[i] - mY, z = d.Z[i] - mZ;
        rO += Math.pow(y - bO * s, 2); rI += Math.pow(y - bI * s, 2); rF += Math.pow(s - pih * z, 2);
      }
      const seO = Math.sqrt(rO / (n - 2) / (k * vS));
      const seI = Math.sqrt(rI / (n - 2) * vZ / (k * cZS * cZS));
      const seP = Math.sqrt(rF / (n - 2) / (k * vZ));
      const F = Math.pow(pih / seP, 2);
      return { mS, mY, bO, bI, seO, seI, F, cZS, cZY, vS };
    }
    function theory(P) {
      const vZ = zbin ? 0.25 : 1;
      const VarS = P.gamma * P.gamma + P.pi * P.pi * vZ + SU * SU;
      const lam = VarS / (VarS + P.sv * P.sv);
      return { VarS, lam, plim: lam * (P.beta + P.delta * P.gamma / VarS), bias0: P.delta * P.gamma / VarS };
    }

    const nodes = { pts: null, N: 0 };
    function draw(c) {
      if (!f.ok) return;
      const fs = f.fs;
      const m = { t: fs * 2.4, r: fs * 1.2, b: fs * 3.4, l: fs * 3.4 };
      const box = { l: m.l, r: f.w - m.r, t: m.t, b: f.h - m.b };
      const x = d3.scaleLinear().domain([c.xmin, c.xmax]).range([box.l, box.r]);
      const y = d3.scaleLinear().domain([c.ymin, c.ymax]).range([box.b, box.t]);
      axes(g, 'v', x, y, box, { fs, xLabel: 'anos de estudo observados (S)', yLabel: 'ln(salário)' });
      d3.select(`#${clipId} rect`).attr('x', box.l).attr('y', box.t).attr('width', box.r - box.l).attr('height', box.b - box.t);
      const N = Math.round(c.Nn);
      const dA = gen(drOld, c, N), dB = drOld === drNew ? dA : gen(drNew, c, N);
      const mix = drOld === drNew ? 1 : c.mix;
      const gp = ensure(g, 'g', 'pts').attr('clip-path', `url(#${clipId})`);
      if (nodes.N !== N || !nodes.pts) {
        nodes.pts = gp.selectAll('circle').data(d3.range(N)).join('circle');
        nodes.N = N;
      }
      const r = N <= 300 ? fs * 0.28 : (N <= 1000 ? fs * 0.22 : fs * 0.17);
      const t1 = -0.4307, t2 = 0.4307; // tercis da N(0,1)
      nodes.pts.attr('r', r)
        .attr('class', (i) => { const a = drNew.a[i]; return a < t1 ? 'p-lo' : (a > t2 ? 'p-hi' : 'p-mid'); })
        .attr('cx', (i) => x(dA.So[i] + (dB.So[i] - dA.So[i]) * mix))
        .attr('cy', (i) => y(dA.Y[i] + (dB.Y[i] - dA.Y[i]) * mix));
      const lines = [
        { cls: 'fit fit-ols', b: c.bO },
        { cls: 'fit fit-iv', b: c.bI }
      ];
      if (!game || game.revealed) lines.unshift({ cls: 'fit fit-true', b: c.beta });
      ensure(g, 'g', 'fits').attr('clip-path', `url(#${clipId})`).selectAll('line').data(lines, (d) => d.cls).join('line')
        .attr('class', (d) => d.cls)
        .attr('x1', x(c.xmin)).attr('x2', x(c.xmax))
        .attr('y1', (d) => y(c.my + d.b * (c.xmin - c.mx))).attr('y2', (d) => y(c.my + d.b * (c.xmax - c.mx)));
      f.svg.attr('aria-label', `Dispersão com ${N} pessoas simuladas. Inclinação MQO ${nf(c.bO, 3)}, VI ${nf(c.bI, 3)}.`);
    }
    const T = tween({}, draw, 600);

    function params() {
      const P = { beta: sl.beta.value, delta: sl.delta.value, gamma: sl.gamma.value, pi: sl.pi.value, sv: sl.sv.value, N: sl.N.value };
      if (game) Object.assign(P, { beta: game.beta, delta: game.delta, gamma: game.gamma });
      return P;
    }
    let lastEst = null;
    function upd(instant, newSample) {
      const P = params();
      const d = gen(drNew, P, P.N);
      const e = estimate(d);
      lastEst = e;
      const xs = d3.extent(d.So), ys = d3.extent(d.Y);
      const px = (xs[1] - xs[0]) * 0.04, py = (ys[1] - ys[0]) * 0.05;
      const target = Object.assign({}, P, {
        Nn: P.N, mix: 1, xmin: xs[0] - px, xmax: xs[1] + px, ymin: ys[0] - py, ymax: ys[1] + py,
        bO: e.bO, bI: isFinite(e.bI) ? clamp(e.bI, -5, 5) : 0, mx: e.mS, my: e.mY
      });
      if (newSample) T.cur.mix = 0; // anima a troca de amostra ponto a ponto
      else drOld = drNew;
      T.set(target, instant);
      readouts(P, e);
      return e;
    }
    function readouts(P, e) {
      const th = theory(P);
      const hideB = game && !game.revealed;
      const fOk = e.F >= 10;
      ui.read.innerHTML =
        fact('β verdadeiro', hideB ? '?' : nf(P.beta, 3), hideB ? 'oculto no jogo' : 'efeito causal na população', true) +
        fact('β̂ MQO', nf(e.bO, 3), `ep ${nf(e.seO, 3)}${hideB ? '' : ' · viés ' + sg(e.bO - P.beta, 3)}`) +
        fact('β̂ VI', isFinite(e.bI) ? nf(e.bI, 3) : '—', `ep ${nf(e.seI, 3)}${hideB ? '' : ' · viés ' + sg(e.bI - P.beta, 3)}`) +
        fact('plim teórico do MQO', hideB ? '?' : nf(th.plim, 3), `atenuação λ = ${nf(th.lam, 2)}`) +
        `<div class="fact"><span class="lab">F do primeiro estágio</span><span class="val">${nf(e.F, 1)}</span><span class="sub"><span class="pill ${fOk ? 'ok' : 'bad'}">${fOk ? 'instrumento forte' : 'instrumento fraco'}</span></span></div>`;
      weak.hidden = fOk;
      $('.js-weak', weak).textContent = `F de primeiro estágio = ${nf(e.F, 1)}, abaixo de 10. A estimativa por VI fica imprecisa (erro-padrão ${nf(e.seI, 3)}) e, em amostras finitas, tende para o MQO. Aumente π ou N.`;
      $('.js-leg-true', sec).hidden = !!hideB;
      const zTxt = zbin ? 'Z \\sim \\text{Bernoulli}(0{,}5)' : 'Z \\sim N(0,1)';
      tex(fx[0], String.raw`S = ${S0} + \gamma A + \pi Z + u, \quad \ln w = ${B0} + \beta S + \delta A + \varepsilon, \quad A \sim N(0,1),\ ${zTxt},\ u \sim N(0, ${SU}^2)`,
        'S = 9 + γA + πZ + u;  ln w = 1 + βS + δA + ε;  A ~ N(0,1)');
      if (hideB) {
        tex(fx[1], String.raw`\operatorname{plim}\hat\beta_{\text{MQO}} = \lambda\left(\beta + \delta\,\frac{\operatorname{Cov}(S,A)}{\operatorname{Var}(S)}\right) \quad (\beta,\ \delta,\ \gamma \text{ ocultos no jogo})`,
          'plim β̂ MQO = λ(β + δ·Cov(S,A)/Var(S))');
      } else if (P.sv > 0) {
        tex(fx[1], String.raw`\operatorname{plim}\hat\beta_{\text{MQO}} = \lambda\left(\beta + \delta\,\frac{\operatorname{Cov}(S,A)}{\operatorname{Var}(S)}\right) = ${tn(th.lam, 3)}\left(${tn(P.beta, 3)} + ${tn(P.delta, 2)}\cdot\frac{${tn(P.gamma, 2)}}{${tn(th.VarS, 2)}}\right) = ${tn(th.plim, 3)}, \quad \lambda = \frac{\operatorname{Var}(S)}{\operatorname{Var}(S) + \sigma_v^2} = \frac{${tn(th.VarS, 2)}}{${tn(th.VarS, 2)} + ${tn(P.sv * P.sv, 2)}}`,
          `plim = ${nf(th.lam, 3)}·(${nf(P.beta, 3)} + ${nf(P.delta, 2)}·${nf(P.gamma, 2)}/${nf(th.VarS, 2)}) = ${nf(th.plim, 3)}`);
      } else {
        tex(fx[1], String.raw`\operatorname{plim}\hat\beta_{\text{MQO}} = \beta + \delta\,\frac{\operatorname{Cov}(S,A)}{\operatorname{Var}(S)} = ${tn(P.beta, 3)} + ${tn(P.delta, 2)}\cdot\frac{${tn(P.gamma, 2)}}{${tn(th.VarS, 2)}} = ${tn(th.plim, 3)}`,
          `plim = ${nf(P.beta, 3)} + ${nf(P.delta, 2)}·${nf(P.gamma, 2)}/${nf(th.VarS, 2)} = ${nf(th.plim, 3)}`);
      }
      tex(fx[2], String.raw`\hat\beta_{\text{VI}} = \frac{\widehat{\operatorname{Cov}}(Z, \ln w)}{\widehat{\operatorname{Cov}}(Z, S)} = \frac{${tn(e.cZY, 4)}}{${tn(e.cZS, 4)}} = ${isFinite(e.bI) ? tn(e.bI, 3) : '-'}\qquad (\text{amostra de } N = ${P.N})`,
        `β̂ VI = ${nf(e.cZY, 4)}/${nf(e.cZS, 4)} = ${nf(e.bI, 3)}`);
    }

    /* Jogo: Acerte o β. β, δ e γ ficam ocultos; o jogador vê MQO, VI e F e chuta o β verdadeiro. */
    const G = { n: 0, R: 5, total: 0, hist: [] };
    function hideCtl(on) { [sl.beta, sl.delta, sl.gamma].forEach((s) => { s.el.hidden = on; }); }
    function gIntro() {
      game = null; hideCtl(false);
      ui.game.innerHTML = gameHead('Acerte o β') + `<p>O jogo sorteia uma população com β, δ e γ ocultos. Você vê a nuvem de pontos, as retas do MQO e da VI e o F do primeiro estágio. Estime o β verdadeiro. Dica: quando o instrumento é forte, em quem você confia mais?</p>
        <div class="btn-row"><button class="btn js-g-start" type="button">Começar</button></div>`;
      $('.js-g-start', ui.game).addEventListener('click', gStart);
    }
    function gStart() { G.n = 0; G.total = 0; G.hist = []; gNext(); }
    function gNext() {
      G.n++;
      game = { beta: randU(0.03, 0.15, 0.005), delta: randU(0, 0.25, 0.01), gamma: randU(0, 1.5, 0.05), revealed: false };
      hideCtl(true);
      sl.pi.set(randU(0.3, 2.5, 0.05), true); sl.sv.set(randU(0, 1.5, 0.1), true); sl.N.set(1000, true);
      drOld = drNew; seed = (seed * 1103515245 + 12345) >>> 0; drNew = makeDraws(seed);
      upd(false, true);
      ui.game.innerHTML = gameHead('Acerte o β', `rodada ${G.n} de ${G.R} · ${G.total} pontos`) + `
        <div class="card"><span>Nova população: β, δ e γ ocultos. Leia as retas, os valores de MQO e VI e o F do primeiro estágio acima.</span></div>
        <div class="ctl js-g-ctl"></div>
        <div class="btn-row"><button class="btn js-g-rev" type="button">Revelar</button></div>
        <div class="result js-g-res"></div>`;
      G.guess = slider($('.js-g-ctl', ui.game), { id: 'v-g-guess', label: 'Seu palpite para β', min: 0, max: 0.2, step: 0.005, value: 0.08, illus: false, format: (v) => nf(v, 3) });
      $('.js-g-rev', ui.game).addEventListener('click', gReveal);
    }
    function gReveal() {
      game.revealed = true;
      const e = upd();
      const err = Math.abs(G.guess.value - game.beta);
      const pts = Math.round(100 * Math.max(0, 1 - err / 0.05));
      G.total += pts; G.hist.push(pts);
      G.guess.input.disabled = true;
      $('.js-g-rev', ui.game).remove();
      const last = G.n >= G.R;
      const closer = Math.abs(e.bI - game.beta) < Math.abs(e.bO - game.beta) ? 'a VI' : 'o MQO';
      $('.js-g-res', ui.game).innerHTML = `<p class="verdict ${pts >= 60 ? 'ok' : 'bad'}">${pts} pontos. β verdadeiro = ${nf(game.beta, 3)}; seu palpite = ${nf(G.guess.value, 3)}.</p>
        <p>Nesta amostra, ${closer} ficou mais perto do β verdadeiro (MQO ${nf(e.bO, 3)}, VI ${nf(e.bI, 3)}, F = ${nf(e.F, 1)}). Parâmetros ocultos: δ = ${nf(game.delta, 2)}, γ = ${nf(game.gamma, 2)}.</p>
        <div class="history">${G.hist.map((x, i) => `<span>R${i + 1}: ${x}</span>`).join('')}</div>
        <div class="btn-row">${last ? `<span class="verdict">Total: ${G.total} de ${G.R * 100}</span><button class="btn js-g-again" type="button">Jogar de novo</button><button class="btn btn-ghost js-g-end" type="button">Voltar aos controles</button>` : '<button class="btn js-g-next" type="button">Próxima rodada</button>'}</div>`;
      $('.game-head .score', ui.game).textContent = `rodada ${G.n} de ${G.R} · ${G.total} pontos`;
      if (last) {
        $('.js-g-again', ui.game).addEventListener('click', gStart);
        $('.js-g-end', ui.game).addEventListener('click', () => { gIntro(); upd(); });
      } else $('.js-g-next', ui.game).addEventListener('click', gNext);
    }

    ui.reset.addEventListener('click', () => {
      Object.values(sl).forEach((s) => s.reset());
      $('#v-z-bin').checked = true; zbin = true;
      gIntro(); upd();
    });
    gIntro();
    upd(true);
    return { show() { if (f.measure()) T.redraw(); } };
  }

  /* ---------------------------- 5. Dados do Brasil ----------------------------
   * Tabela editável em formato longo (categoria, série, valor, valor máx., nota) que alimenta o gráfico.
   * Edições ficam no localStorage deste navegador; "Restaurar dados originais" apaga as edições.
   */
  function modBrasil(sec) {
    const KEY = 'econedu.brasil.v1';
    const clone = (o) => JSON.parse(JSON.stringify(o));
    const fromOriginal = (ds) => Object.assign({}, ds, {
      linhas: ds.linhas.map((l) => ({ cat: l[0], serie: l[1], v: cellNum(l[2]), vmax: l[3] == null ? '' : cellNum(l[3]), nota: l[4] || '' }))
    });
    function originais() { return { atual: 'ribeiro2025', conjuntos: DADOS_ORIGINAIS.map(fromOriginal) }; }
    let st = store.get(KEY, null);
    if (!st || !Array.isArray(st.conjuntos) || !st.conjuntos.length) st = originais();
    const save = () => { if (!store.set(KEY, st)) msg('As edições valem só até fechar a página: este navegador não permite salvar dados locais.', 'bad'); };
    const cur = () => st.conjuntos.find((d) => d.id === st.atual) || st.conjuntos[0];

    sec.innerHTML = `
      <div class="sec sec--cream"><div class="wrap">
      <header class="mod-head">
        <p class="eyebrow">Módulo 5 · Evidência</p>
        <h1 tabindex="-1">Dados do Brasil</h1>
        <p class="lede">Estimativas publicadas para o Brasil e números de contexto. A tabela é editável: corrija valores, acrescente linhas ou cole dados de uma planilha, e o gráfico se atualiza. As edições ficam salvas só neste navegador.</p>
      </header>
      </div></div>
      <div class="sec sec--soft"><div class="wrap stack">
      <div class="data-bar">
        <label class="field" for="br-set"><span>Conjunto de dados no gráfico</span><select id="br-set"></select></label>
        <div class="btn-row">
          <button type="button" class="btn btn-ghost js-new">Novo conjunto</button>
          <button type="button" class="btn btn-quiet js-del">Excluir conjunto</button>
          <button type="button" class="btn btn-danger js-restore">Restaurar dados originais</button>
        </div>
      </div>
      <form class="newset js-newform" hidden>
        <div class="meta-grid">
          <label class="field" for="br-n-nome"><span>Nome</span><input id="br-n-nome" required placeholder="Ex.: Retorno por região, PNADC 2025"></label>
          <label class="field" for="br-n-unid"><span>Unidade</span><input id="br-n-unid" placeholder="Ex.: % por ano de estudo"></label>
          <label class="field" for="br-n-tipo"><span>Gráfico</span><select id="br-n-tipo"><option value="barras">Barras agrupadas</option><option value="pontos">Pontos (comparação de estimativas)</option></select></label>
          <label class="field wide" for="br-n-fonte"><span>Fonte</span><input id="br-n-fonte" placeholder="Autor (ano), revista, tabela"></label>
        </div>
        <div class="btn-row"><button type="submit" class="btn">Criar conjunto</button><button type="button" class="btn btn-quiet js-cancel">Cancelar</button></div>
      </form>
      <section class="window" aria-label="Gráfico dos dados">
        <div class="win-bar" aria-hidden="true"><i></i><i></i><i></i><span>fig. 5 · dados publicados</span></div>
        <div class="win-body">
          <div class="legend js-legend"></div>
          <div class="plot js-plot"></div>
          <p class="src-line js-src"></p>
        </div>
      </section>
      </div></div>
      <div class="sec sec--cream"><div class="wrap">
      <div class="notes">
        <aside class="note observe"><h3>O que observar</h3><p class="js-obs"></p></aside>
        <aside class="note ask"><h3>Pergunta para a turma</h3><p>A parcela de pessoas de 25 anos ou mais com superior completo subiu de 15,4% (2016) para 21,4% (2025), segundo o IBGE. O que a oferta e a demanda sugerem sobre o retorno do superior? Os dados de Ribeiro, Nakabashi e Barros Jr. (2025) são compatíveis com essa explicação?</p></aside>
      </div>
      </div></div>
      <div class="sec sec--card"><div class="wrap">
      <section class="panel editor" aria-label="Editar dados">
        <div class="panel-head"><h2>Editar o conjunto</h2>
          <div class="btn-row"><button type="button" class="btn btn-ghost js-add">Adicionar linha</button><button type="button" class="btn btn-ghost js-copy">Copiar como CSV</button></div></div>
        <div class="meta-grid">
          <label class="field" for="br-m-nome"><span>Nome</span><input id="br-m-nome"></label>
          <label class="field" for="br-m-unid"><span>Unidade</span><input id="br-m-unid"></label>
          <label class="field" for="br-m-tipo"><span>Gráfico</span><select id="br-m-tipo"><option value="barras">Barras agrupadas</option><option value="pontos">Pontos (comparação de estimativas)</option></select></label>
          <label class="field" for="br-m-dec"><span>Casas decimais</span><select id="br-m-dec"><option>0</option><option>1</option><option>2</option><option>3</option></select></label>
          <label class="field wide" for="br-m-fonte"><span>Fonte</span><input id="br-m-fonte"></label>
        </div>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th scope="col">Categoria (eixo)</th><th scope="col">Série (cor)</th><th scope="col">Valor</th><th scope="col">Valor máx.</th><th scope="col">Nota</th><th scope="col"><span class="sr-only">Excluir</span></th></tr></thead><tbody></tbody></table></div>
        <p class="msg js-msg" role="status" aria-live="polite"></p>
        <div class="copy-fallback js-copyfb" hidden><label class="field" for="br-csv"><span>Não foi possível copiar automaticamente. Selecione o texto e copie com Ctrl+C.</span><textarea id="br-csv" readonly></textarea></label></div>
        <label class="field" for="br-paste"><span>Colar de uma planilha</span>
          <textarea id="br-paste" placeholder="Cole aqui (Ctrl+V) células copiadas do Excel, LibreOffice ou Google Planilhas. Colunas: categoria, série, valor, valor máx., nota. Também aceita tabela larga: categoria na 1ª coluna e uma série por coluna, com cabeçalho."></textarea></label>
        <div class="paste-opts">
          <span>Ao colar:</span>
          <label><input type="radio" name="br-mode" id="br-mode-rep" value="rep" checked> substituir as linhas</label>
          <label><input type="radio" name="br-mode" id="br-mode-add" value="add"> acrescentar ao fim</label>
          <button type="button" class="btn btn-quiet js-import">Importar texto da caixa</button>
        </div>
        <p class="ctl-hint">Use vírgula decimal (0,09) com separador tab ou ponto e vírgula. Com vírgula como separador, use ponto decimal (0.09). "Valor máx." desenha um intervalo (por exemplo 16,0 a 17,2).</p>
      </section>
      </div></div>`;

    const sel = $('#br-set', sec), tbody = $('tbody', sec), legend = $('.js-legend', sec), src = $('.js-src', sec), obs = $('.js-obs', sec), msgEl = $('.js-msg', sec);
    const meta = { nome: $('#br-m-nome', sec), unidade: $('#br-m-unid', sec), tipo: $('#br-m-tipo', sec), decimais: $('#br-m-dec', sec), fonte: $('#br-m-fonte', sec) };
    function msg(t, kind) { msgEl.textContent = t; msgEl.className = 'msg js-msg' + (kind ? ' ' + kind : ''); }

    function rowsOf(ds) {
      return ds.linhas.map((l) => ({ cat: String(l.cat || '').trim(), serie: String(l.serie || '').trim() || 'Série 1', v: parseNum(l.v), vmax: parseNum(l.vmax), nota: l.nota }))
        .filter((r) => r.cat && r.v != null);
    }

    function fillSelect() {
      sel.innerHTML = st.conjuntos.map((d) => `<option value="${esc(d.id)}">${esc(d.nome)}${d.original ? '' : ' (seu)'}</option>`).join('');
      sel.value = cur().id;
      $('.js-del', sec).disabled = !!cur().original;
    }
    function fillMeta() {
      const d = cur();
      meta.nome.value = d.nome; meta.unidade.value = d.unidade || ''; meta.tipo.value = d.tipo || 'barras';
      meta.decimais.value = String(d.decimais == null ? 1 : d.decimais); meta.fonte.value = d.fonte || '';
    }
    function rowHtml(l, i) {
      const lab = (c) => `${c}, linha ${i + 1}`;
      return `<tr data-i="${i}">
        <td><input data-k="cat" aria-label="${lab('Categoria')}" value="${esc(l.cat)}"></td>
        <td><input data-k="serie" aria-label="${lab('Série')}" value="${esc(l.serie)}"></td>
        <td class="c-num"><input data-k="v" inputmode="decimal" aria-label="${lab('Valor')}" value="${esc(l.v)}"${l.v !== '' && parseNum(l.v) == null ? ' aria-invalid="true"' : ''}></td>
        <td class="c-num"><input data-k="vmax" inputmode="decimal" aria-label="${lab('Valor máximo')}" value="${esc(l.vmax)}"${l.vmax !== '' && parseNum(l.vmax) == null ? ' aria-invalid="true"' : ''}></td>
        <td><input data-k="nota" aria-label="${lab('Nota')}" value="${esc(l.nota)}"></td>
        <td class="c-act"><button type="button" class="x" data-del="${i}" aria-label="Excluir linha ${i + 1}">✕</button></td></tr>`;
    }
    function fillTable() { tbody.innerHTML = cur().linhas.map(rowHtml).join(''); }
    function fillAll() { fillSelect(); fillMeta(); fillTable(); render(); }

    // ---- Gráfico ----
    const plot = $('.js-plot', sec);
    const f = frame(plot, { label: 'Gráfico do conjunto de dados', redraw: () => render(true), height: (w, aula) => chartHeight(w, aula) });
    const g = f.svg.append('g');
    function layoutPontos(w, fs, rows) {
      const cats = uniq(rows.map((r) => r.cat));
      const iw = w - fs * 2;
      return cats.map((c) => ({ c, lines: wrapText(c, iw, fs) }));
    }
    function chartHeight(w, aula) {
      const ds = cur(); const rows = rowsOf(ds);
      const fs = aula ? 17 : (w < 520 ? 12 : 13);
      if (ds.tipo === 'pontos') {
        const L = layoutPontos(w, fs, rows);
        return Math.round(fs * 2.6 + d3.sum(L, (l) => l.lines.length * fs * 1.25 + fs * 3.6) + fs * 3.6);
      }
      return Math.round(Math.max(320, Math.min(aula ? 600 : 470, w * 0.56)));
    }

    function render(instant) {
      const ds = cur();
      const rows = rowsOf(ds);
      const series = uniq(rows.map((r) => r.serie));
      const colorOf = (s) => 's' + (series.indexOf(s) % 6);
      const dec = ds.decimais == null ? 1 : +ds.decimais;
      legend.innerHTML = series.map((s) => `<span class="k ${colorOf(s)}"><i class="sw ${ds.tipo === 'pontos' ? 'dot' : 'box'}"></i>${esc(s)}</span>`).join('');
      src.textContent = ds.fonte ? 'Fonte: ' + ds.fonte : 'Fonte: informe a fonte no campo abaixo.';
      obs.textContent = ds.obs || 'Compare as séries entre as categorias. Lembre-se de conferir a unidade de cada número e a fonte antes de levar o gráfico para a aula.';
      if (!d3 || !f.measure()) return;
      const fs = f.fs;
      const dur = instant || RM.matches ? 0 : 650;
      g.selectAll('*').interrupt();
      if (!rows.length) {
        g.selectAll(':scope > *').remove();
        g.append('text').attr('class', 'empty').attr('x', f.w / 2).attr('y', f.h / 2).attr('text-anchor', 'middle')
          .text('Sem linhas válidas: preencha Categoria e Valor na tabela.');
        return;
      }
      g.selectAll(':scope > text.empty').remove();
      if (ds.tipo === 'pontos') drawPontos(ds, rows, series, colorOf, dec, fs, dur);
      else drawBarras(ds, rows, series, colorOf, dec, fs, dur);
      f.svg.attr('aria-label', `${ds.nome}. ${rows.length} valores. ${ds.unidade || ''}.`);
    }

    function drawBarras(ds, rows, series, colorOf, dec, fs, dur) {
      g.selectAll(':scope > g.pontos').remove();
      const gb = ensure(g, 'g', 'barras');
      const cats = uniq(rows.map((r) => r.cat));
      const m = { t: fs * 2.6, r: fs, l: fs * 3.8, b: 0 };
      const band0 = (f.w - m.l - m.r) / cats.length;
      const wrapped = cats.map((c) => wrapText(c, band0 * 0.94, fs));
      const nl = d3.max(wrapped, (w) => w.length) || 1;
      m.b = fs * 1.35 * nl + fs * 1.4;
      const box = { l: m.l, r: f.w - m.r, t: m.t, b: f.h - m.b };
      const x0 = d3.scaleBand().domain(cats).range([box.l, box.r]).paddingInner(0.2).paddingOuter(0.08);
      const vmin = Math.min(0, d3.min(rows, (r) => r.v)), vmax = Math.max(0, d3.max(rows, (r) => Math.max(r.v, r.vmax == null ? r.v : r.vmax)));
      const y = d3.scaleLinear().domain([vmin, vmax || 1]).nice().range([box.b, box.t]);
      const yt = Math.max(3, Math.floor((box.b - box.t) / 50));
      ensure(gb, 'g', 'grid gy').attr('transform', `translate(${box.l},0)`).call(d3.axisLeft(y).ticks(yt).tickSize(-(box.r - box.l)).tickFormat(''));
      const ay = ensure(gb, 'g', 'axis ay').attr('transform', `translate(${box.l},0)`).call(d3.axisLeft(y).ticks(yt).tickSizeOuter(0));
      ay.selectAll('text').style('font-size', fs + 'px');
      ensure(gb, 'text', 'ax-label yl').attr('x', box.l - fs * 0.4).attr('y', box.t - fs * 0.9).style('font-size', fs + 'px').text(ds.unidade || '');
      ensure(gb, 'line', 'zero').attr('x1', box.l).attr('x2', box.r).attr('y1', y(0)).attr('y2', y(0));
      // posição de cada barra dentro da categoria (só as séries presentes)
      const pos = rows.map((r) => {
        const sub = uniq(rows.filter((q) => q.cat === r.cat).map((q) => q.serie));
        const k = sub.indexOf(r.serie), bw = x0.bandwidth() / sub.length;
        return Object.assign({}, r, { key: r.cat + '|' + r.serie, x: x0(r.cat) + k * bw + 1, w: Math.max(1, bw - 2) });
      });
      const bars = ensure(gb, 'g', 'bars');
      bars.selectAll('rect').data(pos, (d) => d.key).join(
        (en) => en.append('rect').attr('y', y(0)).attr('height', 0).attr('x', (d) => d.x).attr('width', (d) => d.w),
        (up) => up,
        (ex) => ex.transition().duration(dur / 2).attr('y', y(0)).attr('height', 0).remove()
      ).attr('class', (d) => 'bar ' + colorOf(d.serie))
        .transition().duration(dur)
        .attr('x', (d) => d.x).attr('width', (d) => d.w)
        .attr('y', (d) => y(Math.max(0, d.v))).attr('height', (d) => Math.abs(y(d.v) - y(0)));
      const showLab = d3.min(pos, (d) => d.w) >= fs * 1.6;
      bars.selectAll('text').data(showLab ? pos : [], (d) => d.key).join((en) => en.append('text').attr('x', (d) => d.x + d.w / 2).attr('y', y(0))).attr('class', 'vlabel')
        .attr('text-anchor', 'middle').style('font-size', (fs * 0.88) + 'px')
        .text((d) => nf(d.v, dec))
        .transition().duration(dur)
        .attr('x', (d) => d.x + d.w / 2).attr('y', (d) => (d.v >= 0 ? y(d.v) - fs * 0.35 : y(d.v) + fs));
      const ranges = pos.filter((d) => d.vmax != null);
      bars.selectAll('line').data(ranges, (d) => d.key).join('line').attr('class', (d) => 'range ' + colorOf(d.serie))
        .attr('x1', (d) => d.x + d.w / 2).attr('x2', (d) => d.x + d.w / 2).attr('y1', (d) => y(d.v)).attr('y2', (d) => y(d.vmax));
      const xl = ensure(gb, 'g', 'xlabels');
      xl.selectAll('text').data(cats.map((c, i) => ({ c, lines: wrapped[i] })), (d) => d.c).join('text').attr('class', 'cat-label')
        .attr('text-anchor', 'middle').style('font-size', fs + 'px')
        .attr('x', (d) => x0(d.c) + x0.bandwidth() / 2).attr('y', box.b + fs * 1.4)
        .each(function (d) {
          const t = d3.select(this);
          t.selectAll('tspan').data(d.lines).join('tspan').attr('x', x0(d.c) + x0.bandwidth() / 2).attr('dy', (l, i) => (i ? fs * 1.3 : 0)).text((l) => l);
        });
    }

    function drawPontos(ds, rows, series, colorOf, dec, fs, dur) {
      g.selectAll(':scope > g.barras').remove();
      const gp = ensure(g, 'g', 'pontos');
      const L = layoutPontos(f.w, fs, rows);
      const m = { t: fs * 2.6, r: fs * 1.4, l: fs * 1, b: fs * 3.6 };
      const box = { l: m.l, r: f.w - m.r, t: m.t, b: f.h - m.b };
      const vmin = Math.min(0, d3.min(rows, (r) => r.v)), vmax = d3.max(rows, (r) => Math.max(r.v, r.vmax == null ? r.v : r.vmax));
      const x = d3.scaleLinear().domain([vmin, vmax * 1.08 || 1]).nice().range([box.l + fs * 0.5, box.r]);
      let yy = box.t;
      const rowsPos = L.map((l) => { const top = yy; yy += l.lines.length * fs * 1.25 + fs * 3.6; return { c: l.c, lines: l.lines, top, dotY: top + l.lines.length * fs * 1.25 + fs * 0.9 }; });
      const xt = Math.max(3, Math.floor((box.r - box.l) / 80));
      ensure(gp, 'g', 'grid gx').attr('transform', `translate(0,${box.b})`).call(d3.axisBottom(x).ticks(xt).tickSize(-(box.b - box.t)).tickFormat(''));
      const ax = ensure(gp, 'g', 'axis ax').attr('transform', `translate(0,${box.b})`).call(d3.axisBottom(x).ticks(xt).tickSizeOuter(0));
      ax.selectAll('text').style('font-size', fs + 'px');
      ensure(gp, 'text', 'ax-label xl').attr('x', box.r).attr('y', box.b + fs * 2.6).attr('text-anchor', 'end').style('font-size', fs + 'px').text(ds.unidade || '');
      const rl = ensure(gp, 'g', 'rowlabels');
      rl.selectAll('text').data(rowsPos, (d) => d.c).join('text').attr('class', 'cat-label').style('font-size', fs + 'px')
        .attr('x', box.l).attr('y', (d) => d.top + fs)
        .each(function (d) {
          d3.select(this).selectAll('tspan').data(d.lines).join('tspan').attr('x', box.l).attr('dy', (l, i) => (i ? fs * 1.25 : 0)).text((l) => l);
        });
      rl.selectAll('line').data(rowsPos, (d) => d.c).join('line').attr('class', 'row-line')
        .attr('x1', box.l).attr('x2', box.r).attr('y1', (d) => d.dotY).attr('y2', (d) => d.dotY);
      const byCat = {};
      rowsPos.forEach((r) => { byCat[r.c] = r; });
      // rótulos de valor: abaixo do ponto, em duas alturas quando colidem
      const pts = rows.map((r) => Object.assign({}, r, { key: r.cat + '|' + r.serie + '|' + r.v, cy: byCat[r.cat].dotY }));
      const lw = fs * 0.62 * 6;
      d3.groups(pts, (p) => p.cat).forEach(([, arr]) => {
        arr.sort((a, b) => a.v - b.v);
        let lastX = -1e9, lvl = 0;
        arr.forEach((p) => { const px = x(p.v); lvl = (px - lastX < lw && lvl === 0) ? 1 : 0; p.lvl = lvl; lastX = px; });
      });
      const gpts = ensure(gp, 'g', 'dots');
      gpts.selectAll('line').data(pts.filter((p) => p.vmax != null), (d) => d.key).join((en) => en.append('line').attr('x1', (d) => x(d.v)).attr('x2', (d) => x(d.v))).attr('class', (d) => 'range ' + colorOf(d.serie))
        .attr('y1', (d) => d.cy).attr('y2', (d) => d.cy)
        .transition().duration(dur).attr('x1', (d) => x(d.v)).attr('x2', (d) => x(d.vmax));
      gpts.selectAll('circle').data(pts, (d) => d.key).join(
        (en) => en.append('circle').attr('cx', x(0)).attr('cy', (d) => d.cy),
        (up) => up, (ex) => ex.remove()
      ).attr('class', (d) => 'dp ' + colorOf(d.serie)).attr('r', fs * 0.5)
        .transition().duration(dur).attr('cx', (d) => x(d.v)).attr('cy', (d) => d.cy);
      gpts.selectAll('text').data(pts, (d) => d.key).join((en) => en.append('text').attr('x', (d) => x(d.v)).attr('y', (d) => d.cy + fs * 1.55)).attr('class', 'vlabel').attr('text-anchor', 'middle')
        .style('font-size', (fs * 0.88) + 'px')
        .text((d) => nf(d.v, dec) + (d.vmax != null ? '–' + nf(d.vmax, dec) : ''))
        .transition().duration(dur)
        .attr('x', (d) => x(d.vmax != null ? (d.v + d.vmax) / 2 : d.v)).attr('y', (d) => d.cy + fs * 1.55 + d.lvl * fs * 1.1);
    }

    // ---- Edição ----
    let tmr = 0;
    const later = () => { clearTimeout(tmr); tmr = setTimeout(() => { save(); render(); }, 220); };
    tbody.addEventListener('input', (ev) => {
      const inp = ev.target; const tr = inp.closest('tr'); if (!tr) return;
      const i = +tr.dataset.i, k = inp.dataset.k;
      cur().linhas[i][k] = inp.value;
      if (k === 'v' || k === 'vmax') inp.setAttribute('aria-invalid', inp.value.trim() !== '' && parseNum(inp.value) == null ? 'true' : 'false');
      later();
    });
    tbody.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-del]'); if (!b) return;
      cur().linhas.splice(+b.dataset.del, 1);
      fillTable(); save(); render(); msg('Linha excluída.', 'ok');
    });
    // Colar várias células direto na tabela: substitui a partir da linha clicada
    tbody.addEventListener('paste', (ev) => {
      const txt = ev.clipboardData && ev.clipboardData.getData('text/plain');
      if (!txt || !/[\t\n;]/.test(txt.trim())) return; // célula única: comportamento normal
      ev.preventDefault();
      const tr = ev.target.closest('tr'); const start = tr ? +tr.dataset.i : 0;
      const novas = parseTabela(txt);
      if (!novas.length) { msg('Não reconheci linhas no texto colado.', 'bad'); return; }
      const L = cur().linhas;
      novas.forEach((r, j) => { L[start + j] = r; });
      fillTable(); save(); render(); msg(`${novas.length} linha(s) coladas a partir da linha ${start + 1}.`, 'ok');
    });
    Object.entries(meta).forEach(([k, el]) => {
      el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
        const d = cur(); d[k] = k === 'decimais' ? +el.value : el.value;
        if (k === 'nome') { const o = Array.from(sel.options).find((op) => op.value === d.id); if (o) o.textContent = d.nome + (d.original ? '' : ' (seu)'); }
        later();
      });
    });
    sel.addEventListener('change', () => { st.atual = sel.value; save(); fillAll(); msg(''); });
    $('.js-add', sec).addEventListener('click', () => {
      const L = cur().linhas, last = L[L.length - 1];
      L.push({ cat: '', serie: last ? last.serie : '', v: '', vmax: '', nota: '' });
      fillTable(); save();
      const inp = tbody.querySelector('tr:last-child input'); if (inp) inp.focus();
    });

    // CSV no padrão brasileiro: ponto e vírgula e vírgula decimal (abre direto no Excel em pt-BR)
    function toCSV(ds) {
      const q = (s) => { s = String(s == null ? '' : s); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
      return ['categoria;série;valor;valor_max;nota'].concat(ds.linhas.map((l) => [l.cat, l.serie, l.v, l.vmax, l.nota].map(q).join(';'))).join('\n');
    }
    $('.js-copy', sec).addEventListener('click', () => {
      const csv = toCSV(cur());
      const fb = $('.js-copyfb', sec), ta = $('#br-csv', sec);
      const fallback = () => { fb.hidden = false; ta.value = csv; ta.focus(); ta.select(); msg('Copie o texto selecionado com Ctrl+C.', ''); };
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(csv).then(() => { fb.hidden = true; msg('CSV copiado. Cole numa planilha ou num editor de texto.', 'ok'); }).catch(fallback);
        } else fallback();
      } catch (e) { fallback(); }
    });

    /** Lê texto colado de planilha (tab), CSV com ; ou , e formato longo ou largo. */
    function splitLine(line, sep) {
      const out = []; let cell = '', inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (inQ) { if (ch === '"') { if (line[i + 1] === '"') { cell += '"'; i++; } else inQ = false; } else cell += ch; }
        else if (ch === '"') inQ = true;
        else if (ch === sep) { out.push(cell); cell = ''; }
        else cell += ch;
      }
      out.push(cell);
      return out.map((c) => c.trim());
    }
    function parseTabela(txt) {
      const lines = txt.replace(/\r/g, '').split('\n').filter((l) => l.trim() !== '');
      if (!lines.length) return [];
      const sep = lines[0].indexOf('\t') >= 0 ? '\t' : (lines[0].indexOf(';') >= 0 ? ';' : ',');
      let cells = lines.map((l) => splitLine(l, sep));
      const num = (s) => (sep === ',' ? (s != null && s !== '' && /^[-+]?[\d.]+(e[-+]?\d+)?%?$/i.test(s.trim()) ? parseFloat(s) : null) : parseNum(s));
      const isNum = (s) => num(s) != null;
      const header = cells.length > 1 && !cells[0].slice(1).some(isNum) ? cells.shift() : null;
      const ncol = d3.max(cells, (r) => r.length) || 1;
      const col1Num = cells.every((r) => r[1] == null || r[1] === '' || isNum(r[1]));
      const fmt = (s) => { const v = num(s); return v == null ? '' : cellNum(v); };
      if (ncol >= 2 && col1Num) { // formato largo: categoria + uma coluna numérica por série
        const out = [];
        cells.forEach((r) => {
          for (let j = 1; j < ncol; j++) {
            if (r[j] == null || r[j] === '' || !isNum(r[j])) continue;
            out.push({ cat: r[0], serie: header && header[j] ? header[j] : (ncol > 2 ? 'Série ' + j : 'Valor'), v: fmt(r[j]), vmax: '', nota: '' });
          }
        });
        return out;
      }
      return cells.map((r) => ({ cat: r[0] || '', serie: r[1] || '', v: fmt(r[2]), vmax: fmt(r[3]), nota: r[4] || '' }))
        .filter((r) => r.cat || r.v);
    }
    function importar(txt) {
      const novas = parseTabela(txt);
      if (!novas.length) { msg('Não reconheci linhas no texto. Confira se há uma coluna de valores numéricos.', 'bad'); return; }
      const mode = $('#br-mode-add', sec).checked ? 'add' : 'rep';
      const d = cur();
      d.linhas = mode === 'add' ? d.linhas.concat(novas) : novas;
      fillTable(); save(); render();
      msg(`${novas.length} linha(s) importadas (${mode === 'add' ? 'acrescentadas' : 'substituindo as anteriores'}).`, 'ok');
    }
    const pasteBox = $('#br-paste', sec);
    pasteBox.addEventListener('paste', (ev) => {
      const txt = ev.clipboardData && ev.clipboardData.getData('text/plain');
      if (!txt) return; // sem acesso ao conteúdo: deixa colar e usar o botão Importar
      ev.preventDefault(); pasteBox.value = txt; importar(txt);
    });
    $('.js-import', sec).addEventListener('click', () => importar(pasteBox.value));

    // Novo conjunto, exclusão e restauração (confirmação em dois cliques, sem confirm())
    const form = $('.js-newform', sec);
    $('.js-new', sec).addEventListener('click', () => { form.hidden = false; $('#br-n-nome', sec).focus(); });
    $('.js-cancel', sec).addEventListener('click', () => { form.hidden = true; });
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const nome = $('#br-n-nome', sec).value.trim();
      if (!nome) { $('#br-n-nome', sec).setAttribute('aria-invalid', 'true'); return; }
      const d = {
        id: 'u' + Date.now().toString(36), original: false, nome,
        unidade: $('#br-n-unid', sec).value.trim(), tipo: $('#br-n-tipo', sec).value, decimais: 1,
        fonte: $('#br-n-fonte', sec).value.trim(), obs: '',
        linhas: [{ cat: '', serie: 'Série 1', v: '', vmax: '', nota: '' }, { cat: '', serie: 'Série 1', v: '', vmax: '', nota: '' }]
      };
      st.conjuntos.push(d); st.atual = d.id; save();
      form.reset(); form.hidden = true;
      fillAll(); msg('Conjunto criado. Preencha a tabela ou cole dados de uma planilha.', 'ok');
    });
    function twoStep(btn, label, confirmLabel, action) {
      let armed = 0;
      btn.addEventListener('click', () => {
        if (armed) { clearTimeout(armed); armed = 0; btn.textContent = label; btn.classList.remove('confirm'); action(); return; }
        btn.textContent = confirmLabel; btn.classList.add('confirm');
        armed = setTimeout(() => { armed = 0; btn.textContent = label; btn.classList.remove('confirm'); }, 4000);
      });
    }
    twoStep($('.js-del', sec), 'Excluir conjunto', 'Clique de novo para excluir', () => {
      const d = cur(); if (d.original) return;
      st.conjuntos = st.conjuntos.filter((x) => x.id !== d.id); st.atual = st.conjuntos[0].id; save(); fillAll(); msg('Conjunto excluído.', 'ok');
    });
    twoStep($('.js-restore', sec), 'Restaurar dados originais', 'Confirmar: apagar edições e conjuntos novos', () => {
      st = originais(); store.del(KEY); fillAll(); msg('Dados originais restaurados.', 'ok');
    });

    fillAll();
    return { show() { render(true); } };
  }

  /* ---------------------------- Referências (ABNT) ---------------------------- */
  function modReferencias(sec) {
    const R = [
      ['ANGRIST, J. D.; KRUEGER, A. B. Does compulsory school attendance affect schooling and earnings? <strong>The Quarterly Journal of Economics</strong>, v. 106, n. 4, p. 979-1014, Nov. 1991. DOI: 10.2307/2937954.'],
      ['ASHENFELTER, O.; KRUEGER, A. B. Estimates of the economic returns to schooling from a new sample of twins. <strong>American Economic Review</strong>, v. 84, n. 5, p. 1157-1173, Dec. 1994.'],
      ['BARBOSA FILHO, F. de H.; PESSÔA, S. Retorno da educação no Brasil. <strong>Pesquisa e Planejamento Econômico</strong>, Rio de Janeiro, v. 38, n. 1, p. 97-126, abr. 2008. Disponível em: <a href="https://repositorio.ipea.gov.br/bitstream/11058/3667/1/PPE_v38_n01_Retorno.pdf" target="_blank" rel="noopener">https://repositorio.ipea.gov.br/bitstream/11058/3667/1/PPE_v38_n01_Retorno.pdf</a>.', 'Página final inferida do PDF.'],
      ['BECKER, G. S. <strong>Human capital</strong>: a theoretical and empirical analysis, with special reference to education. New York: National Bureau of Economic Research; Columbia University Press, 1964.'],
      ['CARD, D. The causal effect of education on earnings. In: ASHENFELTER, O.; CARD, D. (ed.). <strong>Handbook of labor economics</strong>. Amsterdam: Elsevier, 1999. v. 3A, cap. 30, p. 1801-1863. DOI: 10.1016/S1573-4463(99)03011-4.', 'Volume "3A" e local de edição ainda não conferidos no original.'],
      ['CARD, D. Estimating the return to schooling: progress on some persistent econometric problems. <strong>Econometrica</strong>, v. 69, n. 5, p. 1127-1160, Sept. 2001. DOI: 10.1111/1468-0262.00237.'],
      ['HECKMAN, J. J.; LOCHNER, L. J.; TODD, P. E. Earnings functions, rates of return and treatment effects: the Mincer equation and beyond. In: HANUSHEK, E. A.; WELCH, F. (ed.). <strong>Handbook of the economics of education</strong>. Amsterdam: Elsevier, 2006. v. 1, cap. 7, p. 307-458. DOI: 10.1016/S1574-0692(06)01007-5.', 'Local de edição ainda não conferido no original.'],
      ['IBGE. <strong>PNAD Contínua</strong>: Educação 2025. Rio de Janeiro: IBGE, 2026.', 'Divulgado em 19/06/2026. SIDRA, tabela 7135.'],
      ['MINCER, J. <strong>Progress in human capital analyses of the distribution of earnings</strong>. [S. l.]: National Bureau of Economic Research, 1974. (NBER Working Paper, n. 53).', 'Local de publicação a conferir.'],
      ['MONTENEGRO, C. E.; PATRINOS, H. A. <strong>Comparable estimates of returns to schooling around the world</strong>. Washington, DC: World Bank, 2014. (Policy Research Working Paper, n. 7020).'],
      ['OECD. <strong>Education at a Glance 2025</strong>: OECD indicators. Paris: OECD Publishing, 2025.'],
      ['OECD. <strong>Education at a Glance 2026</strong>: OECD indicators. Paris: OECD Publishing, 2026.'],
      ['RESENDE, M.; WYLLIE, R. Retornos para educação no Brasil: evidências empíricas adicionais. <strong>Economia Aplicada</strong>, São Paulo, v. 10, n. 3, p. 349-365, jul./set. 2006. DOI: 10.1590/S1413-80502006000300003.'],
      ['RIBEIRO, M. J.; NAKABASHI, L.; BARROS JR., F. Evolução dos retornos da escolaridade no Brasil. <strong>Estudos Econômicos</strong>, São Paulo, v. 55, n. 2, e53575522, abr./jun. 2025. DOI: 10.1590/1980-53575522mlf. Disponível em: <a href="https://www.scielo.br/j/ee/a/VPKVfks8GZHvKjHRSTPmKqR/" target="_blank" rel="noopener">https://www.scielo.br/j/ee/a/VPKVfks8GZHvKjHRSTPmKqR/</a>.'],
      ['SACHSIDA, A.; LOUREIRO, P. R. A.; MENDONÇA, M. J. C. de. Um estudo sobre retorno em escolaridade no Brasil. <strong>Revista Brasileira de Economia</strong>, Rio de Janeiro, v. 58, n. 2, p. 249-265, abr./jun. 2004. DOI: 10.1590/S0034-71402004000200006. Disponível em: <a href="https://www.scielo.br/j/rbe/a/7YMbVLkjXkQbG4gzDFYQYfn/" target="_blank" rel="noopener">https://www.scielo.br/j/rbe/a/7YMbVLkjXkQbG4gzDFYQYfn/</a>.'],
      ['SPENCE, M. Job market signaling. <strong>The Quarterly Journal of Economics</strong>, v. 87, n. 3, p. 355-374, Aug. 1973. DOI: 10.2307/1882010.'],
      ['TEIXEIRA, W. M.; MENEZES-FILHO, N. A. Estimando o retorno à educação do Brasil considerando a legislação educacional brasileira como um instrumento. <strong>Revista de Economia Política</strong>, São Paulo, v. 32, n. 3 (128), p. 479-496, jul./set. 2012. DOI: 10.1590/S0101-31572012000300008. Disponível em: <a href="https://www.scielo.br/j/rep/a/jD9Tpc6cWpGjzTB5mCY5CHH/" target="_blank" rel="noopener">https://www.scielo.br/j/rep/a/jD9Tpc6cWpGjzTB5mCY5CHH/</a>.'],
      ['UEDA, E. M.; HOFFMANN, R. Estimando o retorno da educação no Brasil. <strong>Economia Aplicada</strong>, São Paulo, v. 6, n. 2, p. 209-238, 2002. DOI: 10.11606/1413-8050/ea219898. Disponível em: <a href="https://revistas.usp.br/ecoa/article/view/219898" target="_blank" rel="noopener">https://revistas.usp.br/ecoa/article/view/219898</a>.'],
      ['ZIMMERMAN, S. D. The returns to college admission for academically marginal students. <strong>Journal of Labor Economics</strong>, v. 32, n. 4, p. 711-754, 2014. DOI: 10.1086/676661.']
    ];
    sec.innerHTML = `
      <div class="sec sec--cream"><div class="wrap stack">
      <header class="mod-head">
        <p class="eyebrow">Fontes</p>
        <h1 tabindex="-1">Referências</h1>
        <p class="lede">Referências em ABNT das fontes usadas nos módulos. Os números da página foram conferidos nos textos originais; itens ainda não conferidos estão indicados.</p>
      </header>
      <ul class="refs">${R.map((r) => `<li>${r[0]}${r[1] ? `<span class="obs">${r[1]}</span>` : ''}</li>`).join('')}</ul>
      </div></div>`;
    return {};
  }

  /* ======================================================================
   * 4. MONTAGEM, ROTEAMENTO E MODO AULA
   * ==================================================================== */
  const VIEWS = [
    ['inicio', 'Início', modInicio, null],
    ['mincer', 'Mincer', modMincer, 1],
    ['becker', 'Becker', modBecker, 2],
    ['spence', 'Spence', modSpence, 3],
    ['vies', 'Viés', modVies, 4],
    ['brasil', 'Brasil', modBrasil, 5],
    ['referencias', 'Referências', modReferencias, null]
  ];
  const needsD3 = { mincer: 1, becker: 1, spence: 1, vies: 1, brasil: 1 };

  const nav = document.getElementById('nav');
  if (nav) {
    nav.innerHTML = VIEWS.map((v) => `<a href="#${v[0]}" data-v="${v[0]}">${v[1]}</a>`).join('');
  }
  if (!d3) {
    app.insertAdjacentHTML('beforebegin', '<div class="wrap"><p class="banner" role="alert">Não foi possível carregar a biblioteca de gráficos (D3). Os textos estão disponíveis, mas os gráficos não. Verifique a conexão com a internet ou abra o index.html que acompanha a pasta vendor/.</p></div>');
  }
  app.innerHTML = '';
  VIEWS.forEach(([id, , fn]) => {
    const sec = document.createElement('section');
    sec.className = 'view';
    sec.dataset.view = id;
    sec.id = 'view-' + id;
    sec.hidden = true;
    app.appendChild(sec);
    if (needsD3[id] && !d3) {
      sec.innerHTML = `<div class="sec sec--cream"><div class="wrap"><header class="mod-head"><h1 tabindex="-1">${id}</h1><p class="lede">Este módulo precisa da biblioteca D3, que não carregou.</p></header></div></div>`;
      modules[id] = {};
      return;
    }
    try { modules[id] = fn(sec) || {}; } catch (err) {
      sec.innerHTML = `<div class="sec sec--cream"><div class="wrap"><p class="banner" role="alert">Erro ao montar este módulo: ${esc(err && err.message)}</p></div></div>`;
      modules[id] = {};
      if (window.console) console.error(err);
    }
  });

  let first = true;
  function route() {
    let v = (location.hash || '').replace(/^#/, '');
    if (!VIEWS.some((x) => x[0] === v)) v = 'inicio';
    $$('[data-view]', app).forEach((s) => { s.hidden = s.dataset.view !== v; });
    if (nav) $$('a', nav).forEach((a) => { if (a.dataset.v === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    const m = modules[v];
    if (m && m.show) m.show();
    if (!first) {
      window.scrollTo(0, 0);
      const h1 = $(`[data-view="${v}"] h1`, app);
      if (h1) { try { h1.focus({ preventScroll: true }); } catch (e) { h1.focus(); } }
    }
    first = false;
  }
  window.addEventListener('hashchange', route);
  route();

  // Modo aula: letras, controles e gráficos maiores para projeção (lembrado neste navegador)
  const aulaBtn = document.getElementById('aula-btn');
  function setAula(on) {
    root.classList.toggle('aula', on);
    if (aulaBtn) aulaBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    store.set('econedu.aula', on);
    frames.forEach((f) => { if (f.measure()) f.redraw(); });
  }
  if (aulaBtn) aulaBtn.addEventListener('click', () => setAula(!root.classList.contains('aula')));
  setAula(!!store.get('econedu.aula', false));
})();
