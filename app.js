'use strict';

(() => {
  /* ---------- configuração ---------- */
  const CHAVE_DIAS = 'tt_dias_trator_v2';
  const CHAVE_PERFIL = 'tt_perfil_trator';
  const PERIODO_ESPECIAL = { ini: '2026-12-16', fim: '2027-01-19' };
  const DIA_FECHAMENTO = 20; // depois do período especial: dia 20 até dia 19

  /* ---------- atalhos do HTML ---------- */
  const $ = (id) => document.getElementById(id);
  const dataEl = $('data');
  const sw = $('sw');
  const campos = $('campos');
  const listaTalhoes = $('lista-talhoes');
  const fazendaEl = $('fazenda');
  const operadorEl = $('operador');
  const operacaoEl = $('operacao');
  const maquinaEl = $('maquina');
  const hiniEl = $('hini');
  const hfimEl = $('hfim');
  const erroEl = $('erro');

  /* ---------- funções de apoio ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const arred = (n) => Math.round(n * 100) / 100;

  const esc = (s) => {
    const d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
  };

  const dataBR = (iso) => {
    const [a, m, d] = iso.split('-');
    return `${d}/${m}/${a}`;
  };

  const hojeLocal = () => {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  const novoId = () =>
    (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random();

  const mostrarErro = (msg) => { erroEl.textContent = msg; };

  /* ---------- armazenamento ---------- */
  const lerJSON = (chave, padrao) => {
    try {
      return JSON.parse(localStorage.getItem(chave)) || padrao;
    } catch (e) {
      return padrao;
    }
  };

  const carregar = () => lerJSON(CHAVE_DIAS, []);

  const gravar = (lista) => {
    try {
      localStorage.setItem(CHAVE_DIAS, JSON.stringify(lista));
      return true;
    } catch (e) {
      mostrarErro('Não foi possível salvar. O armazenamento do celular pode estar cheio.');
      return false;
    }
  };

  /* ---------- período ---------- */
  const isoDe = (ano, mes, dia) => {
    const d = new Date(ano, mes - 1, dia);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  const periodoDe = (iso) => {
    if (iso >= PERIODO_ESPECIAL.ini && iso <= PERIODO_ESPECIAL.fim) {
      return { ...PERIODO_ESPECIAL };
    }
    const [ano, mes, dia] = iso.split('-').map(Number);
    let iniAno = ano;
    let iniMes = mes;
    if (dia < DIA_FECHAMENTO) {
      iniMes = mes - 1;
      if (iniMes < 1) { iniMes = 12; iniAno = ano - 1; }
    }
    return {
      ini: isoDe(iniAno, iniMes, DIA_FECHAMENTO),
      fim: isoDe(iniAno, iniMes + 1, DIA_FECHAMENTO - 1)
    };
  };

  const periodoAtual = () => periodoDe(hojeLocal());
  const textoPeriodo = (per) => `${dataBR(per.ini)} a ${dataBR(per.fim)}`;
  const dentro = (d, per) => d.data >= per.ini && d.data <= per.fim;

  /* ---------- cálculos (usados na tela e no WhatsApp) ---------- */
  const totalHaDia = (d) => (d.talhoes || []).reduce((s, t) => s + t.ha, 0);

  // registros antigos guardavam a operação dentro de cada talhão
  const operacaoDoDia = (d) => {
    if (d.operacao) return d.operacao;
    const t = (d.talhoes || []).find((x) => x.trabalho);
    return t ? t.trabalho : '';
  };

  // junta "Adubação", "adubacao" e "ADUBAÇÃO " na mesma atividade
  const chaveAtividade = (s) =>
    s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');

  const resumirPeriodo = (dias) => {
    const trab = dias.filter((d) => d.trabalhou);
    const horas = trab.reduce((s, d) => s + d.horas, 0);
    const ha = trab.reduce((s, d) => s + totalHaDia(d), 0);
    const porTalhao = {};
    const porAtividade = {};
    trab.forEach((d) => {
      const op = operacaoDoDia(d) || 'Sem operação';
      const chave = chaveAtividade(op);
      if (!porAtividade[chave]) porAtividade[chave] = { nome: op, ha: 0, horas: 0, media: 0 };
      porAtividade[chave].horas += d.horas;
      d.talhoes.forEach((t) => {
        const nome = t.talhao || 'sem nome';
        porTalhao[nome] = (porTalhao[nome] || 0) + t.ha;
        porAtividade[chave].ha += t.ha;
      });
    });
    Object.keys(porAtividade).forEach((c) => {
      const a = porAtividade[c];
      a.media = a.horas > 0 ? a.ha / a.horas : 0;
    });
    return {
      dias: trab.length,
      horas,
      ha,
      media: horas > 0 ? ha / horas : 0,
      porTalhao,
      porAtividade
    };
  };

  /* ---------- fazenda e operador ---------- */
  const atualizarSubtitulo = () => {
    const f = fazendaEl.value.trim();
    $('subtitulo').textContent = f;
    document.title = f ? `Trator - ${f}` : 'Registro do Trator';
  };

  const salvarPerfil = () => {
    try {
      localStorage.setItem(CHAVE_PERFIL, JSON.stringify({
        fazenda: fazendaEl.value.trim(),
        operador: operadorEl.value.trim()
      }));
    } catch (e) { /* sem espaço: ignora */ }
    atualizarSubtitulo();
  };

  const perfil = lerJSON(CHAVE_PERFIL, {});
  fazendaEl.value = perfil.fazenda || '';
  operadorEl.value = perfil.operador || '';
  fazendaEl.addEventListener('input', salvarPerfil);
  operadorEl.addEventListener('input', salvarPerfil);
  atualizarSubtitulo();

  /* ---------- blocos de talhão no formulário ---------- */
  const renumerar = () => {
    const caixas = listaTalhoes.querySelectorAll('.talhao-box');
    caixas.forEach((c, i) => {
      c.querySelector('.titulo').textContent = `Talhão ${i + 1} do dia`;
      c.querySelector('.rm').style.display = caixas.length > 1 ? 'block' : 'none';
    });
  };

  const atualizarTotalDia = () => {
    let soma = 0;
    listaTalhoes.querySelectorAll('.f-ha').forEach((i) => {
      const v = parseFloat(i.value);
      if (!isNaN(v)) soma += v;
    });
    $('total-dia').textContent = `Total do dia: ${arred(soma)} ha`;
  };

  const novoTalhao = () => {
    const box = document.createElement('div');
    box.className = 'talhao-box';
    box.innerHTML =
      '<div class="titulo"></div>' +
      '<button type="button" class="rm" aria-label="Remover talhão">✕</button>' +
      '<div class="row"><label class="lb">Talhão (nome ou número)</label>' +
      '<input type="text" class="f-talhao" placeholder="Ex: 48"></div>' +
      '<div class="row"><label class="lb">Hectares feitos</label>' +
      '<input type="number" step="0.1" inputmode="decimal" class="f-ha" placeholder="Ex: 12.5"></div>';

    box.querySelector('.rm').addEventListener('click', () => {
      listaTalhoes.removeChild(box);
      renumerar();
      atualizarTotalDia();
    });
    box.querySelector('.f-ha').addEventListener('input', atualizarTotalDia);
    listaTalhoes.appendChild(box);
    renumerar();
  };

  const limparFormulario = () => {
    operacaoEl.value = '';
    maquinaEl.value = '';
    hiniEl.value = '';
    hfimEl.value = '';
    listaTalhoes.innerHTML = '';
    novoTalhao();
    atualizarTotalDia();
  };

  $('add-talhao').addEventListener('click', novoTalhao);

  sw.addEventListener('click', () => {
    const ligado = sw.getAttribute('aria-pressed') === 'true';
    sw.setAttribute('aria-pressed', String(!ligado));
    campos.style.display = ligado ? 'none' : 'block';
  });

  /* ---------- desenhar resumo e histórico ---------- */
  const desenharHistorico = (doPeriodo) => {
    const hist = $('historico');
    if (doPeriodo.length === 0) {
      hist.textContent = 'Nenhum registro ainda.';
      return;
    }
    hist.innerHTML = '';
    [...doPeriodo]
      .sort((a, b) => b.data.localeCompare(a.data))
      .forEach((d) => {
        let detalhe;
        if (!d.trabalhou) {
          detalhe = 'não trabalhou';
        } else {
          const partes = d.talhoes.map((t) => `Talhão ${esc(t.talhao)}: ${arred(t.ha)} ha`);
          const op = operacaoDoDia(d);
          const cab = (op ? `${esc(op)} - ` : '') + (d.maquina ? `Máquina ${esc(d.maquina)} - ` : '');
          detalhe = `${cab}${arred(d.horas)} h, ${arred(totalHaDia(d))} ha no total<br>${partes.join('<br>')}`;
        }

        const linha = document.createElement('div');
        linha.className = 'linha';
        linha.innerHTML = `<div><div class="data">${dataBR(d.data)}</div><div class="small">${detalhe}</div></div>`;

        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'del';
        b.textContent = '🗑';
        b.setAttribute('aria-label', `Apagar o dia ${dataBR(d.data)}`);
        b.addEventListener('click', () => {
          if (!confirm(`Apagar o registro do dia ${dataBR(d.data)}?`)) return;
          gravar(carregar().filter((x) => x.id !== d.id));
          desenhar();
        });

        linha.appendChild(b);
        hist.appendChild(linha);
      });
  };

  const desenharPorTalhao = (porTalhao) => {
    const pt = $('por-talhao');
    const nomes = Object.keys(porTalhao);
    if (nomes.length === 0) {
      pt.textContent = 'Nenhum registro ainda.';
      return;
    }
    pt.innerHTML = '';
    nomes.forEach((nome) => {
      const l = document.createElement('div');
      l.className = 'linha';
      l.innerHTML = `<span>${esc(nome)}</span><span>${arred(porTalhao[nome])} ha</span>`;
      pt.appendChild(l);
    });
  };

  const desenharPorAtividade = (porAtividade) => {
    const pa = $('por-atividade');
    const chaves = Object.keys(porAtividade);
    if (chaves.length === 0) {
      pa.textContent = 'Nenhum registro ainda.';
      return;
    }
    pa.innerHTML = '';
    chaves.forEach((c) => {
      const a = porAtividade[c];
      const l = document.createElement('div');
      l.className = 'linha';
      l.innerHTML =
        `<div><div>${esc(a.nome)}</div>` +
        `<div class="small">${arred(a.horas)} h - média ${arred(a.media)} ha/h</div></div>` +
        `<span>${arred(a.ha)} ha</span>`;
      pa.appendChild(l);
    });
  };

  const desenhar = () => {
    const per = periodoAtual();
    $('periodo-txt').textContent = `Período: ${textoPeriodo(per)}`;
    const doPeriodo = carregar().filter((d) => dentro(d, per));
    const r = resumirPeriodo(doPeriodo);

    $('s-dias').textContent = r.dias;
    $('s-horas').textContent = arred(r.horas);
    $('s-ha').textContent = arred(r.ha);
    $('s-media').textContent = arred(r.media);

    desenharHistorico(doPeriodo);
    desenharPorAtividade(r.porAtividade);
    desenharPorTalhao(r.porTalhao);
  };

  /* ---------- WhatsApp ---------- */
  const abrirZap = (texto) => {
    window.location.href = 'https://wa.me/?text=' + encodeURIComponent(texto);
  };

  const cabecalhoZap = () => {
    const f = fazendaEl.value.trim();
    return `*${f ? f.toUpperCase() : 'FAZENDA'}*`;
  };

  $('zap-dia').addEventListener('click', () => {
    mostrarErro('');
    const data = dataEl.value;
    if (!data) { mostrarErro('Escolha uma data.'); return; }
    const d = carregar().find((x) => x.data === data);
    if (!d) { mostrarErro('Nenhum registro salvo nessa data. Salve o dia primeiro.'); return; }

    const o = operadorEl.value.trim();
    const L = [cabecalhoZap(), `*Data*: _${dataBR(data)}_`, ''];

    if (!d.trabalhou) {
      L.push('Não trabalhei.');
    } else {
      if (o) L.push(`👷 *Operador*: _${o}_`);
      const op = operacaoDoDia(d);
      if (op) L.push(`🌱 *Operação*: _${op}_`);
      if (d.maquina) L.push(`🚜 *COD Máquina*: ${d.maquina}`);
      L.push('', '——————————————————');
      L.push(`⏳ *HOR INICIAL*: ${d.horimetroInicial}`);
      L.push(`⏳ *HOR FINAL*: ${d.horimetroFinal}`, '');
      d.talhoes.forEach((t) => {
        L.push(`🏞️ *TALHÃO*: ${t.talhao}`, `*HECTARES*: ${arred(t.ha)}`, '');
      });
      L.push(`*TOTAL HECTARES*: ${arred(totalHaDia(d))}`);
    }
    abrirZap(L.join('\n'));
  });

  $('zap-mes').addEventListener('click', () => {
    mostrarErro('');
    const per = periodoAtual();
    const doPeriodo = carregar().filter((d) => dentro(d, per));
    const r = resumirPeriodo(doPeriodo);
    if (r.dias === 0) { mostrarErro('Nenhum dia trabalhado neste período ainda.'); return; }

    const o = operadorEl.value.trim();
    const L = [cabecalhoZap(), `*Resumo do período*: _${textoPeriodo(per)}_`, ''];
    if (o) L.push(`👷 *Operador*: _${o}_`);
    L.push('');
    L.push(`*Dias trabalhados*: ${r.dias}`);
    L.push(`⏳ *Total de horas*: ${arred(r.horas)}`);
    L.push(`*Média ha por hora*: ${arred(r.media)}`, '');

    L.push('*TOTAL POR ATIVIDADE*');
    Object.keys(r.porAtividade).forEach((c) => {
      const a = r.porAtividade[c];
      L.push(`🌱 ${a.nome}: ${arred(a.ha)} ha em ${arred(a.horas)} h`);
      L.push(`   Média: ${arred(a.media)} ha/h`);
    });
    L.push('');

    Object.keys(r.porTalhao).forEach((nome) => {
      L.push(`🏞️ *TALHÃO*: ${nome}`, `*HECTARES*: ${arred(r.porTalhao[nome])}`, '');
    });
    L.push(`*TOTAL HECTARES*: ${arred(r.ha)}`);
    abrirZap(L.join('\n'));
  });

  /* ---------- salvar o dia ---------- */
  $('salvar').addEventListener('click', () => {
    mostrarErro('');
    const data = dataEl.value;
    const trabalhou = sw.getAttribute('aria-pressed') === 'true';
    if (!data) { mostrarErro('Escolha uma data.'); return; }

    const rec = { id: novoId(), data, trabalhou, talhoes: [], horas: 0, maquina: '', operacao: '' };

    if (trabalhou) {
      const operacao = operacaoEl.value.trim();
      const maquina = maquinaEl.value.trim();
      const hini = parseFloat(hiniEl.value);
      const hfim = parseFloat(hfimEl.value);

      if (!operacao) { mostrarErro('Informe a operação do dia.'); return; }
      if (!maquina) { mostrarErro('Informe o código da máquina.'); return; }
      if (isNaN(hini)) { mostrarErro('Informe o horímetro inicial.'); return; }
      if (isNaN(hfim)) { mostrarErro('Informe o horímetro final.'); return; }
      if (hfim < hini) { mostrarErro('O horímetro final deve ser maior que o inicial.'); return; }

      const caixas = listaTalhoes.querySelectorAll('.talhao-box');
      for (let i = 0; i < caixas.length; i++) {
        const nome = caixas[i].querySelector('.f-talhao').value.trim();
        const ha = parseFloat(caixas[i].querySelector('.f-ha').value);
        if (!nome) { mostrarErro(`Informe o talhão ${i + 1}.`); return; }
        if (isNaN(ha) || ha < 0) { mostrarErro(`Informe os hectares do talhão ${i + 1}.`); return; }
        rec.talhoes.push({ talhao: nome, ha: arred(ha) });
      }

      rec.operacao = operacao;
      rec.maquina = maquina;
      rec.horimetroInicial = hini;
      rec.horimetroFinal = hfim;
      rec.horas = arred(hfim - hini);
    }

    // se já existe um registro nessa data, substitui
    const lista = carregar().filter((x) => x.data !== data);
    lista.push(rec);
    if (!gravar(lista)) return;

    limparFormulario();
    desenhar();
  });

  /* ---------- backup ---------- */
  $('exportar').addEventListener('click', () => {
    const conteudo = JSON.stringify({ perfil: lerJSON(CHAVE_PERFIL, {}), dias: carregar() }, null, 2);
    const blob = new Blob([conteudo], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `backup-trator-${hojeLocal()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(link.href);
  });

  $('importar').addEventListener('click', () => $('arquivo-backup').click());

  $('arquivo-backup').addEventListener('change', (ev) => {
    const arquivo = ev.target.files[0];
    if (!arquivo) return;
    const leitor = new FileReader();
    leitor.onload = () => {
      try {
        const dados = JSON.parse(leitor.result);
        if (!Array.isArray(dados.dias)) throw new Error('formato');
        if (!confirm('Isso substitui os registros atuais pelos do backup. Continuar?')) return;
        if (!gravar(dados.dias)) return;
        if (dados.perfil) {
          localStorage.setItem(CHAVE_PERFIL, JSON.stringify(dados.perfil));
          fazendaEl.value = dados.perfil.fazenda || '';
          operadorEl.value = dados.perfil.operador || '';
          atualizarSubtitulo();
        }
        desenhar();
        alert('Backup restaurado.');
      } catch (e) {
        alert('Esse arquivo não parece ser um backup válido.');
      }
    };
    leitor.readAsText(arquivo);
    ev.target.value = '';
  });

  /* ---------- início ---------- */
  dataEl.value = hojeLocal();
  limparFormulario();
  desenhar();
})();
