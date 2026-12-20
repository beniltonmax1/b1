/**
 * app.js — Gabarito Fácil Versão 3 (Etapa 2A — ETIDFG)
 *
 * Gerencia:
 * - Armazenamento offline em localStorage (compatível com V1, V2 e V3)
 * - Primeiro acesso simplificado (?api=...) e tela de login limpa
 * - Navegação adaptada por perfil: Professor, Diretor (somente leitura) e Admin
 * - Modelos de Gabarito (Modelos_Gabarito) e Atribuições (Professor → Disciplina → Turma)
 * - Fluxo direto de correção em 3 passos (OMR Canvas 2D preservado 100% offline)
 * - Painel Docente (100% offline com gráficos HTML/CSS puros e detalhe questão a questão)
 * - Painel Gestão do Diretor (resumoGestao + listarResultadosPainel paginado + CSV)
 * - Comunicação CORS-safe com retry automático curto em erro de lock/concorrência
 */
(function () {
  'use strict';

  // ============================================================================
  // 1. ARMAZENAMENTO OFFLINE (localStorage) — COMPATÍVEL COM V1, V2 E V3
  // ============================================================================

  const CHAVES_STORAGE = {
    CONFIG: 'gabarito_facil_config_v1',
    ALUNOS: 'gabarito_facil_alunos_v1',
    GABARITO: 'gabarito_facil_gabarito_v1',
    RESULTADOS: 'gabarito_facil_resultados_v1',
    SESSAO: 'gabarito_facil_sessao_v2',
    PROFESSORES_CACHE: 'gabarito_facil_professores_v2',
    AVALIACOES: 'gabarito_facil_avaliacoes_v2',
    GABARITOS_V2: 'gabarito_facil_gabaritos_v2',
    AVALIACAO_ATIVA: 'gabarito_facil_avaliacao_ativa_v2',
    // Chaves adicionais da Versão 3
    ESCOLAS: 'gabarito_facil_escolas_v3',
    TURMAS: 'gabarito_facil_turmas_v3',
    DISCIPLINAS: 'gabarito_facil_disciplinas_v3',
    ATRIBUICOES: 'gabarito_facil_atribuicoes_v3',
    MODELOS: 'gabarito_facil_modelos_v3',
    MODELO_ATIVO: 'gabarito_facil_modelo_ativo_v3',
    RESULTADOS_REMOTOS: 'gabarito_facil_resultados_remotos_v3',
    RESUMO_GESTAO: 'gabarito_facil_resumo_gestao_v3'
  };

  const CONFIG_PADRAO = {
    escola: '',
    escolaPadraoId: 'ESC01',
    disciplina: '',
    turma: '',
    avaliacao: '',
    numQuestoes: 10,
    numAlternativas: 4,
    notaMaxima: 10.0,
    urlAppsScript: '',
    chaveAcesso: '',
    autoAtualizarPlanilha: true,
    ultimaSincronizacao: '',
    bloqueioPadraoProfessor: 'SIM',
    professorPodeCriarModelo: 'SIM',
    notaCortePadrao: 6.0,
    cacheSegundos: 60,
    urlDashboardVisual: '',
    versaoDados: ''
  };

  function lerJSONSeguro(chave, padrao) {
    try {
      const bruto = localStorage.getItem(chave);
      if (!bruto) return padrao;
      const parsed = JSON.parse(bruto);
      return parsed !== null && parsed !== undefined ? parsed : padrao;
    } catch (erro) {
      console.warn('Erro ao ler localStorage:', chave, erro);
      return padrao;
    }
  }

  function salvarJSONSeguro(chave, valor) {
    try {
      localStorage.setItem(chave, JSON.stringify(valor));
      return true;
    } catch (erro) {
      mostrarToast('Não foi possível salvar os dados neste celular.', 'erro');
      return false;
    }
  }

  function converterNumLocal(valor, padrao) {
    if (typeof valor === 'number' && !Number.isNaN(valor)) return valor;
    const str = String(valor === undefined || valor === null ? '' : valor).trim().replace(',', '.');
    if (!str) return padrao;
    const n = parseFloat(str);
    return Number.isNaN(n) ? padrao : n;
  }

  function obterConfig() {
    const parsed = lerJSONSeguro(CHAVES_STORAGE.CONFIG, null);
    if (!parsed || typeof parsed !== 'object') return { ...CONFIG_PADRAO };
    return {
      escola: typeof parsed.escola === 'string' ? parsed.escola : '',
      escolaPadraoId: typeof parsed.escolaPadraoId === 'string' && parsed.escolaPadraoId ? parsed.escolaPadraoId : 'ESC01',
      disciplina: typeof parsed.disciplina === 'string' ? parsed.disciplina : '',
      turma: typeof parsed.turma === 'string' ? parsed.turma : '',
      avaliacao: typeof parsed.avaliacao === 'string' ? parsed.avaliacao : '',
      numQuestoes: Math.max(5, Math.min(30, parseInt(parsed.numQuestoes, 10) || 10)),
      numAlternativas: parseInt(parsed.numAlternativas, 10) === 5 ? 5 : 4,
      notaMaxima: Math.max(0.5, converterNumLocal(parsed.notaMaxima, 10.0)),
      urlAppsScript: typeof parsed.urlAppsScript === 'string' ? parsed.urlAppsScript.trim() : '',
      chaveAcesso: typeof parsed.chaveAcesso === 'string' ? parsed.chaveAcesso.trim() : '',
      autoAtualizarPlanilha:
        typeof parsed.autoAtualizarPlanilha === 'boolean' ? parsed.autoAtualizarPlanilha : true,
      ultimaSincronizacao: typeof parsed.ultimaSincronizacao === 'string' ? parsed.ultimaSincronizacao : '',
      bloqueioPadraoProfessor: parsed.bloqueioPadraoProfessor === 'NAO' ? 'NAO' : 'SIM',
      professorPodeCriarModelo: parsed.professorPodeCriarModelo === 'NAO' ? 'NAO' : 'SIM',
      notaCortePadrao: Math.max(0, converterNumLocal(parsed.notaCortePadrao, 6.0)),
      cacheSegundos: Math.max(30, Math.min(300, Math.round(converterNumLocal(parsed.cacheSegundos, 60)))),
      urlDashboardVisual: typeof parsed.urlDashboardVisual === 'string' ? parsed.urlDashboardVisual.trim() : '',
      versaoDados: typeof parsed.versaoDados === 'string' ? parsed.versaoDados : ''
    };
  }

  function salvarConfig(config) {
    const normalizada = {
      escola: String(config.escola || ''),
      escolaPadraoId: String(config.escolaPadraoId || 'ESC01').trim() || 'ESC01',
      disciplina: String(config.disciplina || ''),
      turma: String(config.turma || ''),
      avaliacao: String(config.avaliacao || ''),
      numQuestoes: Math.max(5, Math.min(30, parseInt(config.numQuestoes, 10) || 10)),
      numAlternativas: parseInt(config.numAlternativas, 10) === 5 ? 5 : 4,
      notaMaxima: Math.max(0.5, converterNumLocal(config.notaMaxima, 10.0)),
      urlAppsScript: String(config.urlAppsScript || '').trim(),
      chaveAcesso: String(config.chaveAcesso || '').trim(),
      autoAtualizarPlanilha:
        typeof config.autoAtualizarPlanilha === 'boolean' ? config.autoAtualizarPlanilha : true,
      ultimaSincronizacao: String(config.ultimaSincronizacao || ''),
      bloqueioPadraoProfessor: config.bloqueioPadraoProfessor === 'NAO' ? 'NAO' : 'SIM',
      professorPodeCriarModelo: config.professorPodeCriarModelo === 'NAO' ? 'NAO' : 'SIM',
      notaCortePadrao: Math.max(0, converterNumLocal(config.notaCortePadrao, 6.0)),
      cacheSegundos: Math.max(30, Math.min(300, Math.round(converterNumLocal(config.cacheSegundos, 60)))),
      urlDashboardVisual: String(config.urlDashboardVisual || '').trim(),
      versaoDados: String(config.versaoDados || '')
    };
    salvarJSONSeguro(CHAVES_STORAGE.CONFIG, normalizada);
    return normalizada;
  }

  function obterAlunos() {
    const lista = lerJSONSeguro(CHAVES_STORAGE.ALUNOS, []);
    return Array.isArray(lista) ? lista : [];
  }

  function salvarAlunos(alunos) {
    salvarJSONSeguro(CHAVES_STORAGE.ALUNOS, Array.isArray(alunos) ? alunos : []);
  }

  function obterGabarito() {
    const mapa = lerJSONSeguro(CHAVES_STORAGE.GABARITO, {});
    return mapa && typeof mapa === 'object' ? mapa : {};
  }

  function salvarGabarito(gabarito) {
    salvarJSONSeguro(CHAVES_STORAGE.GABARITO, gabarito || {});
  }

  function obterResultados() {
    const lista = lerJSONSeguro(CHAVES_STORAGE.RESULTADOS, []);
    return Array.isArray(lista) ? lista : [];
  }

  function salvarResultado(dadosResultado) {
    const lista = obterResultados();
    const registro = {
      id: dadosResultado.id || gerarId('RES'),
      escolaId: String(dadosResultado.escolaId || estado.config.escolaPadraoId || 'ESC01').trim(),
      avaliacaoId: String(dadosResultado.avaliacaoId || '').trim(),
      professorId: String(dadosResultado.professorId || '').trim(),
      professorNome: String(dadosResultado.professorNome || '').trim(),
      disciplina: String(dadosResultado.disciplina || '').trim(),
      bimestre: String(dadosResultado.bimestre || '').trim(),
      alunoId: String(dadosResultado.alunoId || '').trim(),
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
    lista.unshift(registro);
    salvarJSONSeguro(CHAVES_STORAGE.RESULTADOS, lista);
    return registro;
  }

  function excluirResultado(id) {
    const filtrados = obterResultados().filter((item) => item.id !== id);
    salvarJSONSeguro(CHAVES_STORAGE.RESULTADOS, filtrados);
  }

  function limparTodosResultados() {
    salvarJSONSeguro(CHAVES_STORAGE.RESULTADOS, []);
  }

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

    salvarJSONSeguro(CHAVES_STORAGE.RESULTADOS, novaLista);
    return atualizados;
  }

  function obterSessao() {
    const s = lerJSONSeguro(CHAVES_STORAGE.SESSAO, null);
    return s && typeof s === 'object' && s.professorId ? s : null;
  }

  function salvarSessao(sessao) {
    if (!sessao) {
      localStorage.removeItem(CHAVES_STORAGE.SESSAO);
      return;
    }
    salvarJSONSeguro(CHAVES_STORAGE.SESSAO, sessao);
  }

  function obterListaCache(chave) {
    const lista = lerJSONSeguro(chave, []);
    return Array.isArray(lista) ? lista : [];
  }

  function salvarListaCache(chave, lista) {
    salvarJSONSeguro(chave, Array.isArray(lista) ? lista : []);
  }

  function obterGabaritosV2() {
    const mapa = lerJSONSeguro(CHAVES_STORAGE.GABARITOS_V2, {});
    return mapa && typeof mapa === 'object' ? mapa : {};
  }

  function salvarGabaritosV2(mapa) {
    salvarJSONSeguro(CHAVES_STORAGE.GABARITOS_V2, mapa || {});
  }

  function prepararPayloadEtapa2(resultado, config) {
    return {
      escola: config.escola,
      escolaId: resultado.escolaId || config.escolaPadraoId || 'ESC01',
      id: resultado.id,
      avaliacaoId: resultado.avaliacaoId || '',
      professorId: resultado.professorId || '',
      professorNome: resultado.professorNome || '',
      disciplina: resultado.disciplina || '',
      bimestre: resultado.bimestre || '',
      alunoId: resultado.alunoId || '',
      alunoNome: resultado.alunoNome,
      turma: resultado.turma,
      avaliacao: resultado.avaliacao,
      respostasLidas: resultado.respostasLidas,
      acertos: resultado.acertos,
      totalQuestoes: resultado.totalQuestoes,
      nota: resultado.nota,
      dataHora: resultado.dataHora
    };
  }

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
    obterSessao,
    prepararPayloadEtapa2
  };

  // ============================================================================
  // 2. ESTADO EM MEMÓRIA
  // ============================================================================

  const estado = {
    abaAtual: 'configurar',
    config: obterConfig(),
    sessao: obterSessao(),
    escolas: obterListaCache(CHAVES_STORAGE.ESCOLAS),
    turmas: obterListaCache(CHAVES_STORAGE.TURMAS),
    disciplinas: obterListaCache(CHAVES_STORAGE.DISCIPLINAS),
    professores: obterListaCache(CHAVES_STORAGE.PROFESSORES_CACHE),
    atribuicoes: obterListaCache(CHAVES_STORAGE.ATRIBUICOES),
    modelos: obterListaCache(CHAVES_STORAGE.MODELOS),
    modeloAtivoId: localStorage.getItem(CHAVES_STORAGE.MODELO_ATIVO) || '',
    avaliacoes: obterListaCache(CHAVES_STORAGE.AVALIACOES),
    avaliacaoAtivaId: localStorage.getItem(CHAVES_STORAGE.AVALIACAO_ATIVA) || '',
    gabaritosV2: obterGabaritosV2(),
    alunos: obterAlunos(),
    resultados: obterResultados(),
    resultadosRemotos: obterListaCache(CHAVES_STORAGE.RESULTADOS_REMOTOS),
    resumoGestao: lerJSONSeguro(CHAVES_STORAGE.RESUMO_GESTAO, null),
    gestaoResultados: [],
    gestaoTotalFiltrado: 0,
    gestaoOffset: 0,
    gestaoCarregando: false,
    filtrosConfig: { disciplina: '', turma: '' },
    filtrosFolha: { disciplina: '', turma: '' },
    filtrosDocente: { disciplina: '', turma: '', avaliacaoId: '', busca: '' },
    filtrosGestao: {
      escolaId: '',
      bimestre: '',
      disciplina: '',
      turma: '',
      professorId: '',
      avaliacaoId: '',
      buscaAluno: ''
    },
    buscaAlunoCorrigir: '',
    buscaResultadosDiretor: '',
    admin: {
      subAba: 'escolas',
      fallbackDesativar: null,
      gabaritoFormAtual: {},
      filtros: {
        escBusca: '', escStatus: 'SIM',
        turBusca: '', turEscola: '', turStatus: 'SIM',
        discBusca: '', discStatus: 'SIM',
        profBusca: '', profStatus: 'SIM',
        atrBusca: '', atrProf: '', atrDisc: '', atrTurma: '', atrStatus: 'SIM', atrSoPend: false,
        aluBusca: '', aluEscola: '', aluTurma: '', aluStatus: 'SIM',
        modBusca: '', modStatus: 'SIM',
        avBusca: '', avStatus: 'SIM'
      }
    },
    professorDesbloqueouEdicao: false,
    modoFolha: '1-por-pagina',
    filtroResultadosAvaliacao: '',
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
  // 3. UTILITÁRIOS E HELPERS DE DOMÍNIO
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

  function formatarUmDecimalBR(valor) {
    return Number(valor || 0).toLocaleString('pt-BR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1
    });
  }

  function formatarDataHoraBR(iso) {
    if (!iso) return '';
    if (/^\d{2}\/\d{2}\/\d{4}/.test(String(iso))) return String(iso);
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return String(iso);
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

  function ordenarPtBr(lista) {
    return lista.slice().sort((a, b) => String(a || '').localeCompare(String(b || ''), 'pt-BR'));
  }

  function mostrarToast(mensagem, tipo) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `toast ${tipo || ''}`;
    el.textContent = mensagem;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }

  function abrirModalBoasVindas() {
    const modal = document.getElementById('modal-boas-vindas');
    if (!modal) return;
    modal.classList.remove('oculto');
    const btn = document.getElementById('btn-fechar-boas-vindas');
    if (btn) setTimeout(() => btn.focus(), 40);
  }

  function fecharModalBoasVindas() {
    const modal = document.getElementById('modal-boas-vindas');
    if (modal) modal.classList.add('oculto');
  }

  function modalBoasVindasAberto() {
    const modal = document.getElementById('modal-boas-vindas');
    return Boolean(modal && !modal.classList.contains('oculto'));
  }

  function fecharModalDetalheAluno() {
    const modal = document.getElementById('modal-detalhe-aluno');
    if (modal) modal.classList.add('oculto');
  }

  /**
   * Cálculo oficial de nota (todas as questões têm o mesmo valor).
   */
  function calcularDesempenho(respostasAtuais, gabaritoSimples, numQuestoes, notaMaxima) {
    let acertos = 0;
    for (let q = 1; q <= numQuestoes; q++) {
      const k = String(q);
      const r = respostasAtuais[k] || '';
      const correta = gabaritoSimples[k] || '';
      if (r && r !== 'DUPLA' && correta && r === correta) {
        acertos++;
      }
    }
    const nota = numQuestoes > 0 ? Number(((acertos / numQuestoes) * notaMaxima).toFixed(2)) : 0;
    return { acertos, totalQuestoes: numQuestoes, nota };
  }

  function parseRespostasLidasParaMapa(respostas) {
    if (!respostas) return {};
    if (typeof respostas === 'object' && !Array.isArray(respostas)) {
      const mapa = {};
      Object.keys(respostas).forEach((k) => {
        const val = String(respostas[k] || '').trim().toUpperCase();
        mapa[String(Number(k) || k)] = val === '-' ? '' : val;
      });
      return mapa;
    }
    const mapa = {};
    const str = String(respostas || '').trim();
    const regex = /Q(\d+)\s*:\s*([A-E]|DUPLA|-|\?)/gi;
    let m;
    while ((m = regex.exec(str)) !== null) {
      const v = String(m[2]).toUpperCase();
      mapa[String(Number(m[1]))] = v === '-' || v === '?' ? '' : v;
    }
    return mapa;
  }

  function formatarRespostasMapaParaTexto(respostas) {
    if (typeof respostas === 'string') return respostas;
    const mapa = parseRespostasLidasParaMapa(respostas);
    return Object.keys(mapa)
      .sort((a, b) => Number(a) - Number(b))
      .map((q) => `Q${q}:${mapa[q] || '-'}`)
      .join(' ');
  }

  function ehAdmin() {
    return Boolean(estado.sessao && estado.sessao.papel === 'Admin');
  }

  function ehDiretor() {
    return Boolean(estado.sessao && estado.sessao.papel === 'Diretor');
  }

  function ehModoLocal() {
    return Boolean(estado.sessao && estado.sessao.modoLocal === true);
  }

  function ehProfessor() {
    return Boolean(estado.sessao && estado.sessao.papel === 'Professor');
  }

  function obterPapelAtual() {
    if (!estado.sessao) return 'Desconectado';
    if (ehModoLocal()) return 'Local';
    return estado.sessao.papel || 'Professor';
  }

  function obterNomeProfessorPorId(profId) {
    if (!profId) return estado.sessao ? estado.sessao.nome : '';
    const encontrado = estado.professores.find(
      (p) => String(p.professorId || '').toUpperCase() === String(profId).toUpperCase()
    );
    if (encontrado) return encontrado.nome;
    if (estado.sessao && String(estado.sessao.professorId).toUpperCase() === String(profId).toUpperCase()) {
      return estado.sessao.nome;
    }
    return profId;
  }

  function obterDisciplinasDoProfessor() {
    if (ehProfessor()) {
      const set = new Set();
      estado.atribuicoes.forEach((a) => {
        if (a.ativa !== 'NAO' && a.disciplina) set.add(a.disciplina.trim());
      });
      if (set.size > 0) return ordenarPtBr(Array.from(set));

      const listaSessao = String((estado.sessao && estado.sessao.disciplinasLista) || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (listaSessao.length > 0) return ordenarPtBr(Array.from(new Set(listaSessao)));

      if (estado.sessao && estado.sessao.disciplina) return [estado.sessao.disciplina];
    }

    const setGeral = new Set();
    estado.disciplinas.forEach((d) => {
      if (d.ativa !== 'NAO' && d.nomeDisciplina) setGeral.add(d.nomeDisciplina.trim());
    });
    estado.avaliacoes.forEach((a) => {
      if (a.disciplina) setGeral.add(a.disciplina.trim());
    });
    return ordenarPtBr(Array.from(setGeral));
  }

  function obterTurmasDoProfessor(disciplinaOpcional) {
    const discFiltro = String(disciplinaOpcional || '').trim().toLowerCase();
    if (ehProfessor()) {
      const set = new Set();
      estado.atribuicoes.forEach((a) => {
        if (a.ativa === 'NAO') return;
        if (discFiltro && String(a.disciplina || '').trim().toLowerCase() !== discFiltro) return;
        if (a.turma) set.add(a.turma.trim());
      });
      if (set.size > 0) return ordenarPtBr(Array.from(set));

      estado.avaliacoes.forEach((a) => {
        if (discFiltro && String(a.disciplina || '').trim().toLowerCase() !== discFiltro) return;
        if (a.turma) set.add(a.turma.trim());
      });
      if (set.size > 0) return ordenarPtBr(Array.from(set));
    }

    const setGeral = new Set();
    estado.turmas.forEach((t) => {
      if (t.ativa !== 'NAO' && t.nomeTurma) setGeral.add(t.nomeTurma.trim());
    });
    estado.avaliacoes.forEach((a) => {
      if (discFiltro && String(a.disciplina || '').trim().toLowerCase() !== discFiltro) return;
      if (a.turma) setGeral.add(a.turma.trim());
    });
    return ordenarPtBr(Array.from(setGeral));
  }

  function obterModelosDisponiveis() {
    const ativos = estado.modelos.filter((m) => m.ativo !== 'NAO');
    if (ativos.length > 0) return ativos;
    // Fallback offline padrão caso ainda não tenha baixado modelos
    return [
      { modeloId: 'MOD01', nomeModelo: 'Modelo 10 questões A–D (4 por A4)', numQuestoes: 10, numAlternativas: 4, layoutA4: 4, notaMaxima: 10, professorId: 'ADMIN', podeEditar: false },
      { modeloId: 'MOD02', nomeModelo: 'Modelo 20 questões A–D (2 por A4)', numQuestoes: 20, numAlternativas: 4, layoutA4: 2, notaMaxima: 10, professorId: 'ADMIN', podeEditar: false },
      { modeloId: 'MOD03', nomeModelo: 'Modelo 25 questões A–E (1 por A4)', numQuestoes: 25, numAlternativas: 5, layoutA4: 1, notaMaxima: 10, professorId: 'ADMIN', podeEditar: false }
    ];
  }

  function obterModeloAtivo() {
    if (!estado.modeloAtivoId) return null;
    return obterModelosDisponiveis().find((m) => m.modeloId === estado.modeloAtivoId) || null;
  }

  function garantirAvaliacaoLocalSeNecessario() {
    if (!ehModoLocal()) return;
    if (estado.avaliacoes.length > 0) return;

    const cfg = estado.config;
    const avLocal = {
      avaliacaoId: 'LOCAL-001',
      escolaId: cfg.escolaPadraoId || 'ESC01',
      professorId: 'LOCAL',
      disciplina: cfg.disciplina || 'Disciplina',
      turma: cfg.turma || 'Turma A',
      bimestre: '1º Bimestre',
      nomeAvaliacao: cfg.avaliacao || 'Avaliação Local',
      dataAplicacao: new Date().toISOString().slice(0, 10),
      numQuestoes: cfg.numQuestoes || 10,
      numAlternativas: cfg.numAlternativas || 4,
      notaMaxima: cfg.notaMaxima || 10,
      bloqueada: 'NAO',
      ativa: 'SIM',
      modeloId: ''
    };
    estado.avaliacoes = [avLocal];
    salvarListaCache(CHAVES_STORAGE.AVALIACOES, estado.avaliacoes);

    const gabLegado = obterGabarito();
    if (!estado.gabaritosV2['LOCAL-001']) {
      const convertido = {};
      Object.keys(gabLegado).forEach((q) => {
        if (gabLegado[q]) convertido[q] = String(gabLegado[q]).trim().toUpperCase();
      });
      estado.gabaritosV2['LOCAL-001'] = convertido;
      salvarGabaritosV2(estado.gabaritosV2);
    }

    estado.avaliacaoAtivaId = 'LOCAL-001';
    localStorage.setItem(CHAVES_STORAGE.AVALIACAO_ATIVA, estado.avaliacaoAtivaId);
  }

  function obterAvaliacaoAtiva() {
    if (estado.avaliacoes.length === 0) return null;
    let av = estado.avaliacoes.find((a) => a.avaliacaoId === estado.avaliacaoAtivaId);
    if (!av) {
      av = estado.avaliacoes.find((a) => a.ativa !== 'NAO') || estado.avaliacoes[0];
      estado.avaliacaoAtivaId = av.avaliacaoId;
      localStorage.setItem(CHAVES_STORAGE.AVALIACAO_ATIVA, av.avaliacaoId);
    }
    return av;
  }

  function selecionarAvaliacaoAtiva(avaliacaoId) {
    estado.avaliacaoAtivaId = avaliacaoId || '';
    localStorage.setItem(CHAVES_STORAGE.AVALIACAO_ATIVA, estado.avaliacaoAtivaId);
    estado.professorDesbloqueouEdicao = false;
    renderizarTudo();
  }

  function extrairLetraGabarito(valor) {
    if (typeof valor === 'string') return valor.trim().toUpperCase();
    if (valor && typeof valor === 'object' && typeof valor.resposta === 'string') {
      return valor.resposta.trim().toUpperCase();
    }
    return '';
  }

  function normalizarMapaGabaritoSimples(mapaBruto) {
    const simples = {};
    if (!mapaBruto || typeof mapaBruto !== 'object') return simples;
    Object.keys(mapaBruto).forEach((q) => {
      const letra = extrairLetraGabarito(mapaBruto[q]);
      if (letra) simples[q] = letra;
    });
    return simples;
  }

  function obterGabaritoRespostasSimplesPorId(avaliacaoId) {
    if (!avaliacaoId) return {};
    return normalizarMapaGabaritoSimples(estado.gabaritosV2[avaliacaoId]);
  }

  function obterGabaritoRespostasSimplesAtivo() {
    const av = obterAvaliacaoAtiva();
    return av ? obterGabaritoRespostasSimplesPorId(av.avaliacaoId) : {};
  }

  function obterAlunosDaTurma(turmaNome) {
    const turma = String(turmaNome || '').trim().toLowerCase();
    if (!turma) return estado.alunos.filter((a) => a.ativo !== 'NAO');
    return estado.alunos.filter((a) => {
      if (a.ativo === 'NAO') return false;
      const t = String(a.turma || '').trim().toLowerCase();
      return t === turma || (ehModoLocal() && !t);
    });
  }

  function obterAlunosDaTurmaAtiva() {
    const av = obterAvaliacaoAtiva();
    return obterAlunosDaTurma(av ? av.turma : '');
  }

  function podeEditarGabaritoAtual() {
    const av = obterAvaliacaoAtiva();
    if (!av || !estado.sessao || ehDiretor()) return false;
    if (ehAdmin() || ehModoLocal()) return true;
    if (ehProfessor()) {
      return av.bloqueada !== 'SIM' && estado.professorDesbloqueouEdicao === true;
    }
    return false;
  }

  function podeEditarAlunosAtual() {
    return Boolean(estado.sessao && (ehAdmin() || ehModoLocal()));
  }

  function podeCriarEditarModelos() {
    if (!estado.sessao || ehDiretor() || ehModoLocal()) return false;
    if (ehAdmin()) return true;
    return ehProfessor() && estado.config.professorPodeCriarModelo === 'SIM';
  }

  function layoutNumeroParaModo(layoutNum) {
    if (Number(layoutNum) === 4) return '4-por-pagina';
    if (Number(layoutNum) === 2) return '2-por-pagina';
    return '1-por-pagina';
  }

  // ============================================================================
  // 4. COMUNICAÇÃO CORS-SAFE COM RETRY AUTOMÁTICO CURTO EM ERRO DE LOCK
  // ============================================================================

  const MSG_BLOQUEIO_GOOGLE =
    "O Google bloqueou o acesso. Verifique se a implantação do Apps Script está com 'Quem tem acesso: Qualquer pessoa' e se a URL termina em /exec.";

  function aguardarMs(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function erroIndicaConcorrencia(erro) {
    const msg = String((erro && erro.message) || '').toLowerCase();
    return /ocupad|lock|vários professores|tente novamente|simult[aâ]ne/i.test(msg);
  }

  function validarUrlAppsScript(urlBruta) {
    const url = String(urlBruta || '').trim();
    if (!url) {
      return {
        ok: false,
        erro: 'Informe a URL do Google Apps Script (terminada em /exec) em "Configuração inicial (técnico)".'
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
          erro: 'A URL do Apps Script deve terminar com /exec.'
        };
      }
      return { ok: true, url };
    } catch {
      return { ok: false, erro: 'A URL informada não é um endereço válido.' };
    }
  }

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
      throw new Error('A resposta do servidor não está em formato JSON válido. Verifique a URL (/exec).');
    }

    if (!dados || dados.ok !== true) {
      throw new Error((dados && dados.erro) || 'O servidor retornou um erro ao processar a solicitação.');
    }

    return dados;
  }

  async function requisicaoGetPlanilha(urlBase, parametros) {
    const urlObj = new URL(urlBase);
    urlObj.searchParams.set('t', String(Date.now()));
    Object.keys(parametros || {}).forEach((k) => {
      if (parametros[k] !== undefined && parametros[k] !== null && String(parametros[k]) !== '') {
        urlObj.searchParams.set(k, String(parametros[k]));
      }
    });

    const response = await fetch(urlObj.toString(), {
      method: 'GET',
      redirect: 'follow'
    });
    return analisarRespostaAppsScript(response);
  }

  async function requisicaoPostPlanilha(urlBase, payload) {
    const atrasosRetry = [1200, 2200];
    let ultimoErro = null;

    for (let tentativa = 0; tentativa <= atrasosRetry.length; tentativa++) {
      try {
        // Obrigatório: text/plain;charset=utf-8 para evitar bloqueio CORS preflight (OPTIONS)
        const response = await fetch(urlBase, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          redirect: 'follow',
          body: JSON.stringify(payload)
        });
        return await analisarRespostaAppsScript(response);
      } catch (erro) {
        ultimoErro = erro;
        if (tentativa < atrasosRetry.length && erroIndicaConcorrencia(erro)) {
          await aguardarMs(atrasosRetry[tentativa]);
          continue;
        }
        throw erro;
      }
    }
    throw ultimoErro;
  }

  function traduzirErroRede(erro) {
    if (!navigator.onLine) {
      return 'Sem internet no momento. Seus dados continuam salvos no celular.';
    }
    if (erro && erro.name === 'TypeError' && /fetch|network|failed/i.test(String(erro.message || ''))) {
      return 'Não foi possível conectar agora. Verifique sua internet e tente novamente — nada foi perdido.';
    }
    return (erro && erro.message) || 'Falha na comunicação com o servidor.';
  }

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

  // ============================================================================
  // 5. PRIMEIRO ACESSO (?api=...), LOGIN E SINCRONIZAÇÃO V3
  // ============================================================================

  function processarParametroApiNaUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      const apiBruto = params.get('api');
      if (!apiBruto) return false;

      let decodificado = apiBruto;
      try {
        decodificado = decodeURIComponent(apiBruto);
      } catch {
        // Usa valor original
      }

      const validacao = validarUrlAppsScript(decodificado);
      if (validacao.ok) {
        estado.config = salvarConfig({ ...estado.config, urlAppsScript: validacao.url });
        window.history.replaceState({}, document.title, window.location.pathname);
        mostrarToast('Conexão com a escola configurada automaticamente!', 'sucesso');
        return true;
      }
    } catch (erro) {
      console.warn('Falha ao processar parâmetro ?api=:', erro);
    }
    return false;
  }

  function aplicarDadosRecebidosDaPlanilha(dados, pinUsado) {
    const agoraISO = dados.atualizadoEm || new Date().toISOString();
    const cfgRemota = dados.config || {};

    estado.config = salvarConfig({
      ...estado.config,
      escola: cfgRemota.escola !== undefined ? cfgRemota.escola : estado.config.escola,
      escolaPadraoId: cfgRemota.escolaPadraoId || estado.config.escolaPadraoId || 'ESC01',
      bloqueioPadraoProfessor:
        cfgRemota.bloqueioPadraoProfessor || estado.config.bloqueioPadraoProfessor || 'SIM',
      professorPodeCriarModelo:
        cfgRemota.professorPodeCriarModelo || estado.config.professorPodeCriarModelo || 'SIM',
      notaCortePadrao:
        cfgRemota.notaCortePadrao !== undefined ? cfgRemota.notaCortePadrao : estado.config.notaCortePadrao,
      cacheSegundos:
        cfgRemota.cacheSegundos !== undefined ? cfgRemota.cacheSegundos : estado.config.cacheSegundos,
      urlDashboardVisual:
        cfgRemota.urlDashboardVisual !== undefined
          ? cfgRemota.urlDashboardVisual
          : estado.config.urlDashboardVisual,
      versaoDados: dados.versaoDados || estado.config.versaoDados || '',
      ultimaSincronizacao: agoraISO
    });

    if (dados.usuario) {
      const papelLimpo =
        dados.usuario.papel === 'Admin'
          ? 'Admin'
          : dados.usuario.papel === 'Diretor'
            ? 'Diretor'
            : 'Professor';
      estado.sessao = {
        professorId: dados.usuario.professorId,
        nome: dados.usuario.nome,
        disciplina: dados.usuario.disciplina || '',
        disciplinasLista: dados.usuario.disciplinasLista || dados.usuario.disciplina || '',
        escolaIds: dados.usuario.escolaIds || estado.config.escolaPadraoId || 'ESC01',
        papel: papelLimpo,
        pin: pinUsado,
        modoLocal: false
      };
      salvarSessao(estado.sessao);
    }

    if (Array.isArray(dados.escolas)) {
      estado.escolas = dados.escolas;
      salvarListaCache(CHAVES_STORAGE.ESCOLAS, estado.escolas);
    }
    if (Array.isArray(dados.turmas)) {
      estado.turmas = dados.turmas;
      salvarListaCache(CHAVES_STORAGE.TURMAS, estado.turmas);
    }
    if (Array.isArray(dados.disciplinas)) {
      estado.disciplinas = dados.disciplinas;
      salvarListaCache(CHAVES_STORAGE.DISCIPLINAS, estado.disciplinas);
    }
    if (Array.isArray(dados.professores)) {
      estado.professores = dados.professores;
      salvarListaCache(CHAVES_STORAGE.PROFESSORES_CACHE, estado.professores);
    }
    if (Array.isArray(dados.atribuicoes)) {
      estado.atribuicoes = dados.atribuicoes;
      salvarListaCache(CHAVES_STORAGE.ATRIBUICOES, estado.atribuicoes);
    }
    if (Array.isArray(dados.modelos)) {
      estado.modelos = dados.modelos;
      salvarListaCache(CHAVES_STORAGE.MODELOS, estado.modelos);
    }
    if (Array.isArray(dados.avaliacoes)) {
      estado.avaliacoes = dados.avaliacoes;
      salvarListaCache(CHAVES_STORAGE.AVALIACOES, estado.avaliacoes);
    }
    if (Array.isArray(dados.alunos)) {
      estado.alunos = dados.alunos;
      salvarAlunos(estado.alunos);
    }
    if (dados.gabaritos && typeof dados.gabaritos === 'object') {
      const limpos = {};
      Object.keys(dados.gabaritos).forEach((avId) => {
        limpos[avId] = normalizarMapaGabaritoSimples(dados.gabaritos[avId]);
      });
      estado.gabaritosV2 = limpos;
      salvarGabaritosV2(estado.gabaritosV2);
    }
    if (Array.isArray(dados.resultados)) {
      estado.resultadosRemotos = dados.resultados;
      salvarListaCache(CHAVES_STORAGE.RESULTADOS_REMOTOS, estado.resultadosRemotos);
    }

    estado.professorDesbloqueouEdicao = false;
    atualizarNavegacaoPorPerfil();
    renderizarTudo();
  }

  async function carregarListaProfessoresLogin(opcoes) {
    const silencioso = Boolean(opcoes && opcoes.silencioso);
    if (estado.sincronizando) return;

    const urlInput = document.getElementById('cfg-url-apps-script').value.trim() || estado.config.urlAppsScript;
    const chaveInput = document.getElementById('cfg-chave-acesso').value.trim();
    estado.config = salvarConfig({
      ...estado.config,
      urlAppsScript: urlInput,
      chaveAcesso: chaveInput
    });

    const val = validarUrlAppsScript(urlInput);
    if (!val.ok) {
      if (!silencioso) {
        definirStatusConfig(val.erro, 'erro');
        mostrarToast(val.erro, 'erro');
      }
      return;
    }
    if (!navigator.onLine) {
      if (!silencioso) {
        definirStatusConfig('Sem internet. Se já entrou antes, selecione seu nome salvo no celular.', '');
      }
      return;
    }

    estado.sincronizando = true;
    if (!silencioso) definirStatusConfig('Carregando lista de usuários...', 'carregando');
    try {
      const dados = await requisicaoGetPlanilha(val.url, {
        acao: 'listarProfessores',
        token: chaveInput
      });
      if (dados.escola) {
        estado.config = salvarConfig({ ...estado.config, escola: dados.escola });
      }
      if (Array.isArray(dados.escolas)) {
        estado.escolas = dados.escolas;
        salvarListaCache(CHAVES_STORAGE.ESCOLAS, estado.escolas);
      }
      estado.professores = Array.isArray(dados.professores) ? dados.professores : [];
      salvarListaCache(CHAVES_STORAGE.PROFESSORES_CACHE, estado.professores);
      renderizarCamposLoginEscolasEProfessores();

      const detLogin = document.getElementById('detalhes-conexao-login');
      if (detLogin) detLogin.open = false;

      definirStatusConfig(
        `${estado.professores.length} usuário(s) pronto(s). Escolha seu nome, digite o PIN e toque em Entrar.`,
        'sucesso'
      );
      if (!silencioso) mostrarToast('Lista de usuários atualizada!', 'sucesso');
    } catch (erro) {
      const msg = traduzirErroRede(erro);
      if (!silencioso) {
        definirStatusConfig(msg, 'erro');
        mostrarToast(msg, 'erro');
      }
    } finally {
      estado.sincronizando = false;
    }
  }

  async function fazerLogin() {
    if (estado.sincronizando) return;
    const urlInput = document.getElementById('cfg-url-apps-script').value.trim() || estado.config.urlAppsScript;
    const chaveInput = document.getElementById('cfg-chave-acesso').value.trim();
    estado.config = salvarConfig({
      ...estado.config,
      urlAppsScript: urlInput,
      chaveAcesso: chaveInput
    });

    const val = validarUrlAppsScript(urlInput);
    if (!val.ok) {
      document.getElementById('detalhes-conexao-login').open = true;
      definirStatusConfig(val.erro, 'erro');
      mostrarToast(val.erro, 'erro');
      return;
    }

    const idManual = document.getElementById('login-input-id-manual').value.trim();
    const idSelect = document.getElementById('login-select-professor').value.trim();
    const professorId = idManual || idSelect;
    const pin = document.getElementById('login-input-pin').value.trim();

    if (!professorId || !pin) {
      const msg = 'Selecione seu nome e digite seu PIN para entrar.';
      definirStatusConfig(msg, 'erro');
      mostrarToast(msg, 'erro');
      return;
    }

    if (!navigator.onLine) {
      definirStatusConfig('É necessário internet na primeira entrada para validar seu PIN.', 'erro');
      mostrarToast('Sem internet para validar o PIN agora.', 'erro');
      return;
    }

    estado.sincronizando = true;
    definirStatusConfig('Validando PIN e carregando seus dados...', 'carregando');
    try {
      const dados = await requisicaoGetPlanilha(val.url, {
        acao: 'carregarDados',
        professorId,
        pin,
        token: chaveInput
      });
      document.getElementById('login-input-pin').value = '';
      document.getElementById('login-input-id-manual').value = '';
      aplicarDadosRecebidosDaPlanilha(dados, pin);

      definirStatusConfig(
        `Conectado como ${estado.sessao.nome} (${estado.sessao.papel}) em ${formatarDataHoraBR(estado.config.ultimaSincronizacao)}.`,
        'sucesso'
      );
      mostrarToast(`Bem-vindo(a), ${estado.sessao.nome}!`, 'sucesso');

      // Direciona para a aba principal do perfil
      if (ehDiretor()) {
        trocarAba('gestao');
        carregarResumoGestaoServidor({ silencioso: true });
      } else if (ehProfessor() && estado.avaliacoes.length > 0) {
        trocarAba('corrigir');
      } else {
        trocarAba('configurar');
      }

      abrirModalBoasVindas();
    } catch (erro) {
      const msg = traduzirErroRede(erro);
      definirStatusConfig(msg, 'erro');
      mostrarToast(msg, 'erro');
    } finally {
      estado.sincronizando = false;
    }
  }

  async function atualizarDadosDaPlanilha(opcoes) {
    const silencioso = Boolean(opcoes && opcoes.silencioso);
    if (estado.sincronizando || !estado.sessao || ehModoLocal()) return;

    const val = validarUrlAppsScript(estado.config.urlAppsScript);
    if (!val.ok) {
      if (!silencioso) {
        definirStatusConfig(val.erro, 'erro');
        mostrarToast(val.erro, 'erro');
      }
      return;
    }

    if (!navigator.onLine) {
      const msgOff = 'Salvo no celular (sem internet). Usando os dados já baixados.';
      definirStatusConfig(msgOff, '');
      if (!silencioso) mostrarToast(msgOff);
      return;
    }

    estado.sincronizando = true;
    if (!silencioso) definirStatusConfig('Atualizando dados...', 'carregando');

    try {
      const dados = await requisicaoGetPlanilha(val.url, {
        acao: 'carregarDados',
        professorId: estado.sessao.professorId,
        pin: estado.sessao.pin,
        token: estado.config.chaveAcesso
      });
      aplicarDadosRecebidosDaPlanilha(dados, estado.sessao.pin);
      definirStatusConfig(
        `Dados atualizados em ${formatarDataHoraBR(estado.config.ultimaSincronizacao)} (${estado.avaliacoes.length} avaliação(ões)).`,
        'sucesso'
      );
      if (!silencioso) mostrarToast('Dados atualizados!', 'sucesso');
    } catch (erro) {
      const msg = traduzirErroRede(erro);
      definirStatusConfig(msg, 'erro');
      if (!silencioso) mostrarToast(msg, 'erro');
    } finally {
      estado.sincronizando = false;
    }
  }

  function entrarModoLocal() {
    estado.sessao = {
      professorId: 'LOCAL',
      nome: 'Professor (Modo Local)',
      disciplina: estado.config.disciplina || '',
      disciplinasLista: estado.config.disciplina || '',
      escolaIds: estado.config.escolaPadraoId || 'ESC01',
      papel: 'Local',
      pin: '',
      modoLocal: true
    };
    salvarSessao(estado.sessao);
    garantirAvaliacaoLocalSeNecessario();
    atualizarNavegacaoPorPerfil();
    renderizarTudo();
    definirStatusConfig('Salvo no celular (sem internet). Você pode corrigir provas e exportar CSV.', 'sucesso');
    mostrarToast('Modo offline ativado!', 'sucesso');
    abrirModalBoasVindas();
  }

  function sairSessao() {
    if (!confirm('Deseja trocar de usuário? As provas salvas neste celular NÃO serão apagadas.')) {
      return;
    }
    estado.sessao = null;
    estado.professorDesbloqueouEdicao = false;
    estado.gestaoResultados = [];
    estado.gestaoTotalFiltrado = 0;
    estado.gestaoOffset = 0;
    salvarSessao(null);
    atualizarNavegacaoPorPerfil();
    trocarAba('configurar');
    renderizarTudo();
    definirStatusConfig('Sessão encerrada. Escolha seu nome e digite o PIN para entrar.', '');
    abrirModalBoasVindas();
  }

  // ============================================================================
  // 6. ESCRITAS AUTENTICADAS (GABARITO, MODELOS E ADMIN)
  // ============================================================================

  async function executarPostAutenticado(payload, msgProgresso, msgSucesso) {
    if (estado.sincronizando) return null;
    if (!estado.sessao || ehModoLocal() || ehDiretor()) {
      mostrarToast('Ação disponível apenas com login autorizado conectado à planilha.', 'erro');
      return null;
    }
    const val = validarUrlAppsScript(estado.config.urlAppsScript);
    if (!val.ok) {
      definirStatusConfig(val.erro, 'erro');
      mostrarToast(val.erro, 'erro');
      return null;
    }
    if (!navigator.onLine) {
      const msgOff = 'Sem internet no momento. Tente novamente quando estiver online.';
      definirStatusConfig(msgOff, 'erro');
      mostrarToast(msgOff, 'erro');
      return null;
    }

    estado.sincronizando = true;
    definirStatusConfig(msgProgresso, 'carregando');
    try {
      const dados = await requisicaoPostPlanilha(val.url, {
        ...payload,
        professorId: estado.sessao.professorId,
        pin: estado.sessao.pin,
        token: estado.config.chaveAcesso
      });
      definirStatusConfig(msgSucesso, 'sucesso');
      mostrarToast(msgSucesso, 'sucesso');
      return dados;
    } catch (erro) {
      const msg = traduzirErroRede(erro);
      definirStatusConfig(msg, 'erro');
      mostrarToast(msg, 'erro');
      return null;
    } finally {
      estado.sincronizando = false;
    }
  }

  async function salvarGabaritoProfessorNaPlanilha() {
    const av = obterAvaliacaoAtiva();
    if (!av) return;
    const gabarito = obterGabaritoRespostasSimplesAtivo();

    const resp = await executarPostAutenticado(
      { acao: 'salvarGabarito', avaliacaoId: av.avaliacaoId, gabarito },
      'Salvando gabarito...',
      `Gabarito de ${av.avaliacaoId} salvo com sucesso!`
    );
    if (resp) {
      estado.professorDesbloqueouEdicao = false;
      renderizarAvaliacaoAtivaEGabarito();
    }
  }

  async function salvarModeloFormulario() {
    if (!podeCriarEditarModelos()) {
      mostrarToast('A criação de modelos está desabilitada pelo Administrador.', 'erro');
      return;
    }
    const modelo = {
      modeloId: document.getElementById('mod-id-editando').value.trim(),
      nomeModelo: document.getElementById('mod-nome').value.trim(),
      escolaId: estado.config.escolaPadraoId || 'ESC01',
      disciplina: document.getElementById('mod-disciplina').value.trim(),
      numQuestoes: Math.max(5, Math.min(30, parseInt(document.getElementById('mod-questoes').value, 10) || 10)),
      numAlternativas: parseInt(document.getElementById('mod-alternativas').value, 10) === 5 ? 5 : 4,
      layoutA4: parseInt(document.getElementById('mod-layout-a4').value, 10) || 1,
      notaMaxima: Math.max(0.5, converterNumLocal(document.getElementById('mod-nota-max').value, 10)),
      ativo: 'SIM'
    };

    if (!modelo.nomeModelo) {
      mostrarToast('Informe o nome do modelo de gabarito.', 'erro');
      return;
    }

    const resp = await executarPostAutenticado(
      { acao: 'salvarModelo', modelo },
      'Salvando modelo de gabarito...',
      'Modelo salvo com sucesso!'
    );
    if (resp) {
      limparFormularioModelo();
      await atualizarDadosDaPlanilha({ silencioso: true });
    }
  }

  async function desativarModeloPorId(modeloId) {
    if (!confirm('Desativar este modelo de gabarito?')) return;
    const resp = await executarPostAutenticado(
      { acao: 'removerModelo', modeloId, modo: 'desativar' },
      'Desativando modelo...',
      'Modelo desativado!'
    );
    if (resp) {
      if (estado.modeloAtivoId === modeloId) {
        estado.modeloAtivoId = '';
        localStorage.removeItem(CHAVES_STORAGE.MODELO_ATIVO);
      }
      await atualizarDadosDaPlanilha({ silencioso: true });
    }
  }

  function limparFormularioModelo() {
    document.getElementById('mod-id-editando').value = '';
    document.getElementById('mod-nome').value = '';
    document.getElementById('mod-disciplina').value = '';
    document.getElementById('mod-questoes').value = 10;
    document.getElementById('mod-alternativas').value = '4';
    document.getElementById('mod-layout-a4').value = '4';
    document.getElementById('mod-nota-max').value = 10;
    document.getElementById('titulo-form-modelo').textContent = '+ Criar / editar meu modelo de gabarito';
  }

  // --- AÇÕES CRUD COMPLETAS DO PAINEL ADMIN (ETAPA 2B — 9 SEÇÕES) ---

  function definirStatusAdmin(mensagem, tipo) {
    const el = document.getElementById('adm-status-global');
    if (!el) return;
    if (!mensagem) {
      el.classList.add('oculto');
      el.textContent = '';
      return;
    }
    el.className = `status-sincronizacao ${tipo || ''}`.trim();
    el.textContent = mensagem;
  }

  function fecharBannerExclusaoAdmin() {
    estado.admin.fallbackDesativar = null;
    const banner = document.getElementById('adm-banner-exclusao-bloqueada');
    if (banner) banner.classList.add('oculto');
  }

  function mostrarBannerExclusaoBloqueada(mensagemServidor, fallbackInfo) {
    estado.admin.fallbackDesativar = fallbackInfo;
    const banner = document.getElementById('adm-banner-exclusao-bloqueada');
    const txt = document.getElementById('adm-texto-exclusao-bloqueada');
    if (txt) txt.innerHTML = `<strong>Exclusão não permitida:</strong> ${escaparHtml(mensagemServidor)}`;
    if (banner) {
      banner.classList.remove('oculto');
      banner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  async function adminExecutarPost(payload, msgProgresso, msgSucesso) {
    fecharBannerExclusaoAdmin();
    if (!ehAdmin()) {
      mostrarToast('Ação exclusiva do Administrador.', 'erro');
      return null;
    }
    if (estado.sincronizando) return null;
    const val = validarUrlAppsScript(estado.config.urlAppsScript);
    if (!val.ok) {
      definirStatusAdmin(val.erro, 'erro');
      mostrarToast(val.erro, 'erro');
      return null;
    }
    if (!navigator.onLine) {
      const msgOff = 'Sem internet no momento. Reconecte para salvar alterações administrativas.';
      definirStatusAdmin(msgOff, 'erro');
      mostrarToast(msgOff, 'erro');
      return null;
    }

    estado.sincronizando = true;
    definirStatusAdmin(msgProgresso, 'carregando');
    try {
      const dados = await requisicaoPostPlanilha(val.url, {
        ...payload,
        professorId: estado.sessao.professorId,
        pin: estado.sessao.pin,
        token: estado.config.chaveAcesso
      });
      definirStatusAdmin(msgSucesso, 'sucesso');
      mostrarToast(msgSucesso, 'sucesso');
      return dados;
    } catch (erro) {
      const msg = traduzirErroRede(erro);
      definirStatusAdmin(msg, 'erro');
      mostrarToast(msg, 'erro');
      return { _erro: msg };
    } finally {
      estado.sincronizando = false;
    }
  }

  async function adminRemoverRegistro(acaoRemover, campoId, idValor, rotuloEntidade, modo) {
    if (!ehAdmin()) return;
    if (modo === 'excluir') {
      if (!confirm(`Excluir definitivamente ${rotuloEntidade}? Esta ação não pode ser desfeita.`)) return;
    } else {
      if (!confirm(`Desativar ${rotuloEntidade}? Os históricos e notas serão preservados.`)) return;
    }

    const payload = { acao: acaoRemover, modo };
    payload[campoId] = idValor;

    const resp = await adminExecutarPost(
      payload,
      modo === 'excluir' ? `Excluindo ${rotuloEntidade}...` : `Desativando ${rotuloEntidade}...`,
      modo === 'excluir' ? `${rotuloEntidade} excluído(a) definitivamente.` : `${rotuloEntidade} desativado(a).`
    );

    if (resp && resp._erro) {
      if (modo === 'excluir' && /vínculo|bloquead|resultado|desativar|histórico/i.test(resp._erro)) {
        mostrarBannerExclusaoBloqueada(resp._erro, { acaoRemover, campoId, idValor, rotuloEntidade });
      }
      return;
    }
    if (resp && resp.ok) {
      await atualizarDadosDaPlanilha({ silencioso: true });
    }
  }

  async function adminSalvarConfigGlobal() {
    const escola = document.getElementById('adm-escola').value.trim();
    const escolaPadraoId = document.getElementById('adm-escola-padrao-id').value.trim() || 'ESC01';
    const bloqueioPadraoProfessor = document.getElementById('adm-bloqueio-padrao').value;
    const professorPodeCriarModelo = document.getElementById('adm-prof-cria-modelo').value;
    const notaCortePadrao = Math.max(0, converterNumLocal(document.getElementById('adm-nota-corte').value, 6.0));
    const cacheSegundos = Math.max(30, Math.min(300, Math.round(converterNumLocal(document.getElementById('adm-cache-segundos').value, 60))));
    const urlDashboardVisual = document.getElementById('adm-url-dashboard').value.trim();
    const novaChave = document.getElementById('adm-nova-chave-acesso').value.trim();

    const cfgPayload = {
      escola,
      escolaPadraoId,
      bloqueioPadraoProfessor,
      professorPodeCriarModelo,
      notaCortePadrao,
      cacheSegundos,
      urlDashboardVisual
    };
    if (novaChave) {
      cfgPayload.atualizarChaveAcesso = true;
      cfgPayload.chaveAcesso = novaChave;
    }

    const resp = await adminExecutarPost(
      { acao: 'salvarConfig', config: cfgPayload },
      'Salvando configurações gerais...',
      'Configurações gerais salvas na Planilha!'
    );
    if (resp && resp.ok) {
      const novaCfg = {
        ...estado.config,
        escola,
        escolaPadraoId,
        bloqueioPadraoProfessor,
        professorPodeCriarModelo,
        notaCortePadrao,
        cacheSegundos,
        urlDashboardVisual
      };
      if (novaChave) {
        novaCfg.chaveAcesso = novaChave;
        document.getElementById('adm-nova-chave-acesso').value = '';
      }
      estado.config = salvarConfig(novaCfg);
      await atualizarDadosDaPlanilha({ silencioso: true });
    }
  }

  async function adminSalvarEscola() {
    const escola = {
      escolaId: document.getElementById('adm-esc-id').value.trim().toUpperCase(),
      nomeEscola: document.getElementById('adm-esc-nome').value.trim(),
      codigo: document.getElementById('adm-esc-codigo').value.trim(),
      ativa: document.getElementById('adm-esc-ativa').value
    };
    if (!escola.nomeEscola) {
      mostrarToast('Informe o Nome da Escola.', 'erro');
      return;
    }
    const resp = await adminExecutarPost(
      { acao: 'salvarEscola', escola },
      'Salvando escola...',
      `Escola "${escola.nomeEscola}" salva!`
    );
    if (resp && resp.ok) {
      document.getElementById('adm-form-escola-box').classList.add('oculto');
      await atualizarDadosDaPlanilha({ silencioso: true });
    }
  }

  async function adminSalvarTurma() {
    const turma = {
      turmaId: document.getElementById('adm-tur-id').value.trim().toUpperCase(),
      escolaId: document.getElementById('adm-tur-escola').value.trim() || estado.config.escolaPadraoId || 'ESC01',
      nomeTurma: document.getElementById('adm-tur-nome').value.trim(),
      anoSerie: document.getElementById('adm-tur-ano').value.trim(),
      turno: document.getElementById('adm-tur-turno').value.trim(),
      ativa: document.getElementById('adm-tur-ativa').value
    };
    if (!turma.nomeTurma) {
      mostrarToast('Informe o Nome da Turma.', 'erro');
      return;
    }
    const nomeOriginal = document.getElementById('adm-tur-nome-original').value.trim();
    const atualizarVinculos =
      Boolean(nomeOriginal && nomeOriginal !== turma.nomeTurma) &&
      document.getElementById('adm-tur-propagar').checked;

    const resp = await adminExecutarPost(
      { acao: 'salvarTurma', turma, atualizarVinculos },
      'Salvando turma...',
      `Turma "${turma.nomeTurma}" salva!`
    );
    if (resp && resp.ok) {
      document.getElementById('adm-form-turma-box').classList.add('oculto');
      await atualizarDadosDaPlanilha({ silencioso: true });
    }
  }

  async function adminSalvarDisciplina() {
    const disciplina = {
      disciplinaId: document.getElementById('adm-disc-id').value.trim().toUpperCase(),
      nomeDisciplina: document.getElementById('adm-disc-nome').value.trim(),
      ativa: document.getElementById('adm-disc-ativa').value
    };
    if (!disciplina.nomeDisciplina) {
      mostrarToast('Informe o Nome da Disciplina.', 'erro');
      return;
    }
    const nomeOriginal = document.getElementById('adm-disc-nome-original').value.trim();
    const atualizarVinculos =
      Boolean(nomeOriginal && nomeOriginal !== disciplina.nomeDisciplina) &&
      document.getElementById('adm-disc-propagar').checked;

    const resp = await adminExecutarPost(
      { acao: 'salvarDisciplina', disciplina, atualizarVinculos },
      'Salvando disciplina...',
      `Disciplina "${disciplina.nomeDisciplina}" salva!`
    );
    if (resp && resp.ok) {
      document.getElementById('adm-form-disc-box').classList.add('oculto');
      await atualizarDadosDaPlanilha({ silencioso: true });
    }
  }

  async function adminSalvarProfessor() {
    const profId = document.getElementById('adm-prof-id').value.trim().toUpperCase();
    const nome = document.getElementById('adm-prof-nome').value.trim();
    const novoPin = document.getElementById('adm-prof-pin').value.trim();
    const papel = document.getElementById('adm-prof-papel').value;
    const ativo = document.getElementById('adm-prof-ativo').value;
    const observacao = document.getElementById('adm-prof-obs').value.trim();

    if (!profId || !nome) {
      mostrarToast('Informe o ID e o Nome do usuário.', 'erro');
      return;
    }

    // Coleta EscolaIDs dos checkboxes
    const checksEsc = Array.from(document.querySelectorAll('#adm-prof-escolas-checks input[type="checkbox"]:checked')).map(
      (c) => c.value
    );
    const escolaIds = checksEsc.includes('TODAS')
      ? 'TODAS'
      : checksEsc.length > 0
        ? checksEsc.join(', ')
        : papel === 'Admin' || papel === 'Diretor'
          ? 'TODAS'
          : estado.config.escolaPadraoId || 'ESC01';

    // Coleta DisciplinasLista dos checkboxes em ordem alfabética
    const checksDisc = ordenarPtBr(
      Array.from(document.querySelectorAll('#adm-prof-disc-checks input[type="checkbox"]:checked')).map((c) => c.value)
    );
    const disciplinasLista = checksDisc.join(', ');
    const disciplina = checksDisc[0] || '';

    const prof = {
      professorId: profId,
      nome,
      disciplina,
      disciplinasLista,
      escolaIds,
      novoPin,
      papel,
      ativo,
      observacao
    };

    const resp = await adminExecutarPost(
      { acao: 'salvarProfessor', professor: prof },
      `Salvando usuário ${profId}...`,
      `Usuário ${profId} (${nome}) salvo!`
    );

    if (resp && resp.ok) {
      if (novoPin && estado.sessao && estado.sessao.professorId.toUpperCase() === profId) {
        estado.sessao.pin = novoPin;
        salvarSessao(estado.sessao);
      }
      document.getElementById('adm-prof-pin').value = '';
      document.getElementById('adm-form-prof-box').classList.add('oculto');
      await atualizarDadosDaPlanilha({ silencioso: true });
    }
  }

  async function adminSalvarAtribuicao() {
    const profId = document.getElementById('adm-atr-prof').value.trim().toUpperCase();
    const profObj = estado.professores.find((p) => p.professorId.toUpperCase() === profId);
    const atribuicao = {
      atribuicaoId: document.getElementById('adm-atr-id').value.trim().toUpperCase(),
      escolaId: document.getElementById('adm-atr-escola').value.trim() || estado.config.escolaPadraoId || 'ESC01',
      professorId: profId,
      professorNome: profObj ? profObj.nome : profId,
      disciplina: document.getElementById('adm-atr-disc').value.trim(),
      turma: document.getElementById('adm-atr-turma').value.trim(),
      ativa: document.getElementById('adm-atr-ativa').value,
      observacao: document.getElementById('adm-atr-obs').value.trim()
    };
    if (!atribuicao.professorId || !atribuicao.disciplina) {
      mostrarToast('Selecione o Professor e a Disciplina da atribuição.', 'erro');
      return;
    }

    const resp = await adminExecutarPost(
      { acao: 'salvarAtribuicao', atribuicao },
      'Salvando atribuição...',
      'Atribuição salva com sucesso!'
    );
    if (resp && resp.ok) {
      document.getElementById('adm-form-atr-box').classList.add('oculto');
      await atualizarDadosDaPlanilha({ silencioso: true });
    }
  }

  async function adminSalvarAlunoIndividual() {
    const aluno = {
      id: document.getElementById('adm-alu-id').value.trim().toUpperCase(),
      escolaId: document.getElementById('adm-alu-escola').value.trim() || estado.config.escolaPadraoId || 'ESC01',
      nome: document.getElementById('adm-alu-nome').value.trim(),
      turma: document.getElementById('adm-alu-turma').value.trim(),
      ativo: document.getElementById('adm-alu-ativo').value
    };
    if (!aluno.nome || !aluno.turma) {
      mostrarToast('Informe o Nome e a Turma do aluno.', 'erro');
      return;
    }
    const resp = await adminExecutarPost(
      { acao: 'salvarAluno', aluno },
      'Salvando aluno...',
      `Aluno "${aluno.nome}" salvo!`
    );
    if (resp && resp.ok) {
      document.getElementById('adm-form-alu-box').classList.add('oculto');
      await atualizarDadosDaPlanilha({ silencioso: true });
    }
  }

  async function adminImportarAlunosLoteServidor() {
    const escolaId = document.getElementById('adm-lote-escola').value.trim() || estado.config.escolaPadraoId || 'ESC01';
    const turma = document.getElementById('adm-lote-turma').value.trim();
    const texto = document.getElementById('adm-lote-texto').value;
    const linhas = texto
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (!turma) {
      mostrarToast('Selecione a Turma de destino.', 'erro');
      return;
    }
    if (linhas.length === 0) {
      mostrarToast('Cole pelo menos um nome (um aluno por linha).', 'erro');
      return;
    }

    const resp = await adminExecutarPost(
      { acao: 'salvarAlunosEmLote', escolaId, turma, texto },
      `Importando ${linhas.length} aluno(s) na turma ${turma}...`,
      `Importação concluída para a turma ${turma}!`
    );
    if (resp && resp.ok) {
      const resumo = `${resp.adicionados || 0} adicionado(s)${resp.ignoradosDuplicados ? `, ${resp.ignoradosDuplicados} duplicado(s) ignorado(s)` : ''}.`;
      definirStatusAdmin(`Turma ${turma}: ${resumo}`, 'sucesso');
      document.getElementById('adm-lote-texto').value = '';
      document.getElementById('adm-lote-contagem').textContent = '0 alunos prontos para importar';
      document.getElementById('adm-form-alu-lote-box').classList.add('oculto');
      await atualizarDadosDaPlanilha({ silencioso: true });
    }
  }

  async function adminSalvarModelo() {
    const modelo = {
      modeloId: document.getElementById('adm-mod-id').value.trim().toUpperCase(),
      escolaId: document.getElementById('adm-mod-escola').value.trim() || estado.config.escolaPadraoId || 'ESC01',
      nomeModelo: document.getElementById('adm-mod-nome').value.trim(),
      professorId: document.getElementById('adm-mod-prof').value.trim() || 'ADMIN',
      disciplina: document.getElementById('adm-mod-disc').value.trim(),
      numQuestoes: Math.max(5, Math.min(30, parseInt(document.getElementById('adm-mod-questoes').value, 10) || 10)),
      numAlternativas: parseInt(document.getElementById('adm-mod-alts').value, 10) === 5 ? 5 : 4,
      layoutA4: parseInt(document.getElementById('adm-mod-layout').value, 10) || 1,
      notaMaxima: Math.max(0.5, converterNumLocal(document.getElementById('adm-mod-nota').value, 10)),
      ativo: document.getElementById('adm-mod-ativo').value
    };
    if (!modelo.nomeModelo) {
      mostrarToast('Informe o Nome do Modelo.', 'erro');
      return;
    }
    const resp = await adminExecutarPost(
      { acao: 'salvarModelo', modelo },
      'Salvando modelo de gabarito...',
      `Modelo "${modelo.nomeModelo}" salvo!`
    );
    if (resp && resp.ok) {
      document.getElementById('adm-form-mod-box').classList.add('oculto');
      await atualizarDadosDaPlanilha({ silencioso: true });
    }
  }

  async function adminSalvarAvaliacaoEGabarito() {
    const avPayload = {
      avaliacaoId: document.getElementById('adm-av-id').value.trim(),
      escolaId: document.getElementById('adm-av-escola').value.trim() || estado.config.escolaPadraoId || 'ESC01',
      professorId: document.getElementById('adm-av-prof').value.trim(),
      disciplina: document.getElementById('adm-av-disciplina').value.trim(),
      turma: document.getElementById('adm-av-turma').value.trim(),
      bimestre: document.getElementById('adm-av-bimestre').value.trim(),
      modeloId: document.getElementById('adm-av-modelo').value.trim(),
      nomeAvaliacao: document.getElementById('adm-av-nome').value.trim(),
      dataAplicacao: document.getElementById('adm-av-data').value.trim(),
      numQuestoes: Math.max(5, Math.min(30, parseInt(document.getElementById('adm-av-questoes').value, 10) || 10)),
      numAlternativas: parseInt(document.getElementById('adm-av-alternativas').value, 10) === 5 ? 5 : 4,
      notaMaxima: Math.max(0.5, converterNumLocal(document.getElementById('adm-av-nota-max').value, 10)),
      bloqueada: document.getElementById('adm-av-bloqueada').value,
      ativa: document.getElementById('adm-av-ativa').value
    };

    if (!avPayload.nomeAvaliacao || !avPayload.turma) {
      mostrarToast('Preencha o Nome da Avaliação e a Turma.', 'erro');
      return;
    }

    const gabaritoEnviar = {};
    for (let q = 1; q <= avPayload.numQuestoes; q++) {
      const k = String(q);
      if (estado.admin.gabaritoFormAtual[k]) gabaritoEnviar[k] = estado.admin.gabaritoFormAtual[k];
    }

    const resp = await adminExecutarPost(
      {
        acao: 'salvarAvaliacao',
        avaliacaoId: avPayload.avaliacaoId,
        avaliacao: avPayload,
        gabarito: gabaritoEnviar
      },
      'Salvando avaliação e gabarito...',
      'Avaliação e gabarito salvos na Planilha!'
    );

    if (resp && resp.ok && resp.avaliacaoId) {
      estado.avaliacaoAtivaId = resp.avaliacaoId;
      localStorage.setItem(CHAVES_STORAGE.AVALIACAO_ATIVA, resp.avaliacaoId);
      document.getElementById('adm-form-av-box').classList.add('oculto');
      await atualizarDadosDaPlanilha({ silencioso: true });
    }
  }

  async function adminSalvarGabaritoAbaConfigurar() {
    const av = obterAvaliacaoAtiva();
    if (!av) return;
    const gabarito = obterGabaritoRespostasSimplesAtivo();
    const resp = await executarPostAutenticado(
      { acao: 'salvarGabarito', avaliacaoId: av.avaliacaoId, gabarito },
      'Salvando gabarito na Planilha...',
      `Gabarito de ${av.avaliacaoId} salvo!`
    );
    if (resp) await atualizarDadosDaPlanilha({ silencioso: true });
  }

  async function adminAlternarBloqueioPorId(avaliacaoId, bloqueadaAtual) {
    const novoEstado = bloqueadaAtual === 'SIM' ? 'NAO' : 'SIM';
    const resp = await adminExecutarPost(
      { acao: 'alternarBloqueioAvaliacao', avaliacaoId, bloqueada: novoEstado },
      'Atualizando bloqueio...',
      novoEstado === 'SIM' ? `Avaliação ${avaliacaoId} bloqueada.` : `Avaliação ${avaliacaoId} desbloqueada.`
    );
    if (resp && resp.ok) await atualizarDadosDaPlanilha({ silencioso: true });
  }

  async function adminReativarRegistro(tipo, obj) {
    if (!ehAdmin() || !obj) return;
    let payload = null;
    if (tipo === 'escola') payload = { acao: 'salvarEscola', escola: { ...obj, ativa: 'SIM' } };
    else if (tipo === 'turma') payload = { acao: 'salvarTurma', turma: { ...obj, ativa: 'SIM' }, atualizarVinculos: false };
    else if (tipo === 'disciplina') payload = { acao: 'salvarDisciplina', disciplina: { ...obj, ativa: 'SIM' }, atualizarVinculos: false };
    else if (tipo === 'professor') payload = { acao: 'salvarProfessor', professor: { ...obj, ativo: 'SIM', novoPin: '' } };
    else if (tipo === 'atribuicao') payload = { acao: 'salvarAtribuicao', atribuicao: { ...obj, ativa: 'SIM' } };
    else if (tipo === 'aluno') payload = { acao: 'salvarAluno', aluno: { ...obj, ativo: 'SIM' } };
    else if (tipo === 'modelo') payload = { acao: 'salvarModelo', modelo: { ...obj, ativo: 'SIM' } };
    else if (tipo === 'avaliacao') {
      payload = {
        acao: 'salvarAvaliacao',
        avaliacaoId: obj.avaliacaoId,
        avaliacao: { ...obj, ativa: 'SIM' },
        gabarito: obterGabaritoRespostasSimplesPorId(obj.avaliacaoId)
      };
    }
    if (!payload) return;
    const resp = await adminExecutarPost(payload, 'Reativando registro...', 'Registro reativado!');
    if (resp && resp.ok) await atualizarDadosDaPlanilha({ silencioso: true });
  }

  async function adminSalvarAlunosTurmaNaPlanilha() {
    const av = obterAvaliacaoAtiva();
    const turma = av ? String(av.turma || '').trim() : '';
    if (!turma) {
      mostrarToast('Defina a Turma na avaliação ativa antes de salvar.', 'erro');
      return;
    }
    const alunosDaTurma = obterAlunosDaTurmaAtiva();
    const resp = await executarPostAutenticado(
      {
        acao: 'salvarAlunosTurma',
        escolaId: av.escolaId || estado.config.escolaPadraoId || 'ESC01',
        turma,
        alunos: alunosDaTurma
      },
      `Salvando alunos da turma ${turma}...`,
      `Alunos da turma ${turma} salvos!`
    );
    if (resp) await atualizarDadosDaPlanilha({ silencioso: true });
  }

  // ============================================================================
  // 7. NAVEGAÇÃO ADAPTADA POR PERFIL (PROFESSOR, DIRETOR, ADMIN)
  // ============================================================================

  function abasPermitidasParaPerfil(papel) {
    if (papel === 'Diretor') return ['gestao', 'resultados'];
    if (papel === 'Admin') return ['corrigir', 'painel', 'folha', 'resultados', 'configurar', 'admin'];
    if (papel === 'Professor' || papel === 'Local') {
      return ['corrigir', 'painel', 'folha', 'resultados', 'configurar'];
    }
    return ['configurar'];
  }

  function atualizarNavegacaoPorPerfil() {
    const papel = obterPapelAtual();
    const nav = document.getElementById('nav-inferior');
    if (nav) {
      nav.classList.toggle('oculto', papel === 'Desconectado');
    }

    document.querySelectorAll('.nav-item').forEach((btn) => {
      const perfis = String(btn.dataset.perfis || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      btn.classList.toggle('oculto', !perfis.includes(papel));
    });

    const permitidas = abasPermitidasParaPerfil(papel);
    if (!permitidas.includes(estado.abaAtual)) {
      trocarAba(permitidas[0]);
    }
  }

  function trocarAba(nomeAba) {
    const papel = obterPapelAtual();
    const permitidas = abasPermitidasParaPerfil(papel);
    const destino = permitidas.includes(nomeAba) ? nomeAba : permitidas[0];

    if (estado.abaAtual === 'corrigir' && destino !== 'corrigir') {
      fecharCameraAoVivo();
    }

    estado.abaAtual = destino;
    document.querySelectorAll('.aba-tela').forEach((sec) => {
      sec.classList.toggle('ativa', sec.id === `aba-${destino}`);
    });
    document.querySelectorAll('.nav-item').forEach((btn) => {
      const ativo = btn.dataset.irAba === destino;
      btn.classList.toggle('ativo', ativo);
      if (ativo) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });

    if (destino === 'folha') {
      renderizarControlesFolha();
      atualizarFolhaA4();
    } else if (destino === 'corrigir') {
      atualizarTelaCorrigirCabecalho();
    } else if (destino === 'painel') {
      renderizarPainelDocente();
    } else if (destino === 'gestao') {
      renderizarPainelGestao();
      if (!estado.resumoGestao && navigator.onLine) {
        carregarResumoGestaoServidor({ silencioso: true });
      }
    } else if (destino === 'resultados') {
      if (ehDiretor() && estado.gestaoResultados.length === 0 && navigator.onLine) {
        carregarResultadosDiretorServidor({ resetar: true, silencioso: true });
      }
      renderizarResultados();
    } else if (destino === 'admin') {
      renderizarPainelAdmin();
    }

    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function renderizarTudo() {
    atualizarNavegacaoPorPerfil();
    renderizarCabecalhoApp();
    renderizarCardAcesso();
    renderizarAvaliacaoAtivaEGabarito();
    renderizarModelosGabarito();
    renderizarListaAlunos();
    renderizarPainelAdmin();
    atualizarTelaCorrigirCabecalho();
    renderizarControlesFolha();
    renderizarPainelDocente();
    renderizarPainelGestao();
    renderizarResultados();
    if (estado.abaAtual === 'folha') atualizarFolhaA4();
  }

  function renderizarCabecalhoApp() {
    const av = obterAvaliacaoAtiva();
    const elSub = document.getElementById('subtitulo-prova-ativa');
    if (ehDiretor()) {
      elSub.textContent = `${estado.config.escola || 'ETIDFG'} • Painel Gestão (Somente leitura)`;
    } else if (av && estado.sessao) {
      const ult = av.numAlternativas === 5 ? 'E' : 'D';
      elSub.textContent = `${av.turma || 'Sem turma'} • ${av.nomeAvaliacao || av.avaliacaoId} • ${av.numQuestoes}q (A–${ult})`;
    } else if (estado.sessao) {
      elSub.textContent = estado.config.escola || 'Pronto para começar';
    } else {
      elSub.textContent = 'Entre com seu usuário e PIN para começar';
    }

    const badgeUser = document.getElementById('badge-usuario-ativo');
    const btnTrocar = document.getElementById('btn-trocar-usuario-topo');
    if (estado.sessao) {
      const textoBadge = ehAdmin()
        ? 'ADMIN'
        : ehDiretor()
          ? 'DIRETOR(A)'
          : ehModoLocal()
            ? 'Modo Local'
            : estado.sessao.nome;
      badgeUser.textContent = textoBadge;
      badgeUser.classList.toggle('admin', ehAdmin());
      badgeUser.classList.toggle('diretor', ehDiretor());
      btnTrocar.classList.remove('oculto');
    } else {
      badgeUser.textContent = 'Desconectado';
      badgeUser.classList.remove('admin', 'diretor');
      btnTrocar.classList.add('oculto');
    }

    const badgeNav = document.getElementById('badge-nav-resultados');
    if (ehDiretor()) {
      badgeNav.classList.add('oculto');
    } else {
      const pendentes = estado.resultados.filter((r) => !r.sincronizado).length;
      badgeNav.textContent = String(pendentes);
      badgeNav.classList.toggle('oculto', pendentes === 0);
    }
  }

  function renderizarCamposLoginEscolasEProfessores() {
    const campoEsc = document.getElementById('campo-login-escola');
    const selEsc = document.getElementById('login-select-escola');
    const escolasAtivas = estado.escolas.filter((e) => e.ativa !== 'NAO');

    if (escolasAtivas.length > 1) {
      campoEsc.classList.remove('oculto');
      const antEsc = selEsc.value;
      selEsc.innerHTML =
        '<option value="">Todas as escolas</option>' +
        escolasAtivas
          .map((e) => `<option value="${escaparHtml(e.escolaId)}">${escaparHtml(e.nomeEscola)}</option>`)
          .join('');
      if (antEsc) selEsc.value = antEsc;
    } else {
      campoEsc.classList.add('oculto');
      selEsc.value = '';
    }

    const escFiltro = selEsc.value;
    const select = document.getElementById('login-select-professor');
    const anterior = select.value;
    const opcoes = ['<option value="">— Selecione seu nome —</option>'];

    estado.professores
      .filter((p) => p.ativo !== 'NAO')
      .filter((p) => {
        if (!escFiltro) return true;
        const ids = String(p.escolaIds || 'TODAS').toUpperCase();
        return ids === 'TODAS' || ids.split(',').map((s) => s.trim()).includes(escFiltro.toUpperCase());
      })
      .forEach((p) => {
        const desc = p.disciplina ? `${p.nome} — ${p.disciplina}` : p.nome;
        opcoes.push(`<option value="${escaparHtml(p.professorId)}">${escaparHtml(desc)}</option>`);
      });

    select.innerHTML = opcoes.join('');
    if (anterior) select.value = anterior;
  }

  function renderizarCardAcesso() {
    document.getElementById('cfg-url-apps-script').value = estado.config.urlAppsScript;
    document.getElementById('cfg-chave-acesso').value = estado.config.chaveAcesso;
    document.getElementById('cfg-url-sessao').value = estado.config.urlAppsScript;
    document.getElementById('cfg-chave-sessao').value = estado.config.chaveAcesso;
    document.getElementById('cfg-auto-atualizar').checked = estado.config.autoAtualizarPlanilha;
    renderizarCamposLoginEscolasEProfessores();

    const logado = Boolean(estado.sessao);
    const areaLogin = document.getElementById('area-login');
    const areaSessao = document.getElementById('area-sessao-ativa');
    const badgePapel = document.getElementById('badge-papel-acesso');
    const tituloAcesso = document.getElementById('titulo-card-acesso');
    const subAcesso = document.getElementById('subtitulo-acesso');
    const btnPuxar = document.getElementById('btn-puxar-planilha');

    // Esconde cards internos de Configurar quando ainda não está logado
    const mostrarCardsConfig = logado && !ehDiretor();
    document.getElementById('card-avaliacao-ativa').classList.toggle('oculto', !mostrarCardsConfig);
    document.getElementById('card-modelos-gabarito').classList.toggle('oculto', !mostrarCardsConfig);
    document.getElementById('card-gabarito-oficial').classList.toggle('oculto', !mostrarCardsConfig);
    document.getElementById('card-alunos-turma').classList.toggle('oculto', !mostrarCardsConfig);

    if (!logado) {
      areaLogin.classList.remove('oculto');
      areaSessao.classList.add('oculto');
      badgePapel.textContent = 'Entrar';
      tituloAcesso.textContent = estado.config.escola ? estado.config.escola : 'Entrar no Gabarito Fácil';
      subAcesso.textContent = 'Selecione seu nome e digite seu PIN';
      document.getElementById('detalhes-conexao-login').open = !estado.config.urlAppsScript;
    } else {
      areaLogin.classList.add('oculto');
      areaSessao.classList.remove('oculto');
      tituloAcesso.textContent = 'Minha Conta';
      subAcesso.textContent = estado.config.escola || 'Sessão ativa neste celular';
      badgePapel.textContent = ehAdmin()
        ? 'Administrador'
        : ehDiretor()
          ? 'Diretor'
          : ehModoLocal()
            ? 'Modo Local'
            : 'Professor';
      document.getElementById('sessao-usuario-nome').textContent = estado.sessao.nome;
      document.getElementById('sessao-usuario-detalhe').textContent = ehAdmin()
        ? `${estado.sessao.professorId} • Acesso total`
        : ehDiretor()
          ? `${estado.sessao.professorId} • Somente leitura global`
          : ehModoLocal()
            ? 'Salvo no celular (sem internet)'
            : `${estado.sessao.disciplinasLista || estado.sessao.disciplina || 'Docente'} • Salvo no celular`;
      btnPuxar.classList.toggle('oculto', ehModoLocal());
    }
  }

  function renderizarAvaliacaoAtivaEGabarito() {
    if (!estado.sessao || ehDiretor()) return;

    // Filtros rápidos de Atribuições em Configurar (Professor)
    const boxFiltrosAtr = document.getElementById('box-filtros-atribuicao-config');
    const selDiscCfg = document.getElementById('cfg-filtro-disciplina');
    const selTurmaCfg = document.getElementById('cfg-filtro-turma');

    if (ehProfessor() && estado.atribuicoes.length > 0) {
      boxFiltrosAtr.classList.remove('oculto');
      const discs = obterDisciplinasDoProfessor();
      selDiscCfg.innerHTML =
        '<option value="">Todas as minhas disciplinas</option>' +
        discs.map((d) => `<option value="${escaparHtml(d)}">${escaparHtml(d)}</option>`).join('');
      selDiscCfg.value = discs.includes(estado.filtrosConfig.disciplina) ? estado.filtrosConfig.disciplina : '';
      estado.filtrosConfig.disciplina = selDiscCfg.value;

      const turmas = obterTurmasDoProfessor(estado.filtrosConfig.disciplina);
      selTurmaCfg.innerHTML =
        '<option value="">Todas as minhas turmas</option>' +
        turmas.map((t) => `<option value="${escaparHtml(t)}">${escaparHtml(t)}</option>`).join('');
      selTurmaCfg.value = turmas.includes(estado.filtrosConfig.turma) ? estado.filtrosConfig.turma : '';
      estado.filtrosConfig.turma = selTurmaCfg.value;
    } else {
      boxFiltrosAtr.classList.add('oculto');
    }

    const select = document.getElementById('select-avaliacao-ativa');
    const avalsFiltradas = estado.avaliacoes.filter((a) => {
      if (estado.filtrosConfig.disciplina && a.disciplina !== estado.filtrosConfig.disciplina) return false;
      if (estado.filtrosConfig.turma && a.turma !== estado.filtrosConfig.turma) return false;
      return true;
    });
    const listaExibir = avalsFiltradas.length > 0 ? avalsFiltradas : estado.avaliacoes;
    const av = obterAvaliacaoAtiva();

    if (listaExibir.length === 0) {
      select.innerHTML = '<option value="">— Nenhuma avaliação disponível —</option>';
    } else {
      select.innerHTML = listaExibir
        .map((a) => {
          const icone = a.bloqueada === 'SIM' ? '🔒' : '🔓';
          const status = a.ativa === 'NAO' ? ' [Inativa]' : '';
          const bim = a.bimestre ? ` • ${a.bimestre}` : '';
          return `<option value="${escaparHtml(a.avaliacaoId)}">${icone} ${escaparHtml(a.disciplina || '')} • ${escaparHtml(a.turma || 'Sem turma')} • ${escaparHtml(a.nomeAvaliacao)}${escaparHtml(bim)}${status}</option>`;
        })
        .join('');
      if (av && listaExibir.some((a) => a.avaliacaoId === av.avaliacaoId)) {
        select.value = av.avaliacaoId;
      }
    }

    const boxLocal = document.getElementById('box-campos-modo-local');
    const resumoGrid = document.getElementById('resumo-avaliacao-ativa');
    if (ehModoLocal() && av) {
      boxLocal.classList.remove('oculto');
      resumoGrid.classList.add('oculto');
      document.getElementById('local-escola').value = estado.config.escola;
      document.getElementById('local-professor').value = estado.sessao.nome;
      document.getElementById('local-disciplina').value = av.disciplina;
      document.getElementById('local-turma').value = av.turma;
      document.getElementById('local-avaliacao').value = av.nomeAvaliacao;
      document.getElementById('local-num-questoes').value = av.numQuestoes;
      document.getElementById('local-nota-maxima').value = av.notaMaxima;
      document.querySelectorAll('[data-local-alts]').forEach((b) => {
        b.classList.toggle('ativo', parseInt(b.dataset.localAlts, 10) === av.numAlternativas);
      });
    } else {
      boxLocal.classList.add('oculto');
      resumoGrid.classList.remove('oculto');
      if (av) {
        const nomeProf = obterNomeProfessorPorId(av.professorId);
        const ultLetra = av.numAlternativas === 5 ? 'E' : 'D';
        resumoGrid.innerHTML = `
          <div class="resumo-aval-item"><span>Disciplina</span><strong>${escaparHtml(av.disciplina || '—')}</strong></div>
          <div class="resumo-aval-item"><span>Turma</span><strong>${escaparHtml(av.turma || '—')}</strong></div>
          <div class="resumo-aval-item"><span>Bimestre</span><strong>${escaparHtml(av.bimestre || '—')}</strong></div>
          <div class="resumo-aval-item"><span>Professor</span><strong>${escaparHtml(nomeProf)}</strong></div>
          <div class="resumo-aval-item"><span>Formato</span><strong>${av.numQuestoes}q • A–${ultLetra}</strong></div>
          <div class="resumo-aval-item"><span>Nota Máx.</span><strong>${formatarNotaBR(av.notaMaxima)}</strong></div>
        `;
      } else {
        resumoGrid.innerHTML =
          '<div class="estado-vazio">Nenhuma avaliação cadastrada ainda para este perfil. Peça ao Administrador para criar na planilha ou use os Modelos na aba Folha.</div>';
      }
    }

    // Trava anti-acidente
    const badgeTrava = document.getElementById('badge-trava-avaliacao');
    const barraProf = document.getElementById('barra-bloqueio-professor');
    const txtProf = document.getElementById('texto-bloqueio-professor');
    const btnDesbloq = document.getElementById('btn-desbloquear-prof');
    const btnSalvarProf = document.getElementById('btn-salvar-gab-prof');
    const btnTravarProf = document.getElementById('btn-travar-prof');
    const rodapeAdmin = document.getElementById('rodape-salvar-gabarito-admin');
    const btnLimparGab = document.getElementById('btn-limpar-gabarito');

    barraProf.classList.add('oculto');
    btnDesbloq.classList.add('oculto');
    btnSalvarProf.classList.add('oculto');
    btnTravarProf.classList.add('oculto');
    rodapeAdmin.classList.add('oculto');

    const editavel = podeEditarGabaritoAtual();
    btnLimparGab.classList.toggle('oculto', !editavel);

    if (ehAdmin()) {
      badgeTrava.textContent = '🛡️ Modo Admin';
      if (av) rodapeAdmin.classList.remove('oculto');
    } else if (ehModoLocal()) {
      badgeTrava.textContent = 'Modo Local';
    } else if (ehProfessor() && av) {
      barraProf.classList.remove('oculto');
      if (av.bloqueada === 'SIM') {
        badgeTrava.textContent = '🔒 Bloqueada';
        txtProf.innerHTML = '<strong>🔒 Gabarito bloqueado pelo Administrador — somente leitura.</strong>';
      } else if (!estado.professorDesbloqueouEdicao) {
        badgeTrava.textContent = '🔒 Protegida';
        txtProf.innerHTML = '<strong>🔒 Somente leitura (anti-acidente).</strong> Para editar, desbloqueie abaixo.';
        btnDesbloq.classList.remove('oculto');
      } else {
        badgeTrava.textContent = '🔓 Editando';
        txtProf.innerHTML = '<strong>🔓 Edição liberada:</strong> marque o gabarito e toque em Salvar Gabarito.';
        btnSalvarProf.classList.remove('oculto');
        btnTravarProf.classList.remove('oculto');
      }
    } else {
      badgeTrava.textContent = 'Somente leitura';
    }

    renderizarGradeGabaritoOficial();
  }

  function renderizarGradeGabaritoOficial() {
    const container = document.getElementById('grade-gabarito-oficial');
    const av = obterAvaliacaoAtiva();
    if (!av) {
      container.innerHTML = '<div class="estado-vazio">Nenhuma avaliação selecionada para exibir o gabarito oficial.</div>';
      document.getElementById('resumo-gabarito-oficial').textContent = '0 questões';
      return;
    }

    const editavel = podeEditarGabaritoAtual();
    const letras = OMR.LETRAS.slice(0, av.numAlternativas);
    const respostasAtuais = obterGabaritoRespostasSimplesAtivo();
    let preenchidas = 0;
    const html = [];

    for (let q = 1; q <= av.numQuestoes; q++) {
      const k = String(q);
      const selecionada = respostasAtuais[k] || '';
      if (selecionada) preenchidas++;

      const botoes = letras
        .map((letra) => {
          const ativa = selecionada === letra ? 'selecionada' : '';
          const dis = editavel ? '' : 'disabled';
          return `<button type="button" class="bolinha-btn ${ativa}" data-gab-q="${q}" data-gab-letra="${letra}" ${dis} aria-pressed="${selecionada === letra}">${letra}</button>`;
        })
        .join('');

      html.push(`
        <div class="linha-gabarito-v2 ${editavel ? '' : 'travada'}">
          <span class="num-questao-tag">Q${String(q).padStart(2, '0')}</span>
          <div class="grupo-bolinhas-ui">${botoes}</div>
        </div>
      `);
    }

    container.innerHTML = html.join('');
    document.getElementById('resumo-gabarito-oficial').textContent =
      `${preenchidas} de ${av.numQuestoes} questões preenchidas`;
  }

  function renderizarModelosGabarito() {
    if (!estado.sessao || ehDiretor()) return;
    const modelos = obterModelosDisponiveis();
    const container = document.getElementById('lista-modelos-gabarito');
    document.getElementById('badge-qtd-modelos').textContent =
      modelos.length === 1 ? '1 modelo' : `${modelos.length} modelos`;

    const podeCriar = podeCriarEditarModelos();
    const detCriar = document.getElementById('detalhes-criar-modelo');
    detCriar.classList.toggle('oculto', !podeCriar);

    // Preenche opções de disciplina no formulário de modelo (filtradas pelas Atribuições)
    const selDiscMod = document.getElementById('mod-disciplina');
    if (selDiscMod) {
      const ant = selDiscMod.value;
      const discs = obterDisciplinasDoProfessor();
      selDiscMod.innerHTML =
        '<option value="">Qualquer disciplina</option>' +
        discs.map((d) => `<option value="${escaparHtml(d)}">${escaparHtml(d)}</option>`).join('');
      if (ant) selDiscMod.value = ant;
    }

    container.innerHTML = modelos
      .map((m) => {
        const ativo = estado.modeloAtivoId === m.modeloId ? 'ativo' : '';
        const ult = m.numAlternativas === 5 ? 'E' : 'D';
        const podeEditarEste =
          podeCriar && (ehAdmin() || m.podeEditar === true || m.professorId === (estado.sessao && estado.sessao.professorId));
        return `
          <div class="item-modelo-ui ${ativo}">
            <div class="item-modelo-info">
              <strong>${escaparHtml(m.nomeModelo)}</strong>
              <small>${m.numQuestoes}q • A–${ult} • ${m.layoutA4}×A4 • Nota ${formatarUmDecimalBR(m.notaMaxima)}${m.disciplina ? ' • ' + escaparHtml(m.disciplina) : ''}</small>
            </div>
            <div class="item-modelo-acoes">
              <button type="button" class="btn btn-secundario btn-pequeno" data-usar-modelo="${escaparHtml(m.modeloId)}">${ativo ? 'Em uso' : 'Usar'}</button>
              ${
                podeEditarEste
                  ? `<button type="button" class="btn btn-fantasma btn-pequeno" data-editar-modelo="${escaparHtml(m.modeloId)}">Editar</button>
                     <button type="button" class="btn btn-perigo-suave btn-pequeno" data-desativar-modelo="${escaparHtml(m.modeloId)}">Desativar</button>`
                  : ''
              }
            </div>
          </div>
        `;
      })
      .join('');
  }

  function aplicarModeloSelecionado(modeloId) {
    estado.modeloAtivoId = modeloId || '';
    if (estado.modeloAtivoId) {
      localStorage.setItem(CHAVES_STORAGE.MODELO_ATIVO, estado.modeloAtivoId);
    } else {
      localStorage.removeItem(CHAVES_STORAGE.MODELO_ATIVO);
    }

    const mod = obterModeloAtivo();
    if (mod) {
      estado.modoFolha = layoutNumeroParaModo(mod.layoutA4);
      atualizarBotoesModoFolhaUI();
      if (ehModoLocal()) {
        const av = obterAvaliacaoAtiva();
        if (av) {
          av.numQuestoes = mod.numQuestoes;
          av.numAlternativas = mod.numAlternativas;
          av.notaMaxima = mod.notaMaxima;
          salvarListaCache(CHAVES_STORAGE.AVALIACOES, estado.avaliacoes);
        }
      }
      mostrarToast(`Modelo "${mod.nomeModelo}" aplicado!`, 'sucesso');
    }

    renderizarModelosGabarito();
    renderizarControlesFolha();
    atualizarFolhaA4();
  }

  function renderizarListaAlunos() {
    if (!estado.sessao || ehDiretor()) return;
    const av = obterAvaliacaoAtiva();
    const turmaNome = av && av.turma ? av.turma : 'Geral';
    const alunosTurma = obterAlunosDaTurmaAtiva();
    const podeEditar = podeEditarAlunosAtual();

    document.getElementById('titulo-card-alunos').textContent = `Alunos da Turma (${turmaNome})`;
    document.getElementById('contagem-alunos').textContent =
      alunosTurma.length === 1 ? '1 aluno na turma' : `${alunosTurma.length} alunos na turma`;

    document.getElementById('controles-edicao-alunos').classList.toggle('oculto', !podeEditar);
    document.getElementById('btn-limpar-alunos').classList.toggle('oculto', !podeEditar);
    document.getElementById('box-btn-salvar-alunos-planilha').classList.toggle('oculto', !ehAdmin());

    const ul = document.getElementById('lista-alunos');
    if (alunosTurma.length === 0) {
      ul.innerHTML = `<li class="estado-vazio">Nenhum aluno cadastrado para a turma <strong>${escaparHtml(turmaNome)}</strong>.</li>`;
      return;
    }

    ul.innerHTML = alunosTurma
      .map(
        (aluno) => `
        <li class="item-aluno">
          <div class="item-aluno-info">
            <span class="codigo-aluno">${escaparHtml(aluno.codigo || aluno.id)}</span>
            <span class="nome-aluno">${escaparHtml(aluno.nome)}</span>
          </div>
          ${
            podeEditar
              ? `<button type="button" class="btn-remover-icone" data-remover-aluno="${escaparHtml(aluno.id)}" aria-label="Remover ${escaparHtml(aluno.nome)}">✕</button>`
              : ''
          }
        </li>
      `
      )
      .join('');
  }

  // ============================================================================
  // 7B. RENDERIZAÇÃO COMPLETA DO PAINEL ADMIN (9 SEÇÕES — EXCLUSIVO ADMIN)
  // ============================================================================

  function trocarSubAbaAdmin(subAba) {
    estado.admin.subAba = subAba || 'escolas';
    document.querySelectorAll('[data-adm-tab]').forEach((btn) => {
      btn.classList.toggle('ativo', btn.dataset.admTab === estado.admin.subAba);
    });
    document.querySelectorAll('.adm-secao').forEach((sec) => {
      sec.classList.toggle('ativa', sec.id === `adm-sec-${estado.admin.subAba}`);
    });
    renderizarPainelAdmin();
  }

  function filtrarPorStatusAdmin(valorCampo, filtroStatus) {
    if (filtroStatus === 'TODOS') return true;
    const v = valorCampo === 'NAO' ? 'NAO' : 'SIM';
    return v === filtroStatus;
  }

  function preencherSelectEscolasAdmin(selectId, incluirTodas, valorAtual) {
    const sel = document.getElementById(selectId);
    if (!sel) return;
    const ops = [];
    if (incluirTodas) ops.push('<option value="">Todas escolas</option>');
    const lista = estado.escolas.length > 0 ? estado.escolas : [{ escolaId: 'ESC01', nomeEscola: estado.config.escola || 'Escola Padrão', ativa: 'SIM' }];
    lista.forEach((e) => {
      ops.push(`<option value="${escaparHtml(e.escolaId)}">${escaparHtml(e.escolaId)} — ${escaparHtml(e.nomeEscola)}</option>`);
    });
    sel.innerHTML = ops.join('');
    if (valorAtual !== undefined) sel.value = valorAtual;
  }

  function preencherSelectTurmasAdmin(selectId, incluirVazio, textoVazio, escolaFiltro, valorAtual) {
    const sel = document.getElementById(selectId);
    if (!sel) return;
    const ops = [];
    if (incluirVazio) ops.push(`<option value="">${escaparHtml(textoVazio || 'Todas turmas')}</option>`);
    estado.turmas
      .filter((t) => !escolaFiltro || t.escolaId === escolaFiltro)
      .forEach((t) => {
        ops.push(`<option value="${escaparHtml(t.nomeTurma)}">${escaparHtml(t.nomeTurma)}${t.ativa === 'NAO' ? ' [Inativa]' : ''}</option>`);
      });
    sel.innerHTML = ops.join('');
    if (valorAtual !== undefined) sel.value = valorAtual;
  }

  function preencherSelectDisciplinasAdmin(selectId, incluirVazio, textoVazio, valorAtual) {
    const sel = document.getElementById(selectId);
    if (!sel) return;
    const ops = [];
    if (incluirVazio) ops.push(`<option value="">${escaparHtml(textoVazio || 'Todas disciplinas')}</option>`);
    ordenarPtBr(estado.disciplinas.map((d) => d.nomeDisciplina)).forEach((nome) => {
      ops.push(`<option value="${escaparHtml(nome)}">${escaparHtml(nome)}</option>`);
    });
    sel.innerHTML = ops.join('');
    if (valorAtual !== undefined) sel.value = valorAtual;
  }

  function renderizarPainelAdmin() {
    if (!ehAdmin()) return;

    // Atualiza contador de pendências em Atribuições (sem turma ou com observação)
    const qtdPendAtr = estado.atribuicoes.filter(
      (a) => a.ativa !== 'NAO' && (!String(a.turma || '').trim() || String(a.observacao || '').trim())
    ).length;
    const badgeAtr = document.getElementById('badge-adm-pend-atrib');
    if (badgeAtr) {
      badgeAtr.textContent = String(qtdPendAtr);
      badgeAtr.classList.toggle('oculto', qtdPendAtr === 0);
    }

    const sub = estado.admin.subAba;
    if (sub === 'escolas') renderizarAdminEscolas();
    else if (sub === 'turmas') renderizarAdminTurmas();
    else if (sub === 'disciplinas') renderizarAdminDisciplinas();
    else if (sub === 'professores') renderizarAdminProfessores();
    else if (sub === 'atribuicoes') renderizarAdminAtribuicoes();
    else if (sub === 'alunos') renderizarAdminAlunos();
    else if (sub === 'modelos') renderizarAdminModelos();
    else if (sub === 'avaliacoes') renderizarAdminAvaliacoes();
    else if (sub === 'config') renderizarAdminConfig();
  }

  // 1. Escolas
  function renderizarAdminEscolas() {
    const f = estado.admin.filtros;
    const busca = f.escBusca.trim().toLowerCase();
    const filtradas = estado.escolas.filter((e) => {
      if (!filtrarPorStatusAdmin(e.ativa, f.escStatus)) return false;
      if (busca && !`${e.escolaId} ${e.nomeEscola} ${e.codigo}`.toLowerCase().includes(busca)) return false;
      return true;
    });

    const box = document.getElementById('adm-lista-escolas');
    if (filtradas.length === 0) {
      box.innerHTML = '<div class="estado-vazio">Nenhuma escola encontrada neste filtro.</div>';
      return;
    }

    const totalAtivas = estado.escolas.filter((e) => e.ativa !== 'NAO').length;
    box.innerHTML = filtradas
      .map((e) => {
        const ativa = e.ativa !== 'NAO';
        const unicaAtiva = ativa && totalAtivas <= 1;
        return `
          <div class="item-admin-card ${ativa ? '' : 'inativo'}">
            <div class="item-admin-card-info">
              <p class="item-admin-card-titulo">
                ${escaparHtml(e.escolaId)} — ${escaparHtml(e.nomeEscola)}
                <span class="selo-adm ${ativa ? 'ativo' : 'inativo'}">${ativa ? 'Ativa' : 'Inativa'}</span>
              </p>
              <p class="item-admin-card-meta">${e.codigo ? 'Código: ' + escaparHtml(e.codigo) : 'Sem código externo'}</p>
            </div>
            <div class="item-admin-card-acoes">
              <button type="button" class="btn btn-secundario btn-pequeno" data-adm-act="editar-escola" data-id="${escaparHtml(e.escolaId)}">Editar</button>
              ${
                ativa
                  ? `<button type="button" class="btn btn-fantasma btn-pequeno" data-adm-act="desativar-escola" data-id="${escaparHtml(e.escolaId)}" ${unicaAtiva ? 'disabled title="Não é possível desativar a única escola ativa"' : ''}>Desativar</button>`
                  : `<button type="button" class="btn btn-sucesso btn-pequeno" data-adm-act="reativar-escola" data-id="${escaparHtml(e.escolaId)}">Reativar</button>`
              }
              <button type="button" class="btn btn-perigo-suave btn-pequeno" data-adm-act="excluir-escola" data-id="${escaparHtml(e.escolaId)}" ${unicaAtiva ? 'disabled' : ''}>Excluir</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  // 2. Turmas
  function renderizarAdminTurmas() {
    const f = estado.admin.filtros;
    preencherSelectEscolasAdmin('adm-tur-filtro-escola', true, f.turEscola);
    preencherSelectEscolasAdmin('adm-tur-escola', false, document.getElementById('adm-tur-escola').value || estado.config.escolaPadraoId || 'ESC01');

    const busca = f.turBusca.trim().toLowerCase();
    const filtradas = estado.turmas.filter((t) => {
      if (!filtrarPorStatusAdmin(t.ativa, f.turStatus)) return false;
      if (f.turEscola && t.escolaId !== f.turEscola) return false;
      if (busca && !`${t.turmaId} ${t.nomeTurma} ${t.anoSerie} ${t.turno}`.toLowerCase().includes(busca)) return false;
      return true;
    });

    const box = document.getElementById('adm-lista-turmas');
    if (filtradas.length === 0) {
      box.innerHTML = '<div class="estado-vazio">Nenhuma turma encontrada neste filtro.</div>';
      return;
    }

    box.innerHTML = filtradas
      .map((t) => {
        const ativa = t.ativa !== 'NAO';
        return `
          <div class="item-admin-card ${ativa ? '' : 'inativo'}">
            <div class="item-admin-card-info">
              <p class="item-admin-card-titulo">
                ${escaparHtml(t.nomeTurma)}
                <span class="selo-adm ${ativa ? 'ativo' : 'inativo'}">${ativa ? 'Ativa' : 'Inativa'}</span>
              </p>
              <p class="item-admin-card-meta">${escaparHtml(t.turmaId)} • ${escaparHtml(t.escolaId)} • ${escaparHtml(t.anoSerie || '')} • ${escaparHtml(t.turno || 'Integral')}</p>
            </div>
            <div class="item-admin-card-acoes">
              <button type="button" class="btn btn-secundario btn-pequeno" data-adm-act="editar-turma" data-id="${escaparHtml(t.turmaId)}">Editar</button>
              ${
                ativa
                  ? `<button type="button" class="btn btn-fantasma btn-pequeno" data-adm-act="desativar-turma" data-id="${escaparHtml(t.turmaId)}">Desativar</button>`
                  : `<button type="button" class="btn btn-sucesso btn-pequeno" data-adm-act="reativar-turma" data-id="${escaparHtml(t.turmaId)}">Reativar</button>`
              }
              <button type="button" class="btn btn-perigo-suave btn-pequeno" data-adm-act="excluir-turma" data-id="${escaparHtml(t.turmaId)}">Excluir</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  // 3. Disciplinas
  function renderizarAdminDisciplinas() {
    const f = estado.admin.filtros;
    const busca = f.discBusca.trim().toLowerCase();
    const filtradas = estado.disciplinas
      .filter((d) => {
        if (!filtrarPorStatusAdmin(d.ativa, f.discStatus)) return false;
        if (busca && !`${d.disciplinaId} ${d.nomeDisciplina}`.toLowerCase().includes(busca)) return false;
        return true;
      })
      .sort((a, b) => a.nomeDisciplina.localeCompare(b.nomeDisciplina, 'pt-BR'));

    const box = document.getElementById('adm-lista-disciplinas');
    if (filtradas.length === 0) {
      box.innerHTML = '<div class="estado-vazio">Nenhuma disciplina encontrada neste filtro.</div>';
      return;
    }

    box.innerHTML = filtradas
      .map((d) => {
        const ativa = d.ativa !== 'NAO';
        return `
          <div class="item-admin-card ${ativa ? '' : 'inativo'}">
            <div class="item-admin-card-info">
              <p class="item-admin-card-titulo">
                ${escaparHtml(d.nomeDisciplina)}
                <span class="selo-adm ${ativa ? 'ativo' : 'inativo'}">${ativa ? 'Ativa' : 'Inativa'}</span>
              </p>
              <p class="item-admin-card-meta">${escaparHtml(d.disciplinaId)}</p>
            </div>
            <div class="item-admin-card-acoes">
              <button type="button" class="btn btn-secundario btn-pequeno" data-adm-act="editar-disciplina" data-id="${escaparHtml(d.disciplinaId)}">Editar</button>
              ${
                ativa
                  ? `<button type="button" class="btn btn-fantasma btn-pequeno" data-adm-act="desativar-disciplina" data-id="${escaparHtml(d.disciplinaId)}">Desativar</button>`
                  : `<button type="button" class="btn btn-sucesso btn-pequeno" data-adm-act="reativar-disciplina" data-id="${escaparHtml(d.disciplinaId)}">Reativar</button>`
              }
              <button type="button" class="btn btn-perigo-suave btn-pequeno" data-adm-act="excluir-disciplina" data-id="${escaparHtml(d.disciplinaId)}">Excluir</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  // 4. Professores (com checkboxes de Escolas + Disciplinas)
  function renderizarCheckboxesProfessorAdmin(escolasSelecionadasStr, disciplinasSelecionadasStr) {
    const escSet = new Set(
      String(escolasSelecionadasStr || '')
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
    );
    const boxEsc = document.getElementById('adm-prof-escolas-checks');
    const itensEsc = [{ id: 'TODAS', nome: 'TODAS as escolas' }].concat(
      estado.escolas.map((e) => ({ id: e.escolaId.toUpperCase(), nome: `${e.escolaId} — ${e.nomeEscola}` }))
    );
    boxEsc.innerHTML = itensEsc
      .map(
        (it) => `
        <label class="check-pill-admin">
          <input type="checkbox" value="${escaparHtml(it.id)}" ${escSet.has(it.id) ? 'checked' : ''}>
          <span>${escaparHtml(it.nome)}</span>
        </label>
      `
      )
      .join('');

    const discSet = new Set(
      String(disciplinasSelecionadasStr || '')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    );
    const boxDisc = document.getElementById('adm-prof-disc-checks');
    const todasDisc = ordenarPtBr(estado.disciplinas.filter((d) => d.ativa !== 'NAO').map((d) => d.nomeDisciplina));
    boxDisc.innerHTML = todasDisc
      .map(
        (nomeD) => `
        <label class="check-pill-admin">
          <input type="checkbox" value="${escaparHtml(nomeD)}" ${discSet.has(nomeD.toLowerCase()) ? 'checked' : ''}>
          <span>${escaparHtml(nomeD)}</span>
        </label>
      `
      )
      .join('');
  }

  function renderizarAdminProfessores() {
    const f = estado.admin.filtros;
    const busca = f.profBusca.trim().toLowerCase();
    const meuId = estado.sessao ? estado.sessao.professorId.toUpperCase() : '';

    const filtrados = estado.professores.filter((p) => {
      if (!filtrarPorStatusAdmin(p.ativo, f.profStatus)) return false;
      if (busca && !`${p.professorId} ${p.nome} ${p.papel} ${p.disciplinasLista || p.disciplina}`.toLowerCase().includes(busca)) {
        return false;
      }
      return true;
    });

    const box = document.getElementById('adm-lista-professores');
    if (filtrados.length === 0) {
      box.innerHTML = '<div class="estado-vazio">Nenhum usuário encontrado neste filtro.</div>';
      return;
    }

    box.innerHTML = filtrados
      .map((p) => {
        const ativo = p.ativo !== 'NAO';
        const ehProprio = p.professorId.toUpperCase() === meuId;
        const classePapel = p.papel === 'Admin' ? 'admin' : p.papel === 'Diretor' ? 'diretor' : 'prof';
        return `
          <div class="item-admin-card ${ativo ? '' : 'inativo'}">
            <div class="item-admin-card-info">
              <p class="item-admin-card-titulo">
                ${escaparHtml(p.professorId)} — ${escaparHtml(p.nome)}
                <span class="selo-adm ${classePapel}">${escaparHtml(p.papel)}</span>
                <span class="selo-adm ${ativo ? 'ativo' : 'inativo'}">${ativo ? 'Ativo' : 'Inativo'}</span>
                ${ehProprio ? '<span class="selo-adm alerta">Você</span>' : ''}
              </p>
              <p class="item-admin-card-meta">
                Escolas: ${escaparHtml(p.escolaIds || 'ESC01')} • Disciplinas: ${escaparHtml(p.disciplinasLista || p.disciplina || 'Geral')}${p.observacao ? ' • ' + escaparHtml(p.observacao) : ''}
              </p>
            </div>
            <div class="item-admin-card-acoes">
              <button type="button" class="btn btn-secundario btn-pequeno" data-adm-act="editar-professor" data-id="${escaparHtml(p.professorId)}">Editar</button>
              ${
                ehProprio
                  ? ''
                  : ativo
                    ? `<button type="button" class="btn btn-fantasma btn-pequeno" data-adm-act="desativar-professor" data-id="${escaparHtml(p.professorId)}">Desativar</button>`
                    : `<button type="button" class="btn btn-sucesso btn-pequeno" data-adm-act="reativar-professor" data-id="${escaparHtml(p.professorId)}">Reativar</button>`
              }
              ${
                ehProprio
                  ? ''
                  : `<button type="button" class="btn btn-perigo-suave btn-pequeno" data-adm-act="excluir-professor" data-id="${escaparHtml(p.professorId)}">Excluir</button>`
              }
            </div>
          </div>
        `;
      })
      .join('');
  }

  // 5. Atribuições
  function renderizarAdminAtribuicoes() {
    const f = estado.admin.filtros;
    const selProfFilt = document.getElementById('adm-atr-filtro-prof');
    selProfFilt.innerHTML =
      '<option value="">Todos professores</option>' +
      estado.professores
        .filter((p) => p.papel !== 'Diretor')
        .map((p) => `<option value="${escaparHtml(p.professorId)}">${escaparHtml(p.professorId)} — ${escaparHtml(p.nome)}</option>`)
        .join('');
    selProfFilt.value = f.atrProf;

    preencherSelectDisciplinasAdmin('adm-atr-filtro-disc', true, 'Todas disciplinas', f.atrDisc);
    preencherSelectTurmasAdmin('adm-atr-filtro-turma', true, 'Todas turmas', '', f.atrTurma);

    // Selects do formulário de Atribuição
    preencherSelectEscolasAdmin('adm-atr-escola', false, document.getElementById('adm-atr-escola').value || estado.config.escolaPadraoId || 'ESC01');
    const selProfForm = document.getElementById('adm-atr-prof');
    const antProfForm = selProfForm.value;
    selProfForm.innerHTML = estado.professores
      .filter((p) => p.papel !== 'Diretor')
      .map((p) => `<option value="${escaparHtml(p.professorId)}">${escaparHtml(p.professorId)} — ${escaparHtml(p.nome)}</option>`)
      .join('');
    if (antProfForm) selProfForm.value = antProfForm;
    preencherSelectDisciplinasAdmin('adm-atr-disc', false, '', document.getElementById('adm-atr-disc').value);
    preencherSelectTurmasAdmin('adm-atr-turma', true, '— Sem turma definida —', '', document.getElementById('adm-atr-turma').value);

    const busca = f.atrBusca.trim().toLowerCase();
    const filtradas = estado.atribuicoes.filter((a) => {
      if (!filtrarPorStatusAdmin(a.ativa, f.atrStatus)) return false;
      if (f.atrProf && a.professorId !== f.atrProf) return false;
      if (f.atrDisc && a.disciplina !== f.atrDisc) return false;
      if (f.atrTurma && a.turma !== f.atrTurma) return false;
      if (f.atrSoPend && String(a.turma || '').trim() && !String(a.observacao || '').trim()) return false;
      if (busca && !`${a.atribuicaoId} ${a.professorId} ${a.professorNome} ${a.disciplina} ${a.turma} ${a.observacao}`.toLowerCase().includes(busca)) {
        return false;
      }
      return true;
    });

    document.getElementById('adm-atr-contador').textContent = `Exibindo ${filtradas.length} de ${estado.atribuicoes.length} atribuição(ões).`;

    const box = document.getElementById('adm-lista-atribuicoes');
    if (filtradas.length === 0) {
      box.innerHTML = '<div class="estado-vazio">Nenhuma atribuição encontrada neste filtro.</div>';
      return;
    }

    box.innerHTML = filtradas
      .map((a) => {
        const ativa = a.ativa !== 'NAO';
        const semTurma = !String(a.turma || '').trim();
        const temObs = Boolean(String(a.observacao || '').trim());
        const classeCard = !ativa ? 'inativo' : semTurma || temObs ? 'alerta-pendente' : '';
        return `
          <div class="item-admin-card ${classeCard}">
            <div class="item-admin-card-info">
              <p class="item-admin-card-titulo">
                ${escaparHtml(a.professorNome || a.professorId)} • ${escaparHtml(a.disciplina)}
                <span class="selo-adm ${semTurma ? 'bloqueada' : 'prof'}">${semTurma ? 'SEM TURMA' : escaparHtml(a.turma)}</span>
                <span class="selo-adm ${ativa ? 'ativo' : 'inativo'}">${ativa ? 'Ativa' : 'Inativa'}</span>
              </p>
              <p class="item-admin-card-meta">
                ${escaparHtml(a.atribuicaoId)} • ${escaparHtml(a.escolaId)} • ${escaparHtml(a.professorId)}${temObs ? ' • ⚠️ ' + escaparHtml(a.observacao) : ''}
              </p>
            </div>
            <div class="item-admin-card-acoes">
              <button type="button" class="btn btn-secundario btn-pequeno" data-adm-act="editar-atribuicao" data-id="${escaparHtml(a.atribuicaoId)}">Editar</button>
              ${
                ativa
                  ? `<button type="button" class="btn btn-fantasma btn-pequeno" data-adm-act="desativar-atribuicao" data-id="${escaparHtml(a.atribuicaoId)}">Desativar</button>`
                  : `<button type="button" class="btn btn-sucesso btn-pequeno" data-adm-act="reativar-atribuicao" data-id="${escaparHtml(a.atribuicaoId)}">Reativar</button>`
              }
              <button type="button" class="btn btn-perigo-suave btn-pequeno" data-adm-act="excluir-atribuicao" data-id="${escaparHtml(a.atribuicaoId)}">Excluir</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  // 6. Alunos
  function renderizarAdminAlunos() {
    const f = estado.admin.filtros;
    preencherSelectEscolasAdmin('adm-alu-filtro-escola', true, f.aluEscola);
    preencherSelectTurmasAdmin('adm-alu-filtro-turma', true, 'Todas turmas', f.aluEscola, f.aluTurma);

    preencherSelectEscolasAdmin('adm-alu-escola', false, document.getElementById('adm-alu-escola').value || estado.config.escolaPadraoId || 'ESC01');
    preencherSelectTurmasAdmin('adm-alu-turma', false, '', '', document.getElementById('adm-alu-turma').value);
    preencherSelectEscolasAdmin('adm-lote-escola', false, document.getElementById('adm-lote-escola').value || estado.config.escolaPadraoId || 'ESC01');
    preencherSelectTurmasAdmin('adm-lote-turma', false, '', '', document.getElementById('adm-lote-turma').value);

    const busca = f.aluBusca.trim().toLowerCase();
    const filtrados = estado.alunos.filter((a) => {
      if (!filtrarPorStatusAdmin(a.ativo, f.aluStatus)) return false;
      if (f.aluEscola && (a.escolaId || 'ESC01') !== f.aluEscola) return false;
      if (f.aluTurma && a.turma !== f.aluTurma) return false;
      if (busca && !`${a.id} ${a.nome} ${a.turma}`.toLowerCase().includes(busca)) return false;
      return true;
    });

    document.getElementById('adm-alu-contador').textContent = `Exibindo ${filtrados.length} de ${estado.alunos.length} aluno(s).`;

    const box = document.getElementById('adm-lista-alunos');
    if (filtrados.length === 0) {
      box.innerHTML = '<div class="estado-vazio">Nenhum aluno encontrado neste filtro. Use "+ Novo Aluno" ou "Importar lista em lote".</div>';
      return;
    }

    box.innerHTML = filtrados
      .map((a) => {
        const ativo = a.ativo !== 'NAO';
        return `
          <div class="item-admin-card ${ativo ? '' : 'inativo'}">
            <div class="item-admin-card-info">
              <p class="item-admin-card-titulo">
                ${escaparHtml(a.nome)}
                <span class="selo-adm prof">${escaparHtml(a.turma || 'Sem turma')}</span>
                <span class="selo-adm ${ativo ? 'ativo' : 'inativo'}">${ativo ? 'Ativo' : 'Inativo'}</span>
              </p>
              <p class="item-admin-card-meta">${escaparHtml(a.id)} • ${escaparHtml(a.escolaId || 'ESC01')}</p>
            </div>
            <div class="item-admin-card-acoes">
              <button type="button" class="btn btn-secundario btn-pequeno" data-adm-act="editar-aluno" data-id="${escaparHtml(a.id)}">Editar</button>
              ${
                ativo
                  ? `<button type="button" class="btn btn-fantasma btn-pequeno" data-adm-act="desativar-aluno" data-id="${escaparHtml(a.id)}">Desativar</button>`
                  : `<button type="button" class="btn btn-sucesso btn-pequeno" data-adm-act="reativar-aluno" data-id="${escaparHtml(a.id)}">Reativar</button>`
              }
              <button type="button" class="btn btn-perigo-suave btn-pequeno" data-adm-act="excluir-aluno" data-id="${escaparHtml(a.id)}">Excluir</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  // 7. Modelos de Gabarito
  function renderizarAdminModelos() {
    const f = estado.admin.filtros;
    preencherSelectEscolasAdmin('adm-mod-escola', false, document.getElementById('adm-mod-escola').value || estado.config.escolaPadraoId || 'ESC01');
    preencherSelectDisciplinasAdmin('adm-mod-disc', true, 'Todas / Geral', document.getElementById('adm-mod-disc').value);

    const selProfMod = document.getElementById('adm-mod-prof');
    const antProfMod = selProfMod.value;
    selProfMod.innerHTML =
      '<option value="ADMIN">ADMIN — Modelo Global da Escola</option>' +
      estado.professores
        .filter((p) => p.papel === 'Professor')
        .map((p) => `<option value="${escaparHtml(p.professorId)}">${escaparHtml(p.professorId)} — ${escaparHtml(p.nome)}</option>`)
        .join('');
    if (antProfMod) selProfMod.value = antProfMod;

    const busca = f.modBusca.trim().toLowerCase();
    const filtrados = estado.modelos.filter((m) => {
      if (!filtrarPorStatusAdmin(m.ativo, f.modStatus)) return false;
      if (busca && !`${m.modeloId} ${m.nomeModelo} ${m.disciplina} ${m.professorId}`.toLowerCase().includes(busca)) return false;
      return true;
    });

    const box = document.getElementById('adm-lista-modelos');
    if (filtrados.length === 0) {
      box.innerHTML = '<div class="estado-vazio">Nenhum modelo encontrado neste filtro.</div>';
      return;
    }

    box.innerHTML = filtrados
      .map((m) => {
        const ativo = m.ativo !== 'NAO';
        const ult = m.numAlternativas === 5 ? 'E' : 'D';
        return `
          <div class="item-admin-card ${ativo ? '' : 'inativo'}">
            <div class="item-admin-card-info">
              <p class="item-admin-card-titulo">
                ${escaparHtml(m.modeloId)} — ${escaparHtml(m.nomeModelo)}
                <span class="selo-adm ${ativo ? 'ativo' : 'inativo'}">${ativo ? 'Ativo' : 'Inativo'}</span>
              </p>
              <p class="item-admin-card-meta">
                ${m.numQuestoes}q • A–${ult} • ${m.layoutA4}×A4 • Nota ${formatarUmDecimalBR(m.notaMaxima)} • ${escaparHtml(m.escolaId)} • ${escaparHtml(m.professorId === 'ADMIN' ? 'Global' : obterNomeProfessorPorId(m.professorId))}${m.disciplina ? ' • ' + escaparHtml(m.disciplina) : ''}
              </p>
            </div>
            <div class="item-admin-card-acoes">
              <button type="button" class="btn btn-secundario btn-pequeno" data-adm-act="editar-modelo" data-id="${escaparHtml(m.modeloId)}">Editar</button>
              ${
                ativo
                  ? `<button type="button" class="btn btn-fantasma btn-pequeno" data-adm-act="desativar-modelo" data-id="${escaparHtml(m.modeloId)}">Desativar</button>`
                  : `<button type="button" class="btn btn-sucesso btn-pequeno" data-adm-act="reativar-modelo" data-id="${escaparHtml(m.modeloId)}">Reativar</button>`
              }
              <button type="button" class="btn btn-perigo-suave btn-pequeno" data-adm-act="excluir-modelo" data-id="${escaparHtml(m.modeloId)}">Excluir</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  // 8. Avaliações e Gabaritos
  function renderizarGradeGabaritoAdmin() {
    const numQ = Math.max(5, Math.min(30, parseInt(document.getElementById('adm-av-questoes').value, 10) || 10));
    const numAlt = parseInt(document.getElementById('adm-av-alternativas').value, 10) === 5 ? 5 : 4;
    const letras = OMR.LETRAS.slice(0, numAlt);
    const mapa = estado.admin.gabaritoFormAtual || {};

    let marcadas = 0;
    const html = [];
    for (let q = 1; q <= numQ; q++) {
      const k = String(q);
      const sel = mapa[k] || '';
      if (sel && letras.includes(sel)) marcadas++;
      const botoes = letras
        .map(
          (letra) =>
            `<button type="button" class="bolinha-btn ${sel === letra ? 'selecionada' : ''}" data-adm-gab-q="${q}" data-adm-gab-letra="${letra}">${letra}</button>`
        )
        .join('');
      html.push(`
        <div class="linha-gabarito-v2">
          <span class="num-questao-tag">Q${String(q).padStart(2, '0')}</span>
          <div class="grupo-bolinhas-ui">${botoes}</div>
        </div>
      `);
    }
    document.getElementById('adm-grade-gabarito').innerHTML = html.join('');
    document.getElementById('adm-gab-resumo').textContent = `${marcadas} de ${numQ} questões marcadas`;
  }

  function preencherSelectsFormAvaliacaoAdmin() {
    preencherSelectEscolasAdmin('adm-av-escola', false, document.getElementById('adm-av-escola').value || estado.config.escolaPadraoId || 'ESC01');
    preencherSelectDisciplinasAdmin('adm-av-disciplina', false, '', document.getElementById('adm-av-disciplina').value);
    preencherSelectTurmasAdmin('adm-av-turma', false, '', '', document.getElementById('adm-av-turma').value);

    const selProfAv = document.getElementById('adm-av-prof');
    const antP = selProfAv.value;
    selProfAv.innerHTML = estado.professores
      .filter((p) => p.papel !== 'Diretor')
      .map((p) => `<option value="${escaparHtml(p.professorId)}">${escaparHtml(p.professorId)} — ${escaparHtml(p.nome)}</option>`)
      .join('');
    if (antP) selProfAv.value = antP;

    const selModAv = document.getElementById('adm-av-modelo');
    const antM = selModAv.value;
    selModAv.innerHTML =
      '<option value="">Personalizado</option>' +
      obterModelosDisponiveis()
        .map((m) => `<option value="${escaparHtml(m.modeloId)}">${escaparHtml(m.modeloId)} — ${escaparHtml(m.nomeModelo)}</option>`)
        .join('');
    if (antM) selModAv.value = antM;
  }

  function abrirFormularioAdminAvaliacao(av, ehDuplicacao) {
    preencherSelectsFormAvaliacaoAdmin();
    document.getElementById('adm-form-av-box').classList.remove('oculto');
    if (!av) {
      document.getElementById('adm-av-form-titulo').textContent = 'Nova Avaliação e Gabarito';
      document.getElementById('adm-av-id').value = '';
      document.getElementById('adm-av-nome').value = '';
      document.getElementById('adm-av-bimestre').value = '1º Bimestre';
      document.getElementById('adm-av-modelo').value = '';
      document.getElementById('adm-av-data').value = new Date().toISOString().slice(0, 10);
      document.getElementById('adm-av-questoes').value = 10;
      document.getElementById('adm-av-alternativas').value = '4';
      document.getElementById('adm-av-nota-max').value = 10;
      document.getElementById('adm-av-bloqueada').value = estado.config.bloqueioPadraoProfessor || 'SIM';
      document.getElementById('adm-av-ativa').value = 'SIM';
      estado.admin.gabaritoFormAtual = {};
    } else {
      document.getElementById('adm-av-form-titulo').textContent = ehDuplicacao
        ? `Duplicando ${av.avaliacaoId}`
        : `Editando ${av.avaliacaoId}`;
      document.getElementById('adm-av-id').value = ehDuplicacao ? '' : av.avaliacaoId || '';
      document.getElementById('adm-av-escola').value = av.escolaId || estado.config.escolaPadraoId || 'ESC01';
      document.getElementById('adm-av-prof').value = av.professorId || '';
      document.getElementById('adm-av-nome').value = ehDuplicacao ? `${av.nomeAvaliacao} (Cópia)` : av.nomeAvaliacao || '';
      document.getElementById('adm-av-disciplina').value = av.disciplina || '';
      document.getElementById('adm-av-turma').value = av.turma || '';
      document.getElementById('adm-av-bimestre').value = av.bimestre || '1º Bimestre';
      document.getElementById('adm-av-modelo').value = av.modeloId || '';
      document.getElementById('adm-av-data').value = av.dataAplicacao || new Date().toISOString().slice(0, 10);
      document.getElementById('adm-av-questoes').value = av.numQuestoes || 10;
      document.getElementById('adm-av-alternativas').value = String(av.numAlternativas === 5 ? 5 : 4);
      document.getElementById('adm-av-nota-max').value = av.notaMaxima || 10;
      document.getElementById('adm-av-bloqueada').value = av.bloqueada === 'NAO' ? 'NAO' : 'SIM';
      document.getElementById('adm-av-ativa').value = av.ativa === 'NAO' ? 'NAO' : 'SIM';
      estado.admin.gabaritoFormAtual = { ...obterGabaritoRespostasSimplesPorId(av.avaliacaoId) };
    }
    renderizarGradeGabaritoAdmin();
    document.getElementById('adm-form-av-box').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function renderizarAdminAvaliacoes() {
    const f = estado.admin.filtros;
    preencherSelectsFormAvaliacaoAdmin();

    const busca = f.avBusca.trim().toLowerCase();
    const filtradas = estado.avaliacoes.filter((a) => {
      if (!filtrarPorStatusAdmin(a.ativa, f.avStatus)) return false;
      if (busca && !`${a.avaliacaoId} ${a.nomeAvaliacao} ${a.turma} ${a.disciplina} ${obterNomeProfessorPorId(a.professorId)}`.toLowerCase().includes(busca)) {
        return false;
      }
      return true;
    });

    const box = document.getElementById('adm-lista-avaliacoes');
    if (filtradas.length === 0) {
      box.innerHTML = '<div class="estado-vazio">Nenhuma avaliação encontrada neste filtro.</div>';
      return;
    }

    box.innerHTML = filtradas
      .map((a) => {
        const ativa = a.ativa !== 'NAO';
        const bloq = a.bloqueada === 'SIM';
        const ult = a.numAlternativas === 5 ? 'E' : 'D';
        return `
          <div class="item-admin-card ${ativa ? '' : 'inativo'}">
            <div class="item-admin-card-info">
              <p class="item-admin-card-titulo">
                ${escaparHtml(a.avaliacaoId)} — ${escaparHtml(a.nomeAvaliacao)}
                <span class="selo-adm ${bloq ? 'bloqueada' : 'ativo'}">${bloq ? '🔒 Bloqueada' : '🔓 Liberada'}</span>
                <span class="selo-adm ${ativa ? 'ativo' : 'inativo'}">${ativa ? 'Ativa' : 'Arquivada'}</span>
              </p>
              <p class="item-admin-card-meta">
                ${escaparHtml(obterNomeProfessorPorId(a.professorId))} • ${escaparHtml(a.disciplina)} • ${escaparHtml(a.turma)} • ${escaparHtml(a.bimestre || '')} • ${a.numQuestoes}q A–${ult} • Nota ${formatarUmDecimalBR(a.notaMaxima)}
              </p>
            </div>
            <div class="item-admin-card-acoes">
              <button type="button" class="btn btn-fantasma btn-pequeno" data-adm-act="bloquear-avaliacao" data-id="${escaparHtml(a.avaliacaoId)}">${bloq ? '🔓 Liberar' : '🔒 Bloquear'}</button>
              <button type="button" class="btn btn-secundario btn-pequeno" data-adm-act="editar-avaliacao" data-id="${escaparHtml(a.avaliacaoId)}">Editar / Gabarito</button>
              <button type="button" class="btn btn-fantasma btn-pequeno" data-adm-act="duplicar-avaliacao" data-id="${escaparHtml(a.avaliacaoId)}">Duplicar</button>
              ${
                ativa
                  ? `<button type="button" class="btn btn-fantasma btn-pequeno" data-adm-act="desativar-avaliacao" data-id="${escaparHtml(a.avaliacaoId)}">Desativar</button>`
                  : `<button type="button" class="btn btn-sucesso btn-pequeno" data-adm-act="reativar-avaliacao" data-id="${escaparHtml(a.avaliacaoId)}">Reativar</button>`
              }
              <button type="button" class="btn btn-perigo-suave btn-pequeno" data-adm-act="excluir-avaliacao" data-id="${escaparHtml(a.avaliacaoId)}">Excluir</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  // 9. Configurações Gerais + Link de Primeiro Acesso
  function montarLinkPrimeiroAcesso() {
    const urlApi = String(estado.config.urlAppsScript || '').trim();
    if (!urlApi) return '';
    const baseApp = window.location.origin + window.location.pathname;
    return `${baseApp}?api=${encodeURIComponent(urlApi)}`;
  }

  function renderizarAdminConfig() {
    preencherSelectEscolasAdmin('adm-escola-padrao-id', false, estado.config.escolaPadraoId || 'ESC01');
    document.getElementById('adm-escola').value = estado.config.escola || '';
    document.getElementById('adm-nota-corte').value = estado.config.notaCortePadrao || 6.0;
    document.getElementById('adm-bloqueio-padrao').value = estado.config.bloqueioPadraoProfessor || 'SIM';
    document.getElementById('adm-prof-cria-modelo').value = estado.config.professorPodeCriarModelo || 'SIM';
    document.getElementById('adm-cache-segundos').value = estado.config.cacheSegundos || 60;
    document.getElementById('adm-url-dashboard').value = estado.config.urlDashboardVisual || '';
    document.getElementById('adm-link-primeiro-acesso').value =
      montarLinkPrimeiroAcesso() || 'Salve a URL /exec do Apps Script primeiro.';
  }

  function inicializarEventosAdmin() {
    document.getElementById('btn-adm-recarregar').addEventListener('click', () => {
      atualizarDadosDaPlanilha({ silencioso: false });
    });

    document.getElementById('btn-adm-fechar-banner-excl').addEventListener('click', fecharBannerExclusaoAdmin);
    document.getElementById('btn-adm-desativar-em-vez-excluir').addEventListener('click', async () => {
      const fb = estado.admin.fallbackDesativar;
      if (!fb) return;
      fecharBannerExclusaoAdmin();
      await adminRemoverRegistro(fb.acaoRemover, fb.campoId, fb.idValor, fb.rotuloEntidade, 'desativar');
    });

    // Sub-abas
    document.querySelectorAll('[data-adm-tab]').forEach((btn) => {
      btn.addEventListener('click', () => trocarSubAbaAdmin(btn.dataset.admTab));
    });

    // --- 1. Escolas ---
    document.getElementById('adm-esc-busca').addEventListener('input', (e) => {
      estado.admin.filtros.escBusca = e.target.value;
      renderizarAdminEscolas();
    });
    document.getElementById('adm-esc-status').addEventListener('change', (e) => {
      estado.admin.filtros.escStatus = e.target.value;
      renderizarAdminEscolas();
    });
    document.getElementById('btn-adm-esc-novo').addEventListener('click', () => {
      document.getElementById('adm-esc-form-titulo').textContent = 'Nova Escola';
      document.getElementById('adm-esc-id').value = '';
      document.getElementById('adm-esc-nome').value = '';
      document.getElementById('adm-esc-codigo').value = '';
      document.getElementById('adm-esc-ativa').value = 'SIM';
      document.getElementById('adm-form-escola-box').classList.remove('oculto');
    });
    document.getElementById('btn-adm-esc-cancelar').addEventListener('click', () => {
      document.getElementById('adm-form-escola-box').classList.add('oculto');
    });
    document.getElementById('btn-adm-esc-salvar').addEventListener('click', adminSalvarEscola);

    // --- 2. Turmas ---
    document.getElementById('adm-tur-busca').addEventListener('input', (e) => {
      estado.admin.filtros.turBusca = e.target.value;
      renderizarAdminTurmas();
    });
    document.getElementById('adm-tur-filtro-escola').addEventListener('change', (e) => {
      estado.admin.filtros.turEscola = e.target.value;
      renderizarAdminTurmas();
    });
    document.getElementById('adm-tur-status').addEventListener('change', (e) => {
      estado.admin.filtros.turStatus = e.target.value;
      renderizarAdminTurmas();
    });
    document.getElementById('btn-adm-tur-novo').addEventListener('click', () => {
      document.getElementById('adm-tur-form-titulo').textContent = 'Nova Turma';
      document.getElementById('adm-tur-id').value = '';
      document.getElementById('adm-tur-nome').value = '';
      document.getElementById('adm-tur-nome-original').value = '';
      document.getElementById('adm-tur-ano').value = '5º Ano';
      document.getElementById('adm-tur-turno').value = 'Integral';
      document.getElementById('adm-tur-ativa').value = 'SIM';
      document.getElementById('adm-tur-box-propagar').classList.add('oculto');
      document.getElementById('adm-form-turma-box').classList.remove('oculto');
    });
    document.getElementById('btn-adm-tur-cancelar').addEventListener('click', () => {
      document.getElementById('adm-form-turma-box').classList.add('oculto');
    });
    document.getElementById('btn-adm-tur-salvar').addEventListener('click', adminSalvarTurma);

    // --- 3. Disciplinas ---
    document.getElementById('adm-disc-busca').addEventListener('input', (e) => {
      estado.admin.filtros.discBusca = e.target.value;
      renderizarAdminDisciplinas();
    });
    document.getElementById('adm-disc-status').addEventListener('change', (e) => {
      estado.admin.filtros.discStatus = e.target.value;
      renderizarAdminDisciplinas();
    });
    document.getElementById('btn-adm-disc-novo').addEventListener('click', () => {
      document.getElementById('adm-disc-form-titulo').textContent = 'Nova Disciplina';
      document.getElementById('adm-disc-id').value = '';
      document.getElementById('adm-disc-nome').value = '';
      document.getElementById('adm-disc-nome-original').value = '';
      document.getElementById('adm-disc-ativa').value = 'SIM';
      document.getElementById('adm-disc-box-propagar').classList.add('oculto');
      document.getElementById('adm-form-disc-box').classList.remove('oculto');
    });
    document.getElementById('btn-adm-disc-cancelar').addEventListener('click', () => {
      document.getElementById('adm-form-disc-box').classList.add('oculto');
    });
    document.getElementById('btn-adm-disc-salvar').addEventListener('click', adminSalvarDisciplina);

    // --- 4. Professores ---
    document.getElementById('adm-prof-busca').addEventListener('input', (e) => {
      estado.admin.filtros.profBusca = e.target.value;
      renderizarAdminProfessores();
    });
    document.getElementById('adm-prof-status').addEventListener('change', (e) => {
      estado.admin.filtros.profStatus = e.target.value;
      renderizarAdminProfessores();
    });
    document.getElementById('btn-adm-prof-novo').addEventListener('click', () => {
      document.getElementById('adm-titulo-form-prof').textContent = 'Novo Usuário';
      document.getElementById('adm-prof-id').value = '';
      document.getElementById('adm-prof-nome').value = '';
      document.getElementById('adm-prof-pin').value = '';
      document.getElementById('adm-prof-papel').value = 'Professor';
      document.getElementById('adm-prof-ativo').value = 'SIM';
      document.getElementById('adm-prof-obs').value = '';
      renderizarCheckboxesProfessorAdmin(estado.config.escolaPadraoId || 'ESC01', '');
      document.getElementById('adm-form-prof-box').classList.remove('oculto');
    });
    document.getElementById('btn-adm-limpar-prof').addEventListener('click', () => {
      document.getElementById('adm-form-prof-box').classList.add('oculto');
    });
    document.getElementById('btn-adm-salvar-prof').addEventListener('click', adminSalvarProfessor);

    // --- 5. Atribuições ---
    document.getElementById('adm-atr-busca').addEventListener('input', (e) => {
      estado.admin.filtros.atrBusca = e.target.value;
      renderizarAdminAtribuicoes();
    });
    document.getElementById('adm-atr-filtro-prof').addEventListener('change', (e) => {
      estado.admin.filtros.atrProf = e.target.value;
      renderizarAdminAtribuicoes();
    });
    document.getElementById('adm-atr-filtro-disc').addEventListener('change', (e) => {
      estado.admin.filtros.atrDisc = e.target.value;
      renderizarAdminAtribuicoes();
    });
    document.getElementById('adm-atr-filtro-turma').addEventListener('change', (e) => {
      estado.admin.filtros.atrTurma = e.target.value;
      renderizarAdminAtribuicoes();
    });
    document.getElementById('adm-atr-status').addEventListener('change', (e) => {
      estado.admin.filtros.atrStatus = e.target.value;
      renderizarAdminAtribuicoes();
    });
    document.getElementById('adm-atr-so-pendentes').addEventListener('change', (e) => {
      estado.admin.filtros.atrSoPend = e.target.checked;
      renderizarAdminAtribuicoes();
    });
    document.getElementById('btn-adm-atr-novo').addEventListener('click', () => {
      document.getElementById('adm-atr-form-titulo').textContent = 'Nova Atribuição';
      document.getElementById('adm-atr-id').value = '';
      document.getElementById('adm-atr-obs').value = '';
      document.getElementById('adm-atr-ativa').value = 'SIM';
      document.getElementById('adm-form-atr-box').classList.remove('oculto');
    });
    document.getElementById('btn-adm-atr-cancelar').addEventListener('click', () => {
      document.getElementById('adm-form-atr-box').classList.add('oculto');
    });
    document.getElementById('btn-adm-atr-salvar').addEventListener('click', adminSalvarAtribuicao);

    // --- 6. Alunos ---
    document.getElementById('adm-alu-busca').addEventListener('input', (e) => {
      estado.admin.filtros.aluBusca = e.target.value;
      renderizarAdminAlunos();
    });
    document.getElementById('adm-alu-filtro-escola').addEventListener('change', (e) => {
      estado.admin.filtros.aluEscola = e.target.value;
      estado.admin.filtros.aluTurma = '';
      renderizarAdminAlunos();
    });
    document.getElementById('adm-alu-filtro-turma').addEventListener('change', (e) => {
      estado.admin.filtros.aluTurma = e.target.value;
      renderizarAdminAlunos();
    });
    document.getElementById('adm-alu-status').addEventListener('change', (e) => {
      estado.admin.filtros.aluStatus = e.target.value;
      renderizarAdminAlunos();
    });
    document.getElementById('btn-adm-alu-novo').addEventListener('click', () => {
      document.getElementById('adm-form-alu-lote-box').classList.add('oculto');
      document.getElementById('adm-alu-form-titulo').textContent = 'Novo Aluno';
      document.getElementById('adm-alu-id').value = '';
      document.getElementById('adm-alu-nome').value = '';
      document.getElementById('adm-alu-ativo').value = 'SIM';
      if (estado.admin.filtros.aluTurma) document.getElementById('adm-alu-turma').value = estado.admin.filtros.aluTurma;
      document.getElementById('adm-form-alu-box').classList.remove('oculto');
    });
    document.getElementById('btn-adm-alu-cancelar').addEventListener('click', () => {
      document.getElementById('adm-form-alu-box').classList.add('oculto');
    });
    document.getElementById('btn-adm-alu-salvar').addEventListener('click', adminSalvarAlunoIndividual);

    document.getElementById('btn-adm-alu-abrir-lote').addEventListener('click', () => {
      document.getElementById('adm-form-alu-box').classList.add('oculto');
      if (estado.admin.filtros.aluTurma) document.getElementById('adm-lote-turma').value = estado.admin.filtros.aluTurma;
      document.getElementById('adm-form-alu-lote-box').classList.remove('oculto');
    });
    document.getElementById('btn-adm-lote-cancelar').addEventListener('click', () => {
      document.getElementById('adm-form-alu-lote-box').classList.add('oculto');
    });
    document.getElementById('adm-lote-texto').addEventListener('input', (e) => {
      const n = e.target.value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).length;
      document.getElementById('adm-lote-contagem').textContent =
        n === 1 ? '1 aluno pronto para importar' : `${n} alunos prontos para importar`;
    });
    document.getElementById('btn-adm-lote-enviar').addEventListener('click', adminImportarAlunosLoteServidor);

    // --- 7. Modelos ---
    document.getElementById('adm-mod-busca').addEventListener('input', (e) => {
      estado.admin.filtros.modBusca = e.target.value;
      renderizarAdminModelos();
    });
    document.getElementById('adm-mod-status').addEventListener('change', (e) => {
      estado.admin.filtros.modStatus = e.target.value;
      renderizarAdminModelos();
    });
    document.getElementById('btn-adm-mod-novo').addEventListener('click', () => {
      document.getElementById('adm-mod-form-titulo').textContent = 'Novo Modelo de Gabarito';
      document.getElementById('adm-mod-id').value = '';
      document.getElementById('adm-mod-nome').value = '';
      document.getElementById('adm-mod-prof').value = 'ADMIN';
      document.getElementById('adm-mod-disc').value = '';
      document.getElementById('adm-mod-questoes').value = 10;
      document.getElementById('adm-mod-alts').value = '4';
      document.getElementById('adm-mod-layout').value = '4';
      document.getElementById('adm-mod-nota').value = 10;
      document.getElementById('adm-mod-ativo').value = 'SIM';
      document.getElementById('adm-form-mod-box').classList.remove('oculto');
    });
    document.getElementById('btn-adm-mod-cancelar').addEventListener('click', () => {
      document.getElementById('adm-form-mod-box').classList.add('oculto');
    });
    document.getElementById('btn-adm-mod-salvar').addEventListener('click', adminSalvarModelo);

    // --- 8. Avaliações e Gabaritos ---
    document.getElementById('adm-av-busca').addEventListener('input', (e) => {
      estado.admin.filtros.avBusca = e.target.value;
      renderizarAdminAvaliacoes();
    });
    document.getElementById('adm-av-status').addEventListener('change', (e) => {
      estado.admin.filtros.avStatus = e.target.value;
      renderizarAdminAvaliacoes();
    });
    document.getElementById('btn-adm-nova-avaliacao').addEventListener('click', () => abrirFormularioAdminAvaliacao(null, false));
    document.getElementById('btn-adm-duplicar-avaliacao').addEventListener('click', () => {
      const idAtual = document.getElementById('adm-av-id').value.trim();
      const av = estado.avaliacoes.find((a) => a.avaliacaoId === idAtual) || obterAvaliacaoAtiva();
      if (av) abrirFormularioAdminAvaliacao(av, true);
    });
    document.getElementById('btn-adm-av-cancelar').addEventListener('click', () => {
      document.getElementById('adm-form-av-box').classList.add('oculto');
    });
    document.getElementById('adm-av-modelo').addEventListener('change', (e) => {
      const mod = obterModelosDisponiveis().find((m) => m.modeloId === e.target.value);
      if (!mod) return;
      document.getElementById('adm-av-questoes').value = mod.numQuestoes;
      document.getElementById('adm-av-alternativas').value = String(mod.numAlternativas === 5 ? 5 : 4);
      document.getElementById('adm-av-nota-max').value = mod.notaMaxima || 10;
      renderizarGradeGabaritoAdmin();
    });
    document.getElementById('adm-av-questoes').addEventListener('change', renderizarGradeGabaritoAdmin);
    document.getElementById('adm-av-alternativas').addEventListener('change', renderizarGradeGabaritoAdmin);
    document.getElementById('adm-grade-gabarito').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-adm-gab-q]');
      if (!btn) return;
      const q = btn.dataset.admGabQ;
      const letra = btn.dataset.admGabLetra;
      if (estado.admin.gabaritoFormAtual[q] === letra) delete estado.admin.gabaritoFormAtual[q];
      else estado.admin.gabaritoFormAtual[q] = letra;
      renderizarGradeGabaritoAdmin();
    });
    document.getElementById('btn-adm-gab-limpar').addEventListener('click', () => {
      estado.admin.gabaritoFormAtual = {};
      renderizarGradeGabaritoAdmin();
    });
    document.getElementById('btn-adm-salvar-avaliacao').addEventListener('click', adminSalvarAvaliacaoEGabarito);

    // --- 9. Configurações Gerais + Copiar Link de Primeiro Acesso ---
    document.getElementById('btn-adm-salvar-config').addEventListener('click', adminSalvarConfigGlobal);
    document.getElementById('btn-adm-copiar-link-acesso').addEventListener('click', async () => {
      const link = montarLinkPrimeiroAcesso();
      if (!link) {
        mostrarToast('Configure a URL /exec do Apps Script antes de copiar o link.', 'erro');
        return;
      }
      try {
        await navigator.clipboard.writeText(link);
        mostrarToast('Link copiado! Envie SOMENTE no grupo interno da escola.', 'sucesso');
      } catch {
        const inp = document.getElementById('adm-link-primeiro-acesso');
        inp.focus();
        inp.select();
        document.execCommand('copy');
        mostrarToast('Link copiado! Envie SOMENTE no grupo interno da escola.', 'sucesso');
      }
    });

    // --- Delegação única de ações nas listas do Painel Admin ---
    document.getElementById('aba-admin').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-adm-act]');
      if (!btn || !ehAdmin()) return;
      const act = btn.dataset.admAct;
      const id = btn.dataset.id;

      if (act === 'editar-escola') {
        const obj = estado.escolas.find((x) => x.escolaId === id);
        if (!obj) return;
        document.getElementById('adm-esc-form-titulo').textContent = `Editando ${obj.escolaId}`;
        document.getElementById('adm-esc-id').value = obj.escolaId;
        document.getElementById('adm-esc-nome').value = obj.nomeEscola;
        document.getElementById('adm-esc-codigo').value = obj.codigo || '';
        document.getElementById('adm-esc-ativa').value = obj.ativa === 'NAO' ? 'NAO' : 'SIM';
        document.getElementById('adm-form-escola-box').classList.remove('oculto');
      } else if (act === 'desativar-escola') {
        adminRemoverRegistro('removerEscola', 'escolaId', id, `a escola ${id}`, 'desativar');
      } else if (act === 'excluir-escola') {
        adminRemoverRegistro('removerEscola', 'escolaId', id, `a escola ${id}`, 'excluir');
      } else if (act === 'reativar-escola') {
        adminReativarRegistro('escola', estado.escolas.find((x) => x.escolaId === id));
      } else if (act === 'editar-turma') {
        const obj = estado.turmas.find((x) => x.turmaId === id);
        if (!obj) return;
        document.getElementById('adm-tur-form-titulo').textContent = `Editando ${obj.nomeTurma}`;
        document.getElementById('adm-tur-id').value = obj.turmaId;
        document.getElementById('adm-tur-escola').value = obj.escolaId || 'ESC01';
        document.getElementById('adm-tur-nome').value = obj.nomeTurma;
        document.getElementById('adm-tur-nome-original').value = obj.nomeTurma;
        document.getElementById('adm-tur-ano').value = obj.anoSerie || '5º Ano';
        document.getElementById('adm-tur-turno').value = obj.turno || 'Integral';
        document.getElementById('adm-tur-ativa').value = obj.ativa === 'NAO' ? 'NAO' : 'SIM';
        document.getElementById('adm-tur-propagar').checked = true;
        document.getElementById('adm-tur-box-propagar').classList.remove('oculto');
        document.getElementById('adm-form-turma-box').classList.remove('oculto');
      } else if (act === 'desativar-turma') {
        adminRemoverRegistro('removerTurma', 'turmaId', id, `a turma ${id}`, 'desativar');
      } else if (act === 'excluir-turma') {
        adminRemoverRegistro('removerTurma', 'turmaId', id, `a turma ${id}`, 'excluir');
      } else if (act === 'reativar-turma') {
        adminReativarRegistro('turma', estado.turmas.find((x) => x.turmaId === id));
      } else if (act === 'editar-disciplina') {
        const obj = estado.disciplinas.find((x) => x.disciplinaId === id);
        if (!obj) return;
        document.getElementById('adm-disc-form-titulo').textContent = `Editando ${obj.nomeDisciplina}`;
        document.getElementById('adm-disc-id').value = obj.disciplinaId;
        document.getElementById('adm-disc-nome').value = obj.nomeDisciplina;
        document.getElementById('adm-disc-nome-original').value = obj.nomeDisciplina;
        document.getElementById('adm-disc-ativa').value = obj.ativa === 'NAO' ? 'NAO' : 'SIM';
        document.getElementById('adm-disc-propagar').checked = true;
        document.getElementById('adm-disc-box-propagar').classList.remove('oculto');
        document.getElementById('adm-form-disc-box').classList.remove('oculto');
      } else if (act === 'desativar-disciplina') {
        adminRemoverRegistro('removerDisciplina', 'disciplinaId', id, `a disciplina ${id}`, 'desativar');
      } else if (act === 'excluir-disciplina') {
        adminRemoverRegistro('removerDisciplina', 'disciplinaId', id, `a disciplina ${id}`, 'excluir');
      } else if (act === 'reativar-disciplina') {
        adminReativarRegistro('disciplina', estado.disciplinas.find((x) => x.disciplinaId === id));
      } else if (act === 'editar-professor') {
        const obj = estado.professores.find((x) => x.professorId === id);
        if (!obj) return;
        document.getElementById('adm-titulo-form-prof').textContent = `Editando ${obj.professorId}`;
        document.getElementById('adm-prof-id').value = obj.professorId;
        document.getElementById('adm-prof-nome').value = obj.nome;
        document.getElementById('adm-prof-pin').value = '';
        document.getElementById('adm-prof-papel').value = obj.papel || 'Professor';
        document.getElementById('adm-prof-ativo').value = obj.ativo === 'NAO' ? 'NAO' : 'SIM';
        document.getElementById('adm-prof-obs').value = obj.observacao || '';
        renderizarCheckboxesProfessorAdmin(obj.escolaIds || 'ESC01', obj.disciplinasLista || obj.disciplina || '');
        document.getElementById('adm-form-prof-box').classList.remove('oculto');
        document.getElementById('adm-form-prof-box').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } else if (act === 'desativar-professor') {
        adminRemoverRegistro('removerProfessor', 'professorAlvoId', id, `o usuário ${id}`, 'desativar');
      } else if (act === 'excluir-professor') {
        adminRemoverRegistro('removerProfessor', 'professorAlvoId', id, `o usuário ${id}`, 'excluir');
      } else if (act === 'reativar-professor') {
        adminReativarRegistro('professor', estado.professores.find((x) => x.professorId === id));
      } else if (act === 'editar-atribuicao') {
        const obj = estado.atribuicoes.find((x) => x.atribuicaoId === id);
        if (!obj) return;
        document.getElementById('adm-atr-form-titulo').textContent = `Editando ${obj.atribuicaoId}`;
        document.getElementById('adm-atr-id').value = obj.atribuicaoId;
        document.getElementById('adm-atr-escola').value = obj.escolaId || 'ESC01';
        document.getElementById('adm-atr-prof').value = obj.professorId;
        document.getElementById('adm-atr-disc').value = obj.disciplina;
        document.getElementById('adm-atr-turma').value = obj.turma || '';
        document.getElementById('adm-atr-ativa').value = obj.ativa === 'NAO' ? 'NAO' : 'SIM';
        document.getElementById('adm-atr-obs').value = obj.observacao || '';
        document.getElementById('adm-form-atr-box').classList.remove('oculto');
        document.getElementById('adm-form-atr-box').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } else if (act === 'desativar-atribuicao') {
        adminRemoverRegistro('removerAtribuicao', 'atribuicaoId', id, `a atribuição ${id}`, 'desativar');
      } else if (act === 'excluir-atribuicao') {
        adminRemoverRegistro('removerAtribuicao', 'atribuicaoId', id, `a atribuição ${id}`, 'excluir');
      } else if (act === 'reativar-atribuicao') {
        adminReativarRegistro('atribuicao', estado.atribuicoes.find((x) => x.atribuicaoId === id));
      } else if (act === 'editar-aluno') {
        const obj = estado.alunos.find((x) => x.id === id);
        if (!obj) return;
        document.getElementById('adm-form-alu-lote-box').classList.add('oculto');
        document.getElementById('adm-alu-form-titulo').textContent = `Editando ${obj.id}`;
        document.getElementById('adm-alu-id').value = obj.id;
        document.getElementById('adm-alu-escola').value = obj.escolaId || 'ESC01';
        document.getElementById('adm-alu-nome').value = obj.nome;
        document.getElementById('adm-alu-turma').value = obj.turma || '';
        document.getElementById('adm-alu-ativo').value = obj.ativo === 'NAO' ? 'NAO' : 'SIM';
        document.getElementById('adm-form-alu-box').classList.remove('oculto');
      } else if (act === 'desativar-aluno') {
        adminRemoverRegistro('removerAluno', 'alunoId', id, `o aluno ${id}`, 'desativar');
      } else if (act === 'excluir-aluno') {
        adminRemoverRegistro('removerAluno', 'alunoId', id, `o aluno ${id}`, 'excluir');
      } else if (act === 'reativar-aluno') {
        adminReativarRegistro('aluno', estado.alunos.find((x) => x.id === id));
      } else if (act === 'editar-modelo') {
        const obj = estado.modelos.find((x) => x.modeloId === id);
        if (!obj) return;
        document.getElementById('adm-mod-form-titulo').textContent = `Editando ${obj.modeloId}`;
        document.getElementById('adm-mod-id').value = obj.modeloId;
        document.getElementById('adm-mod-escola').value = obj.escolaId || 'ESC01';
        document.getElementById('adm-mod-nome').value = obj.nomeModelo;
        document.getElementById('adm-mod-prof').value = obj.professorId || 'ADMIN';
        document.getElementById('adm-mod-disc').value = obj.disciplina || '';
        document.getElementById('adm-mod-questoes').value = obj.numQuestoes || 10;
        document.getElementById('adm-mod-alts').value = String(obj.numAlternativas === 5 ? 5 : 4);
        document.getElementById('adm-mod-layout').value = String(obj.layoutA4 || 1);
        document.getElementById('adm-mod-nota').value = obj.notaMaxima || 10;
        document.getElementById('adm-mod-ativo').value = obj.ativo === 'NAO' ? 'NAO' : 'SIM';
        document.getElementById('adm-form-mod-box').classList.remove('oculto');
      } else if (act === 'desativar-modelo') {
        adminRemoverRegistro('removerModelo', 'modeloId', id, `o modelo ${id}`, 'desativar');
      } else if (act === 'excluir-modelo') {
        adminRemoverRegistro('removerModelo', 'modeloId', id, `o modelo ${id}`, 'excluir');
      } else if (act === 'reativar-modelo') {
        adminReativarRegistro('modelo', estado.modelos.find((x) => x.modeloId === id));
      } else if (act === 'bloquear-avaliacao') {
        const obj = estado.avaliacoes.find((x) => x.avaliacaoId === id);
        if (obj) adminAlternarBloqueioPorId(obj.avaliacaoId, obj.bloqueada);
      } else if (act === 'editar-avaliacao') {
        abrirFormularioAdminAvaliacao(estado.avaliacoes.find((x) => x.avaliacaoId === id), false);
      } else if (act === 'duplicar-avaliacao') {
        abrirFormularioAdminAvaliacao(estado.avaliacoes.find((x) => x.avaliacaoId === id), true);
      } else if (act === 'desativar-avaliacao') {
        adminRemoverRegistro('removerAvaliacao', 'avaliacaoId', id, `a avaliação ${id}`, 'desativar');
      } else if (act === 'excluir-avaliacao') {
        adminRemoverRegistro('removerAvaliacao', 'avaliacaoId', id, `a avaliação ${id}`, 'excluir');
      } else if (act === 'reativar-avaliacao') {
        adminReativarRegistro('avaliacao', estado.avaliacoes.find((x) => x.avaliacaoId === id));
      }
    });
  }

  // ============================================================================
  // 8. GERENCIAMENTO LOCAL DE ALUNOS (MODO LOCAL / ADMIN)
  // ============================================================================

  function gerarProximoCodigoAluno() {
    let maior = estado.alunos.length;
    estado.alunos.forEach((a) => {
      const m = String(a.codigo || a.id || '').match(/\d+/);
      if (m) maior = Math.max(maior, parseInt(m[0], 10));
    });
    return `A${String(maior + 1).padStart(3, '0')}`;
  }

  function adicionarAlunoUnico(nomeBruto) {
    const nome = String(nomeBruto || '').trim();
    if (!nome) return false;
    const av = obterAvaliacaoAtiva();
    const turma = av ? String(av.turma || '').trim() : '';
    const codigo = gerarProximoCodigoAluno();

    estado.alunos.push({
      id: codigo,
      codigo,
      nome,
      turma,
      escolaId: (av && av.escolaId) || estado.config.escolaPadraoId || 'ESC01',
      ativo: 'SIM'
    });
    salvarAlunos(estado.alunos);
    renderizarListaAlunos();
    atualizarSeletorAlunosCorrigir();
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

    const av = obterAvaliacaoAtiva();
    const turma = av ? String(av.turma || '').trim() : '';
    const existentes = new Set(obterAlunosDaTurmaAtiva().map((a) => String(a.nome || '').toLowerCase()));
    let adicionados = 0;

    linhas.forEach((nome) => {
      if (!existentes.has(nome.toLowerCase())) {
        existentes.add(nome.toLowerCase());
        const cod = gerarProximoCodigoAluno();
        estado.alunos.push({
          id: cod,
          codigo: cod,
          nome,
          turma,
          escolaId: (av && av.escolaId) || estado.config.escolaPadraoId || 'ESC01',
          ativo: 'SIM'
        });
        adicionados++;
      }
    });

    salvarAlunos(estado.alunos);
    renderizarListaAlunos();
    atualizarSeletorAlunosCorrigir();
    mostrarToast(`${adicionados} aluno(s) adicionado(s) à turma.`, 'sucesso');
  }

  // ============================================================================
  // 9. ABA FOLHA — MODELOS, ATRIBUIÇÕES E IMPRESSÃO 1/2/4 POR A4
  // ============================================================================

  function atualizarBotoesModoFolhaUI() {
    document.querySelectorAll('[data-modo-folha]').forEach((b) => {
      const ativo = b.dataset.modoFolha === estado.modoFolha;
      b.classList.toggle('ativo', ativo);
      b.setAttribute('aria-pressed', String(ativo));
    });
  }

  function renderizarControlesFolha() {
    if (!estado.sessao || ehDiretor()) return;

    const selMod = document.getElementById('folha-select-modelo');
    const modelos = obterModelosDisponiveis();
    selMod.innerHTML =
      '<option value="">Usar formato da avaliação ativa</option>' +
      modelos
        .map((m) => {
          const ult = m.numAlternativas === 5 ? 'E' : 'D';
          return `<option value="${escaparHtml(m.modeloId)}">${escaparHtml(m.nomeModelo)} (${m.numQuestoes}q • A–${ult} • ${m.layoutA4}×A4)</option>`;
        })
        .join('');
    selMod.value = estado.modeloAtivoId;

    const selAv = document.getElementById('folha-select-avaliacao');
    const avAtiva = obterAvaliacaoAtiva();
    if (estado.avaliacoes.length === 0) {
      selAv.innerHTML = '<option value="">— Nenhuma avaliação cadastrada —</option>';
    } else {
      selAv.innerHTML = estado.avaliacoes
        .map(
          (a) =>
            `<option value="${escaparHtml(a.avaliacaoId)}">${escaparHtml(a.disciplina || '')} • ${escaparHtml(a.turma || '')} • ${escaparHtml(a.nomeAvaliacao)}</option>`
        )
        .join('');
      if (avAtiva) selAv.value = avAtiva.avaliacaoId;
    }

    const selDisc = document.getElementById('folha-select-disciplina');
    const discs = obterDisciplinasDoProfessor();
    selDisc.innerHTML =
      '<option value="">Padrão da avaliação</option>' +
      discs.map((d) => `<option value="${escaparHtml(d)}">${escaparHtml(d)}</option>`).join('');
    if (estado.filtrosFolha.disciplina && discs.includes(estado.filtrosFolha.disciplina)) {
      selDisc.value = estado.filtrosFolha.disciplina;
    } else {
      estado.filtrosFolha.disciplina = '';
      selDisc.value = '';
    }

    const selTurma = document.getElementById('folha-select-turma');
    const turmas = obterTurmasDoProfessor(estado.filtrosFolha.disciplina);
    selTurma.innerHTML =
      '<option value="">Padrão da avaliação</option>' +
      turmas.map((t) => `<option value="${escaparHtml(t)}">${escaparHtml(t)}</option>`).join('');
    if (estado.filtrosFolha.turma && turmas.includes(estado.filtrosFolha.turma)) {
      selTurma.value = estado.filtrosFolha.turma;
    } else {
      estado.filtrosFolha.turma = '';
      selTurma.value = '';
    }

    atualizarBotoesModoFolhaUI();
  }

  function atualizarFolhaA4() {
    const canvas = document.getElementById('canvas-folha-a4');
    if (!canvas) return;
    const av = obterAvaliacaoAtiva();
    const mod = obterModeloAtivo();

    const numQuestoes = mod ? mod.numQuestoes : av ? av.numQuestoes : estado.config.numQuestoes;
    const numAlternativas = mod ? mod.numAlternativas : av ? av.numAlternativas : estado.config.numAlternativas;
    const disciplina =
      estado.filtrosFolha.disciplina || (av ? av.disciplina : '') || (mod ? mod.disciplina : '') || estado.config.disciplina;
    const turma = estado.filtrosFolha.turma || (av ? av.turma : '') || estado.config.turma;

    const dadosFolha = {
      escola: estado.config.escola || 'ESCOLA / INSTITUIÇÃO',
      professor: av ? obterNomeProfessorPorId(av.professorId) : estado.sessao ? estado.sessao.nome : '',
      disciplina,
      turma,
      avaliacao: av ? av.nomeAvaliacao : mod ? mod.nomeModelo : estado.config.avaliacao || 'Avaliação',
      numQuestoes,
      numAlternativas
    };

    OMR.desenharFolhaA4(canvas, dadosFolha, estado.modoFolha);

    const badge = document.getElementById('badge-resumo-folha');
    if (badge) {
      const ultima = numAlternativas === 5 ? 'E' : 'D';
      badge.textContent = `${numQuestoes} questões (A–${ultima})`;
    }

    const avisoLayout = document.getElementById('aviso-layout-folha');
    if (avisoLayout) {
      if (estado.modoFolha === '4-por-pagina' && numQuestoes > 10) {
        avisoLayout.innerHTML = `<strong>Atenção:</strong> 4 por A4 é recomendado para até <strong>10 questões</strong>. Com ${numQuestoes} questões, prefira <strong>2 por A4</strong> ou <strong>1 por A4</strong> para facilitar a leitura pela câmera.`;
        avisoLayout.classList.remove('oculto');
      } else if (estado.modoFolha === '2-por-pagina' && numQuestoes > 20) {
        avisoLayout.innerHTML = `<strong>Atenção:</strong> 2 por A4 é recomendado para <strong>10 a 20 questões</strong>. Com ${numQuestoes} questões, prefira <strong>1 por A4</strong> para bolinhas maiores.`;
        avisoLayout.classList.remove('oculto');
      } else {
        avisoLayout.classList.add('oculto');
      }
    }
  }

  function baixarFolhaPNG() {
    const canvas = document.getElementById('canvas-folha-a4');
    if (!canvas) return;
    const av = obterAvaliacaoAtiva();
    const nomeBase = (av ? av.nomeAvaliacao : 'gabarito')
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '');
    const link = document.createElement('a');
    link.download = `folha-${nomeBase || 'gabarito'}-${estado.modoFolha}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    mostrarToast('Imagem da folha baixada em PNG.', 'sucesso');
  }

  // ============================================================================
  // 10. ABA CORRIGIR — FLUXO DIRETO DE 3 PASSOS + OMR
  // ============================================================================

  function atualizarTelaCorrigirCabecalho() {
    if (!estado.sessao || ehDiretor()) return;
    const selectAv = document.getElementById('corrigir-select-avaliacao');
    const av = obterAvaliacaoAtiva();

    if (estado.avaliacoes.length === 0) {
      selectAv.innerHTML = '<option value="">— Nenhuma avaliação disponível —</option>';
    } else {
      selectAv.innerHTML = estado.avaliacoes
        .filter((a) => a.ativa !== 'NAO' || ehAdmin())
        .map((a) => {
          const bim = a.bimestre ? ` • ${a.bimestre}` : '';
          return `<option value="${escaparHtml(a.avaliacaoId)}">${escaparHtml(a.disciplina || '')} • ${escaparHtml(a.turma || 'Sem turma')} • ${escaparHtml(a.nomeAvaliacao)}${escaparHtml(bim)}</option>`;
        })
        .join('');
      if (av) selectAv.value = av.avaliacaoId;
    }

    const chipsBox = document.getElementById('resumo-passo-avaliacao');
    if (av) {
      const ult = av.numAlternativas === 5 ? 'E' : 'D';
      chipsBox.innerHTML = `
        <span class="passo-chip">Disciplina: <strong>${escaparHtml(av.disciplina || '—')}</strong></span>
        <span class="passo-chip">Turma: <strong>${escaparHtml(av.turma || '—')}</strong></span>
        <span class="passo-chip">Bimestre: <strong>${escaparHtml(av.bimestre || '—')}</strong></span>
        <span class="passo-chip">Questões: <strong>${av.numQuestoes} (A–${ult})</strong></span>
      `;
      document.getElementById('subtitulo-turma-corrigir').textContent = `Alunos da turma ${av.turma || 'ativa'}`;
    } else {
      chipsBox.innerHTML = '<span class="passo-chip">Nenhuma avaliação selecionada</span>';
      document.getElementById('subtitulo-turma-corrigir').textContent = 'Selecione uma avaliação no Passo 1';
    }

    atualizarAvisoGabaritoIncompleto();
    atualizarSeletorAlunosCorrigir();
  }

  function atualizarAvisoGabaritoIncompleto() {
    const aviso = document.getElementById('aviso-gabarito-incompleto');
    const texto = document.getElementById('texto-aviso-gabarito');
    const av = obterAvaliacaoAtiva();
    if (!av) {
      aviso.classList.add('oculto');
      return;
    }

    const simples = obterGabaritoRespostasSimplesAtivo();
    let preenchidas = 0;
    for (let q = 1; q <= av.numQuestoes; q++) {
      if (simples[String(q)]) preenchidas++;
    }

    if (preenchidas < av.numQuestoes) {
      texto.textContent = `${preenchidas} de ${av.numQuestoes} questões têm gabarito oficial marcado.`;
      aviso.classList.remove('oculto');
    } else {
      aviso.classList.add('oculto');
    }
  }

  function atualizarSeletorAlunosCorrigir() {
    const select = document.getElementById('select-aluno-corrigir');
    const valorAnterior = select.value;
    const av = obterAvaliacaoAtiva();
    const busca = estado.buscaAlunoCorrigir.trim().toLowerCase();
    const todosTurma = obterAlunosDaTurmaAtiva();
    const alunosFiltrados = busca
      ? todosTurma.filter(
          (a) =>
            String(a.nome || '').toLowerCase().includes(busca) ||
            String(a.codigo || a.id || '').toLowerCase().includes(busca)
        )
      : todosTurma;

    const combinados = obterResultadosCombinadosDocente();
    const jaCorrigidos = new Set(
      combinados
        .filter((r) => av && r.avaliacaoId === av.avaliacaoId)
        .map((r) => r.alunoId || String(r.alunoNome || '').toLowerCase())
        .filter(Boolean)
    );

    const opcoes = [
      `<option value="">— Selecione um aluno (${alunosFiltrados.length} na lista) —</option>`
    ];
    alunosFiltrados.forEach((aluno) => {
      const corrigido = jaCorrigidos.has(aluno.id) || jaCorrigidos.has(String(aluno.nome || '').toLowerCase());
      const marca = corrigido ? ' ✓' : '';
      opcoes.push(
        `<option value="${escaparHtml(aluno.id)}">${escaparHtml(aluno.nome)} (${escaparHtml(aluno.codigo || aluno.id)})${marca}</option>`
      );
    });
    select.innerHTML = opcoes.join('');

    if (valorAnterior && alunosFiltrados.some((a) => a.id === valorAnterior)) {
      select.value = valorAnterior;
    } else if (busca && alunosFiltrados.length === 1) {
      select.value = alunosFiltrados[0].id;
    }
    atualizarBadgeAlunoSelecionado();
  }

  function obterAlunoSelecionadoAtual() {
    const rapido = document.getElementById('input-aluno-rapido').value.trim();
    const idSelect = document.getElementById('select-aluno-corrigir').value;

    if (rapido) return { alunoId: '', alunoNome: rapido };
    if (idSelect) {
      const encontrado = obterAlunosDaTurmaAtiva().find((a) => a.id === idSelect);
      if (encontrado) return { alunoId: encontrado.id, alunoNome: encontrado.nome };
    }
    return { alunoId: '', alunoNome: 'Aluno sem nome' };
  }

  function atualizarBadgeAlunoSelecionado() {
    const badge = document.getElementById('badge-aluno-selecionado');
    const { alunoNome } = obterAlunoSelecionadoAtual();
    badge.textContent = alunoNome === 'Aluno sem nome' ? 'Sem aluno' : alunoNome;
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
    box.innerHTML = `<strong>Não foi possível abrir a câmera ao vivo:</strong> ${escaparHtml(mensagem)}<br><small>Use o botão verde <strong>"Tirar / Escolher Foto"</strong> abaixo.</small>`;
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
          ? 'o navegador exige endereço seguro (HTTPS) para abrir a câmera ao vivo.'
          : 'este navegador não suporta acesso direto à câmera ao vivo.';
      exibirErroCamera(motivo);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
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
        msg = 'a permissão da câmera foi negada no navegador.';
      } else if (erro.name === 'NotFoundError' || erro.name === 'DevicesNotFoundError') {
        msg = 'nenhuma câmera foi encontrada neste aparelho.';
      } else if (erro.name === 'NotReadableError') {
        msg = 'a câmera está sendo usada por outro aplicativo.';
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
      mostrarToast('Não foi possível abrir esta imagem.', 'erro');
    };
    img.src = url;
  }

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

    const maxW = 900;
    const escala = Math.min(1, maxW / orig.width);
    estado.leitura.escalaCanvasAjuste = escala;

    canvas.width = Math.round(orig.width * escala);
    canvas.height = Math.round(orig.height * escala);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(orig, 0, 0, canvas.width, canvas.height);

    const pTela = pts.map((p) => ({ x: p.x * escala, y: p.y * escala }));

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

    const raioAlca = Math.max(18, Math.round(canvas.width * 0.028));
    const coresAlca = ['#2563eb', '#0f766e', '#16a34a', '#d97706'];

    for (let i = 0; i < 4; i++) {
      const p = pTela[i];
      const ativo = estado.leitura.indiceArrastando === i;

      ctx.beginPath();
      ctx.arc(p.x, p.y, ativo ? raioAlca * 1.25 : raioAlca, 0, Math.PI * 2);
      ctx.fillStyle = ativo ? 'rgba(239, 68, 68, 0.28)' : 'rgba(255, 255, 255, 0.32)';
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = ativo ? '#ef4444' : coresAlca[i];
      ctx.stroke();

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

    if (estado.leitura.indiceArrastando >= 0) {
      const idx = estado.leitura.indiceArrastando;
      const pOrig = pts[idx];
      const raioLupa = Math.max(58, Math.round(canvas.width * 0.11));
      const lupaNoLadoDireito = pTela[idx].x < canvas.width * 0.5;
      const cxLupa = lupaNoLadoDireito ? canvas.width - raioLupa - 18 : raioLupa + 18;
      const cyLupa = raioLupa + 18;
      const zoom = 2.4;
      const srcRaio = raioLupa / zoom / escala;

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
      const cx = (evento.clientX - rect.left) * (canvas.width / rect.width);
      const cy = (evento.clientY - rect.top) * (canvas.height / rect.height);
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
      estado.leitura.pontos[idx] = { x: Math.round(pos.imgX), y: Math.round(pos.imgY) };
      desenharCanvasAjusteCantos();
    });

    function finalizarArraste(e) {
      if (estado.leitura.indiceArrastando >= 0) {
        estado.leitura.indiceArrastando = -1;
        try {
          canvas.releasePointerCapture(e.pointerId);
        } catch {
          // Ignora
        }
        desenharCanvasAjusteCantos();
      }
    }

    canvas.addEventListener('pointerup', finalizarArraste);
    canvas.addEventListener('pointercancel', finalizarArraste);
  }

  function executarLeituraOMR() {
    if (!estado.leitura.canvasOriginal || !estado.leitura.pontos) return;
    const av = obterAvaliacaoAtiva();
    const numQ = av ? av.numQuestoes : estado.config.numQuestoes;
    const numAlt = av ? av.numAlternativas : estado.config.numAlternativas;

    const layout = OMR.obterLayoutOMR(numQ, numAlt);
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

    const av = obterAvaliacaoAtiva();
    const numQ = av ? av.numQuestoes : layoutAtual.numQuestoes;
    const numAlt = av ? av.numAlternativas : layoutAtual.numAlternativas;
    const notaMax = av ? av.notaMaxima : estado.config.notaMaxima;
    const gabaritoSimples = obterGabaritoRespostasSimplesAtivo();

    const canvasConf = document.getElementById('canvas-conferencia');
    OMR.desenharConferencia(
      canvasConf,
      canvasRetificado,
      layoutAtual,
      respostasAtuais,
      gabaritoSimples,
      detalhesOMR
    );

    const { acertos, totalQuestoes, nota } = calcularDesempenho(
      respostasAtuais,
      gabaritoSimples,
      numQ,
      notaMax
    );
    const { alunoNome } = obterAlunoSelecionadoAtual();

    document.getElementById('conf-nota-valor').textContent = formatarNotaBR(nota);
    document.getElementById('conf-aluno-nome').textContent = alunoNome;
    document.getElementById('conf-prova-resumo').textContent = av
      ? `${av.disciplina || ''} • ${av.turma || ''} • ${av.nomeAvaliacao}`
      : 'Avaliação';
    document.getElementById('conf-acertos-resumo').textContent =
      `${acertos} de ${totalQuestoes} acertos (máx. ${formatarNotaBR(notaMax)})`;

    const container = document.getElementById('lista-conferencia-questoes');
    const letras = OMR.LETRAS.slice(0, numAlt);
    const html = [];

    for (let q = 1; q <= numQ; q++) {
      const k = String(q);
      const resp = respostasAtuais[k] || '';
      const oficial = gabaritoSimples[k] || '';

      let classeLinha = 'status-alerta';
      let classeTag = 'alerta';
      let textoTag = 'Em branco';

      if (resp === 'DUPLA') {
        textoTag = 'Dupla marcação';
      } else if (!resp) {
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
          <div class="conf-q-botoes">${botoesAlts}${btnBranco}</div>
        </div>
      `);
    }

    container.innerHTML = html.join('');
  }

  function confirmarESalvarNota() {
    const av = obterAvaliacaoAtiva();
    if (!av) {
      mostrarToast('Selecione uma avaliação antes de salvar.', 'erro');
      return;
    }

    const { alunoId, alunoNome } = obterAlunoSelecionadoAtual();
    const gabaritoSimples = obterGabaritoRespostasSimplesAtivo();
    const { acertos, totalQuestoes, nota } = calcularDesempenho(
      estado.leitura.respostasAtuais,
      gabaritoSimples,
      av.numQuestoes,
      av.notaMaxima
    );

    const profId = av.professorId || (estado.sessao ? estado.sessao.professorId : '');
    const profNome = obterNomeProfessorPorId(profId);

    salvarResultado({
      escolaId: av.escolaId || estado.config.escolaPadraoId || 'ESC01',
      avaliacaoId: av.avaliacaoId,
      professorId: profId,
      professorNome: profNome,
      disciplina: av.disciplina || '',
      bimestre: av.bimestre || '',
      alunoId,
      alunoNome,
      turma: av.turma || 'Sem turma',
      avaliacao: av.nomeAvaliacao || av.avaliacaoId,
      respostasLidas: estado.leitura.respostasAtuais,
      acertos,
      totalQuestoes,
      nota
    });

    estado.resultados = obterResultados();
    renderizarCabecalhoApp();
    atualizarSeletorAlunosCorrigir();
    renderizarPainelDocente();
    renderizarResultados();

    document.getElementById('input-aluno-rapido').value = '';
    document.getElementById('input-busca-aluno-corrigir').value = '';
    estado.buscaAlunoCorrigir = '';
    document.getElementById('select-aluno-corrigir').value = '';
    atualizarSeletorAlunosCorrigir();
    reiniciarFluxoLeitura();

    mostrarToast(`Nota ${formatarNotaBR(nota)} salva no celular para ${alunoNome}!`, 'sucesso');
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
  // 11. PAINEL DOCENTE (100% OFFLINE — HTML/CSS PUROS + MODAL QUESTÃO A QUESTÃO)
  // ============================================================================

  function obterResultadosCombinadosDocente() {
    const mapa = new Map();
    const mapaAval = {};
    estado.avaliacoes.forEach((a) => {
      mapaAval[a.avaliacaoId] = a;
    });

    // Primeiro resultados remotos já sincronizados
    estado.resultadosRemotos.forEach((r) => {
      const av = r.avaliacaoId ? mapaAval[r.avaliacaoId] : null;
      mapa.set(String(r.id), {
        ...r,
        disciplina: r.disciplina || (av ? av.disciplina : ''),
        bimestre: r.bimestre || (av ? av.bimestre : ''),
        turma: r.turma || (av ? av.turma : ''),
        avaliacao: r.avaliacao || (av ? av.nomeAvaliacao : ''),
        respostasMapa: parseRespostasLidasParaMapa(r.respostasLidas),
        sincronizado: true
      });
    });

    // Depois resultados locais (prioridade sobre remoto se mesmo ID)
    estado.resultados.forEach((r) => {
      const av = r.avaliacaoId ? mapaAval[r.avaliacaoId] : null;
      mapa.set(String(r.id), {
        ...r,
        disciplina: r.disciplina || (av ? av.disciplina : ''),
        bimestre: r.bimestre || (av ? av.bimestre : ''),
        turma: r.turma || (av ? av.turma : ''),
        avaliacao: r.avaliacao || (av ? av.nomeAvaliacao : ''),
        respostasMapa: parseRespostasLidasParaMapa(r.respostasLidas),
        sincronizado: Boolean(r.sincronizado)
      });
    });

    let lista = Array.from(mapa.values());
    if (ehProfessor() && estado.sessao) {
      const meuId = estado.sessao.professorId.toUpperCase();
      lista = lista.filter(
        (r) =>
          !r.professorId ||
          String(r.professorId).toUpperCase() === meuId ||
          Boolean(mapaAval[r.avaliacaoId])
      );
    }
    return lista;
  }

  function renderizarGraficoColunasFaixas(containerId, resultadosLista, notaMaxima) {
    const container = document.getElementById(containerId);
    if (!container) return;
    if (!resultadosLista || resultadosLista.length === 0) {
      container.innerHTML = '<div class="estado-vazio">Sem provas corrigidas neste filtro para montar a distribuição.</div>';
      return;
    }

    const nMax = notaMaxima > 0 ? notaMaxima : 10;
    const c1 = nMax * 0.4;
    const c2 = nMax * 0.6;
    const c3 = nMax * 0.8;

    const rotulos = [
      `0–${formatarUmDecimalBR(Math.max(0, c1 - 0.1))}`,
      `${formatarUmDecimalBR(c1)}–${formatarUmDecimalBR(Math.max(c1, c2 - 0.1))}`,
      `${formatarUmDecimalBR(c2)}–${formatarUmDecimalBR(Math.max(c2, c3 - 0.1))}`,
      `${formatarUmDecimalBR(c3)}–${formatarUmDecimalBR(nMax)}`
    ];
    const contagens = [0, 0, 0, 0];

    resultadosLista.forEach((r) => {
      const n = Number(r.nota) || 0;
      if (n < c1) contagens[0]++;
      else if (n < c2) contagens[1]++;
      else if (n < c3) contagens[2]++;
      else contagens[3]++;
    });

    const maxCont = Math.max(1, ...contagens);
    const colsHtml = contagens
      .map((qtd, idx) => {
        const alturaPct = Math.round((qtd / maxCont) * 100);
        return `
          <div class="coluna-item">
            <span class="coluna-valor">${qtd}</span>
            <div class="coluna-trilho">
              <div class="coluna-barra faixa-${idx}" style="height:${alturaPct}%"></div>
            </div>
            <span class="coluna-rotulo">${rotulos[idx]}</span>
          </div>
        `;
      })
      .join('');

    container.innerHTML = `<div class="grafico-colunas-grid">${colsHtml}</div>`;
  }

  function renderizarGraficoAcertoPorQuestao(containerId, resultadosLista, avObj) {
    const container = document.getElementById(containerId);
    if (!container) return;

    if (!avObj) {
      container.innerHTML =
        '<div class="estado-vazio">Selecione uma avaliação específica acima para visualizar o % de acerto por questão.</div>';
      return;
    }
    if (!resultadosLista || resultadosLista.length === 0) {
      container.innerHTML = '<div class="estado-vazio">Ainda não há provas corrigidas para esta avaliação.</div>';
      return;
    }

    const gabarito = obterGabaritoRespostasSimplesPorId(avObj.avaliacaoId);
    const numQ = Math.max(1, Math.min(30, avObj.numQuestoes || 10));
    const linhas = [];

    for (let q = 1; q <= numQ; q++) {
      const k = String(q);
      const correta = gabarito[k] || '';
      let acertos = 0;

      resultadosLista.forEach((r) => {
        const mapa = r.respostasMapa || parseRespostasLidasParaMapa(r.respostasLidas);
        if (correta && mapa[k] === correta) acertos++;
      });

      const pct = Math.round((acertos / resultadosLista.length) * 100);
      const cor = pct >= 70 ? 'verde' : pct >= 50 ? 'ambar' : 'vermelho';

      linhas.push(`
        <div class="barra-h-linha compacta">
          <span class="barra-h-rotulo">Q${String(q).padStart(2, '0')}</span>
          <div class="barra-h-trilho">
            <div class="barra-h-fill ${cor}" style="width:${pct}%"></div>
          </div>
          <span class="barra-h-valor">${pct}%</span>
        </div>
      `);
    }

    container.innerHTML = linhas.join('');
  }

  function renderizarListaAlunosPainel(containerId, badgeId, resultadosLista, notaMaxima, buscaTexto) {
    const container = document.getElementById(containerId);
    const badge = document.getElementById(badgeId);
    if (!container) return;

    const termo = String(buscaTexto || '').trim().toLowerCase();
    const filtrados = termo
      ? resultadosLista.filter(
          (r) =>
            String(r.alunoNome || '').toLowerCase().includes(termo) ||
            String(r.turma || '').toLowerCase().includes(termo)
        )
      : resultadosLista;

    if (badge) {
      badge.textContent = filtrados.length === 1 ? '1 prova' : `${filtrados.length} provas`;
    }

    if (filtrados.length === 0) {
      container.innerHTML = '<div class="estado-vazio">Nenhum aluno encontrado neste filtro.</div>';
      return;
    }

    const ordenados = filtrados.slice().sort((a, b) => (Number(b.nota) || 0) - (Number(a.nota) || 0));
    const corte = estado.config.notaCortePadrao || 6.0;
    const nMax = notaMaxima > 0 ? notaMaxima : 10;

    container.innerHTML = ordenados
      .map((r) => {
        const nota = Number(r.nota) || 0;
        const pct = Math.max(0, Math.min(100, Math.round((nota / nMax) * 100)));
        const cor = nota >= corte ? '#10b981' : nota >= corte * 0.7 ? '#f59e0b' : '#ef4444';
        const statusLocal = r.sincronizado === false ? ' • Pendente' : '';
        return `
          <button type="button" class="item-painel-aluno" data-detalhe-res-id="${escaparHtml(r.id)}">
            <div class="item-painel-aluno-esq">
              <p class="item-painel-aluno-nome">${escaparHtml(r.alunoNome)}</p>
              <p class="item-painel-aluno-meta">${escaparHtml(r.turma || 'Sem turma')} • ${escaparHtml(r.avaliacao || r.avaliacaoId || '')}${statusLocal}</p>
              <div class="mini-barra-trilho">
                <div class="mini-barra-fill" style="width:${pct}%;background:${cor}"></div>
              </div>
            </div>
            <div class="item-painel-aluno-nota">
              <strong>${formatarNotaBR(nota)}</strong>
              <span>${r.acertos}/${r.totalQuestoes} acertos</span>
            </div>
          </button>
        `;
      })
      .join('');
  }

  function abrirModalDetalheAlunoPorResultado(resultado) {
    if (!resultado) return;
    const av = estado.avaliacoes.find((a) => a.avaliacaoId === resultado.avaliacaoId) || null;
    const numQ = (av && av.numQuestoes) || resultado.totalQuestoes || 10;
    const gabarito = av ? obterGabaritoRespostasSimplesPorId(av.avaliacaoId) : {};
    const respostasMapa = resultado.respostasMapa || parseRespostasLidasParaMapa(resultado.respostasLidas);

    document.getElementById('titulo-detalhe-aluno').textContent = resultado.alunoNome || 'Aluno';
    document.getElementById('subtitulo-detalhe-aluno').textContent =
      `${resultado.turma || 'Sem turma'} • ${resultado.avaliacao || resultado.avaliacaoId || ''} • ${formatarDataHoraBR(resultado.dataHora)}`;

    document.getElementById('resumo-detalhe-aluno').innerHTML = `
      <div class="resumo-detalhe-box"><span>Nota</span><strong>${formatarNotaBR(resultado.nota)}</strong></div>
      <div class="resumo-detalhe-box"><span>Acertos</span><strong>${resultado.acertos}/${resultado.totalQuestoes || numQ}</strong></div>
      <div class="resumo-detalhe-box"><span>Aproveit.</span><strong>${numQ > 0 ? Math.round((resultado.acertos / (resultado.totalQuestoes || numQ)) * 100) : 0}%</strong></div>
    `;

    const itensQ = [];
    for (let q = 1; q <= numQ; q++) {
      const k = String(q);
      const lida = respostasMapa[k] || '';
      const oficial = gabarito[k] || '';
      let classe = 'alerta';
      let rotulo = 'Em branco';

      if (lida === 'DUPLA') {
        rotulo = 'Dupla';
      } else if (!lida) {
        rotulo = 'Branco';
      } else if (oficial && lida === oficial) {
        classe = 'acerto';
        rotulo = 'Acerto';
      } else if (oficial && lida !== oficial) {
        classe = 'erro';
        rotulo = 'Erro';
      } else {
        classe = '';
        rotulo = lida;
      }

      itensQ.push(`
        <div class="linha-detalhe-q ${classe}">
          <strong>Q${String(q).padStart(2, '0')}</strong>
          <span>Lida: <strong>${escaparHtml(lida || '—')}</strong> • Gab: <strong>${escaparHtml(oficial || '—')}</strong></span>
          <span>${rotulo}</span>
        </div>
      `);
    }

    document.getElementById('grade-detalhe-questoes').innerHTML = itensQ.join('');
    document.getElementById('modal-detalhe-aluno').classList.remove('oculto');
  }

  function renderizarPainelDocente() {
    if (!estado.sessao || ehDiretor()) return;

    const selDisc = document.getElementById('doc-filtro-disciplina');
    const selTurma = document.getElementById('doc-filtro-turma');
    const selAval = document.getElementById('doc-filtro-avaliacao');

    // 1. Filtros encadeados: Disciplina -> Turma -> Avaliação
    const disciplinas = obterDisciplinasDoProfessor();
    selDisc.innerHTML =
      '<option value="">Todas as disciplinas</option>' +
      disciplinas.map((d) => `<option value="${escaparHtml(d)}">${escaparHtml(d)}</option>`).join('');
    if (!disciplinas.includes(estado.filtrosDocente.disciplina)) estado.filtrosDocente.disciplina = '';
    selDisc.value = estado.filtrosDocente.disciplina;

    const turmas = obterTurmasDoProfessor(estado.filtrosDocente.disciplina);
    selTurma.innerHTML =
      '<option value="">Todas as turmas</option>' +
      turmas.map((t) => `<option value="${escaparHtml(t)}">${escaparHtml(t)}</option>`).join('');
    if (!turmas.includes(estado.filtrosDocente.turma)) estado.filtrosDocente.turma = '';
    selTurma.value = estado.filtrosDocente.turma;

    const avalsFiltradas = estado.avaliacoes.filter((a) => {
      if (estado.filtrosDocente.disciplina && a.disciplina !== estado.filtrosDocente.disciplina) return false;
      if (estado.filtrosDocente.turma && a.turma !== estado.filtrosDocente.turma) return false;
      return true;
    });
    selAval.innerHTML =
      '<option value="">Todas as avaliações</option>' +
      avalsFiltradas
        .map(
          (a) =>
            `<option value="${escaparHtml(a.avaliacaoId)}">${escaparHtml(a.turma || '')} • ${escaparHtml(a.nomeAvaliacao)}</option>`
        )
        .join('');
    if (!avalsFiltradas.some((a) => a.avaliacaoId === estado.filtrosDocente.avaliacaoId)) {
      estado.filtrosDocente.avaliacaoId = '';
    }
    selAval.value = estado.filtrosDocente.avaliacaoId;

    // 2. Filtra resultados combinados (servidor + pendentes locais)
    const todos = obterResultadosCombinadosDocente();
    const filtrados = todos.filter((r) => {
      if (estado.filtrosDocente.disciplina && r.disciplina !== estado.filtrosDocente.disciplina) return false;
      if (estado.filtrosDocente.turma && r.turma !== estado.filtrosDocente.turma) return false;
      if (estado.filtrosDocente.avaliacaoId && r.avaliacaoId !== estado.filtrosDocente.avaliacaoId) return false;
      return true;
    });

    const avSelecionada = estado.filtrosDocente.avaliacaoId
      ? estado.avaliacoes.find((a) => a.avaliacaoId === estado.filtrosDocente.avaliacaoId) || null
      : avalsFiltradas.length === 1
        ? avalsFiltradas[0]
        : null;

    // 3. 4 KPIs no topo
    const turmaRef = estado.filtrosDocente.turma || (avSelecionada ? avSelecionada.turma : '');
    const totalAlunosTurma = turmaRef
      ? obterAlunosDaTurma(turmaRef).length
      : estado.alunos.filter((a) => a.ativo !== 'NAO').length;
    const corte = estado.config.notaCortePadrao || 6.0;
    const notaMax = avSelecionada ? avSelecionada.notaMaxima : estado.config.notaMaxima || 10;

    document.getElementById('doc-kpi-corrigidos').textContent = `${filtrados.length} / ${totalAlunosTurma}`;
    document.getElementById('doc-kpi-corte-rotulo').textContent = `≥ ${formatarUmDecimalBR(corte)}`;

    if (filtrados.length === 0) {
      document.getElementById('doc-kpi-media').textContent = '—';
      document.getElementById('doc-kpi-extremos').textContent = '—';
      document.getElementById('doc-kpi-corte').textContent = '—';
    } else {
      const notas = filtrados.map((r) => Number(r.nota) || 0);
      const media = notas.reduce((acc, n) => acc + n, 0) / notas.length;
      const maior = Math.max(...notas);
      const menor = Math.min(...notas);
      const acima = notas.filter((n) => n >= corte).length;
      const pctAcima = Math.round((acima / notas.length) * 100);

      document.getElementById('doc-kpi-media').textContent = formatarNotaBR(media);
      document.getElementById('doc-kpi-extremos').textContent = `${formatarUmDecimalBR(maior)} / ${formatarUmDecimalBR(menor)}`;
      document.getElementById('doc-kpi-corte').textContent = `${pctAcima}%`;
    }

    // 4. Gráficos e lista
    renderizarGraficoColunasFaixas('doc-grafico-faixas', filtrados, notaMax);
    renderizarGraficoAcertoPorQuestao('doc-grafico-questoes', filtrados, avSelecionada);
    renderizarListaAlunosPainel(
      'doc-lista-alunos',
      'doc-badge-alunos-lista',
      filtrados,
      notaMax,
      estado.filtrosDocente.busca
    );
  }

  // ============================================================================
  // 12. PAINEL GESTÃO — PERFIL DO DIRETOR (SOMENTE LEITURA GLOBAL)
  // ============================================================================

  async function carregarResumoGestaoServidor(opcoes) {
    const silencioso = Boolean(opcoes && opcoes.silencioso);
    if (!estado.sessao || !ehDiretor() || estado.gestaoCarregando) return;
    const val = validarUrlAppsScript(estado.config.urlAppsScript);
    if (!val.ok || !navigator.onLine) {
      if (!silencioso) mostrarToast('Sem internet no momento. Exibindo últimos dados salvos no celular.');
      renderizarPainelGestao();
      return;
    }

    estado.gestaoCarregando = true;
    const sub = document.getElementById('gestao-subtitulo-status');
    if (sub) sub.textContent = 'Atualizando indicadores da escola...';

    try {
      const f = estado.filtrosGestao;
      const dados = await requisicaoGetPlanilha(val.url, {
        acao: 'resumoGestao',
        professorId: estado.sessao.professorId,
        pin: estado.sessao.pin,
        token: estado.config.chaveAcesso,
        escolaId: f.escolaId,
        bimestre: f.bimestre,
        disciplina: f.disciplina,
        turma: f.turma,
        professorFiltroId: f.professorId,
        avaliacaoId: f.avaliacaoId,
        notaCorte: estado.config.notaCortePadrao || 6.0
      });

      // Nota: apps-script.gs usa params.professorId para autenticação e também como filtro quando não é Professor!
      // Portanto, quando houver filtro de professor específico no Diretor, filtramos detalhes via listarResultadosPainel
      // ou usamos os dados globais sem sobrescrever o professorId autenticado.
      estado.resumoGestao = dados;
      salvarJSONSeguro(CHAVES_STORAGE.RESUMO_GESTAO, dados);
      if (sub) sub.textContent = `Atualizado em ${formatarDataHoraBR(dados.atualizadoEm)} (somente leitura)`;
      if (!silencioso) mostrarToast('Painel Gestão atualizado!', 'sucesso');

      // Se uma avaliação específica ou professor específico estiver filtrado, busca detalhes paginados
      if (f.avaliacaoId || f.professorId) {
        await carregarResultadosDiretorServidor({ resetar: true, silencioso: true });
      }
    } catch (erro) {
      const msg = traduzirErroRede(erro);
      if (sub) sub.textContent = msg;
      if (!silencioso) mostrarToast(msg, 'erro');
    } finally {
      estado.gestaoCarregando = false;
      renderizarPainelGestao();
    }
  }

  async function carregarResultadosDiretorServidor(opcoes) {
    const resetar = Boolean(opcoes && opcoes.resetar);
    const silencioso = Boolean(opcoes && opcoes.silencioso);
    if (!estado.sessao || !ehDiretor()) return [];

    const val = validarUrlAppsScript(estado.config.urlAppsScript);
    if (!val.ok || !navigator.onLine) {
      if (!silencioso) mostrarToast('Sem internet para carregar a lista completa agora.');
      return estado.gestaoResultados;
    }

    const offset = resetar ? 0 : estado.gestaoOffset;
    const limite = 200;
    const f = estado.filtrosGestao;

    try {
      const dados = await requisicaoGetPlanilha(val.url, {
        acao: 'listarResultadosPainel',
        professorId: estado.sessao.professorId,
        pin: estado.sessao.pin,
        token: estado.config.chaveAcesso,
        escolaId: f.escolaId,
        bimestre: f.bimestre,
        disciplina: f.disciplina,
        turma: f.turma,
        avaliacaoId: f.avaliacaoId,
        limite,
        offset
      });

      const recebidos = Array.isArray(dados.resultados) ? dados.resultados : [];
      const normalizados = recebidos.map((r) => ({
        ...r,
        respostasMapa: parseRespostasLidasParaMapa(r.respostasLidas),
        sincronizado: true
      }));

      if (resetar) {
        estado.gestaoResultados = normalizados;
        estado.gestaoOffset = normalizados.length;
      } else {
        const idsExist = new Set(estado.gestaoResultados.map((x) => x.id));
        normalizados.forEach((n) => {
          if (!idsExist.has(n.id)) estado.gestaoResultados.push(n);
        });
        estado.gestaoOffset += normalizados.length;
      }
      estado.gestaoTotalFiltrado = Number(dados.totalFiltrado) || estado.gestaoResultados.length;
      return estado.gestaoResultados;
    } catch (erro) {
      if (!silencioso) mostrarToast(traduzirErroRede(erro), 'erro');
      return estado.gestaoResultados;
    }
  }

  function obterResultadosGestaoFiltradosPorProfessor() {
    const profFiltro = estado.filtrosGestao.professorId;
    if (!profFiltro) return estado.gestaoResultados;
    return estado.gestaoResultados.filter(
      (r) => String(r.professorId || '').toUpperCase() === profFiltro.toUpperCase()
    );
  }

  function renderizarPainelGestao() {
    if (!estado.sessao || !ehDiretor()) return;

    // Botão Abrir Dashboard na Planilha
    const btnDash = document.getElementById('btn-gestao-dashboard-planilha');
    const dicaDash = document.getElementById('dica-link-dashboard');
    const urlDash = String(estado.config.urlDashboardVisual || '').trim();
    if (urlDash && /^https?:\/\//i.test(urlDash)) {
      btnDash.href = urlDash;
      btnDash.classList.remove('btn-desabilitado');
      btnDash.removeAttribute('aria-disabled');
      dicaDash.classList.add('oculto');
    } else {
      btnDash.href = '#';
      btnDash.classList.add('btn-desabilitado');
      btnDash.setAttribute('aria-disabled', 'true');
      dicaDash.classList.remove('oculto');
    }

    // Popula dropdowns dos filtros cruzados
    const selEsc = document.getElementById('ges-filtro-escola');
    const selDisc = document.getElementById('ges-filtro-disciplina');
    const selTurma = document.getElementById('ges-filtro-turma');
    const selProf = document.getElementById('ges-filtro-professor');
    const selAval = document.getElementById('ges-filtro-avaliacao');

    selEsc.innerHTML =
      '<option value="">Todas as escolas</option>' +
      estado.escolas
        .filter((e) => e.ativa !== 'NAO')
        .map((e) => `<option value="${escaparHtml(e.escolaId)}">${escaparHtml(e.nomeEscola)}</option>`)
        .join('');
    selEsc.value = estado.filtrosGestao.escolaId;

    selDisc.innerHTML =
      '<option value="">Todos os componentes</option>' +
      ordenarPtBr(estado.disciplinas.filter((d) => d.ativa !== 'NAO').map((d) => d.nomeDisciplina))
        .map((d) => `<option value="${escaparHtml(d)}">${escaparHtml(d)}</option>`)
        .join('');
    selDisc.value = estado.filtrosGestao.disciplina;

    selTurma.innerHTML =
      '<option value="">Todas as turmas</option>' +
      estado.turmas
        .filter((t) => t.ativa !== 'NAO')
        .map((t) => `<option value="${escaparHtml(t.nomeTurma)}">${escaparHtml(t.nomeTurma)}</option>`)
        .join('');
    selTurma.value = estado.filtrosGestao.turma;

    selProf.innerHTML =
      '<option value="">Todos os professores</option>' +
      estado.professores
        .filter((p) => p.ativo !== 'NAO' && p.papel !== 'Diretor')
        .map((p) => `<option value="${escaparHtml(p.professorId)}">${escaparHtml(p.nome)}</option>`)
        .join('');
    selProf.value = estado.filtrosGestao.professorId;

    const avalsGestao = estado.avaliacoes.filter((a) => {
      if (estado.filtrosGestao.escolaId && a.escolaId !== estado.filtrosGestao.escolaId) return false;
      if (estado.filtrosGestao.bimestre && a.bimestre !== estado.filtrosGestao.bimestre) return false;
      if (estado.filtrosGestao.disciplina && a.disciplina !== estado.filtrosGestao.disciplina) return false;
      if (estado.filtrosGestao.turma && a.turma !== estado.filtrosGestao.turma) return false;
      if (estado.filtrosGestao.professorId && a.professorId !== estado.filtrosGestao.professorId) return false;
      return true;
    });
    selAval.innerHTML =
      '<option value="">Todas as avaliações</option>' +
      avalsGestao
        .map(
          (a) =>
            `<option value="${escaparHtml(a.avaliacaoId)}">${escaparHtml(a.avaliacaoId)} • ${escaparHtml(a.turma || '')} • ${escaparHtml(a.nomeAvaliacao)}</option>`
        )
        .join('');
    if (!avalsGestao.some((a) => a.avaliacaoId === estado.filtrosGestao.avaliacaoId)) {
      estado.filtrosGestao.avaliacaoId = '';
    }
    selAval.value = estado.filtrosGestao.avaliacaoId;

    // Indicadores e gráficos
    const resumo = estado.resumoGestao;
    const corte = estado.config.notaCortePadrao || 6.0;
    document.getElementById('ges-kpi-corte-rotulo').textContent = `≥ ${formatarUmDecimalBR(corte)}`;

    const profFiltradoAtivo = Boolean(estado.filtrosGestao.professorId);
    let totalProvas = 0;
    let mediaGeral = 0;
    let taxaAprov = 0;
    let porTurmaMapa = {};
    let porDiscMapa = {};
    let turmasComLanc = 0;
    let profsComLanc = 0;

    if (profFiltradoAtivo) {
      const resProf = obterResultadosGestaoFiltradosPorProfessor();
      totalProvas = resProf.length;
      if (totalProvas > 0) {
        const soma = resProf.reduce((acc, r) => acc + (Number(r.nota) || 0), 0);
        mediaGeral = soma / totalProvas;
        taxaAprov = (resProf.filter((r) => (Number(r.nota) || 0) >= corte).length / totalProvas) * 100;
        const setT = new Set();
        resProf.forEach((r) => {
          if (r.turma) {
            setT.add(r.turma);
            if (!porTurmaMapa[r.turma]) porTurmaMapa[r.turma] = { soma: 0, qtd: 0 };
            porTurmaMapa[r.turma].soma += Number(r.nota) || 0;
            porTurmaMapa[r.turma].qtd++;
          }
          if (r.disciplina) {
            if (!porDiscMapa[r.disciplina]) porDiscMapa[r.disciplina] = { soma: 0, qtd: 0 };
            porDiscMapa[r.disciplina].soma += Number(r.nota) || 0;
            porDiscMapa[r.disciplina].qtd++;
          }
        });
        turmasComLanc = setT.size;
        profsComLanc = 1;
      }
    } else if (resumo && resumo.totais) {
      totalProvas = Number(resumo.totais.totalProvas) || 0;
      mediaGeral = Number(resumo.totais.mediaGeral) || 0;
      taxaAprov = Number(resumo.totais.taxaAprovacao) || 0;
      (resumo.porTurma || []).forEach((g) => {
        porTurmaMapa[g.turma] = { media: Number(g.media) || 0, qtd: Number(g.totalProvas) || 0 };
      });
      (resumo.porDisciplina || []).forEach((g) => {
        porDiscMapa[g.disciplina] = { media: Number(g.media) || 0, qtd: Number(g.totalProvas) || 0 };
      });
      turmasComLanc = (resumo.porTurma || []).filter((g) => (g.totalProvas || 0) > 0).length;
      profsComLanc = (resumo.coberturaProfessores || []).filter((c) => (c.totalProvasLancadas || 0) > 0).length;
    }

    document.getElementById('ges-kpi-provas').textContent = String(totalProvas);
    document.getElementById('ges-kpi-media').textContent = totalProvas > 0 ? formatarNotaBR(mediaGeral) : '—';
    document.getElementById('ges-kpi-corte').textContent = totalProvas > 0 ? `${formatarUmDecimalBR(taxaAprov)}%` : '—';
    document.getElementById('ges-kpi-cobertura').textContent = `${turmasComLanc}T / ${profsComLanc}P`;

    // Gráfico 1: Média por Turma (5º ao 9º ano — todas as 10 turmas)
    const turmasBase = estado.turmas.filter((t) => t.ativa !== 'NAO').map((t) => t.nomeTurma);
    const listaTurmasGraf = turmasBase.length > 0 ? turmasBase : Object.keys(porTurmaMapa);
    const boxTurmas = document.getElementById('ges-grafico-turmas');
    if (listaTurmasGraf.length === 0) {
      boxTurmas.innerHTML = '<div class="estado-vazio">Nenhuma turma cadastrada.</div>';
    } else {
      boxTurmas.innerHTML = listaTurmasGraf
        .map((nomeT) => {
          const info = porTurmaMapa[nomeT];
          const media = info ? (info.media !== undefined ? info.media : info.qtd > 0 ? info.soma / info.qtd : 0) : 0;
          const qtd = info ? info.qtd : 0;
          const pct = Math.max(0, Math.min(100, Math.round((media / 10) * 100)));
          const cor = qtd === 0 ? 'cinza' : media >= corte ? 'verde' : media >= corte * 0.7 ? 'ambar' : 'vermelho';
          return `
            <div class="barra-h-linha">
              <span class="barra-h-rotulo" title="${escaparHtml(nomeT)}">${escaparHtml(nomeT)}</span>
              <div class="barra-h-trilho"><div class="barra-h-fill ${cor}" style="width:${pct}%"></div></div>
              <span class="barra-h-valor">${qtd > 0 ? formatarNotaBR(media) : '—'}</span>
            </div>
          `;
        })
        .join('');
    }

    // Gráfico 2: Média por Componente Curricular (os 14 componentes)
    const discBase = ordenarPtBr(estado.disciplinas.filter((d) => d.ativa !== 'NAO').map((d) => d.nomeDisciplina));
    const listaDiscGraf = discBase.length > 0 ? discBase : Object.keys(porDiscMapa);
    const boxDisc = document.getElementById('ges-grafico-disciplinas');
    if (listaDiscGraf.length === 0) {
      boxDisc.innerHTML = '<div class="estado-vazio">Nenhum componente cadastrado.</div>';
    } else {
      boxDisc.innerHTML = listaDiscGraf
        .map((nomeD) => {
          const info = porDiscMapa[nomeD];
          const media = info ? (info.media !== undefined ? info.media : info.qtd > 0 ? info.soma / info.qtd : 0) : 0;
          const qtd = info ? info.qtd : 0;
          const pct = Math.max(0, Math.min(100, Math.round((media / 10) * 100)));
          const cor = qtd === 0 ? 'cinza' : media >= corte ? 'indigo' : media >= corte * 0.7 ? 'ambar' : 'vermelho';
          return `
            <div class="barra-h-linha">
              <span class="barra-h-rotulo" title="${escaparHtml(nomeD)}">${escaparHtml(nomeD)}</span>
              <div class="barra-h-trilho"><div class="barra-h-fill ${cor}" style="width:${pct}%"></div></div>
              <span class="barra-h-valor">${qtd > 0 ? formatarNotaBR(media) : '—'}</span>
            </div>
          `;
        })
        .join('');
    }

    // Gráfico 3: Cobertura de Lançamentos por Professor
    const boxCob = document.getElementById('ges-grafico-cobertura');
    const cobServidor = (resumo && Array.isArray(resumo.coberturaProfessores) ? resumo.coberturaProfessores : []).slice();
    const mapaCob = {};
    cobServidor.forEach((c) => {
      mapaCob[c.professorId] = c;
    });

    const docentesAtivos = estado.professores.filter((p) => p.ativo !== 'NAO' && p.papel === 'Professor');
    const linhasCob = docentesAtivos
      .filter((p) => !estado.filtrosGestao.professorId || p.professorId === estado.filtrosGestao.professorId)
      .map((p) => {
        const c = mapaCob[p.professorId] || {
          professorId: p.professorId,
          professorNome: p.nome,
          totalAvaliacoesAtivas: 0,
          totalProvasLancadas: 0,
          avaliacoesSemLancamento: 0
        };
        const qtdAtr = estado.atribuicoes.filter((a) => a.ativa !== 'NAO' && a.professorId === p.professorId).length;
        return { ...c, disciplina: p.disciplina || '', qtdAtr };
      });

    if (linhasCob.length === 0) {
      boxCob.innerHTML = '<div class="estado-vazio">Nenhum professor cadastrado para exibir cobertura.</div>';
    } else {
      boxCob.innerHTML = linhasCob
        .map((c) => {
          const classe =
            c.totalProvasLancadas > 0 && c.avaliacoesSemLancamento === 0
              ? 'ok'
              : c.totalProvasLancadas > 0
                ? 'pendente'
                : 'zero';
          const rotulo =
            c.totalProvasLancadas > 0
              ? `${c.totalProvasLancadas} prova(s) lançada(s)`
              : c.totalAvaliacoesAtivas > 0
                ? `${c.avaliacoesSemLancamento} avaliação(ões) sem lançamento`
                : 'Sem lançamento ainda';
          return `
            <div class="item-cobertura">
              <div class="item-cobertura-info">
                <strong>${escaparHtml(c.professorNome)}</strong>
                <small>${escaparHtml(c.disciplina || 'Docente')} • ${c.totalAvaliacoesAtivas} aval. ativa(s)${c.qtdAtr ? ' • ' + c.qtdAtr + ' atrib.' : ''}</small>
              </div>
              <span class="selo-cobertura ${classe}">${rotulo}</span>
            </div>
          `;
        })
        .join('');
    }

    // Seção 4: Detalhes quando uma Avaliação específica é selecionada
    const blocoDet = document.getElementById('ges-bloco-avaliacao-detalhe');
    const avObj = estado.filtrosGestao.avaliacaoId
      ? estado.avaliacoes.find((a) => a.avaliacaoId === estado.filtrosGestao.avaliacaoId) || null
      : null;

    if (avObj) {
      blocoDet.classList.remove('oculto');
      document.getElementById('ges-av-detalhe-titulo').textContent =
        `${avObj.avaliacaoId} • ${avObj.disciplina || ''} • ${avObj.turma || ''} • ${avObj.nomeAvaliacao}`;
      const listaAv = obterResultadosGestaoFiltradosPorProfessor().filter(
        (r) => r.avaliacaoId === avObj.avaliacaoId || r.avaliacao === avObj.nomeAvaliacao
      );
      renderizarGraficoColunasFaixas('ges-grafico-faixas-av', listaAv, avObj.notaMaxima);
      renderizarGraficoAcertoPorQuestao('ges-grafico-questoes-av', listaAv, avObj);
      renderizarListaAlunosPainel(
        'ges-lista-alunos-av',
        'ges-badge-alunos-av',
        listaAv,
        avObj.notaMaxima,
        estado.filtrosGestao.buscaAluno
      );
      const boxMais = document.getElementById('ges-box-carregar-mais-av');
      boxMais.classList.toggle('oculto', estado.gestaoResultados.length >= estado.gestaoTotalFiltrado);
    } else {
      blocoDet.classList.add('oculto');
    }
  }

  // ============================================================================
  // 13. ABA RESULTADOS (ENVIO PARA PLANILHA, CONSULTA DIRETOR E EXPORTAÇÃO CSV)
  // ============================================================================

  function atualizarFiltroResultadosOpcoes() {
    const select = document.getElementById('filtro-resultados-avaliacao');
    const anterior = estado.filtroResultadosAvaliacao;
    const mapa = new Map();

    estado.avaliacoes.forEach((a) => {
      mapa.set(a.avaliacaoId, `${a.avaliacaoId} • ${a.turma || ''} • ${a.nomeAvaliacao}`);
    });
    const base = ehDiretor() ? estado.gestaoResultados : estado.resultados;
    base.forEach((r) => {
      const chave = r.avaliacaoId || r.avaliacao || 'Sem avaliação';
      if (!mapa.has(chave)) {
        mapa.set(chave, r.turma ? `${chave} • ${r.turma}` : chave);
      }
    });

    const opcoes = ['<option value="">Todas as avaliações</option>'];
    mapa.forEach((rotulo, valor) => {
      opcoes.push(`<option value="${escaparHtml(valor)}">${escaparHtml(rotulo)}</option>`);
    });
    select.innerHTML = opcoes.join('');

    if (anterior && mapa.has(anterior)) {
      select.value = anterior;
    } else {
      estado.filtroResultadosAvaliacao = '';
      select.value = '';
    }
  }

  function renderizarResultados() {
    estado.resultados = obterResultados();
    atualizarFiltroResultadosOpcoes();

    const modoDiretor = ehDiretor();
    document.getElementById('box-busca-resultados-diretor').classList.toggle('oculto', !modoDiretor);
    document.getElementById('btn-enviar-pendentes').classList.toggle('oculto', modoDiretor);
    document.getElementById('btn-atualizar-resultados-diretor').classList.toggle('oculto', !modoDiretor);
    document.getElementById('btn-limpar-resultados').classList.toggle('oculto', !(ehAdmin() || ehModoLocal()));

    const filtro = estado.filtroResultadosAvaliacao;
    const fonte = modoDiretor ? estado.gestaoResultados : estado.resultados;
    const busca = modoDiretor ? estado.buscaResultadosDiretor.trim().toLowerCase() : '';

    const listaFiltrada = fonte.filter((r) => {
      if (filtro && (r.avaliacaoId || r.avaliacao || 'Sem avaliação') !== filtro) return false;
      if (busca) {
        const alvo = `${r.alunoNome || ''} ${r.turma || ''} ${r.disciplina || ''} ${r.professorNome || ''}`.toLowerCase();
        if (!alvo.includes(busca)) return false;
      }
      return true;
    });

    const total = listaFiltrada.length;
    document.getElementById('res-total').textContent = String(total);

    const badgePend = document.getElementById('badge-pendentes-cabecalho');
    const bannerPend = document.getElementById('banner-pendentes-envio');
    const textoPend = document.getElementById('texto-pendentes-envio');
    const btnEnviar = document.getElementById('btn-enviar-pendentes');
    const boxMais = document.getElementById('box-carregar-mais-resultados');

    if (modoDiretor) {
      document.getElementById('titulo-card-resultados').textContent = 'Resultados da Escola (Somente leitura)';
      document.getElementById('dica-resultados-texto').textContent =
        'Consulta global somente leitura. Toque em qualquer prova para ver o gabarito comparado ou exporte em CSV.';
      badgePend.textContent = `${estado.gestaoResultados.length} de ${estado.gestaoTotalFiltrado || estado.gestaoResultados.length}`;
      bannerPend.classList.add('oculto');
      boxMais.classList.toggle('oculto', estado.gestaoResultados.length >= estado.gestaoTotalFiltrado);
    } else {
      document.getElementById('titulo-card-resultados').textContent = 'Provas Salvas no Celular';
      document.getElementById('dica-resultados-texto').innerHTML =
        'As notas ficam salvas no celular mesmo sem internet. Quando estiver online, toque em <strong>Enviar provas salvas</strong> ou use <strong>Exportar CSV</strong> como backup.';
      boxMais.classList.add('oculto');

      const pendentesTotal = estado.resultados.filter((r) => !r.sincronizado).length;
      badgePend.textContent = pendentesTotal === 1 ? '1 pendente' : `${pendentesTotal} pendentes`;

      if (estado.resultados.length === 0) {
        bannerPend.classList.add('oculto');
        btnEnviar.textContent = 'Enviar provas salvas';
        btnEnviar.disabled = true;
      } else if (pendentesTotal > 0) {
        bannerPend.classList.remove('oculto', 'tudo-enviado');
        textoPend.textContent =
          pendentesTotal === 1
            ? '1 prova salva no celular aguardando envio.'
            : `${pendentesTotal} provas salvas no celular aguardando envio.`;
        btnEnviar.textContent = `Enviar provas salvas (${pendentesTotal})`;
        btnEnviar.disabled = estado.sincronizando || ehModoLocal() || !estado.sessao;
      } else {
        bannerPend.classList.remove('oculto');
        bannerPend.classList.add('tudo-enviado');
        textoPend.textContent = 'Todas as provas salvas já foram enviadas.';
        btnEnviar.textContent = 'Tudo enviado';
        btnEnviar.disabled = true;
      }
    }

    if (total === 0) {
      document.getElementById('res-media').textContent = '—';
      document.getElementById('res-maior').textContent = '—';
      document.getElementById('res-menor').textContent = '—';
      document.getElementById('lista-resultados').innerHTML =
        '<div class="estado-vazio">Nenhuma prova encontrada para este filtro.</div>';
      return;
    }

    const notas = listaFiltrada.map((r) => Number(r.nota) || 0);
    const media = notas.reduce((acc, n) => acc + n, 0) / total;
    document.getElementById('res-media').textContent = formatarNotaBR(media);
    document.getElementById('res-maior').textContent = formatarNotaBR(Math.max(...notas));
    document.getElementById('res-menor').textContent = formatarNotaBR(Math.min(...notas));

    const html = listaFiltrada.map((r) => {
      const selo = r.sincronizado
        ? '<span class="selo-sincronizado">Enviado</span>'
        : '<span class="selo-pendente">Salvo no celular</span>';

      const meta = [r.disciplina, r.turma, r.avaliacao, r.professorNome, formatarDataHoraBR(r.dataHora)]
        .filter(Boolean)
        .join(' • ');

      const podeExcluirItem = !modoDiretor && (!r.sincronizado || ehAdmin() || ehModoLocal());

      return `
        <div class="item-resultado">
          <div class="item-res-principal" data-ver-res-id="${escaparHtml(r.id)}" style="cursor:pointer">
            <p class="item-res-nome">${escaparHtml(r.alunoNome)}</p>
            <p class="item-res-meta">${escaparHtml(meta)}</p>
            ${selo}
          </div>
          <div class="item-res-lateral">
            <div class="badge-nota-lista">
              <strong>${formatarNotaBR(r.nota)}</strong>
              <span>${r.acertos}/${r.totalQuestoes} acertos</span>
            </div>
            ${
              podeExcluirItem
                ? `<button type="button" class="btn-remover-icone" data-excluir-resultado="${escaparHtml(r.id)}" aria-label="Excluir resultado de ${escaparHtml(r.alunoNome)}">✕</button>`
                : ''
            }
          </div>
        </div>
      `;
    });

    document.getElementById('lista-resultados').innerHTML = html.join('');
  }

  async function enviarPendentesParaPlanilha() {
    if (estado.sincronizando || ehDiretor()) return;
    if (!estado.sessao || ehModoLocal()) {
      const msg = 'Faça login com seu usuário e PIN para enviar as provas salvas.';
      definirStatusResultados(msg, 'erro');
      mostrarToast(msg, 'erro');
      return;
    }

    const pendentes = obterResultados().filter((r) => !r.sincronizado);
    if (pendentes.length === 0) {
      mostrarToast('Todas as provas já foram enviadas.');
      return;
    }

    const val = validarUrlAppsScript(estado.config.urlAppsScript);
    if (!val.ok) {
      definirStatusResultados(val.erro, 'erro');
      mostrarToast(val.erro, 'erro');
      return;
    }

    if (!navigator.onLine) {
      const msgOff = 'Salvo no celular (sem internet). Tente novamente quando estiver online.';
      definirStatusResultados(msgOff, 'erro');
      mostrarToast(msgOff, 'erro');
      return;
    }

    estado.sincronizando = true;
    renderizarResultados();
    definirStatusResultados(`Enviando ${pendentes.length} prova(s) salva(s)...`, 'carregando');

    try {
      const payloadResultados = pendentes.map((r) => prepararPayloadEtapa2(r, estado.config));
      const dados = await requisicaoPostPlanilha(val.url, {
        acao: 'salvarResultados',
        professorId: estado.sessao.professorId,
        pin: estado.sessao.pin,
        token: estado.config.chaveAcesso,
        resultados: payloadResultados
      });

      const salvosIds = Array.isArray(dados.salvosIds) ? dados.salvosIds : [];
      const ignoradosDuplicados = Array.isArray(dados.ignoradosDuplicados) ? dados.ignoradosDuplicados : [];
      marcarResultadosSincronizados(salvosIds.concat(ignoradosDuplicados));

      estado.resultados = obterResultados();
      estado.config = salvarConfig({ ...estado.config, ultimaSincronizacao: new Date().toISOString() });

      let msgOk = `${salvosIds.length} prova(s) enviada(s) com sucesso.`;
      if (ignoradosDuplicados.length > 0) {
        msgOk += ` ${ignoradosDuplicados.length} já constava(m) na planilha.`;
      }
      definirStatusResultados(msgOk, 'sucesso');
      mostrarToast('Envio concluído!', 'sucesso');
    } catch (erro) {
      const msgErro = traduzirErroRede(erro);
      definirStatusResultados(`${msgErro} Nenhuma prova salva no celular foi perdida.`, 'erro');
      mostrarToast('Não foi possível enviar agora. Provas mantidas no celular.', 'erro');
    } finally {
      estado.sincronizando = false;
      renderizarCabecalhoApp();
      renderizarPainelDocente();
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

  function baixarListaComoCSV(lista, nomeArquivoPrefixo) {
    if (!lista || lista.length === 0) {
      mostrarToast('Não há dados neste filtro para exportar.', 'erro');
      return;
    }

    const cabecalho = [
      'ID',
      'EscolaID',
      'AvaliacaoID',
      'ProfessorID',
      'ProfessorNome',
      'Disciplina',
      'Bimestre',
      'AlunoID',
      'Aluno',
      'Turma',
      'Avaliação',
      'Acertos',
      'Total de Questões',
      'Nota',
      'Data/Hora',
      'Status',
      'Respostas Lidas'
    ];
    const linhas = [cabecalho.map(escaparCelulaCSV).join(';')];

    lista.forEach((r) => {
      linhas.push(
        [
          r.id || '',
          r.escolaId || estado.config.escolaPadraoId || 'ESC01',
          r.avaliacaoId || '',
          r.professorId || '',
          r.professorNome || '',
          r.disciplina || '',
          r.bimestre || '',
          r.alunoId || '',
          r.alunoNome || '',
          r.turma || '',
          r.avaliacao || '',
          r.acertos || 0,
          r.totalQuestoes || 0,
          formatarNotaBR(r.nota),
          formatarDataHoraBR(r.dataHora),
          r.sincronizado === false ? 'Salvo no celular' : 'Enviado',
          formatarRespostasMapaParaTexto(r.respostasLidas)
        ]
          .map(escaparCelulaCSV)
          .join(';')
      );
    });

    const blob = new Blob(['\uFEFF' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${nomeArquivoPrefixo || 'gabarito-resultados'}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    mostrarToast('Arquivo CSV exportado!', 'sucesso');
  }

  function exportarDocenteCSV() {
    const todos = obterResultadosCombinadosDocente();
    const filtrados = todos.filter((r) => {
      if (estado.filtrosDocente.disciplina && r.disciplina !== estado.filtrosDocente.disciplina) return false;
      if (estado.filtrosDocente.turma && r.turma !== estado.filtrosDocente.turma) return false;
      if (estado.filtrosDocente.avaliacaoId && r.avaliacaoId !== estado.filtrosDocente.avaliacaoId) return false;
      return true;
    });
    baixarListaComoCSV(filtrados, 'painel-docente');
  }

  async function exportarGestaoCSV() {
    let lista = obterResultadosGestaoFiltradosPorProfessor();
    if (lista.length === 0 && navigator.onLine) {
      mostrarToast('Preparando dados filtrados para CSV...');
      await carregarResultadosDiretorServidor({ resetar: true, silencioso: true });
      lista = obterResultadosGestaoFiltradosPorProfessor();
    }
    baixarListaComoCSV(lista, 'painel-gestao-etidfg');
  }

  function exportarResultadosCSV() {
    if (ehDiretor()) {
      exportarGestaoCSV();
      return;
    }
    const filtro = estado.filtroResultadosAvaliacao;
    const lista = filtro
      ? obterResultados().filter((r) => (r.avaliacaoId || r.avaliacao || 'Sem avaliação') === filtro)
      : obterResultados();
    baixarListaComoCSV(lista, 'resultados-gabarito');
  }

  // ============================================================================
  // 14. EVENTOS E INICIALIZAÇÃO
  // ============================================================================

  function registrarServiceWorker() {
    if (
      'serviceWorker' in navigator &&
      (window.location.protocol === 'https:' ||
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1')
    ) {
      navigator.serviceWorker.register('./sw.js').catch((erro) => {
        console.warn('Service Worker não pôde ser registrado:', erro);
      });
    }
  }

  function atualizarIndicadorConexao() {
    const badge = document.getElementById('badge-offline');
    if (badge) {
      badge.textContent = navigator.onLine ? 'Online • Offline pronto' : 'Salvo no celular (sem internet)';
    }
  }

  function inicializarEventos() {
    // Navegação inferior
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.id === 'btn-nav-sair-diretor') {
          sairSessao();
          return;
        }
        if (btn.dataset.irAba) trocarAba(btn.dataset.irAba);
      });
    });

    // Acesso / Login / Sessão
    document.getElementById('login-select-escola').addEventListener('change', renderizarCamposLoginEscolasEProfessores);

    document.getElementById('btn-mostrar-chave').addEventListener('click', (e) => {
      const inp = document.getElementById('cfg-chave-acesso');
      const mostrando = inp.type === 'text';
      inp.type = mostrando ? 'password' : 'text';
      e.currentTarget.textContent = mostrando ? 'Mostrar' : 'Ocultar';
      e.currentTarget.setAttribute('aria-pressed', String(!mostrando));
    });

    document.getElementById('btn-carregar-professores').addEventListener('click', () => {
      carregarListaProfessoresLogin({ silencioso: false });
    });
    document.getElementById('btn-fazer-login').addEventListener('click', fazerLogin);
    document.getElementById('login-input-pin').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') fazerLogin();
    });
    document.getElementById('btn-modo-local').addEventListener('click', entrarModoLocal);
    document.getElementById('btn-sair-sessao').addEventListener('click', sairSessao);
    document.getElementById('btn-trocar-usuario-topo').addEventListener('click', sairSessao);
    document.getElementById('btn-puxar-planilha').addEventListener('click', () => {
      atualizarDadosDaPlanilha({ silencioso: false });
    });

    document.getElementById('cfg-auto-atualizar').addEventListener('change', (e) => {
      estado.config = salvarConfig({ ...estado.config, autoAtualizarPlanilha: e.target.checked });
    });

    document.getElementById('cfg-url-sessao').addEventListener('input', (e) => {
      estado.config = salvarConfig({ ...estado.config, urlAppsScript: e.target.value });
      document.getElementById('cfg-url-apps-script').value = e.target.value;
    });

    document.getElementById('cfg-chave-sessao').addEventListener('input', (e) => {
      estado.config = salvarConfig({ ...estado.config, chaveAcesso: e.target.value });
      document.getElementById('cfg-chave-acesso').value = e.target.value;
    });

    // Filtros e Seletor de Avaliação Ativa (Configurar)
    document.getElementById('cfg-filtro-disciplina').addEventListener('change', (e) => {
      estado.filtrosConfig.disciplina = e.target.value;
      estado.filtrosConfig.turma = '';
      renderizarAvaliacaoAtivaEGabarito();
    });
    document.getElementById('cfg-filtro-turma').addEventListener('change', (e) => {
      estado.filtrosConfig.turma = e.target.value;
      renderizarAvaliacaoAtivaEGabarito();
    });
    document.getElementById('select-avaliacao-ativa').addEventListener('change', (e) => {
      selecionarAvaliacaoAtiva(e.target.value);
    });

    // Campos de Modo Local Offline
    function atualizarAvaliacaoModoLocal() {
      if (!ehModoLocal()) return;
      const av = obterAvaliacaoAtiva();
      if (!av) return;
      estado.config = salvarConfig({
        ...estado.config,
        escola: document.getElementById('local-escola').value
      });
      estado.sessao.nome = document.getElementById('local-professor').value.trim() || 'Professor (Modo Local)';
      salvarSessao(estado.sessao);
      av.disciplina = document.getElementById('local-disciplina').value;
      av.turma = document.getElementById('local-turma').value;
      av.nomeAvaliacao = document.getElementById('local-avaliacao').value;
      av.numQuestoes = Math.max(5, Math.min(30, parseInt(document.getElementById('local-num-questoes').value, 10) || 10));
      av.notaMaxima = Math.max(0.5, converterNumLocal(document.getElementById('local-nota-maxima').value, 10));
      salvarListaCache(CHAVES_STORAGE.AVALIACOES, estado.avaliacoes);
      renderizarCabecalhoApp();
      renderizarGradeGabaritoOficial();
      renderizarListaAlunos();
    }

    ['local-escola', 'local-professor', 'local-disciplina', 'local-turma', 'local-avaliacao', 'local-nota-maxima'].forEach((id) => {
      document.getElementById(id).addEventListener('input', atualizarAvaliacaoModoLocal);
    });
    document.getElementById('local-num-questoes').addEventListener('change', atualizarAvaliacaoModoLocal);
    document.querySelectorAll('[data-local-alts]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const av = obterAvaliacaoAtiva();
        if (!av || !ehModoLocal()) return;
        av.numAlternativas = parseInt(btn.dataset.localAlts, 10) === 5 ? 5 : 4;
        salvarListaCache(CHAVES_STORAGE.AVALIACOES, estado.avaliacoes);
        renderizarAvaliacaoAtivaEGabarito();
        renderizarCabecalhoApp();
      });
    });

    // Trava anti-acidente para Professor
    document.getElementById('btn-desbloquear-prof').addEventListener('click', () => {
      if (!confirm('Deseja desbloquear a edição do gabarito desta avaliação?')) return;
      estado.professorDesbloqueouEdicao = true;
      renderizarAvaliacaoAtivaEGabarito();
    });
    document.getElementById('btn-travar-prof').addEventListener('click', () => {
      estado.professorDesbloqueouEdicao = false;
      renderizarAvaliacaoAtivaEGabarito();
    });
    document.getElementById('btn-salvar-gab-prof').addEventListener('click', salvarGabaritoProfessorNaPlanilha);
    document.getElementById('btn-salvar-gabarito-admin').addEventListener('click', adminSalvarGabaritoAbaConfigurar);

    // Modelos de Gabarito
    document.getElementById('lista-modelos-gabarito').addEventListener('click', (e) => {
      const btnUsar = e.target.closest('[data-usar-modelo]');
      if (btnUsar) {
        aplicarModeloSelecionado(btnUsar.dataset.usarModelo);
        return;
      }
      const btnEditar = e.target.closest('[data-editar-modelo]');
      if (btnEditar) {
        const mod = obterModelosDisponiveis().find((m) => m.modeloId === btnEditar.dataset.editarModelo);
        if (!mod) return;
        document.getElementById('mod-id-editando').value = mod.modeloId;
        document.getElementById('mod-nome').value = mod.nomeModelo;
        document.getElementById('mod-disciplina').value = mod.disciplina || '';
        document.getElementById('mod-questoes').value = mod.numQuestoes;
        document.getElementById('mod-alternativas').value = String(mod.numAlternativas === 5 ? 5 : 4);
        document.getElementById('mod-layout-a4').value = String(mod.layoutA4 || 1);
        document.getElementById('mod-nota-max').value = mod.notaMaxima || 10;
        document.getElementById('titulo-form-modelo').textContent = `Editando modelo ${mod.modeloId}`;
        document.getElementById('detalhes-criar-modelo').open = true;
        return;
      }
      const btnDesativar = e.target.closest('[data-desativar-modelo]');
      if (btnDesativar) {
        desativarModeloPorId(btnDesativar.dataset.desativarModelo);
      }
    });
    document.getElementById('btn-salvar-modelo').addEventListener('click', salvarModeloFormulario);
    document.getElementById('btn-limpar-form-modelo').addEventListener('click', limparFormularioModelo);

    // Grade de Gabarito Oficial
    document.getElementById('grade-gabarito-oficial').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-gab-q]');
      if (!btn || !podeEditarGabaritoAtual()) return;
      const av = obterAvaliacaoAtiva();
      if (!av) return;
      const q = btn.dataset.gabQ;
      const letra = btn.dataset.gabLetra;
      const mapa = normalizarMapaGabaritoSimples(estado.gabaritosV2[av.avaliacaoId]);
      if (mapa[q] === letra) delete mapa[q];
      else mapa[q] = letra;
      estado.gabaritosV2[av.avaliacaoId] = mapa;
      salvarGabaritosV2(estado.gabaritosV2);
      renderizarGradeGabaritoOficial();
    });

    document.getElementById('btn-limpar-gabarito').addEventListener('click', () => {
      if (!podeEditarGabaritoAtual()) return;
      if (!confirm('Limpar todas as respostas desta avaliação?')) return;
      const av = obterAvaliacaoAtiva();
      if (!av) return;
      estado.gabaritosV2[av.avaliacaoId] = {};
      salvarGabaritosV2(estado.gabaritosV2);
      renderizarGradeGabaritoOficial();
      mostrarToast('Gabarito limpo.');
    });

    // Alunos da Turma
    document.getElementById('form-adicionar-aluno').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!podeEditarAlunosAtual()) return;
      const input = document.getElementById('input-novo-aluno');
      if (adicionarAlunoUnico(input.value)) {
        input.value = '';
        input.focus();
        mostrarToast('Aluno adicionado à turma.', 'sucesso');
      }
    });
    document.getElementById('btn-importar-alunos').addEventListener('click', () => {
      if (!podeEditarAlunosAtual()) return;
      const area = document.getElementById('textarea-lote-alunos');
      importarAlunosEmLote(area.value);
      area.value = '';
    });
    document.getElementById('lista-alunos').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-remover-aluno]');
      if (!btn || !podeEditarAlunosAtual()) return;
      const id = btn.dataset.removerAluno;
      estado.alunos = estado.alunos.filter((a) => a.id !== id);
      salvarAlunos(estado.alunos);
      renderizarListaAlunos();
      atualizarSeletorAlunosCorrigir();
    });
    document.getElementById('btn-limpar-alunos').addEventListener('click', () => {
      if (!podeEditarAlunosAtual()) return;
      const av = obterAvaliacaoAtiva();
      const turma = av ? String(av.turma || '').trim().toLowerCase() : '';
      if (!confirm('Remover todos os alunos desta turma?')) return;
      estado.alunos = estado.alunos.filter((a) => String(a.turma || '').trim().toLowerCase() !== turma);
      salvarAlunos(estado.alunos);
      renderizarListaAlunos();
      atualizarSeletorAlunosCorrigir();
    });
    document.getElementById('btn-salvar-alunos-planilha').addEventListener('click', adminSalvarAlunosTurmaNaPlanilha);

    // Painel Admin (9 seções completas — Etapa 2B)
    inicializarEventosAdmin();

    // Aba Folha A4
    document.getElementById('folha-select-modelo').addEventListener('change', (e) => {
      aplicarModeloSelecionado(e.target.value);
    });
    document.getElementById('folha-select-avaliacao').addEventListener('change', (e) => {
      if (e.target.value) selecionarAvaliacaoAtiva(e.target.value);
    });
    document.getElementById('folha-select-disciplina').addEventListener('change', (e) => {
      estado.filtrosFolha.disciplina = e.target.value;
      estado.filtrosFolha.turma = '';
      renderizarControlesFolha();
      atualizarFolhaA4();
    });
    document.getElementById('folha-select-turma').addEventListener('change', (e) => {
      estado.filtrosFolha.turma = e.target.value;
      atualizarFolhaA4();
    });
    document.querySelectorAll('[data-modo-folha]').forEach((btn) => {
      btn.addEventListener('click', () => {
        estado.modoFolha = btn.dataset.modoFolha;
        atualizarBotoesModoFolhaUI();
        atualizarFolhaA4();
      });
    });
    document.getElementById('btn-imprimir-folha').addEventListener('click', () => {
      atualizarFolhaA4();
      window.print();
    });
    document.getElementById('btn-baixar-png-folha').addEventListener('click', baixarFolhaPNG);

    // Aba Corrigir (3 Passos)
    document.getElementById('corrigir-select-avaliacao').addEventListener('change', (e) => {
      selecionarAvaliacaoAtiva(e.target.value);
    });
    document.getElementById('btn-ir-configurar-gabarito').addEventListener('click', () => trocarAba('configurar'));
    document.getElementById('input-busca-aluno-corrigir').addEventListener('input', (e) => {
      estado.buscaAlunoCorrigir = e.target.value;
      atualizarSeletorAlunosCorrigir();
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
      if (e.target.files && e.target.files[0]) carregarArquivoFoto(e.target.files[0]);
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

    document.getElementById('lista-conferencia-questoes').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-conf-q]');
      if (!btn) return;
      estado.leitura.respostasAtuais[btn.dataset.confQ] = btn.dataset.confVal;
      atualizarTelaConferencia();
    });

    // Aba Painel Docente
    document.getElementById('doc-filtro-disciplina').addEventListener('change', (e) => {
      estado.filtrosDocente.disciplina = e.target.value;
      estado.filtrosDocente.turma = '';
      estado.filtrosDocente.avaliacaoId = '';
      renderizarPainelDocente();
    });
    document.getElementById('doc-filtro-turma').addEventListener('change', (e) => {
      estado.filtrosDocente.turma = e.target.value;
      estado.filtrosDocente.avaliacaoId = '';
      renderizarPainelDocente();
    });
    document.getElementById('doc-filtro-avaliacao').addEventListener('change', (e) => {
      estado.filtrosDocente.avaliacaoId = e.target.value;
      renderizarPainelDocente();
    });
    document.getElementById('doc-busca-aluno').addEventListener('input', (e) => {
      estado.filtrosDocente.busca = e.target.value;
      renderizarPainelDocente();
    });
    document.getElementById('btn-docente-exportar-csv').addEventListener('click', exportarDocenteCSV);
    document.getElementById('doc-lista-alunos').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-detalhe-res-id]');
      if (!btn) return;
      const encontrado = obterResultadosCombinadosDocente().find((r) => String(r.id) === btn.dataset.detalheResId);
      if (encontrado) abrirModalDetalheAlunoPorResultado(encontrado);
    });

    // Aba Painel Gestão (Diretor)
    const onFiltroGestaoMudou = async () => {
      estado.filtrosGestao.escolaId = document.getElementById('ges-filtro-escola').value;
      estado.filtrosGestao.bimestre = document.getElementById('ges-filtro-bimestre').value;
      estado.filtrosGestao.disciplina = document.getElementById('ges-filtro-disciplina').value;
      estado.filtrosGestao.turma = document.getElementById('ges-filtro-turma').value;
      estado.filtrosGestao.professorId = document.getElementById('ges-filtro-professor').value;
      estado.filtrosGestao.avaliacaoId = document.getElementById('ges-filtro-avaliacao').value;
      await carregarResumoGestaoServidor({ silencioso: true });
    };
    [
      'ges-filtro-escola',
      'ges-filtro-bimestre',
      'ges-filtro-disciplina',
      'ges-filtro-turma',
      'ges-filtro-professor',
      'ges-filtro-avaliacao'
    ].forEach((id) => {
      document.getElementById(id).addEventListener('change', onFiltroGestaoMudou);
    });

    document.getElementById('ges-busca-aluno-av').addEventListener('input', (e) => {
      estado.filtrosGestao.buscaAluno = e.target.value;
      renderizarPainelGestao();
    });
    document.getElementById('btn-gestao-atualizar').addEventListener('click', async () => {
      await atualizarDadosDaPlanilha({ silencioso: true });
      await carregarResumoGestaoServidor({ silencioso: false });
    });
    document.getElementById('btn-gestao-exportar-csv').addEventListener('click', exportarGestaoCSV);
    document.getElementById('btn-ges-carregar-mais-av').addEventListener('click', async () => {
      await carregarResultadosDiretorServidor({ resetar: false, silencioso: false });
      renderizarPainelGestao();
    });
    document.getElementById('ges-lista-alunos-av').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-detalhe-res-id]');
      if (!btn) return;
      const encontrado = estado.gestaoResultados.find((r) => String(r.id) === btn.dataset.detalheResId);
      if (encontrado) abrirModalDetalheAlunoPorResultado(encontrado);
    });

    // Aba Resultados
    document.getElementById('filtro-resultados-avaliacao').addEventListener('change', (e) => {
      estado.filtroResultadosAvaliacao = e.target.value;
      renderizarResultados();
    });
    document.getElementById('input-busca-resultados').addEventListener('input', (e) => {
      estado.buscaResultadosDiretor = e.target.value;
      renderizarResultados();
    });
    document.getElementById('btn-enviar-pendentes').addEventListener('click', enviarPendentesParaPlanilha);
    document.getElementById('btn-atualizar-resultados-diretor').addEventListener('click', async () => {
      await carregarResultadosDiretorServidor({ resetar: true, silencioso: false });
      renderizarResultados();
    });
    document.getElementById('btn-carregar-mais-resultados').addEventListener('click', async () => {
      await carregarResultadosDiretorServidor({ resetar: false, silencioso: false });
      renderizarResultados();
    });
    document.getElementById('btn-exportar-csv').addEventListener('click', exportarResultadosCSV);

    document.getElementById('lista-resultados').addEventListener('click', (e) => {
      const btnDel = e.target.closest('[data-excluir-resultado]');
      if (btnDel) {
        if (!confirm('Deseja excluir esta prova dos resultados salvos neste celular?')) return;
        excluirResultado(btnDel.dataset.excluirResultado);
        estado.resultados = obterResultados();
        renderizarCabecalhoApp();
        renderizarPainelDocente();
        renderizarResultados();
        mostrarToast('Resultado excluído.');
        return;
      }
      const boxVer = e.target.closest('[data-ver-res-id]');
      if (boxVer) {
        const fonte = ehDiretor() ? estado.gestaoResultados : obterResultadosCombinadosDocente();
        const encontrado = fonte.find((r) => String(r.id) === boxVer.dataset.verResId);
        if (encontrado) abrirModalDetalheAlunoPorResultado(encontrado);
      }
    });

    document.getElementById('btn-limpar-resultados').addEventListener('click', () => {
      if (estado.resultados.length === 0) return;
      if (!confirm('Apagar TODOS os resultados salvos localmente neste celular?')) return;
      limparTodosResultados();
      estado.resultados = [];
      renderizarCabecalhoApp();
      renderizarPainelDocente();
      renderizarResultados();
      mostrarToast('Resultados locais removidos.');
    });

    // Modal de detalhes do aluno
    const modalDetalhe = document.getElementById('modal-detalhe-aluno');
    document.getElementById('btn-fechar-detalhe-aluno').addEventListener('click', fecharModalDetalheAluno);
    modalDetalhe.addEventListener('click', (e) => {
      if (e.target === modalDetalhe) fecharModalDetalheAluno();
    });

    // Modal de boas-vindas e créditos (sempre abre ao iniciar / login / troca de usuário)
    const modalBoasVindas = document.getElementById('modal-boas-vindas');
    document.getElementById('btn-fechar-boas-vindas').addEventListener('click', fecharModalBoasVindas);
    modalBoasVindas.addEventListener('click', (e) => {
      if (e.target === modalBoasVindas) fecharModalBoasVindas();
    });

    document.addEventListener('keydown', (e) => {
      if (modalBoasVindasAberto()) {
        if (e.key === 'Escape' || e.key === 'Enter') {
          e.preventDefault();
          fecharModalBoasVindas();
        }
        return;
      }
      if (!modalDetalhe.classList.contains('oculto') && e.key === 'Escape') {
        fecharModalDetalheAluno();
      }
    });

    window.addEventListener('online', atualizarIndicadorConexao);
    window.addEventListener('offline', atualizarIndicadorConexao);
  }

  document.addEventListener('DOMContentLoaded', () => {
    const configViaApi = processarParametroApiNaUrl();
    garantirAvaliacaoLocalSeNecessario();
    atualizarIndicadorConexao();
    inicializarEventos();

    // Define aba inicial conforme perfil já logado
    if (estado.sessao) {
      if (ehDiretor()) estado.abaAtual = 'gestao';
      else if (ehProfessor() && estado.avaliacoes.length > 0) estado.abaAtual = 'corrigir';
      else estado.abaAtual = 'configurar';
    } else {
      estado.abaAtual = 'configurar';
    }

    renderizarTudo();
    trocarAba(estado.abaAtual);
    registrarServiceWorker();
    abrirModalBoasVindas();

    // Carrega lista pública de usuários automaticamente se URL já estiver salva e não houver sessão
    if (!estado.sessao && estado.config.urlAppsScript && navigator.onLine) {
      carregarListaProfessoresLogin({ silencioso: !configViaApi });
    }

    if (estado.sessao && !ehModoLocal() && estado.config.ultimaSincronizacao) {
      definirStatusConfig(
        `Salvo no celular (${estado.sessao.nome}). Última atualização: ${formatarDataHoraBR(estado.config.ultimaSincronizacao)}.`,
        'sucesso'
      );
    }

    if (
      estado.sessao &&
      !ehModoLocal() &&
      estado.config.autoAtualizarPlanilha &&
      estado.config.urlAppsScript &&
      navigator.onLine
    ) {
      atualizarDadosDaPlanilha({ silencioso: true }).then(() => {
        if (ehDiretor()) carregarResumoGestaoServidor({ silencioso: true });
      });
    }
  });
})();
