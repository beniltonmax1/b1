/**
 * app.js — Estado do aplicativo, navegação, armazenamento offline (localStorage),
 * cálculo de notas, câmera/ajuste de cantos e exportação CSV.
 *
 * Estrutura de dados já preparada para a Etapa 2 (sincronização com Google Planilhas
 * via Google Apps Script).
 */
(function () {
  'use strict';

  // ============================================================================
  // 1. CHAVES E FUNÇÕES DE ARMAZENAMENTO OFFLINE (localStorage)
  // ============================================================================

  const CHAVES_STORAGE = {
    CONFIG: 'gabarito_facil_config_v1',
    ALUNOS: 'gabarito_facil_alunos_v1',
    GABARITO: 'gabarito_facil_gabarito_v1',
    RESULTADOS: 'gabarito_facil_resultados_v1'
  };

  const CONFIG_PADRAO = {
    escola: '',
    disciplina: '',
    turma: '',
    avaliacao: '',
    numQuestoes: 10,
    numAlternativas: 4,
    notaMaxima: 10.0,
    urlAppsScript: '',
    chaveAcesso: '',
    autoAtualizarPlanilha: true,
    ultimaSincronizacao: ''
  };

  /**
   * Lê a configuração da escola e da prova salva no aparelho.
   * @returns {Object}
   */
  function obterConfig() {
    try {
      const bruto = localStorage.getItem(CHAVES_STORAGE.CONFIG);
      if (!bruto) return { ...CONFIG_PADRAO };
      const parsed = JSON.parse(bruto);
      const notaBruta = typeof parsed.notaMaxima === 'string'
        ? parsed.notaMaxima.replace(',', '.')
        : parsed.notaMaxima;
      return {
        escola: typeof parsed.escola === 'string' ? parsed.escola : '',
        disciplina: typeof parsed.disciplina === 'string' ? parsed.disciplina : '',
        turma: typeof parsed.turma === 'string' ? parsed.turma : '',
        avaliacao: typeof parsed.avaliacao === 'string' ? parsed.avaliacao : '',
        numQuestoes: Math.max(5, Math.min(30, parseInt(parsed.numQuestoes, 10) || 10)),
        numAlternativas: parseInt(parsed.numAlternativas, 10) === 5 ? 5 : 4,
        notaMaxima: Math.max(0.5, parseFloat(notaBruta) || 10.0),
        urlAppsScript: typeof parsed.urlAppsScript === 'string' ? parsed.urlAppsScript.trim() : '',
        chaveAcesso: typeof parsed.chaveAcesso === 'string' ? parsed.chaveAcesso : '',
        autoAtualizarPlanilha:
          typeof parsed.autoAtualizarPlanilha === 'boolean' ? parsed.autoAtualizarPlanilha : true,
        ultimaSincronizacao:
          typeof parsed.ultimaSincronizacao === 'string' ? parsed.ultimaSincronizacao : ''
      };
    } catch (erro) {
      console.warn('Erro ao ler configuração do localStorage:', erro);
      return { ...CONFIG_PADRAO };
    }
  }

  /**
   * Salva a configuração da escola e da prova em localStorage.
   * @param {Object} config
   */
  function salvarConfig(config) {
    try {
      const notaBruta = typeof config.notaMaxima === 'string'
        ? config.notaMaxima.replace(',', '.')
        : config.notaMaxima;
      const normalizada = {
        escola: String(config.escola || ''),
        disciplina: String(config.disciplina || ''),
        turma: String(config.turma || ''),
        avaliacao: String(config.avaliacao || ''),
        numQuestoes: Math.max(5, Math.min(30, parseInt(config.numQuestoes, 10) || 10)),
        numAlternativas: parseInt(config.numAlternativas, 10) === 5 ? 5 : 4,
        notaMaxima: Math.max(0.5, parseFloat(notaBruta) || 10.0),
        urlAppsScript: String(config.urlAppsScript || '').trim(),
        chaveAcesso: String(config.chaveAcesso || '').trim(),
        autoAtualizarPlanilha:
          typeof config.autoAtualizarPlanilha === 'boolean' ? config.autoAtualizarPlanilha : true,
        ultimaSincronizacao: String(config.ultimaSincronizacao || '')
      };
      localStorage.setItem(CHAVES_STORAGE.CONFIG, JSON.stringify(normalizada));
      return normalizada;
    } catch (erro) {
      mostrarToast('Não foi possível salvar a configuração neste navegador.', 'erro');
      return config;
    }
  }

  /**
   * Retorna a lista de alunos cadastrados: [{ id, codigo, nome }].
   * @returns {Array<{id:string, codigo:string, nome:string}>}
   */
  function obterAlunos() {
    try {
      const bruto = localStorage.getItem(CHAVES_STORAGE.ALUNOS);
      const lista = bruto ? JSON.parse(bruto) : [];
      return Array.isArray(lista) ? lista : [];
    } catch (erro) {
      console.warn('Erro ao ler alunos:', erro);
      return [];
    }
  }

  /**
   * Salva a lista completa de alunos em localStorage.
   * @param {Array} alunos
   */
  function salvarAlunos(alunos) {
    try {
      localStorage.setItem(CHAVES_STORAGE.ALUNOS, JSON.stringify(alunos));
    } catch (erro) {
      mostrarToast('Não foi possível salvar a lista de alunos.', 'erro');
    }
  }

  /**
   * Retorna o mapa do gabarito oficial: { "1": "A", "2": "C", ... }.
   * @returns {Object<string, string>}
   */
  function obterGabarito() {
    try {
      const bruto = localStorage.getItem(CHAVES_STORAGE.GABARITO);
      const mapa = bruto ? JSON.parse(bruto) : {};
      return mapa && typeof mapa === 'object' ? mapa : {};
    } catch (erro) {
      console.warn('Erro ao ler gabarito oficial:', erro);
      return {};
    }
  }

  /**
   * Salva o gabarito oficial em localStorage.
   * @param {Object<string, string>} gabarito
   */
  function salvarGabarito(gabarito) {
    try {
      localStorage.setItem(CHAVES_STORAGE.GABARITO, JSON.stringify(gabarito));
    } catch (erro) {
      mostrarToast('Não foi possível salvar o gabarito oficial.', 'erro');
    }
  }

  /**
   * Retorna todos os resultados corrigidos salvos no aparelho.
   * Campos de cada registro: id, alunoId, alunoNome, turma, avaliacao,
   * respostasLidas, acertos, totalQuestoes, nota, dataHora, sincronizado.
   * @returns {Array<Object>}
   */
  function obterResultados() {
    try {
      const bruto = localStorage.getItem(CHAVES_STORAGE.RESULTADOS);
      const lista = bruto ? JSON.parse(bruto) : [];
      return Array.isArray(lista) ? lista : [];
    } catch (erro) {
      console.warn('Erro ao ler resultados:', erro);
      return [];
    }
  }

  /**
   * Adiciona e persiste um novo resultado corrigido (sincronizado inicia como false).
   * @param {Object} dadosResultado
   * @returns {Object}
   */
  function salvarResultado(dadosResultado) {
    const lista = obterResultados();
    const registro = {
      id: dadosResultado.id || gerarId('RES'),
      alunoId: dadosResultado.alunoId || '',
      alunoNome: String(dadosResultado.alunoNome || 'Aluno não identificado').trim(),
      turma: String(dadosResultado.turma || '').trim(),
      avaliacao: String(dadosResultado.avaliacao || '').trim(),
      respostasLidas: { ...(dadosResultado.respostasLidas || {}) },
      acertos: Number(dadosResultado.acertos) || 0,
      totalQuestoes: Number(dadosResultado.totalQuestoes) || 0,
      nota: Number(dadosResultado.nota) || 0,
      dataHora: dadosResultado.dataHora || new Date().toISOString(),
      sincronizado: false
    };

    // Mais recentes primeiro
    lista.unshift(registro);
    try {
      localStorage.setItem(CHAVES_STORAGE.RESULTADOS, JSON.stringify(lista));
    } catch (erro) {
      mostrarToast('Erro ao salvar resultado no armazenamento local.', 'erro');
    }
    return registro;
  }

  /**
   * Remove um resultado pelo ID.
   */
  function excluirResultado(id) {
    const filtrados = obterResultados().filter((item) => item.id !== id);
    localStorage.setItem(CHAVES_STORAGE.RESULTADOS, JSON.stringify(filtrados));
  }

  /**
   * Limpa todos os resultados salvos localmente.
   */
  function limparTodosResultados() {
    localStorage.setItem(CHAVES_STORAGE.RESULTADOS, JSON.stringify([]));
  }

  /**
   * Marca como sincronizados apenas os resultados cujos IDs foram confirmados
   * pelo servidor do Google Apps Script (salvosIds ou ignoradosDuplicados).
   * @param {Array<string>} idsConfirmados
   * @returns {number} Quantidade atualizada
   */
  function marcarResultadosSincronizados(idsConfirmados) {
    if (!Array.isArray(idsConfirmados) || idsConfirmados.length === 0) return 0;
    const conjunto = new Set(idsConfirmados.map((id) => String(id).trim()));
    const lista = obterResultados();
    let atualizados = 0;

    const novaLista = lista.map((item) => {
      if (conjunto.has(String(item.id).trim())) {
        if (!item.sincronizado) atualizados++;
        return { ...item, sincronizado: true };
      }
      return item;
    });

    try {
      localStorage.setItem(CHAVES_STORAGE.RESULTADOS, JSON.stringify(novaLista));
    } catch (erro) {
      mostrarToast('Erro ao atualizar status de envio no aparelho.', 'erro');
    }
    return atualizados;
  }

  /**
   * Estrutura de envio usada na Etapa 2 (Google Apps Script).
   */
  function prepararPayloadEtapa2(resultado, config) {
    return {
      escola: config.escola,
      disciplina: config.disciplina,
      turma: resultado.turma,
      avaliacao: resultado.avaliacao,
      id: resultado.id,
      alunoId: resultado.alunoId,
      alunoNome: resultado.alunoNome,
      respostasLidas: resultado.respostasLidas,
      acertos: resultado.acertos,
      totalQuestoes: resultado.totalQuestoes,
      nota: resultado.nota,
      dataHora: resultado.dataHora
    };
  }

  // Expõe funções de dados no escopo global para facilitar depuração e integrações
  window.GabaritoStorage = {
    obterConfig,
    salvarConfig,
    obterAlunos,
    salvarAlunos,
    obterGabarito,
    salvarGabarito,
    obterResultados,
    salvarResultado,
    excluirResultado,
    marcarResultadosSincronizados,
    prepararPayloadEtapa2
  };

  // ============================================================================
  // 2. ESTADO EM MEMÓRIA DA INTERFACE
  // ============================================================================

  const estado = {
    abaAtual: 'configurar',
    config: obterConfig(),
    alunos: obterAlunos(),
    gabarito: obterGabarito(),
    resultados: obterResultados(),
    modoFolha: '1-por-pagina',
    sincronizando: false,
    streamCamera: null,
    leitura: {
      canvasOriginal: null,
      pontos: null,
      indiceArrastando: -1,
      escalaCanvasAjuste: 1,
      layoutAtual: null,
      canvasRetificado: null,
      detalhesOMR: [],
      respostasAtuais: {}
    }
  };

  // ============================================================================
  // 3. UTILITÁRIOS GERAIS
  // ============================================================================

  function gerarId(prefixo) {
    const aleatorio = Math.random().toString(36).slice(2, 7).toUpperCase();
    return `${prefixo}-${Date.now().toString(36).toUpperCase()}-${aleatorio}`;
  }

  function formatarNotaBR(valor) {
    return Number(valor || 0).toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function formatarDataHoraBR(iso) {
    try {
      const d = new Date(iso);
      return d.toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return String(iso || '');
    }
  }

  function escaparHtml(texto) {
    return String(texto || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function mostrarToast(mensagem, tipo) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `toast ${tipo || ''}`;
    el.textContent = mensagem;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3000);
  }

  function calcularDesempenho(respostasAtuais, gabaritoOficial, numQuestoes, notaMaxima) {
    let acertos = 0;
    let respondidas = 0;
    for (let q = 1; q <= numQuestoes; q++) {
      const k = String(q);
      const r = respostasAtuais[k] || '';
      const correta = gabaritoOficial[k] || '';
      if (r && r !== 'DUPLA') respondidas++;
      if (r && r !== 'DUPLA' && correta && r === correta) {
        acertos++;
      }
    }
    const nota = numQuestoes > 0 ? Number(((acertos / numQuestoes) * notaMaxima).toFixed(2)) : 0;
    return { acertos, respondidas, totalQuestoes: numQuestoes, nota };
  }

  // ============================================================================
  // 4. NAVEGAÇÃO ENTRE ABAS
  // ============================================================================

  function trocarAba(nomeAba) {
    if (estado.abaAtual === 'corrigir' && nomeAba !== 'corrigir') {
      fecharCameraAoVivo();
    }

    estado.abaAtual = nomeAba;

    document.querySelectorAll('.aba-tela').forEach((sec) => {
      sec.classList.toggle('ativa', sec.id === `aba-${nomeAba}`);
    });

    document.querySelectorAll('.nav-item').forEach((btn) => {
      const ativo = btn.dataset.irAba === nomeAba;
      btn.classList.toggle('ativo', ativo);
      if (ativo) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    });

    if (nomeAba === 'folha') {
      atualizarFolhaA4();
    } else if (nomeAba === 'corrigir') {
      atualizarSeletorAlunosCorrigir();
      atualizarAvisoGabaritoIncompleto();
    } else if (nomeAba === 'resultados') {
      renderizarResultados();
    }

    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function atualizarCabecalhoApp() {
    const cfg = estado.config;
    const ultimaLetra = cfg.numAlternativas === 5 ? 'E' : 'D';
    const subtitulo = `${cfg.numQuestoes} questões • A–${ultimaLetra} • Nota máx. ${formatarNotaBR(cfg.notaMaxima)}`;
    const elSub = document.getElementById('subtitulo-prova-ativa');
    if (elSub) elSub.textContent = subtitulo;

    const badgeNav = document.getElementById('badge-nav-resultados');
    if (badgeNav) {
      const total = estado.resultados.length;
      badgeNav.textContent = String(total);
      badgeNav.classList.toggle('oculto', total === 0);
    }
  }

  // ============================================================================
  // 5. ABA 1 — CONFIGURAR (FORMULÁRIO, GABARITO OFICIAL E ALUNOS)
  // ============================================================================

  function preencherFormularioConfig() {
    const cfg = estado.config;
    document.getElementById('cfg-escola').value = cfg.escola;
    document.getElementById('cfg-disciplina').value = cfg.disciplina;
    document.getElementById('cfg-turma').value = cfg.turma;
    document.getElementById('cfg-avaliacao').value = cfg.avaliacao;
    document.getElementById('cfg-num-questoes').value = cfg.numQuestoes;
    document.getElementById('cfg-nota-maxima').value = cfg.notaMaxima;
    document.getElementById('cfg-url-apps-script').value = cfg.urlAppsScript;
    document.getElementById('cfg-chave-acesso').value = cfg.chaveAcesso;
    document.getElementById('cfg-auto-atualizar').checked = cfg.autoAtualizarPlanilha;

    document.querySelectorAll('[data-alternativas]').forEach((btn) => {
      const ativo = parseInt(btn.dataset.alternativas, 10) === cfg.numAlternativas;
      btn.classList.toggle('ativo', ativo);
      btn.setAttribute('aria-pressed', String(ativo));
    });

    atualizarBadgePlanilhaConfig();
  }

  function atualizarBadgePlanilhaConfig() {
    const badge = document.getElementById('badge-status-planilha');
    if (!badge) return;
    if (estado.config.urlAppsScript) {
      badge.textContent = 'Configurada';
    } else {
      badge.textContent = 'Opcional';
    }
  }

  function limparGabaritoForaDoLimite() {
    const letrasValidas = OMR.LETRAS.slice(0, estado.config.numAlternativas);
    const novo = {};
    for (let q = 1; q <= estado.config.numQuestoes; q++) {
      const k = String(q);
      if (estado.gabarito[k] && letrasValidas.includes(estado.gabarito[k])) {
        novo[k] = estado.gabarito[k];
      }
    }
    estado.gabarito = novo;
    salvarGabarito(estado.gabarito);
  }

  function salvarAlteracaoConfig() {
    const numQ = Math.max(5, Math.min(30, parseInt(document.getElementById('cfg-num-questoes').value, 10) || 10));
    const notaMax = Math.max(0.5, parseFloat(document.getElementById('cfg-nota-maxima').value) || 10.0);

    estado.config = salvarConfig({
      ...estado.config,
      escola: document.getElementById('cfg-escola').value,
      disciplina: document.getElementById('cfg-disciplina').value,
      turma: document.getElementById('cfg-turma').value,
      avaliacao: document.getElementById('cfg-avaliacao').value,
      numQuestoes: numQ,
      notaMaxima: notaMax,
      urlAppsScript: document.getElementById('cfg-url-apps-script').value,
      chaveAcesso: document.getElementById('cfg-chave-acesso').value,
      autoAtualizarPlanilha: document.getElementById('cfg-auto-atualizar').checked
    });

    limparGabaritoForaDoLimite();
    renderizarGradeGabaritoOficial();
    atualizarCabecalhoApp();
    atualizarBadgePlanilhaConfig();
  }

  function renderizarGradeGabaritoOficial() {
    const container = document.getElementById('grade-gabarito-oficial');
    const letras = OMR.LETRAS.slice(0, estado.config.numAlternativas);
    let preenchidas = 0;
    const html = [];

    for (let q = 1; q <= estado.config.numQuestoes; q++) {
      const k = String(q);
      const selecionada = estado.gabarito[k] || '';
      if (selecionada) preenchidas++;

      const botoes = letras
        .map((letra) => {
          const ativa = selecionada === letra ? 'selecionada' : '';
          return `<button type="button" class="bolinha-btn ${ativa}" data-gab-q="${q}" data-gab-letra="${letra}" aria-pressed="${selecionada === letra}">${letra}</button>`;
        })
        .join('');

      html.push(`
        <div class="linha-gabarito">
          <span class="num-questao-tag">Q${String(q).padStart(2, '0')}</span>
          <div class="grupo-bolinhas-ui">${botoes}</div>
        </div>
      `);
    }

    container.innerHTML = html.join('');
    document.getElementById('resumo-gabarito-oficial').textContent =
      `${preenchidas} de ${estado.config.numQuestoes} questões preenchidas`;
  }

  function renderizarListaAlunos() {
    const ul = document.getElementById('lista-alunos');
    const contagem = document.getElementById('contagem-alunos');
    const total = estado.alunos.length;

    contagem.textContent = total === 1 ? '1 aluno cadastrado' : `${total} alunos cadastrados`;

    if (total === 0) {
      ul.innerHTML = `<li class="estado-vazio">Nenhum aluno cadastrado ainda. Adicione acima ou cole a lista da turma.</li>`;
      return;
    }

    ul.innerHTML = estado.alunos
      .map(
        (aluno) => `
        <li class="item-aluno">
          <div class="item-aluno-info">
            <span class="codigo-aluno">${escaparHtml(aluno.codigo)}</span>
            <span class="nome-aluno">${escaparHtml(aluno.nome)}</span>
          </div>
          <button type="button" class="btn-remover-icone" data-remover-aluno="${escaparHtml(aluno.id)}" aria-label="Remover ${escaparHtml(aluno.nome)}">✕</button>
        </li>
      `
      )
      .join('');
  }

  function gerarProximoCodigoAluno() {
    let maior = estado.alunos.length;
    estado.alunos.forEach((a) => {
      const m = String(a.codigo || '').match(/\d+/);
      if (m) maior = Math.max(maior, parseInt(m[0], 10));
    });
    return `A${String(maior + 1).padStart(3, '0')}`;
  }

  function adicionarAlunoUnico(nomeBruto) {
    const nome = String(nomeBruto || '').trim();
    if (!nome) return false;

    const codigo = gerarProximoCodigoAluno();
    estado.alunos.push({
      id: gerarId('ALU'),
      codigo,
      nome
    });
    salvarAlunos(estado.alunos);
    renderizarListaAlunos();
    return true;
  }

  function importarAlunosEmLote(texto) {
    const linhas = String(texto || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (linhas.length === 0) {
      mostrarToast('Cole pelo menos um nome (um por linha).', 'erro');
      return;
    }

    const existentes = new Set(estado.alunos.map((a) => a.nome.toLowerCase()));
    let adicionados = 0;

    linhas.forEach((nome) => {
      if (!existentes.has(nome.toLowerCase())) {
        existentes.add(nome.toLowerCase());
        estado.alunos.push({
          id: gerarId('ALU'),
          codigo: gerarProximoCodigoAluno(),
          nome
        });
        adicionados++;
      }
    });

    salvarAlunos(estado.alunos);
    renderizarListaAlunos();
    mostrarToast(`${adicionados} aluno(s) adicionado(s) à turma.`, 'sucesso');
  }

  // ============================================================================
  // 6. ABA 2 — GERAR FOLHA DE GABARITO A4
  // ============================================================================

  function atualizarFolhaA4() {
    const canvas = document.getElementById('canvas-folha-a4');
    if (!canvas) return;
    OMR.desenharFolhaA4(canvas, estado.config, estado.modoFolha);

    const badge = document.getElementById('badge-resumo-folha');
    if (badge) {
      const ultima = estado.config.numAlternativas === 5 ? 'E' : 'D';
      badge.textContent = `${estado.config.numQuestoes} questões (A–${ultima})`;
    }
  }

  function baixarFolhaPNG() {
    const canvas = document.getElementById('canvas-folha-a4');
    if (!canvas) return;
    const link = document.createElement('a');
    const nomeBase = (estado.config.avaliacao || 'gabarito')
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '');
    link.download = `folha-${nomeBase || 'gabarito'}-${estado.config.numQuestoes}q.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    mostrarToast('Imagem da folha baixada em PNG.', 'sucesso');
  }

  // ============================================================================
  // 7. ABA 3 — CORRIGIR (CÂMERA, AJUSTE MANUAL DE CANTOS E CONFERÊNCIA VISUAL)
  // ============================================================================

  function atualizarAvisoGabaritoIncompleto() {
    const aviso = document.getElementById('aviso-gabarito-incompleto');
    const texto = document.getElementById('texto-aviso-gabarito');
    let preenchidas = 0;
    for (let q = 1; q <= estado.config.numQuestoes; q++) {
      if (estado.gabarito[String(q)]) preenchidas++;
    }

    if (preenchidas < estado.config.numQuestoes) {
      texto.textContent = `você marcou ${preenchidas} de ${estado.config.numQuestoes} questões. Complete o gabarito oficial para calcular a nota corretamente.`;
      aviso.classList.remove('oculto');
    } else {
      aviso.classList.add('oculto');
    }
  }

  function atualizarSeletorAlunosCorrigir() {
    const select = document.getElementById('select-aluno-corrigir');
    const valorAnterior = select.value;

    // Marca alunos que já têm prova corrigida para esta avaliação
    const avalAtual = (estado.config.avaliacao || '').trim().toLowerCase();
    const jaCorrigidos = new Set(
      estado.resultados
        .filter((r) => !avalAtual || (r.avaliacao || '').trim().toLowerCase() === avalAtual)
        .map((r) => r.alunoId)
        .filter(Boolean)
    );

    const opcoes = ['<option value="">— Selecione um aluno da lista —</option>'];
    estado.alunos.forEach((aluno) => {
      const marca = jaCorrigidos.has(aluno.id) ? ' ✓' : '';
      opcoes.push(
        `<option value="${escaparHtml(aluno.id)}">${escaparHtml(aluno.codigo)} — ${escaparHtml(aluno.nome)}${marca}</option>`
      );
    });
    select.innerHTML = opcoes.join('');

    if (valorAnterior && estado.alunos.some((a) => a.id === valorAnterior)) {
      select.value = valorAnterior;
    }
    atualizarBadgeAlunoSelecionado();
  }

  function obterAlunoSelecionadoAtual() {
    const rapido = document.getElementById('input-aluno-rapido').value.trim();
    const idSelect = document.getElementById('select-aluno-corrigir').value;

    if (rapido) {
      return { alunoId: '', alunoNome: rapido };
    }
    if (idSelect) {
      const encontrado = estado.alunos.find((a) => a.id === idSelect);
      if (encontrado) {
        return { alunoId: encontrado.id, alunoNome: encontrado.nome };
      }
    }
    return { alunoId: '', alunoNome: 'Aluno sem nome' };
  }

  function atualizarBadgeAlunoSelecionado() {
    const badge = document.getElementById('badge-aluno-selecionado');
    const { alunoNome } = obterAlunoSelecionadoAtual();
    badge.textContent = alunoNome === 'Aluno sem nome' ? 'Sem aluno' : alunoNome;

    // Se já estiver na conferência, atualiza o nome exibido em tempo real
    const confNome = document.getElementById('conf-aluno-nome');
    if (confNome) confNome.textContent = alunoNome;
  }

  function mostrarEtapaCorrigir(etapa) {
    document.getElementById('etapa-captura').classList.toggle('oculto', etapa !== 'captura');
    document.getElementById('etapa-ajuste-cantos').classList.toggle('oculto', etapa !== 'ajuste');
    document.getElementById('etapa-conferencia').classList.toggle('oculto', etapa !== 'conferencia');
  }

  function exibirErroCamera(mensagem) {
    const box = document.getElementById('erro-camera');
    box.innerHTML = `<strong>Não foi possível abrir a câmera ao vivo:</strong> ${escaparHtml(mensagem)}<br><small>Use o botão verde <strong>"Tirar / Escolher Foto do Celular"</strong> abaixo — ele funciona mesmo sem acesso direto à câmera ao vivo.</small>`;
    box.classList.remove('oculto');
  }

  function limparErroCamera() {
    const box = document.getElementById('erro-camera');
    box.classList.add('oculto');
    box.textContent = '';
  }

  async function abrirCameraAoVivo() {
    limparErroCamera();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const motivo =
        window.location.protocol === 'file:' || (!window.isSecureContext && window.location.hostname !== 'localhost')
          ? 'o navegador exige endereço seguro (HTTPS ou localhost) para abrir a câmera ao vivo.'
          : 'este navegador não suporta acesso direto à câmera ao vivo.';
      exibirErroCamera(motivo);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 }
        },
        audio: false
      });

      estado.streamCamera = stream;
      const video = document.getElementById('video-camera');
      video.srcObject = stream;
      await video.play();

      document.getElementById('botoes-captura').classList.add('oculto');
      document.getElementById('box-camera-ao-vivo').classList.remove('oculto');
    } catch (erro) {
      let msg = 'verifique as permissões de câmera do aparelho.';
      if (erro.name === 'NotAllowedError' || erro.name === 'PermissionDeniedError') {
        msg = 'a permissão da câmera foi negada pelo usuário ou bloqueada no navegador.';
      } else if (erro.name === 'NotFoundError' || erro.name === 'DevicesNotFoundError') {
        msg = 'nenhuma câmera foi encontrada neste dispositivo.';
      } else if (erro.name === 'NotReadableError') {
        msg = 'a câmera está sendo usada por outro aplicativo no momento.';
      }
      exibirErroCamera(msg);
    }
  }

  function fecharCameraAoVivo() {
    if (estado.streamCamera) {
      estado.streamCamera.getTracks().forEach((track) => track.stop());
      estado.streamCamera = null;
    }
    const video = document.getElementById('video-camera');
    if (video) {
      video.pause();
      video.srcObject = null;
    }
    document.getElementById('box-camera-ao-vivo').classList.add('oculto');
    document.getElementById('botoes-captura').classList.remove('oculto');
  }

  function capturarFrameCamera() {
    const video = document.getElementById('video-camera');
    if (!video || !video.videoWidth || !video.videoHeight) {
      mostrarToast('Aguarde a câmera carregar a imagem.', 'erro');
      return;
    }

    const canvasFoto = document.createElement('canvas');
    canvasFoto.width = video.videoWidth;
    canvasFoto.height = video.videoHeight;
    canvasFoto.getContext('2d').drawImage(video, 0, 0, canvasFoto.width, canvasFoto.height);

    fecharCameraAoVivo();
    iniciarAjusteDeCantos(canvasFoto);
  }

  function carregarArquivoFoto(arquivo) {
    if (!arquivo) return;
    limparErroCamera();

    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => {
      // Limita a 2000px no maior lado para manter leitura rápida e nítida no Android
      const maxLado = 2000;
      const escala = Math.min(1, maxLado / Math.max(img.naturalWidth, img.naturalHeight));
      const canvasFoto = document.createElement('canvas');
      canvasFoto.width = Math.round(img.naturalWidth * escala);
      canvasFoto.height = Math.round(img.naturalHeight * escala);
      canvasFoto.getContext('2d').drawImage(img, 0, 0, canvasFoto.width, canvasFoto.height);
      URL.revokeObjectURL(url);
      iniciarAjusteDeCantos(canvasFoto);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      mostrarToast('Não foi possível abrir esta imagem. Tente outra foto.', 'erro');
    };
    img.src = url;
  }

  /**
   * Executa a detecção automática dos 4 quadrados pretos e abre a tela de
   * ajuste manual com as 4 alças arrastáveis sobre a imagem capturada.
   */
  function iniciarAjusteDeCantos(canvasFoto) {
    estado.leitura.canvasOriginal = canvasFoto;
    const deteccao = OMR.detectarCantos(canvasFoto);
    estado.leitura.pontos = deteccao.pontos.map((p) => ({ x: p.x, y: p.y }));
    estado.leitura.indiceArrastando = -1;

    const statusEl = document.getElementById('status-deteccao-cantos');
    statusEl.className =
      deteccao.confianca === 'alta'
        ? 'aviso-sucesso'
        : deteccao.confianca === 'parcial'
          ? 'aviso-alerta'
          : 'aviso-info';
    statusEl.textContent = deteccao.mensagem;

    mostrarEtapaCorrigir('ajuste');
    desenharCanvasAjusteCantos();
  }

  function desenharCanvasAjusteCantos() {
    const canvas = document.getElementById('canvas-ajuste-cantos');
    const orig = estado.leitura.canvasOriginal;
    const pts = estado.leitura.pontos;
    if (!canvas || !orig || !pts) return;

    // Resolução de desenho nítida proporcional à imagem capturada
    const maxW = 900;
    const escala = Math.min(1, maxW / orig.width);
    estado.leitura.escalaCanvasAjuste = escala;

    canvas.width = Math.round(orig.width * escala);
    canvas.height = Math.round(orig.height * escala);
    const ctx = canvas.getContext('2d');

    ctx.drawImage(orig, 0, 0, canvas.width, canvas.height);

    const pTela = pts.map((p) => ({ x: p.x * escala, y: p.y * escala }));

    // Polígono ligando os 4 cantos selecionados
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pTela[0].x, pTela[0].y);
    ctx.lineTo(pTela[1].x, pTela[1].y);
    ctx.lineTo(pTela[2].x, pTela[2].y);
    ctx.lineTo(pTela[3].x, pTela[3].y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(29, 78, 216, 0.14)';
    ctx.fill();
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = Math.max(2.5, canvas.width * 0.004);
    ctx.stroke();

    // Desenha as 4 alças arrastáveis com mira central (fácil de posicionar no centro do quadrado preto)
    const raioAlca = Math.max(18, Math.round(canvas.width * 0.028));
    const coresAlca = ['#2563eb', '#0f766e', '#16a34a', '#d97706'];

    for (let i = 0; i < 4; i++) {
      const p = pTela[i];
      const ativo = estado.leitura.indiceArrastando === i;

      // Halo externo semitransparente
      ctx.beginPath();
      ctx.arc(p.x, p.y, ativo ? raioAlca * 1.25 : raioAlca, 0, Math.PI * 2);
      ctx.fillStyle = ativo ? 'rgba(239, 68, 68, 0.28)' : 'rgba(255, 255, 255, 0.32)';
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = ativo ? '#ef4444' : coresAlca[i];
      ctx.stroke();

      // Mira em cruz fina no centro exato
      ctx.beginPath();
      ctx.moveTo(p.x - raioAlca * 0.65, p.y);
      ctx.lineTo(p.x + raioAlca * 0.65, p.y);
      ctx.moveTo(p.x, p.y - raioAlca * 0.65);
      ctx.lineTo(p.x, p.y + raioAlca * 0.65);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ef4444';
      ctx.fill();

      // Etiqueta numérica (1, 2, 3, 4) ligeiramente deslocada para não cobrir o centro
      const dxLabel = i === 0 || i === 3 ? -raioAlca * 0.95 : raioAlca * 0.95;
      const dyLabel = i === 0 || i === 1 ? -raioAlca * 0.95 : raioAlca * 0.95;
      const lx = Math.max(16, Math.min(canvas.width - 16, p.x + dxLabel));
      const ly = Math.max(16, Math.min(canvas.height - 16, p.y + dyLabel));

      ctx.beginPath();
      ctx.arc(lx, ly, 13, 0, Math.PI * 2);
      ctx.fillStyle = coresAlca[i];
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 14px system-ui, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), lx, ly + 0.5);
    }

    // Lupa de precisão automática enquanto o professor arrasta um canto no celular
    if (estado.leitura.indiceArrastando >= 0) {
      const idx = estado.leitura.indiceArrastando;
      const pOrig = pts[idx];
      const raioLupa = Math.max(58, Math.round(canvas.width * 0.11));
      const lupaNoLadoDireito = pTela[idx].x < canvas.width * 0.5;
      const cxLupa = lupaNoLadoDireito ? canvas.width - raioLupa - 18 : raioLupa + 18;
      const cyLupa = raioLupa + 18;
      const zoom = 2.4;
      const srcRaio = (raioLupa / zoom) / escala;

      ctx.save();
      ctx.beginPath();
      ctx.arc(cxLupa, cyLupa, raioLupa, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cxLupa - raioLupa, cyLupa - raioLupa, raioLupa * 2, raioLupa * 2);
      ctx.drawImage(
        orig,
        pOrig.x - srcRaio,
        pOrig.y - srcRaio,
        srcRaio * 2,
        srcRaio * 2,
        cxLupa - raioLupa,
        cyLupa - raioLupa,
        raioLupa * 2,
        raioLupa * 2
      );

      // Mira da lupa
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cxLupa - 18, cyLupa);
      ctx.lineTo(cxLupa + 18, cyLupa);
      ctx.moveTo(cxLupa, cyLupa - 18);
      ctx.lineTo(cxLupa, cyLupa + 18);
      ctx.stroke();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(cxLupa, cyLupa, raioLupa, 0, Math.PI * 2);
      ctx.strokeStyle = '#1d4ed8';
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    ctx.restore();
  }

  function configurarEventosCanvasAjuste() {
    const canvas = document.getElementById('canvas-ajuste-cantos');

    function obterPontoImagem(evento) {
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const cx = (evento.clientX - rect.left) * scaleX;
      const cy = (evento.clientY - rect.top) * scaleY;
      const inv = 1 / estado.leitura.escalaCanvasAjuste;
      return {
        canvasX: cx,
        canvasY: cy,
        imgX: Math.max(0, Math.min(estado.leitura.canvasOriginal.width, cx * inv)),
        imgY: Math.max(0, Math.min(estado.leitura.canvasOriginal.height, cy * inv))
      };
    }

    canvas.addEventListener('pointerdown', (e) => {
      if (!estado.leitura.pontos || !estado.leitura.canvasOriginal) return;
      const pos = obterPontoImagem(e);
      const escala = estado.leitura.escalaCanvasAjuste;
      const raioToque = Math.max(42, canvas.width * 0.08);

      let maisProximo = -1;
      let menorDist = raioToque;

      estado.leitura.pontos.forEach((p, idx) => {
        const dist = Math.hypot(p.x * escala - pos.canvasX, p.y * escala - pos.canvasY);
        if (dist < menorDist) {
          menorDist = dist;
          maisProximo = idx;
        }
      });

      if (maisProximo >= 0) {
        estado.leitura.indiceArrastando = maisProximo;
        canvas.setPointerCapture(e.pointerId);
        desenharCanvasAjusteCantos();
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      const idx = estado.leitura.indiceArrastando;
      if (idx < 0 || !estado.leitura.pontos) return;
      const pos = obterPontoImagem(e);
      estado.leitura.pontos[idx] = {
        x: Math.round(pos.imgX),
        y: Math.round(pos.imgY)
      };
      desenharCanvasAjusteCantos();
    });

    function finalizarArraste(e) {
      if (estado.leitura.indiceArrastando >= 0) {
        estado.leitura.indiceArrastando = -1;
        try {
          canvas.releasePointerCapture(e.pointerId);
        } catch {
          // Ignora se o ponteiro já foi liberado
        }
        desenharCanvasAjusteCantos();
      }
    }

    canvas.addEventListener('pointerup', finalizarArraste);
    canvas.addEventListener('pointercancel', finalizarArraste);
  }

  /**
   * Aplica a homografia projetiva, lê todas as bolinhas e abre a tela de conferência.
   */
  function executarLeituraOMR() {
    if (!estado.leitura.canvasOriginal || !estado.leitura.pontos) return;

    const layout = OMR.obterLayoutOMR(estado.config.numQuestoes, estado.config.numAlternativas);
    const canvasRetificado = OMR.retificarImagem(
      estado.leitura.canvasOriginal,
      estado.leitura.pontos,
      layout
    );
    const resultadoOMR = OMR.lerBolhas(canvasRetificado, layout);

    const respostas = {};
    resultadoOMR.questoes.forEach((q) => {
      respostas[String(q.numero)] = q.resposta;
    });

    estado.leitura.layoutAtual = layout;
    estado.leitura.canvasRetificado = canvasRetificado;
    estado.leitura.detalhesOMR = resultadoOMR.questoes;
    estado.leitura.respostasAtuais = respostas;

    mostrarEtapaCorrigir('conferencia');
    atualizarTelaConferencia();
  }

  function atualizarTelaConferencia() {
    const { layoutAtual, canvasRetificado, respostasAtuais, detalhesOMR } = estado.leitura;
    if (!layoutAtual || !canvasRetificado) return;

    // 1. Atualiza o desenho visual (círculos verdes, vermelhos e amarelos)
    const canvasConf = document.getElementById('canvas-conferencia');
    OMR.desenharConferencia(
      canvasConf,
      canvasRetificado,
      layoutAtual,
      respostasAtuais,
      estado.gabarito,
      detalhesOMR
    );

    // 2. Recalcula acertos e nota na hora
    const { acertos, totalQuestoes, nota } = calcularDesempenho(
      respostasAtuais,
      estado.gabarito,
      estado.config.numQuestoes,
      estado.config.notaMaxima
    );
    const { alunoNome } = obterAlunoSelecionadoAtual();

    document.getElementById('conf-nota-valor').textContent = formatarNotaBR(nota);
    document.getElementById('conf-aluno-nome').textContent = alunoNome;
    document.getElementById('conf-acertos-resumo').textContent =
      `${acertos} de ${totalQuestoes} acertos (máx. ${formatarNotaBR(estado.config.notaMaxima)})`;

    // 3. Renderiza lista interativa de questões para revisão/correção manual
    const container = document.getElementById('lista-conferencia-questoes');
    const letras = OMR.LETRAS.slice(0, estado.config.numAlternativas);
    const html = [];

    for (let q = 1; q <= estado.config.numQuestoes; q++) {
      const k = String(q);
      const resp = respostasAtuais[k] || '';
      const oficial = estado.gabarito[k] || '';

      let classeLinha = 'status-alerta';
      let classeTag = 'alerta';
      let textoTag = 'Em branco';

      if (resp === 'DUPLA') {
        classeLinha = 'status-alerta';
        classeTag = 'alerta';
        textoTag = 'Dupla marcação';
      } else if (!resp) {
        classeLinha = 'status-alerta';
        classeTag = 'alerta';
        textoTag = 'Em branco';
      } else if (oficial && resp === oficial) {
        classeLinha = 'status-acerto';
        classeTag = 'acerto';
        textoTag = 'Acerto';
      } else if (oficial && resp !== oficial) {
        classeLinha = 'status-erro';
        classeTag = 'erro';
        textoTag = 'Erro';
      } else {
        classeLinha = '';
        classeTag = 'alerta';
        textoTag = 'Sem gabarito';
      }

      const botoesAlts = letras
        .map(
          (letra) =>
            `<button type="button" class="btn-alt-conf ${resp === letra ? 'ativa' : ''}" data-conf-q="${q}" data-conf-val="${letra}">${letra}</button>`
        )
        .join('');

      const btnBranco = `<button type="button" class="btn-alt-conf branco ${!resp || resp === 'DUPLA' ? 'ativa' : ''}" data-conf-q="${q}" data-conf-val="">—</button>`;

      html.push(`
        <div class="item-conf-questao ${classeLinha}">
          <div class="conf-q-info">
            <span class="num-questao-tag">Q${String(q).padStart(2, '0')}</span>
            <span class="tag-gab-oficial">Gab: ${oficial || '—'}</span>
            <span class="tag-status-q ${classeTag}">${textoTag}</span>
          </div>
          <div class="conf-q-botoes">
            ${botoesAlts}
            ${btnBranco}
          </div>
        </div>
      `);
    }

    container.innerHTML = html.join('');
  }

  function confirmarESalvarNota() {
    const { alunoId, alunoNome } = obterAlunoSelecionadoAtual();
    const { acertos, totalQuestoes, nota } = calcularDesempenho(
      estado.leitura.respostasAtuais,
      estado.gabarito,
      estado.config.numQuestoes,
      estado.config.notaMaxima
    );

    salvarResultado({
      alunoId,
      alunoNome,
      turma: estado.config.turma || 'Sem turma',
      avaliacao: estado.config.avaliacao || 'Avaliação',
      respostasLidas: estado.leitura.respostasAtuais,
      acertos,
      totalQuestoes,
      nota
    });

    estado.resultados = obterResultados();
    atualizarCabecalhoApp();
    atualizarSeletorAlunosCorrigir();

    // Limpa o nome rápido e volta para a captura do próximo aluno
    document.getElementById('input-aluno-rapido').value = '';
    document.getElementById('select-aluno-corrigir').value = '';
    atualizarBadgeAlunoSelecionado();
    reiniciarFluxoLeitura();

    mostrarToast(`Nota ${formatarNotaBR(nota)} salva para ${alunoNome}!`, 'sucesso');
  }

  function reiniciarFluxoLeitura() {
    fecharCameraAoVivo();
    limparErroCamera();
    estado.leitura.canvasOriginal = null;
    estado.leitura.pontos = null;
    estado.leitura.canvasRetificado = null;
    estado.leitura.detalhesOMR = [];
    estado.leitura.respostasAtuais = {};
    mostrarEtapaCorrigir('captura');
  }

  // ============================================================================
  // 8. ABA 4 — RESULTADOS E EXPORTAÇÃO CSV (UTF-8 COM BOM + PONTO E VÍRGULA)
  // ============================================================================

  function renderizarResultados() {
    estado.resultados = obterResultados();
    const lista = estado.resultados;
    const total = lista.length;
    const pendentes = lista.filter((r) => !r.sincronizado).length;

    document.getElementById('res-total').textContent = String(total);

    // Atualiza indicador e botão de provas pendentes de envio
    const badgePend = document.getElementById('badge-pendentes-cabecalho');
    if (badgePend) {
      badgePend.textContent = pendentes === 1 ? '1 pendente' : `${pendentes} pendentes`;
    }

    const bannerPend = document.getElementById('banner-pendentes-envio');
    const textoPend = document.getElementById('texto-pendentes-envio');
    const btnEnviar = document.getElementById('btn-enviar-pendentes');

    if (total === 0) {
      if (bannerPend) bannerPend.classList.add('oculto');
      if (btnEnviar) {
        btnEnviar.textContent = 'Enviar pendentes para a Planilha';
        btnEnviar.disabled = true;
      }
    } else if (pendentes > 0) {
      if (bannerPend) {
        bannerPend.classList.remove('oculto', 'tudo-enviado');
      }
      if (textoPend) {
        textoPend.textContent =
          pendentes === 1
            ? '1 prova pendente de envio para o Google Planilhas.'
            : `${pendentes} provas pendentes de envio para o Google Planilhas.`;
      }
      if (btnEnviar) {
        btnEnviar.textContent = `Enviar pendentes para a Planilha (${pendentes})`;
        btnEnviar.disabled = estado.sincronizando;
      }
    } else {
      if (bannerPend) {
        bannerPend.classList.remove('oculto');
        bannerPend.classList.add('tudo-enviado');
      }
      if (textoPend) {
        textoPend.textContent = 'Todas as provas salvas já foram enviadas para o Google Planilhas.';
      }
      if (btnEnviar) {
        btnEnviar.textContent = 'Nenhuma prova pendente';
        btnEnviar.disabled = true;
      }
    }

    if (total === 0) {
      document.getElementById('res-media').textContent = '—';
      document.getElementById('res-maior').textContent = '—';
      document.getElementById('res-menor').textContent = '—';
      document.getElementById('lista-resultados').innerHTML =
        `<div class="estado-vazio">Nenhuma prova corrigida ainda. Vá até a aba <strong>Corrigir</strong> para ler o primeiro gabarito.</div>`;
      return;
    }

    const notas = lista.map((r) => Number(r.nota) || 0);
    const media = notas.reduce((acc, n) => acc + n, 0) / total;
    const maior = Math.max(...notas);
    const menor = Math.min(...notas);

    document.getElementById('res-media').textContent = formatarNotaBR(media);
    document.getElementById('res-maior').textContent = formatarNotaBR(maior);
    document.getElementById('res-menor').textContent = formatarNotaBR(menor);

    const html = lista.map((r) => {
      const selo = r.sincronizado
        ? `<span class="selo-sincronizado">Enviado</span>`
        : `<span class="selo-pendente">Pendente de envio</span>`;

      const meta = [r.turma, r.avaliacao, formatarDataHoraBR(r.dataHora)]
        .filter(Boolean)
        .join(' • ');

      return `
        <div class="item-resultado">
          <div class="item-res-principal">
            <p class="item-res-nome">${escaparHtml(r.alunoNome)}</p>
            <p class="item-res-meta">${escaparHtml(meta)}</p>
            ${selo}
          </div>
          <div class="item-res-lateral">
            <div class="badge-nota-lista">
              <strong>${formatarNotaBR(r.nota)}</strong>
              <span>${r.acertos}/${r.totalQuestoes} acertos</span>
            </div>
            <button type="button" class="btn-remover-icone" data-excluir-resultado="${escaparHtml(r.id)}" aria-label="Excluir resultado de ${escaparHtml(r.alunoNome)}">✕</button>
          </div>
        </div>
      `;
    });

    document.getElementById('lista-resultados').innerHTML = html.join('');
  }

  // ============================================================================
  // 8B. SINCRONIZAÇÃO COM GOOGLE PLANILHAS (ETAPA 2 — APPS SCRIPT SEM ERRO CORS)
  // ============================================================================

  const MSG_BLOQUEIO_GOOGLE =
    "O Google bloqueou o acesso. Verifique se a implantação do Apps Script está com 'Quem tem acesso: Qualquer pessoa' e se a URL termina em /exec.";

  function definirStatusConfig(mensagem, tipo) {
    const el = document.getElementById('status-sincronizacao-config');
    if (!el) return;
    el.className = `status-sincronizacao ${tipo || ''}`.trim();
    el.textContent = mensagem;
  }

  function definirStatusResultados(mensagem, tipo) {
    const el = document.getElementById('status-envio-resultados');
    if (!el) return;
    if (!mensagem) {
      el.classList.add('oculto');
      el.textContent = '';
      return;
    }
    el.className = `status-sincronizacao ${tipo || ''}`.trim();
    el.textContent = mensagem;
  }

  function exibirUltimaSincronizacaoSalva() {
    if (estado.config.ultimaSincronizacao) {
      definirStatusConfig(
        `Última sincronização com a planilha: ${formatarDataHoraBR(estado.config.ultimaSincronizacao)}.`,
        'sucesso'
      );
    } else if (estado.config.urlAppsScript) {
      definirStatusConfig(
        'URL salva. Toque em "Atualizar dados da Planilha" para buscar a prova e os alunos.',
        ''
      );
    } else {
      definirStatusConfig(
        'Nenhuma sincronização realizada ainda. O app funciona normalmente offline.',
        ''
      );
    }
  }

  function validarUrlAppsScript(urlBruta) {
    const url = String(urlBruta || '').trim();
    if (!url) {
      return {
        ok: false,
        erro: 'Informe a URL do Google Apps Script na aba Configurar antes de sincronizar.'
      };
    }
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return { ok: false, erro: 'A URL deve começar com https://.' };
      }
      if (!parsed.pathname.endsWith('/exec')) {
        return {
          ok: false,
          erro: 'A URL do Apps Script deve terminar com /exec (copie o endereço da implantação do App da Web).'
        };
      }
      return { ok: true, url };
    } catch {
      return { ok: false, erro: 'A URL informada não é um endereço válido.' };
    }
  }

  function definirBotoesSincronizacaoOcupados(ocupado) {
    estado.sincronizando = ocupado;
    const btnPuxar = document.getElementById('btn-puxar-planilha');
    const btnEnviarCfg = document.getElementById('btn-enviar-config-planilha');
    const btnEnviarPend = document.getElementById('btn-enviar-pendentes');

    if (btnPuxar) btnPuxar.disabled = ocupado;
    if (btnEnviarCfg) btnEnviarCfg.disabled = ocupado;
    if (btnEnviarPend) {
      const pendentes = estado.resultados.filter((r) => !r.sincronizado).length;
      btnEnviarPend.disabled = ocupado || pendentes === 0;
    }
  }

  /**
   * Lê a resposta como texto antes de JSON.parse() para identificar páginas HTML
   * de bloqueio/login do Google com mensagem amigável ao professor.
   */
  async function analisarRespostaAppsScript(response) {
    const texto = await response.text();
    const limpo = texto.trim();

    if (limpo.startsWith('<')) {
      throw new Error(MSG_BLOQUEIO_GOOGLE);
    }

    let dados;
    try {
      dados = JSON.parse(limpo);
    } catch {
      throw new Error(
        'A resposta da planilha não pôde ser interpretada. Confirme se a URL termina em /exec e tente novamente.'
      );
    }

    if (!dados || dados.ok !== true) {
      throw new Error((dados && dados.erro) || 'A planilha retornou um erro ao processar a solicitação.');
    }

    return dados;
  }

  /**
   * Requisição GET (Planilha -> App) com redirect: follow, token opcional e anti-cache.
   */
  async function requisicaoGetPlanilha(urlBase, chaveAcesso) {
    const urlObj = new URL(urlBase);
    urlObj.searchParams.set('t', String(Date.now()));
    if (chaveAcesso) {
      urlObj.searchParams.set('token', chaveAcesso);
    }

    const response = await fetch(urlObj.toString(), {
      method: 'GET',
      redirect: 'follow'
    });
    return analisarRespostaAppsScript(response);
  }

  /**
   * Requisição POST (App -> Planilha) usando text/plain;charset=utf-8 para evitar
   * erro de preflight CORS (OPTIONS) no Google Apps Script.
   */
  async function requisicaoPostPlanilha(urlBase, payload) {
    const response = await fetch(urlBase, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow',
      body: JSON.stringify(payload)
    });
    return analisarRespostaAppsScript(response);
  }

  function traduzirErroRede(erro) {
    if (!navigator.onLine) {
      return 'Você está sem internet no momento. Seus dados continuam salvos com segurança neste aparelho.';
    }
    if (erro && erro.name === 'TypeError' && /fetch|network|failed/i.test(String(erro.message || ''))) {
      return 'Não foi possível conectar ao Google Planilhas. Verifique sua internet, a URL (/exec) e se o acesso está como "Qualquer pessoa".';
    }
    return (erro && erro.message) || 'Ocorreu uma falha na comunicação com a planilha.';
  }

  /**
   * Planilha -> App: busca escola, disciplina, turma, prova, alunos e gabarito oficial
   * e atualiza o aparelho SEM apagar resultados pendentes salvos localmente.
   */
  async function atualizarDadosDaPlanilha(opcoes) {
    const silencioso = Boolean(opcoes && opcoes.silencioso);
    if (estado.sincronizando) return;

    const validacao = validarUrlAppsScript(estado.config.urlAppsScript);
    if (!validacao.ok) {
      if (!silencioso) {
        definirStatusConfig(validacao.erro, 'erro');
        mostrarToast(validacao.erro, 'erro');
      }
      return;
    }

    if (!navigator.onLine) {
      const msgOffline = 'Sem internet no momento. Usando os dados salvos offline neste aparelho.';
      definirStatusConfig(msgOffline, '');
      if (!silencioso) mostrarToast(msgOffline);
      return;
    }

    definirBotoesSincronizacaoOcupados(true);
    definirStatusConfig('Buscando dados atualizados da Planilha Google...', 'carregando');

    try {
      const dados = await requisicaoGetPlanilha(validacao.url, estado.config.chaveAcesso);
      const cfgRemota = dados.config || {};
      const agoraISO = dados.atualizadoEm || new Date().toISOString();

      // Atualiza configuração preservando URL, chave de acesso e preferência local de auto-atualização
      estado.config = salvarConfig({
        ...estado.config,
        escola: cfgRemota.escola !== undefined ? cfgRemota.escola : estado.config.escola,
        disciplina: cfgRemota.disciplina !== undefined ? cfgRemota.disciplina : estado.config.disciplina,
        turma: cfgRemota.turma !== undefined ? cfgRemota.turma : estado.config.turma,
        avaliacao: cfgRemota.avaliacao !== undefined ? cfgRemota.avaliacao : estado.config.avaliacao,
        numQuestoes: cfgRemota.numQuestoes !== undefined ? cfgRemota.numQuestoes : estado.config.numQuestoes,
        numAlternativas:
          cfgRemota.numAlternativas !== undefined ? cfgRemota.numAlternativas : estado.config.numAlternativas,
        notaMaxima: cfgRemota.notaMaxima !== undefined ? cfgRemota.notaMaxima : estado.config.notaMaxima,
        ultimaSincronizacao: agoraISO
      });

      // Atualiza alunos recebidos da planilha (sem mexer nos resultados salvos)
      if (Array.isArray(dados.alunos)) {
        const alunosNormalizados = dados.alunos
          .filter((a) => a && String(a.nome || '').trim())
          .map((a, idx) => {
            const codigo = String(a.codigo || a.id || `A${String(idx + 1).padStart(3, '0')}`).trim();
            return {
              id: String(a.id || codigo).trim(),
              codigo,
              nome: String(a.nome).trim(),
              turma: String(a.turma || estado.config.turma || '').trim()
            };
          });
        estado.alunos = alunosNormalizados;
        salvarAlunos(estado.alunos);
      }

      // Atualiza gabarito oficial recebido da planilha
      if (dados.gabarito && typeof dados.gabarito === 'object') {
        const letrasValidas = OMR.LETRAS.slice(0, estado.config.numAlternativas);
        const novoGab = {};
        for (let q = 1; q <= estado.config.numQuestoes; q++) {
          const k = String(q);
          const letra = String(dados.gabarito[k] || '').trim().toUpperCase();
          if (letrasValidas.includes(letra)) {
            novoGab[k] = letra;
          }
        }
        estado.gabarito = novoGab;
        salvarGabarito(estado.gabarito);
      }

      // Atualiza todas as telas imediatamente mantendo resultados pendentes intactos
      preencherFormularioConfig();
      renderizarGradeGabaritoOficial();
      renderizarListaAlunos();
      atualizarCabecalhoApp();
      atualizarSeletorAlunosCorrigir();
      atualizarAvisoGabaritoIncompleto();
      if (estado.abaAtual === 'folha') atualizarFolhaA4();

      const msgOk = `Dados atualizados da planilha em ${formatarDataHoraBR(agoraISO)} (${estado.alunos.length} aluno(s)).`;
      definirStatusConfig(msgOk, 'sucesso');
      if (!silencioso) {
        mostrarToast('Dados atualizados da Planilha Google!', 'sucesso');
      }
    } catch (erro) {
      const msgErro = traduzirErroRede(erro);
      definirStatusConfig(msgErro, 'erro');
      if (!silencioso) {
        mostrarToast(msgErro, 'erro');
      }
    } finally {
      definirBotoesSincronizacaoOcupados(false);
    }
  }

  /**
   * App -> Planilha (secundário): envia Config, Alunos e Gabarito atuais do app
   * para a planilha após confirmação explícita do professor.
   */
  async function enviarConfigParaPlanilha() {
    if (estado.sincronizando) return;

    const validacao = validarUrlAppsScript(estado.config.urlAppsScript);
    if (!validacao.ok) {
      definirStatusConfig(validacao.erro, 'erro');
      mostrarToast(validacao.erro, 'erro');
      return;
    }

    if (!navigator.onLine) {
      const msgOffline = 'Sem conexão com a internet. Conecte-se para enviar a configuração para a planilha.';
      definirStatusConfig(msgOffline, 'erro');
      mostrarToast(msgOffline, 'erro');
      return;
    }

    const confirmou = confirm(
      'Deseja sobrescrever as abas Config, Alunos e Gabarito da Planilha Google com os dados atuais deste aparelho?'
    );
    if (!confirmou) return;

    definirBotoesSincronizacaoOcupados(true);
    definirStatusConfig('Enviando configuração, alunos e gabarito para a Planilha...', 'carregando');

    try {
      const dados = await requisicaoPostPlanilha(validacao.url, {
        acao: 'salvarConfig',
        token: estado.config.chaveAcesso,
        config: {
          escola: estado.config.escola,
          disciplina: estado.config.disciplina,
          turma: estado.config.turma,
          avaliacao: estado.config.avaliacao,
          numQuestoes: estado.config.numQuestoes,
          numAlternativas: estado.config.numAlternativas,
          notaMaxima: estado.config.notaMaxima
        },
        alunos: estado.alunos,
        gabarito: estado.gabarito
      });

      const agoraISO = dados.atualizadoEm || new Date().toISOString();
      estado.config = salvarConfig({
        ...estado.config,
        ultimaSincronizacao: agoraISO
      });

      definirStatusConfig(
        `Configuração, alunos e gabarito enviados para a planilha em ${formatarDataHoraBR(agoraISO)}.`,
        'sucesso'
      );
      mostrarToast('Configuração enviada para a Planilha Google!', 'sucesso');
    } catch (erro) {
      const msgErro = traduzirErroRede(erro);
      definirStatusConfig(msgErro, 'erro');
      mostrarToast(msgErro, 'erro');
    } finally {
      definirBotoesSincronizacaoOcupados(false);
    }
  }

  /**
   * App -> Planilha (Resultados): envia apenas as provas ainda pendentes
   * (sincronizado === false) e marca como "Enviado" apenas os IDs confirmados.
   */
  async function enviarPendentesParaPlanilha() {
    if (estado.sincronizando) return;

    const pendentes = obterResultados().filter((r) => !r.sincronizado);
    if (pendentes.length === 0) {
      mostrarToast('Todas as provas já foram enviadas para a planilha.');
      return;
    }

    const validacao = validarUrlAppsScript(estado.config.urlAppsScript);
    if (!validacao.ok) {
      definirStatusResultados(validacao.erro, 'erro');
      mostrarToast(validacao.erro, 'erro');
      return;
    }

    if (!navigator.onLine) {
      const msgOffline =
        'Você está sem internet no momento. As provas continuam salvas neste aparelho e poderão ser enviadas assim que a conexão voltar.';
      definirStatusResultados(msgOffline, 'erro');
      mostrarToast('Sem internet. Suas provas continuam salvas offline.', 'erro');
      return;
    }

    definirBotoesSincronizacaoOcupados(true);
    definirStatusResultados(
      `Enviando ${pendentes.length} prova(s) pendente(s) para o Google Planilhas...`,
      'carregando'
    );

    try {
      const payloadResultados = pendentes.map((r) => prepararPayloadEtapa2(r, estado.config));
      const dados = await requisicaoPostPlanilha(validacao.url, {
        acao: 'salvarResultados',
        token: estado.config.chaveAcesso,
        resultados: payloadResultados
      });

      const salvosIds = Array.isArray(dados.salvosIds) ? dados.salvosIds : [];
      const ignoradosDuplicados = Array.isArray(dados.ignoradosDuplicados)
        ? dados.ignoradosDuplicados
        : [];
      const confirmados = salvosIds.concat(ignoradosDuplicados);

      marcarResultadosSincronizados(confirmados);
      estado.resultados = obterResultados();

      const agoraISO = new Date().toISOString();
      estado.config = salvarConfig({
        ...estado.config,
        ultimaSincronizacao: agoraISO
      });

      exibirUltimaSincronizacaoSalva();
      atualizarCabecalhoApp();
      renderizarResultados();

      let msgSucesso = `${salvosIds.length} prova(s) gravada(s) na Planilha Google.`;
      if (ignoradosDuplicados.length > 0) {
        msgSucesso += ` ${ignoradosDuplicados.length} já existia(m) na planilha e foram marcada(s) como enviadas.`;
      }
      definirStatusResultados(msgSucesso, 'sucesso');
      mostrarToast('Envio para a Planilha concluído!', 'sucesso');
    } catch (erro) {
      const msgErro = traduzirErroRede(erro);
      definirStatusResultados(
        `${msgErro} Nenhum resultado local foi perdido.`,
        'erro'
      );
      mostrarToast('Não foi possível enviar agora. Dados mantidos no aparelho.', 'erro');
    } finally {
      definirBotoesSincronizacaoOcupados(false);
      renderizarResultados();
    }
  }

  function escaparCelulaCSV(valor) {
    const str = String(valor === undefined || valor === null ? '' : valor);
    if (str.includes(';') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function exportarResultadosCSV() {
    const lista = obterResultados();
    if (lista.length === 0) {
      mostrarToast('Não há resultados salvos para exportar.', 'erro');
      return;
    }

    const cabecalho = [
      'ID',
      'Aluno ID',
      'Aluno',
      'Turma',
      'Avaliação',
      'Acertos',
      'Total de Questões',
      'Nota',
      'Data/Hora',
      'Sincronizado',
      'Respostas Lidas'
    ];

    const linhas = [cabecalho.map(escaparCelulaCSV).join(';')];

    lista.forEach((r) => {
      const resumoRespostas = Object.keys(r.respostasLidas || {})
        .sort((a, b) => Number(a) - Number(b))
        .map((q) => `Q${q}:${r.respostasLidas[q] || '-'}`)
        .join(' ');

      const linha = [
        r.id,
        r.alunoId || '',
        r.alunoNome,
        r.turma,
        r.avaliacao,
        r.acertos,
        r.totalQuestoes,
        formatarNotaBR(r.nota),
        formatarDataHoraBR(r.dataHora),
        r.sincronizado ? 'Sim' : 'Pendente',
        resumoRespostas
      ];

      linhas.push(linha.map(escaparCelulaCSV).join(';'));
    });

    // UTF-8 com BOM (\uFEFF) para acentos abrirem perfeitamente no Excel e Google Planilhas
    const conteudoCSV = '\uFEFF' + linhas.join('\r\n');
    const blob = new Blob([conteudoCSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const hoje = new Date().toISOString().slice(0, 10);
    const link = document.createElement('a');
    link.href = url;
    link.download = `resultados-gabarito-${hoje}.csv`;
    link.click();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
    mostrarToast('Arquivo CSV exportado com sucesso!', 'sucesso');
  }

  // ============================================================================
  // 9. REGISTRO DE EVENTOS E INICIALIZAÇÃO
  // ============================================================================

  function registrarServiceWorker() {
    if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch((erro) => {
        console.warn('Service Worker não pôde ser registrado:', erro);
      });
    }
  }

  function atualizarIndicadorConexao() {
    const badge = document.getElementById('badge-offline');
    if (!badge) return;
    if (navigator.onLine) {
      badge.textContent = 'Offline pronto';
    } else {
      badge.textContent = 'Modo Offline';
    }
  }

  function inicializarEventos() {
    // Navegação inferior
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => trocarAba(btn.dataset.irAba));
    });

    // Aba 1: campos de texto/número da configuração
    [
      'cfg-escola',
      'cfg-disciplina',
      'cfg-turma',
      'cfg-avaliacao',
      'cfg-nota-maxima',
      'cfg-url-apps-script',
      'cfg-chave-acesso'
    ].forEach((id) => {
      document.getElementById(id).addEventListener('input', salvarAlteracaoConfig);
    });

    document.getElementById('cfg-auto-atualizar').addEventListener('change', salvarAlteracaoConfig);

    document.getElementById('btn-mostrar-chave').addEventListener('click', (e) => {
      const inputChave = document.getElementById('cfg-chave-acesso');
      const mostrando = inputChave.type === 'text';
      inputChave.type = mostrando ? 'password' : 'text';
      e.currentTarget.textContent = mostrando ? 'Mostrar' : 'Ocultar';
      e.currentTarget.setAttribute('aria-pressed', String(!mostrando));
    });

    document.getElementById('btn-puxar-planilha').addEventListener('click', () => {
      atualizarDadosDaPlanilha({ silencioso: false });
    });

    document.getElementById('btn-enviar-config-planilha').addEventListener('click', enviarConfigParaPlanilha);

    const inputQ = document.getElementById('cfg-num-questoes');
    inputQ.addEventListener('change', () => {
      const val = Math.max(5, Math.min(30, parseInt(inputQ.value, 10) || 10));
      inputQ.value = val;
      salvarAlteracaoConfig();
    });

    document.getElementById('btn-menos-questoes').addEventListener('click', () => {
      const val = Math.max(5, (parseInt(inputQ.value, 10) || 10) - 1);
      inputQ.value = val;
      salvarAlteracaoConfig();
    });

    document.getElementById('btn-mais-questoes').addEventListener('click', () => {
      const val = Math.min(30, (parseInt(inputQ.value, 10) || 10) + 1);
      inputQ.value = val;
      salvarAlteracaoConfig();
    });

    // Botões de 4 ou 5 alternativas
    document.querySelectorAll('[data-alternativas]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const valor = parseInt(btn.dataset.alternativas, 10) === 5 ? 5 : 4;
        estado.config.numAlternativas = valor;
        document.querySelectorAll('[data-alternativas]').forEach((b) => {
          const ativo = parseInt(b.dataset.alternativas, 10) === valor;
          b.classList.toggle('ativo', ativo);
          b.setAttribute('aria-pressed', String(ativo));
        });
        salvarAlteracaoConfig();
      });
    });

    // Grade interativa do Gabarito Oficial (delegação de eventos)
    document.getElementById('grade-gabarito-oficial').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-gab-q]');
      if (!btn) return;
      const q = btn.dataset.gabQ;
      const letra = btn.dataset.gabLetra;

      if (estado.gabarito[q] === letra) {
        delete estado.gabarito[q];
      } else {
        estado.gabarito[q] = letra;
      }
      salvarGabarito(estado.gabarito);
      renderizarGradeGabaritoOficial();
    });

    document.getElementById('btn-limpar-gabarito').addEventListener('click', () => {
      if (Object.keys(estado.gabarito).length === 0) return;
      if (!confirm('Deseja limpar todas as respostas do gabarito oficial?')) return;
      estado.gabarito = {};
      salvarGabarito(estado.gabarito);
      renderizarGradeGabaritoOficial();
      mostrarToast('Gabarito oficial limpo.');
    });

    // Gerenciador de Alunos
    document.getElementById('form-adicionar-aluno').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('input-novo-aluno');
      if (adicionarAlunoUnico(input.value)) {
        input.value = '';
        input.focus();
        mostrarToast('Aluno adicionado à lista.', 'sucesso');
      }
    });

    document.getElementById('btn-importar-alunos').addEventListener('click', () => {
      const area = document.getElementById('textarea-lote-alunos');
      importarAlunosEmLote(area.value);
      area.value = '';
    });

    document.getElementById('lista-alunos').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-remover-aluno]');
      if (!btn) return;
      const id = btn.dataset.removerAluno;
      estado.alunos = estado.alunos.filter((a) => a.id !== id);
      salvarAlunos(estado.alunos);
      renderizarListaAlunos();
    });

    document.getElementById('btn-limpar-alunos').addEventListener('click', () => {
      if (estado.alunos.length === 0) return;
      if (!confirm('Deseja remover todos os alunos da lista?')) return;
      estado.alunos = [];
      salvarAlunos(estado.alunos);
      renderizarListaAlunos();
      mostrarToast('Lista de alunos limpa.');
    });

    // Aba 2: Folha A4
    document.querySelectorAll('[data-modo-folha]').forEach((btn) => {
      btn.addEventListener('click', () => {
        estado.modoFolha = btn.dataset.modoFolha;
        document.querySelectorAll('[data-modo-folha]').forEach((b) => {
          const ativo = b.dataset.modoFolha === estado.modoFolha;
          b.classList.toggle('ativo', ativo);
          b.setAttribute('aria-pressed', String(ativo));
        });
        atualizarFolhaA4();
      });
    });

    document.getElementById('btn-imprimir-folha').addEventListener('click', () => {
      atualizarFolhaA4();
      window.print();
    });

    document.getElementById('btn-baixar-png-folha').addEventListener('click', baixarFolhaPNG);

    // Aba 3: Corrigir
    document.getElementById('btn-ir-configurar-gabarito').addEventListener('click', () => {
      trocarAba('configurar');
    });

    document.getElementById('select-aluno-corrigir').addEventListener('change', atualizarBadgeAlunoSelecionado);
    document.getElementById('input-aluno-rapido').addEventListener('input', atualizarBadgeAlunoSelecionado);

    document.getElementById('btn-abrir-camera').addEventListener('click', abrirCameraAoVivo);
    document.getElementById('btn-fechar-camera').addEventListener('click', fecharCameraAoVivo);
    document.getElementById('btn-capturar-foto').addEventListener('click', capturarFrameCamera);

    const inputFoto = document.getElementById('input-foto-arquivo');
    document.getElementById('btn-escolher-foto').addEventListener('click', () => {
      fecharCameraAoVivo();
      inputFoto.value = '';
      inputFoto.click();
    });
    inputFoto.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        carregarArquivoFoto(e.target.files[0]);
      }
    });

    configurarEventosCanvasAjuste();

    document.getElementById('btn-confirmar-cantos').addEventListener('click', executarLeituraOMR);
    document.getElementById('btn-redetectar-cantos').addEventListener('click', () => {
      if (estado.leitura.canvasOriginal) {
        iniciarAjusteDeCantos(estado.leitura.canvasOriginal);
        mostrarToast('Detecção automática executada novamente.');
      }
    });
    document.getElementById('btn-nova-foto-ajuste').addEventListener('click', reiniciarFluxoLeitura);

    document.getElementById('btn-voltar-cantos').addEventListener('click', () => {
      mostrarEtapaCorrigir('ajuste');
      desenharCanvasAjusteCantos();
    });
    document.getElementById('btn-descartar-leitura').addEventListener('click', reiniciarFluxoLeitura);
    document.getElementById('btn-salvar-nota').addEventListener('click', confirmarESalvarNota);

    // Correção manual questão por questão na conferência visual
    document.getElementById('lista-conferencia-questoes').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-conf-q]');
      if (!btn) return;
      const q = btn.dataset.confQ;
      const val = btn.dataset.confVal;
      estado.leitura.respostasAtuais[q] = val;
      atualizarTelaConferencia();
    });

    // Aba 4: Resultados
    document.getElementById('btn-enviar-pendentes').addEventListener('click', enviarPendentesParaPlanilha);
    document.getElementById('btn-exportar-csv').addEventListener('click', exportarResultadosCSV);

    document.getElementById('lista-resultados').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-excluir-resultado]');
      if (!btn) return;
      if (!confirm('Deseja excluir esta prova dos resultados salvos?')) return;
      excluirResultado(btn.dataset.excluirResultado);
      estado.resultados = obterResultados();
      atualizarCabecalhoApp();
      renderizarResultados();
      mostrarToast('Resultado excluído.');
    });

    document.getElementById('btn-limpar-resultados').addEventListener('click', () => {
      if (estado.resultados.length === 0) return;
      if (!confirm('Tem certeza que deseja apagar TODOS os resultados salvos neste aparelho?')) return;
      limparTodosResultados();
      estado.resultados = [];
      atualizarCabecalhoApp();
      renderizarResultados();
      mostrarToast('Todos os resultados foram removidos.');
    });

    // Status online/offline
    window.addEventListener('online', atualizarIndicadorConexao);
    window.addEventListener('offline', atualizarIndicadorConexao);
  }

  // Inicialização ao carregar o DOM
  document.addEventListener('DOMContentLoaded', () => {
    preencherFormularioConfig();
    renderizarGradeGabaritoOficial();
    renderizarListaAlunos();
    atualizarCabecalhoApp();
    atualizarIndicadorConexao();
    exibirUltimaSincronizacaoSalva();
    inicializarEventos();
    registrarServiceWorker();

    // Atualização automática em segundo plano da planilha ao abrir (se ativada e online)
    if (estado.config.autoAtualizarPlanilha && estado.config.urlAppsScript && navigator.onLine) {
      atualizarDadosDaPlanilha({ silencioso: true });
    }
  });
})();
