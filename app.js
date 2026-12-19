/**
 * app.js — Gabarito Fácil Versão 2
 *
 * Gerencia:
 * - Armazenamento offline em localStorage (compatível com V1 e V2)
 * - Autenticação de Professor e Administrador (PIN) com sessão offline
 * - Seletor de Avaliação/Turma e trava anti-acidente para Professor
 * - Painel Admin completo (Escola, Professores/PINs, Avaliações, Bloqueios e Turmas)
 * - Geração de Folha A4 (1, 2 ou 4 por página), Leitura OMR e Conferência Visual
 * - Sincronização segura com Google Planilhas (CORS-safe) e Exportação CSV
 */
(function () {
  'use strict';

  // ============================================================================
  // 1. ARMAZENAMENTO OFFLINE (localStorage) — COMPATÍVEL COM V1 E V2
  // ============================================================================

  const CHAVES_STORAGE = {
    CONFIG: 'gabarito_facil_config_v1',
    ALUNOS: 'gabarito_facil_alunos_v1',
    GABARITO: 'gabarito_facil_gabarito_v1',
    RESULTADOS: 'gabarito_facil_resultados_v1',
    // Chaves adicionais da Versão 2
    SESSAO: 'gabarito_facil_sessao_v2',
    PROFESSORES_CACHE: 'gabarito_facil_professores_v2',
    AVALIACOES: 'gabarito_facil_avaliacoes_v2',
    GABARITOS_V2: 'gabarito_facil_gabaritos_v2',
    AVALIACAO_ATIVA: 'gabarito_facil_avaliacao_ativa_v2'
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
    ultimaSincronizacao: '',
    bloqueioPadraoProfessor: 'SIM'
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
      mostrarToast('Não foi possível salvar os dados no aparelho.', 'erro');
      return false;
    }
  }

  function obterConfig() {
    const parsed = lerJSONSeguro(CHAVES_STORAGE.CONFIG, null);
    if (!parsed || typeof parsed !== 'object') return { ...CONFIG_PADRAO };
    const notaBruta =
      typeof parsed.notaMaxima === 'string' ? parsed.notaMaxima.replace(',', '.') : parsed.notaMaxima;
    return {
      escola: typeof parsed.escola === 'string' ? parsed.escola : '',
      disciplina: typeof parsed.disciplina === 'string' ? parsed.disciplina : '',
      turma: typeof parsed.turma === 'string' ? parsed.turma : '',
      avaliacao: typeof parsed.avaliacao === 'string' ? parsed.avaliacao : '',
      numQuestoes: Math.max(5, Math.min(30, parseInt(parsed.numQuestoes, 10) || 10)),
      numAlternativas: parseInt(parsed.numAlternativas, 10) === 5 ? 5 : 4,
      notaMaxima: Math.max(0.5, parseFloat(notaBruta) || 10.0),
      urlAppsScript: typeof parsed.urlAppsScript === 'string' ? parsed.urlAppsScript.trim() : '',
      chaveAcesso: typeof parsed.chaveAcesso === 'string' ? parsed.chaveAcesso.trim() : '',
      autoAtualizarPlanilha:
        typeof parsed.autoAtualizarPlanilha === 'boolean' ? parsed.autoAtualizarPlanilha : true,
      ultimaSincronizacao:
        typeof parsed.ultimaSincronizacao === 'string' ? parsed.ultimaSincronizacao : '',
      bloqueioPadraoProfessor: parsed.bloqueioPadraoProfessor === 'NAO' ? 'NAO' : 'SIM'
    };
  }

  function salvarConfig(config) {
    const notaBruta =
      typeof config.notaMaxima === 'string' ? config.notaMaxima.replace(',', '.') : config.notaMaxima;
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
      ultimaSincronizacao: String(config.ultimaSincronizacao || ''),
      bloqueioPadraoProfessor: config.bloqueioPadraoProfessor === 'NAO' ? 'NAO' : 'SIM'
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
      avaliacaoId: String(dadosResultado.avaliacaoId || '').trim(),
      professorId: String(dadosResultado.professorId || '').trim(),
      professorNome: String(dadosResultado.professorNome || '').trim(),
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

  function obterProfessoresCache() {
    const lista = lerJSONSeguro(CHAVES_STORAGE.PROFESSORES_CACHE, []);
    return Array.isArray(lista) ? lista : [];
  }

  function salvarProfessoresCache(lista) {
    salvarJSONSeguro(CHAVES_STORAGE.PROFESSORES_CACHE, Array.isArray(lista) ? lista : []);
  }

  function obterAvaliacoesCache() {
    const lista = lerJSONSeguro(CHAVES_STORAGE.AVALIACOES, []);
    return Array.isArray(lista) ? lista : [];
  }

  function salvarAvaliacoesCache(lista) {
    salvarJSONSeguro(CHAVES_STORAGE.AVALIACOES, Array.isArray(lista) ? lista : []);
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
      id: resultado.id,
      avaliacaoId: resultado.avaliacaoId || '',
      professorId: resultado.professorId || '',
      professorNome: resultado.professorNome || '',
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
    sessao: obterSessao(), // { professorId, nome, disciplina, papel: 'Admin'|'Professor'|'Local', pin, modoLocal }
    professores: obterProfessoresCache(),
    avaliacoes: obterAvaliacoesCache(),
    avaliacaoAtivaId: localStorage.getItem(CHAVES_STORAGE.AVALIACAO_ATIVA) || '',
    gabaritosV2: obterGabaritosV2(), // { [avaliacaoId]: { "1": "A", "2": "B", ... } } (ignora campos legados)
    alunos: obterAlunos(),
    resultados: obterResultados(),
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
    setTimeout(() => el.remove(), 3200);
  }

  function abrirModalBoasVindas() {
    const modal = document.getElementById('modal-boas-vindas');
    if (!modal) return;
    modal.classList.remove('oculto');
    const btn = document.getElementById('btn-fechar-boas-vindas');
    if (btn) {
      setTimeout(() => btn.focus(), 40);
    }
  }

  function fecharModalBoasVindas() {
    const modal = document.getElementById('modal-boas-vindas');
    if (!modal) return;
    modal.classList.add('oculto');
  }

  function modalBoasVindasAberto() {
    const modal = document.getElementById('modal-boas-vindas');
    return Boolean(modal && !modal.classList.contains('oculto'));
  }

  /**
   * Cálculo oficial de nota (regra inviolável: todas as questões têm o mesmo valor).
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

  function ehAdmin() {
    return Boolean(estado.sessao && estado.sessao.papel === 'Admin');
  }

  function ehModoLocal() {
    return Boolean(estado.sessao && estado.sessao.modoLocal === true);
  }

  function ehProfessor() {
    return Boolean(estado.sessao && estado.sessao.papel === 'Professor');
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

  function garantirAvaliacaoLocalSeNecessario() {
    if (!ehModoLocal()) return;
    if (estado.avaliacoes.length > 0) return;

    const cfg = estado.config;
    const avLocal = {
      avaliacaoId: 'LOCAL-001',
      professorId: 'LOCAL',
      disciplina: cfg.disciplina || 'Disciplina',
      turma: cfg.turma || 'Turma A',
      nomeAvaliacao: cfg.avaliacao || 'Avaliação Local',
      dataAplicacao: new Date().toISOString().slice(0, 10),
      numQuestoes: cfg.numQuestoes || 10,
      numAlternativas: cfg.numAlternativas || 4,
      notaMaxima: cfg.notaMaxima || 10,
      bloqueada: 'NAO',
      ativa: 'SIM'
    };
    estado.avaliacoes = [avLocal];
    salvarAvaliacoesCache(estado.avaliacoes);

    // Migra gabarito legado da V1 se existir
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
      av = estado.avaliacoes.find((a) => a.ativa === 'SIM') || estado.avaliacoes[0];
      estado.avaliacaoAtivaId = av.avaliacaoId;
      localStorage.setItem(CHAVES_STORAGE.AVALIACAO_ATIVA, av.avaliacaoId);
    }
    return av;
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

  function obterGabaritoRespostasSimplesAtivo() {
    const av = obterAvaliacaoAtiva();
    if (!av) return {};
    return normalizarMapaGabaritoSimples(estado.gabaritosV2[av.avaliacaoId]);
  }

  function obterAlunosDaTurmaAtiva() {
    const av = obterAvaliacaoAtiva();
    const turma = av ? String(av.turma || '').trim().toLowerCase() : '';
    if (!turma) return estado.alunos;
    // Se alunos antigos da V1 não tinham turma preenchida, exibe-os no modo local
    return estado.alunos.filter((a) => {
      const t = String(a.turma || '').trim().toLowerCase();
      return t === turma || (ehModoLocal() && !t);
    });
  }

  function podeEditarGabaritoAtual() {
    const av = obterAvaliacaoAtiva();
    if (!av || !estado.sessao) return false;
    if (ehAdmin() || ehModoLocal()) return true;
    if (ehProfessor()) {
      return av.bloqueada !== 'SIM' && estado.professorDesbloqueouEdicao === true;
    }
    return false;
  }

  function podeEditarAlunosAtual() {
    return Boolean(estado.sessao && (ehAdmin() || ehModoLocal()));
  }

  // ============================================================================
  // 4. COMUNICAÇÃO CORS-SAFE COM GOOGLE APPS SCRIPT
  // ============================================================================

  const MSG_BLOQUEIO_GOOGLE =
    "O Google bloqueou o acesso. Verifique se a implantação do Apps Script está com 'Quem tem acesso: Qualquer pessoa' e se a URL termina em /exec.";

  function validarUrlAppsScript(urlBruta) {
    const url = String(urlBruta || '').trim();
    if (!url) {
      return {
        ok: false,
        erro: 'Informe a URL do Google Apps Script (terminada em /exec) antes de conectar.'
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
          erro: 'A URL do Apps Script deve terminar com /exec (copie o link do App da Web implantado).'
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
      throw new Error(
        'A resposta da planilha não está em formato JSON válido. Confirme a URL (/exec) e a implantação.'
      );
    }

    if (!dados || dados.ok !== true) {
      throw new Error((dados && dados.erro) || 'A planilha retornou um erro ao processar a solicitação.');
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
    // Obrigatório: text/plain;charset=utf-8 para evitar bloqueio de preflight CORS (OPTIONS) no Apps Script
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
      return 'Sem internet no momento. Seus dados continuam salvos com segurança neste aparelho.';
    }
    if (erro && erro.name === 'TypeError' && /fetch|network|failed/i.test(String(erro.message || ''))) {
      return 'Não foi possível conectar ao Google Planilhas. Verifique sua internet, a URL (/exec) e o acesso "Qualquer pessoa".';
    }
    return (erro && erro.message) || 'Falha na comunicação com a planilha.';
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
  // 5. AUTENTICAÇÃO E SINCRONIZAÇÃO V2 (PLANILHA ↔ APP)
  // ============================================================================

  function aplicarDadosRecebidosDaPlanilha(dados, pinUsado) {
    const agoraISO = dados.atualizadoEm || new Date().toISOString();
    const cfgRemota = dados.config || {};

    estado.config = salvarConfig({
      ...estado.config,
      escola: cfgRemota.escola !== undefined ? cfgRemota.escola : estado.config.escola,
      bloqueioPadraoProfessor:
        cfgRemota.bloqueioPadraoProfessor || estado.config.bloqueioPadraoProfessor || 'SIM',
      ultimaSincronizacao: agoraISO
    });

    if (dados.usuario) {
      estado.sessao = {
        professorId: dados.usuario.professorId,
        nome: dados.usuario.nome,
        disciplina: dados.usuario.disciplina || '',
        papel: dados.usuario.papel === 'Admin' ? 'Admin' : 'Professor',
        pin: pinUsado,
        modoLocal: false
      };
      salvarSessao(estado.sessao);
    }

    if (Array.isArray(dados.professores)) {
      estado.professores = dados.professores;
      salvarProfessoresCache(estado.professores);
    }

    if (Array.isArray(dados.avaliacoes)) {
      estado.avaliacoes = dados.avaliacoes;
      salvarAvaliacoesCache(estado.avaliacoes);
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

    estado.professorDesbloqueouEdicao = false;
    renderizarTudo();
  }

  async function carregarListaProfessoresLogin() {
    if (estado.sincronizando) return;
    const urlInput = document.getElementById('cfg-url-apps-script').value.trim();
    const chaveInput = document.getElementById('cfg-chave-acesso').value.trim();
    estado.config = salvarConfig({
      ...estado.config,
      urlAppsScript: urlInput,
      chaveAcesso: chaveInput
    });

    const val = validarUrlAppsScript(urlInput);
    if (!val.ok) {
      definirStatusConfig(val.erro, 'erro');
      mostrarToast(val.erro, 'erro');
      return;
    }
    if (!navigator.onLine) {
      definirStatusConfig('Sem internet. Se já entrou antes, selecione seu perfil do cache offline.', '');
      return;
    }

    estado.sincronizando = true;
    definirStatusConfig('Carregando lista de professores da planilha...', 'carregando');
    try {
      const dados = await requisicaoGetPlanilha(val.url, {
        acao: 'listarProfessores',
        token: chaveInput
      });
      if (dados.escola) {
        estado.config = salvarConfig({ ...estado.config, escola: dados.escola });
      }
      estado.professores = Array.isArray(dados.professores) ? dados.professores : [];
      salvarProfessoresCache(estado.professores);
      renderizarSelectLoginProfessores();

      document.getElementById('detalhes-conexao-login').open = false;
      definirStatusConfig(
        `${estado.professores.length} usuário(s) encontrado(s). Selecione seu nome, digite o PIN e toque em Entrar.`,
        'sucesso'
      );
      mostrarToast('Lista de professores carregada!', 'sucesso');
    } catch (erro) {
      const msg = traduzirErroRede(erro);
      definirStatusConfig(msg, 'erro');
      mostrarToast(msg, 'erro');
    } finally {
      estado.sincronizando = false;
    }
  }

  async function fazerLogin() {
    if (estado.sincronizando) return;
    const urlInput = document.getElementById('cfg-url-apps-script').value.trim();
    const chaveInput = document.getElementById('cfg-chave-acesso').value.trim();
    estado.config = salvarConfig({
      ...estado.config,
      urlAppsScript: urlInput,
      chaveAcesso: chaveInput
    });

    const val = validarUrlAppsScript(urlInput);
    if (!val.ok) {
      definirStatusConfig(val.erro, 'erro');
      mostrarToast(val.erro, 'erro');
      return;
    }

    const idManual = document.getElementById('login-input-id-manual').value.trim();
    const idSelect = document.getElementById('login-select-professor').value.trim();
    const professorId = idManual || idSelect;
    const pin = document.getElementById('login-input-pin').value.trim();

    if (!professorId || !pin) {
      const msg = 'Selecione seu perfil (ou digite o ID) e informe seu PIN.';
      definirStatusConfig(msg, 'erro');
      mostrarToast(msg, 'erro');
      return;
    }

    if (!navigator.onLine) {
      definirStatusConfig('Você precisa de internet na primeira autenticação para validar o PIN na planilha.', 'erro');
      mostrarToast('Sem conexão para validar o PIN agora.', 'erro');
      return;
    }

    estado.sincronizando = true;
    definirStatusConfig('Validando PIN e carregando suas avaliações...', 'carregando');
    try {
      const dados = await requisicaoGetPlanilha(val.url, {
        acao: 'carregarDados',
        professorId,
        pin,
        token: chaveInput
      });
      document.getElementById('login-input-pin').value = '';
      aplicarDadosRecebidosDaPlanilha(dados, pin);
      definirStatusConfig(
        `Conectado como ${estado.sessao.nome} (${estado.sessao.papel}) em ${formatarDataHoraBR(estado.config.ultimaSincronizacao)}.`,
        'sucesso'
      );
      mostrarToast(`Bem-vindo(a), ${estado.sessao.nome}!`, 'sucesso');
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
      const msgOff = 'Sem internet no momento. Usando seus dados e avaliações salvos offline neste aparelho.';
      definirStatusConfig(msgOff, '');
      if (!silencioso) mostrarToast(msgOff);
      return;
    }

    estado.sincronizando = true;
    if (!silencioso) definirStatusConfig('Atualizando dados da Planilha Google...', 'carregando');

    try {
      const dados = await requisicaoGetPlanilha(val.url, {
        acao: 'carregarDados',
        professorId: estado.sessao.professorId,
        pin: estado.sessao.pin,
        token: estado.config.chaveAcesso
      });
      aplicarDadosRecebidosDaPlanilha(dados, estado.sessao.pin);
      definirStatusConfig(
        `Sincronizado com a planilha em ${formatarDataHoraBR(estado.config.ultimaSincronizacao)} (${estado.avaliacoes.length} avaliação(ões)).`,
        'sucesso'
      );
      if (!silencioso) mostrarToast('Dados atualizados da Planilha!', 'sucesso');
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
      nome: estado.config.professor || 'Professor (Modo Local)',
      disciplina: estado.config.disciplina || '',
      papel: 'Local',
      pin: '',
      modoLocal: true
    };
    salvarSessao(estado.sessao);
    garantirAvaliacaoLocalSeNecessario();
    renderizarTudo();
    definirStatusConfig('Modo Local Offline ativo. Tudo fica salvo neste aparelho e pode ser exportado em CSV.', 'sucesso');
    mostrarToast('Modo Local Offline ativado!', 'sucesso');
    abrirModalBoasVindas();
  }

  function sairSessao() {
    if (!confirm('Deseja trocar de usuário? As provas já salvas offline neste aparelho NÃO serão apagadas.')) {
      return;
    }
    estado.sessao = null;
    estado.professorDesbloqueouEdicao = false;
    salvarSessao(null);
    renderizarTudo();
    definirStatusConfig('Sessão encerrada. Escolha outro usuário e informe o PIN para entrar.', '');
    abrirModalBoasVindas();
  }

  // ============================================================================
  // 6. AÇÕES DE ESCRITA NA PLANILHA (PROFESSOR DESBLOQUEADO & PAINEL ADMIN)
  // ============================================================================

  async function executarPostAutenticado(payload, msgProgresso, msgSucesso) {
    if (estado.sincronizando) return null;
    if (!estado.sessao || ehModoLocal()) {
      mostrarToast('Conecte-se à Planilha Google para enviar alterações.', 'erro');
      return null;
    }
    const val = validarUrlAppsScript(estado.config.urlAppsScript);
    if (!val.ok) {
      definirStatusConfig(val.erro, 'erro');
      mostrarToast(val.erro, 'erro');
      return null;
    }
    if (!navigator.onLine) {
      const msgOff = 'Sem conexão com a internet no momento.';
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
      {
        acao: 'salvarGabarito',
        avaliacaoId: av.avaliacaoId,
        gabarito
      },
      'Salvando gabarito na Planilha...',
      `Gabarito de ${av.avaliacaoId} salvo na Planilha!`
    );
    if (resp) {
      estado.professorDesbloqueouEdicao = false;
      renderizarAvaliacaoAtivaEGabarito();
    }
  }

  async function adminSalvarConfigGlobal() {
    const escola = document.getElementById('adm-escola').value.trim();
    const bloqueio = document.getElementById('adm-bloqueio-padrao').value;

    const resp = await executarPostAutenticado(
      {
        acao: 'salvarConfig',
        config: { escola, bloqueioPadraoProfessor: bloqueio }
      },
      'Salvando configurações globais...',
      'Configurações globais da escola salvas na Planilha!'
    );
    if (resp) {
      estado.config = salvarConfig({
        ...estado.config,
        escola,
        bloqueioPadraoProfessor: bloqueio
      });
      renderizarTudo();
    }
  }

  async function adminSalvarProfessor() {
    const prof = {
      professorId: document.getElementById('adm-prof-id').value.trim().toUpperCase(),
      nome: document.getElementById('adm-prof-nome').value.trim(),
      disciplina: document.getElementById('adm-prof-disciplina').value.trim(),
      novoPin: document.getElementById('adm-prof-pin').value.trim(),
      papel: document.getElementById('adm-prof-papel').value,
      ativo: document.getElementById('adm-prof-ativo').value,
      observacao: document.getElementById('adm-prof-obs').value.trim()
    };

    if (!prof.professorId || !prof.nome) {
      mostrarToast('Informe o ID e o Nome do usuário.', 'erro');
      return;
    }

    const resp = await executarPostAutenticado(
      { acao: 'salvarProfessor', professor: prof },
      `Salvando usuário ${prof.professorId}...`,
      `Usuário ${prof.professorId} salvo na Planilha!`
    );

    if (resp) {
      // Se o Admin trocou o PRÓPRIO PIN, atualiza o PIN salvo na sessão local
      if (
        prof.novoPin &&
        estado.sessao &&
        estado.sessao.professorId.toUpperCase() === prof.professorId
      ) {
        estado.sessao.pin = prof.novoPin;
        salvarSessao(estado.sessao);
      }
      document.getElementById('adm-prof-pin').value = '';
      await atualizarDadosDaPlanilha({ silencioso: true });
    }
  }

  async function adminSalvarAvaliacaoEGabarito() {
    const avPayload = {
      avaliacaoId: document.getElementById('adm-av-id').value.trim(),
      professorId: document.getElementById('adm-av-prof').value.trim(),
      disciplina: document.getElementById('adm-av-disciplina').value.trim(),
      turma: document.getElementById('adm-av-turma').value.trim(),
      nomeAvaliacao: document.getElementById('adm-av-nome').value.trim(),
      dataAplicacao: document.getElementById('adm-av-data').value.trim(),
      numQuestoes: Math.max(5, Math.min(30, parseInt(document.getElementById('adm-av-questoes').value, 10) || 10)),
      numAlternativas: parseInt(document.getElementById('adm-av-alternativas').value, 10) === 5 ? 5 : 4,
      notaMaxima: Math.max(0.5, parseFloat(document.getElementById('adm-av-nota-max').value) || 10),
      bloqueada: document.getElementById('adm-av-bloqueada').value,
      ativa: document.getElementById('adm-av-ativa').value
    };

    if (!avPayload.nomeAvaliacao || !avPayload.turma) {
      mostrarToast('Preencha pelo menos o Nome da Avaliação e a Turma.', 'erro');
      return;
    }

    const gabaritoAtual = avPayload.avaliacaoId && estado.gabaritosV2[avPayload.avaliacaoId]
      ? normalizarMapaGabaritoSimples(estado.gabaritosV2[avPayload.avaliacaoId])
      : obterGabaritoRespostasSimplesAtivo();

    const resp = await executarPostAutenticado(
      {
        acao: 'salvarAvaliacao',
        avaliacaoId: avPayload.avaliacaoId,
        avaliacao: avPayload,
        gabarito: gabaritoAtual
      },
      'Salvando avaliação e gabarito na Planilha...',
      'Avaliação e gabarito salvos na Planilha!'
    );

    if (resp && resp.avaliacaoId) {
      estado.avaliacaoAtivaId = resp.avaliacaoId;
      localStorage.setItem(CHAVES_STORAGE.AVALIACAO_ATIVA, resp.avaliacaoId);
      await atualizarDadosDaPlanilha({ silencioso: true });
    }
  }

  async function adminAlternarBloqueioAtual() {
    const av = obterAvaliacaoAtiva();
    if (!av) return;
    const novoEstado = av.bloqueada === 'SIM' ? 'NAO' : 'SIM';
    const resp = await executarPostAutenticado(
      {
        acao: 'alternarBloqueioAvaliacao',
        avaliacaoId: av.avaliacaoId,
        bloqueada: novoEstado
      },
      'Atualizando bloqueio da avaliação...',
      novoEstado === 'SIM'
        ? `Avaliação ${av.avaliacaoId} bloqueada para o professor.`
        : `Avaliação ${av.avaliacaoId} desbloqueada para o professor.`
    );
    if (resp) {
      await atualizarDadosDaPlanilha({ silencioso: true });
    }
  }

  async function adminExcluirAvaliacaoAtual() {
    const av = obterAvaliacaoAtiva();
    if (!av) return;
    if (!confirm(`Excluir a avaliação ${av.avaliacaoId} (${av.nomeAvaliacao}) e seu gabarito da Planilha?`)) {
      return;
    }
    const resp = await executarPostAutenticado(
      { acao: 'excluirAvaliacao', avaliacaoId: av.avaliacaoId },
      'Excluindo avaliação...',
      `Avaliação ${av.avaliacaoId} excluída da Planilha.`
    );
    if (resp) {
      estado.avaliacaoAtivaId = '';
      await atualizarDadosDaPlanilha({ silencioso: true });
    }
  }

  async function adminSalvarAlunosTurmaNaPlanilha() {
    const av = obterAvaliacaoAtiva();
    const turma = av ? String(av.turma || '').trim() : '';
    if (!turma) {
      mostrarToast('Defina a Turma na avaliação ativa antes de salvar os alunos.', 'erro');
      return;
    }
    const alunosDaTurma = obterAlunosDaTurmaAtiva();
    const resp = await executarPostAutenticado(
      {
        acao: 'salvarAlunosTurma',
        turma,
        alunos: alunosDaTurma
      },
      `Salvando alunos da turma ${turma} na Planilha...`,
      `Alunos da turma ${turma} salvos na Planilha!`
    );
    if (resp) {
      await atualizarDadosDaPlanilha({ silencioso: true });
    }
  }

  // ============================================================================
  // 7. NAVEGAÇÃO E RENDERIZAÇÃO DAS TELAS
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
      if (ativo) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });

    if (nomeAba === 'folha') {
      atualizarFolhaA4();
    } else if (nomeAba === 'corrigir') {
      atualizarTelaCorrigirCabecalho();
    } else if (nomeAba === 'resultados') {
      renderizarResultados();
    }

    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function renderizarTudo() {
    renderizarCabecalhoApp();
    renderizarCardAcesso();
    renderizarAvaliacaoAtivaEGabarito();
    renderizarListaAlunos();
    renderizarPainelAdmin();
    atualizarTelaCorrigirCabecalho();
    renderizarResultados();
    if (estado.abaAtual === 'folha') atualizarFolhaA4();
  }

  function renderizarCabecalhoApp() {
    const av = obterAvaliacaoAtiva();
    const elSub = document.getElementById('subtitulo-prova-ativa');
    if (av) {
      const ult = av.numAlternativas === 5 ? 'E' : 'D';
      elSub.textContent = `${av.turma || 'Sem turma'} • ${av.nomeAvaliacao || av.avaliacaoId} • ${av.numQuestoes}q (A–${ult})`;
    } else {
      elSub.textContent = 'Faça login para carregar suas avaliações';
    }

    const badgeUser = document.getElementById('badge-usuario-ativo');
    const btnTrocar = document.getElementById('btn-trocar-usuario-topo');
    if (estado.sessao) {
      const textoBadge = ehAdmin()
        ? 'ADMINISTRADOR'
        : ehModoLocal()
          ? 'Modo Local'
          : estado.sessao.disciplina
            ? `${estado.sessao.nome} — ${estado.sessao.disciplina}`
            : estado.sessao.nome;
      badgeUser.textContent = textoBadge;
      badgeUser.classList.toggle('admin', ehAdmin());
      btnTrocar.classList.remove('oculto');
    } else {
      badgeUser.textContent = 'Desconectado';
      badgeUser.classList.remove('admin');
      btnTrocar.classList.add('oculto');
    }

    const badgeNav = document.getElementById('badge-nav-resultados');
    const pendentes = estado.resultados.filter((r) => !r.sincronizado).length;
    const total = estado.resultados.length;
    badgeNav.textContent = String(pendentes > 0 ? pendentes : total);
    badgeNav.classList.toggle('oculto', total === 0);
  }

  function renderizarSelectLoginProfessores() {
    const select = document.getElementById('login-select-professor');
    const anterior = select.value;
    const opcoes = ['<option value="">— Selecione seu perfil —</option>'];
    estado.professores.forEach((p) => {
      const desc = p.disciplina ? `${p.nome} — ${p.disciplina}` : p.nome;
      opcoes.push(`<option value="${escaparHtml(p.professorId)}">${escaparHtml(p.professorId)} • ${escaparHtml(desc)}</option>`);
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
    renderizarSelectLoginProfessores();

    const areaLogin = document.getElementById('area-login');
    const areaSessao = document.getElementById('area-sessao-ativa');
    const badgePapel = document.getElementById('badge-papel-acesso');
    const btnPuxar = document.getElementById('btn-puxar-planilha');

    if (!estado.sessao) {
      areaLogin.classList.remove('oculto');
      areaSessao.classList.add('oculto');
      badgePapel.textContent = 'Desconectado';
      document.getElementById('detalhes-conexao-login').open = !estado.config.urlAppsScript;
    } else {
      areaLogin.classList.add('oculto');
      areaSessao.classList.remove('oculto');
      badgePapel.textContent = ehAdmin() ? 'Administrador' : ehModoLocal() ? 'Modo Local' : 'Professor';
      document.getElementById('sessao-usuario-nome').textContent = estado.sessao.nome;
      document.getElementById('sessao-usuario-detalhe').textContent = ehAdmin()
        ? `${estado.sessao.professorId} • Acesso total de Administrador`
        : ehModoLocal()
          ? 'Uso 100% offline sem Planilha Google'
          : `${estado.sessao.professorId} • ${estado.sessao.disciplina || 'Professor'} • Sessão salva offline`;
      btnPuxar.classList.toggle('oculto', ehModoLocal());
    }
  }

  function renderizarAvaliacaoAtivaEGabarito() {
    const select = document.getElementById('select-avaliacao-ativa');
    const av = obterAvaliacaoAtiva();

    if (estado.avaliacoes.length === 0) {
      select.innerHTML = '<option value="">— Nenhuma avaliação disponível —</option>';
    } else {
      select.innerHTML = estado.avaliacoes
        .map((a) => {
          const icone = a.bloqueada === 'SIM' ? '🔒' : '🔓';
          const status = a.ativa === 'NAO' ? ' [Inativa]' : '';
          return `<option value="${escaparHtml(a.avaliacaoId)}">${icone} ${escaparHtml(a.avaliacaoId)} • ${escaparHtml(a.turma || 'Sem turma')} • ${escaparHtml(a.nomeAvaliacao)}${status}</option>`;
        })
        .join('');
      if (av) select.value = av.avaliacaoId;
    }

    // Campos de modo local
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
          <div class="resumo-aval-item"><span>Escola</span><strong>${escaparHtml(estado.config.escola || '—')}</strong></div>
          <div class="resumo-aval-item"><span>Professor</span><strong>${escaparHtml(nomeProf)}</strong></div>
          <div class="resumo-aval-item"><span>Disciplina</span><strong>${escaparHtml(av.disciplina || '—')}</strong></div>
          <div class="resumo-aval-item"><span>Turma</span><strong>${escaparHtml(av.turma || '—')}</strong></div>
          <div class="resumo-aval-item"><span>Formato</span><strong>${av.numQuestoes}q • A–${ultLetra}</strong></div>
          <div class="resumo-aval-item"><span>Nota Máx.</span><strong>${formatarNotaBR(av.notaMaxima)}</strong></div>
        `;
      } else {
        resumoGrid.innerHTML = '<div class="estado-vazio">Nenhuma avaliação vinculada ao perfil atual.</div>';
      }
    }

    // Trava anti-acidente para Professor vs Admin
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
        txtProf.innerHTML = '<strong>🔒 Modo somente leitura (anti-acidente).</strong> Para editar o gabarito, desbloqueie abaixo.';
        btnDesbloq.classList.remove('oculto');
      } else {
        badgeTrava.textContent = '🔓 Editando';
        txtProf.innerHTML = '<strong>🔓 Edição liberada:</strong> altere o gabarito e salve na Planilha.';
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
      container.innerHTML = '<div class="estado-vazio">Selecione ou crie uma avaliação para visualizar o gabarito oficial.</div>';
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

  function renderizarListaAlunos() {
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

  function renderizarPainelAdmin() {
    const painel = document.getElementById('painel-admin');
    if (!ehAdmin()) {
      painel.classList.add('oculto');
      return;
    }
    painel.classList.remove('oculto');

    // 1. Config global
    document.getElementById('adm-escola').value = estado.config.escola;
    document.getElementById('adm-bloqueio-padrao').value = estado.config.bloqueioPadraoProfessor || 'SIM';

    // 2. Lista de professores
    const listaProf = document.getElementById('adm-lista-professores');
    if (estado.professores.length === 0) {
      listaProf.innerHTML = '<div class="estado-vazio">Nenhum professor carregado.</div>';
    } else {
      listaProf.innerHTML = estado.professores
        .map(
          (p) => `
          <div class="item-admin-prof">
            <div>
              <strong>${escaparHtml(p.professorId)} — ${escaparHtml(p.nome)} (${escaparHtml(p.papel)})</strong>
              <small>${escaparHtml(p.disciplina || 'Sem disciplina')} • Ativo: ${escaparHtml(p.ativo)}${p.observacao ? ' • ' + escaparHtml(p.observacao) : ''}</small>
            </div>
            <button type="button" class="btn btn-fantasma btn-pequeno" data-adm-editar-prof="${escaparHtml(p.professorId)}">Editar</button>
          </div>
        `
        )
        .join('');
    }

    // Select de professor responsável na avaliação
    const selProfAv = document.getElementById('adm-av-prof');
    selProfAv.innerHTML = estado.professores
      .map(
        (p) => `<option value="${escaparHtml(p.professorId)}">${escaparHtml(p.professorId)} — ${escaparHtml(p.nome)}</option>`
      )
      .join('');

    // Preenche formulário de avaliação com a avaliação ativa
    preencherFormularioAdminAvaliacao(obterAvaliacaoAtiva());
  }

  function preencherFormularioAdminAvaliacao(av) {
    if (!av) {
      document.getElementById('adm-av-id').value = '';
      document.getElementById('adm-av-nome').value = '';
      document.getElementById('adm-av-disciplina').value = '';
      document.getElementById('adm-av-turma').value = '';
      document.getElementById('adm-av-data').value = new Date().toISOString().slice(0, 10);
      document.getElementById('adm-av-questoes').value = 10;
      document.getElementById('adm-av-alternativas').value = '4';
      document.getElementById('adm-av-nota-max').value = 10;
      document.getElementById('adm-av-bloqueada').value = estado.config.bloqueioPadraoProfessor || 'SIM';
      document.getElementById('adm-av-ativa').value = 'SIM';
      return;
    }

    document.getElementById('adm-av-id').value = av.avaliacaoId || '';
    document.getElementById('adm-av-prof').value = av.professorId || '';
    document.getElementById('adm-av-nome').value = av.nomeAvaliacao || '';
    document.getElementById('adm-av-disciplina').value = av.disciplina || '';
    document.getElementById('adm-av-turma').value = av.turma || '';
    document.getElementById('adm-av-data').value = av.dataAplicacao || new Date().toISOString().slice(0, 10);
    document.getElementById('adm-av-questoes').value = av.numQuestoes || 10;
    document.getElementById('adm-av-alternativas').value = String(av.numAlternativas === 5 ? 5 : 4);
    document.getElementById('adm-av-nota-max').value = av.notaMaxima || 10;
    document.getElementById('adm-av-bloqueada').value = av.bloqueada === 'NAO' ? 'NAO' : 'SIM';
    document.getElementById('adm-av-ativa').value = av.ativa === 'NAO' ? 'NAO' : 'SIM';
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

    estado.alunos.push({ id: codigo, codigo, nome, turma });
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
    const existentes = new Set(
      obterAlunosDaTurmaAtiva().map((a) => String(a.nome || '').toLowerCase())
    );
    let adicionados = 0;

    linhas.forEach((nome) => {
      if (!existentes.has(nome.toLowerCase())) {
        existentes.add(nome.toLowerCase());
        const cod = gerarProximoCodigoAluno();
        estado.alunos.push({ id: cod, codigo: cod, nome, turma });
        adicionados++;
      }
    });

    salvarAlunos(estado.alunos);
    renderizarListaAlunos();
    atualizarSeletorAlunosCorrigir();
    mostrarToast(`${adicionados} aluno(s) adicionado(s) à turma.`, 'sucesso');
  }

  // ============================================================================
  // 9. ABA 2 — GERAR FOLHA A4 (1, 2 OU 4 POR PÁGINA)
  // ============================================================================

  function atualizarFolhaA4() {
    const canvas = document.getElementById('canvas-folha-a4');
    if (!canvas) return;
    const av = obterAvaliacaoAtiva();

    const dadosFolha = {
      escola: estado.config.escola || 'ESCOLA / INSTITUIÇÃO',
      professor: av ? obterNomeProfessorPorId(av.professorId) : estado.sessao ? estado.sessao.nome : '',
      disciplina: av ? av.disciplina : estado.config.disciplina,
      turma: av ? av.turma : estado.config.turma,
      avaliacao: av ? av.nomeAvaliacao : estado.config.avaliacao,
      numQuestoes: av ? av.numQuestoes : estado.config.numQuestoes,
      numAlternativas: av ? av.numAlternativas : estado.config.numAlternativas
    };

    OMR.desenharFolhaA4(canvas, dadosFolha, estado.modoFolha);

    const badge = document.getElementById('badge-resumo-folha');
    if (badge) {
      const ultima = dadosFolha.numAlternativas === 5 ? 'E' : 'D';
      badge.textContent = `${dadosFolha.numQuestoes} questões (A–${ultima})`;
    }

    const aviso4 = document.getElementById('aviso-quatro-por-a4');
    if (aviso4) {
      const mostrarAviso = estado.modoFolha === '4-por-pagina' && dadosFolha.numQuestoes > 12;
      aviso4.classList.toggle('oculto', !mostrarAviso);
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
  // 10. ABA 3 — CORRIGIR (CÂMERA, AJUSTE DE CANTOS E CONFERÊNCIA)
  // ============================================================================

  function atualizarTelaCorrigirCabecalho() {
    const av = obterAvaliacaoAtiva();
    const txt = document.getElementById('texto-prova-corrigir');
    if (av) {
      txt.textContent = `${av.avaliacaoId} • ${av.turma || 'Sem turma'} • ${av.nomeAvaliacao} (${obterNomeProfessorPorId(av.professorId)})`;
    } else {
      txt.textContent = 'Nenhuma avaliação selecionada (acesse a aba Configurar)';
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
    const alunosTurma = obterAlunosDaTurmaAtiva();

    const jaCorrigidos = new Set(
      estado.resultados
        .filter((r) => av && r.avaliacaoId === av.avaliacaoId)
        .map((r) => r.alunoId)
        .filter(Boolean)
    );

    const opcoes = ['<option value="">— Selecione um aluno da turma —</option>'];
    alunosTurma.forEach((aluno) => {
      const marca = jaCorrigidos.has(aluno.id) ? ' ✓' : '';
      opcoes.push(
        `<option value="${escaparHtml(aluno.id)}">${escaparHtml(aluno.codigo || aluno.id)} — ${escaparHtml(aluno.nome)}${marca}</option>`
      );
    });
    select.innerHTML = opcoes.join('');

    if (valorAnterior && alunosTurma.some((a) => a.id === valorAnterior)) {
      select.value = valorAnterior;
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
    box.innerHTML = `<strong>Não foi possível abrir a câmera ao vivo:</strong> ${escaparHtml(mensagem)}<br><small>Use o botão verde <strong>"Tirar / Escolher Foto do Celular"</strong> abaixo.</small>`;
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
      mostrarToast('Selecione uma avaliação na aba Configurar antes de salvar.', 'erro');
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
      avaliacaoId: av.avaliacaoId,
      professorId: profId,
      professorNome: profNome,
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
    renderizarResultados();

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
  // 11. ABA 4 — RESULTADOS (FILTRO POR AVALIAÇÃO, ENVIO V2 E CSV)
  // ============================================================================

  function atualizarFiltroResultadosOpcoes() {
    const select = document.getElementById('filtro-resultados-avaliacao');
    const anterior = estado.filtroResultadosAvaliacao;
    const mapa = new Map();

    estado.avaliacoes.forEach((a) => {
      mapa.set(a.avaliacaoId, `${a.avaliacaoId} • ${a.turma || ''} • ${a.nomeAvaliacao}`);
    });
    estado.resultados.forEach((r) => {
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

    const filtro = estado.filtroResultadosAvaliacao;
    const listaFiltrada = filtro
      ? estado.resultados.filter((r) => (r.avaliacaoId || r.avaliacao || 'Sem avaliação') === filtro)
      : estado.resultados;

    const total = listaFiltrada.length;
    const pendentesTotal = estado.resultados.filter((r) => !r.sincronizado).length;

    document.getElementById('res-total').textContent = String(total);
    document.getElementById('btn-limpar-resultados').classList.toggle('oculto', !(ehAdmin() || ehModoLocal()));

    const badgePend = document.getElementById('badge-pendentes-cabecalho');
    badgePend.textContent = pendentesTotal === 1 ? '1 pendente' : `${pendentesTotal} pendentes`;

    const bannerPend = document.getElementById('banner-pendentes-envio');
    const textoPend = document.getElementById('texto-pendentes-envio');
    const btnEnviar = document.getElementById('btn-enviar-pendentes');

    if (estado.resultados.length === 0) {
      bannerPend.classList.add('oculto');
      btnEnviar.textContent = 'Enviar pendentes para a Planilha';
      btnEnviar.disabled = true;
    } else if (pendentesTotal > 0) {
      bannerPend.classList.remove('oculto', 'tudo-enviado');
      textoPend.textContent =
        pendentesTotal === 1
          ? '1 prova pendente de envio para o Google Planilhas.'
          : `${pendentesTotal} provas pendentes de envio para o Google Planilhas.`;
      btnEnviar.textContent = `Enviar pendentes para a Planilha (${pendentesTotal})`;
      btnEnviar.disabled = estado.sincronizando || ehModoLocal() || !estado.sessao;
    } else {
      bannerPend.classList.remove('oculto');
      bannerPend.classList.add('tudo-enviado');
      textoPend.textContent = 'Todas as provas salvas já foram enviadas para o Google Planilhas.';
      btnEnviar.textContent = 'Nenhuma prova pendente';
      btnEnviar.disabled = true;
    }

    if (total === 0) {
      document.getElementById('res-media').textContent = '—';
      document.getElementById('res-maior').textContent = '—';
      document.getElementById('res-menor').textContent = '—';
      document.getElementById('lista-resultados').innerHTML =
        `<div class="estado-vazio">Nenhuma prova corrigida encontrada para este filtro.</div>`;
      return;
    }

    const notas = listaFiltrada.map((r) => Number(r.nota) || 0);
    const media = notas.reduce((acc, n) => acc + n, 0) / total;
    document.getElementById('res-media').textContent = formatarNotaBR(media);
    document.getElementById('res-maior').textContent = formatarNotaBR(Math.max(...notas));
    document.getElementById('res-menor').textContent = formatarNotaBR(Math.min(...notas));

    const html = listaFiltrada.map((r) => {
      const selo = r.sincronizado
        ? `<span class="selo-sincronizado">Enviado</span>`
        : `<span class="selo-pendente">Pendente de envio</span>`;

      const meta = [r.avaliacaoId, r.turma, r.avaliacao, r.professorNome, formatarDataHoraBR(r.dataHora)]
        .filter(Boolean)
        .join(' • ');

      // Professor não pode apagar resultados já enviados
      const podeExcluirItem = !r.sincronizado || ehAdmin() || ehModoLocal();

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
    if (estado.sincronizando) return;
    if (!estado.sessao || ehModoLocal()) {
      const msg = 'Faça login com seu ProfessorID e PIN na aba Configurar para enviar para a Planilha.';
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
      const msgOff = 'Sem internet no momento. Suas provas continuam salvas no aparelho.';
      definirStatusResultados(msgOff, 'erro');
      mostrarToast(msgOff, 'erro');
      return;
    }

    estado.sincronizando = true;
    renderizarResultados();
    definirStatusResultados(`Enviando ${pendentes.length} prova(s) pendente(s)...`, 'carregando');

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
      const ignoradosDuplicados = Array.isArray(dados.ignoradosDuplicados)
        ? dados.ignoradosDuplicados
        : [];
      marcarResultadosSincronizados(salvosIds.concat(ignoradosDuplicados));

      estado.resultados = obterResultados();
      estado.config = salvarConfig({ ...estado.config, ultimaSincronizacao: new Date().toISOString() });

      let msgOk = `${salvosIds.length} prova(s) gravada(s) na Planilha Google.`;
      if (ignoradosDuplicados.length > 0) {
        msgOk += ` ${ignoradosDuplicados.length} já existia(m) e foram marcada(s) como Enviado.`;
      }
      definirStatusResultados(msgOk, 'sucesso');
      mostrarToast('Envio para a Planilha concluído!', 'sucesso');
    } catch (erro) {
      const msgErro = traduzirErroRede(erro);
      definirStatusResultados(`${msgErro} Nenhum resultado local foi perdido.`, 'erro');
      mostrarToast('Não foi possível enviar agora. Dados mantidos no aparelho.', 'erro');
    } finally {
      estado.sincronizando = false;
      renderizarCabecalhoApp();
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
      'AvaliacaoID',
      'ProfessorID',
      'ProfessorNome',
      'AlunoID',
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

      linhas.push(
        [
          r.id,
          r.avaliacaoId || '',
          r.professorId || '',
          r.professorNome || '',
          r.alunoId || '',
          r.alunoNome,
          r.turma,
          r.avaliacao,
          r.acertos,
          r.totalQuestoes,
          formatarNotaBR(r.nota),
          formatarDataHoraBR(r.dataHora),
          r.sincronizado ? 'Enviado' : 'Pendente',
          resumoRespostas
        ]
          .map(escaparCelulaCSV)
          .join(';')
      );
    });

    const blob = new Blob(['\uFEFF' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `resultados-gabarito-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    mostrarToast('Arquivo CSV exportado com sucesso!', 'sucesso');
  }

  // ============================================================================
  // 12. EVENTOS E INICIALIZAÇÃO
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
    if (badge) badge.textContent = navigator.onLine ? 'Offline pronto' : 'Modo Offline';
  }

  function inicializarEventos() {
    // Navegação inferior
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => trocarAba(btn.dataset.irAba));
    });

    // Acesso / Login / Sessão
    document.getElementById('btn-mostrar-chave').addEventListener('click', (e) => {
      const inp = document.getElementById('cfg-chave-acesso');
      const mostrando = inp.type === 'text';
      inp.type = mostrando ? 'password' : 'text';
      e.currentTarget.textContent = mostrando ? 'Mostrar' : 'Ocultar';
      e.currentTarget.setAttribute('aria-pressed', String(!mostrando));
    });

    document.getElementById('btn-carregar-professores').addEventListener('click', carregarListaProfessoresLogin);
    document.getElementById('btn-fazer-login').addEventListener('click', fazerLogin);
    document.getElementById('btn-modo-local').addEventListener('click', entrarModoLocal);
    document.getElementById('btn-sair-sessao').addEventListener('click', sairSessao);
    document.getElementById('btn-trocar-usuario-topo').addEventListener('click', () => {
      trocarAba('configurar');
      sairSessao();
    });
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

    // Seletor de Avaliação Ativa
    document.getElementById('select-avaliacao-ativa').addEventListener('change', (e) => {
      estado.avaliacaoAtivaId = e.target.value;
      localStorage.setItem(CHAVES_STORAGE.AVALIACAO_ATIVA, estado.avaliacaoAtivaId);
      estado.professorDesbloqueouEdicao = false;
      renderizarTudo();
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
      av.notaMaxima = Math.max(0.5, parseFloat(document.getElementById('local-nota-maxima').value) || 10);
      salvarAvaliacoesCache(estado.avaliacoes);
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
        salvarAvaliacoesCache(estado.avaliacoes);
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
    document.getElementById('btn-salvar-gabarito-admin').addEventListener('click', adminSalvarAvaliacaoEGabarito);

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

    // Painel Admin
    document.getElementById('btn-adm-salvar-config').addEventListener('click', adminSalvarConfigGlobal);
    document.getElementById('btn-adm-salvar-prof').addEventListener('click', adminSalvarProfessor);
    document.getElementById('btn-adm-limpar-prof').addEventListener('click', () => {
      document.getElementById('adm-prof-id').value = '';
      document.getElementById('adm-prof-nome').value = '';
      document.getElementById('adm-prof-disciplina').value = '';
      document.getElementById('adm-prof-pin').value = '';
      document.getElementById('adm-prof-papel').value = 'Professor';
      document.getElementById('adm-prof-ativo').value = 'SIM';
      document.getElementById('adm-prof-obs').value = '';
    });
    document.getElementById('adm-lista-professores').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-adm-editar-prof]');
      if (!btn) return;
      const prof = estado.professores.find((p) => p.professorId === btn.dataset.admEditarProf);
      if (!prof) return;
      document.getElementById('adm-prof-id').value = prof.professorId;
      document.getElementById('adm-prof-nome').value = prof.nome;
      document.getElementById('adm-prof-disciplina').value = prof.disciplina || '';
      document.getElementById('adm-prof-pin').value = '';
      document.getElementById('adm-prof-papel').value = prof.papel || 'Professor';
      document.getElementById('adm-prof-ativo').value = prof.ativo || 'SIM';
      document.getElementById('adm-prof-obs').value = prof.observacao || '';
      mostrarToast(`Editando ${prof.professorId}. Digite um Novo PIN apenas se quiser trocá-lo.`);
    });

    document.getElementById('btn-adm-nova-avaliacao').addEventListener('click', () => {
      preencherFormularioAdminAvaliacao(null);
      mostrarToast('Preencha os dados da nova avaliação e clique em Salvar Avaliação e Gabarito.');
    });
    document.getElementById('btn-adm-duplicar-avaliacao').addEventListener('click', () => {
      const av = obterAvaliacaoAtiva();
      if (!av) return;
      preencherFormularioAdminAvaliacao({
        ...av,
        avaliacaoId: '',
        nomeAvaliacao: `${av.nomeAvaliacao} (Cópia)`
      });
      mostrarToast('Cópia preparada! Ajuste a Turma ou Nome e clique em Salvar Avaliação.');
    });
    document.getElementById('btn-adm-alternar-bloqueio').addEventListener('click', adminAlternarBloqueioAtual);
    document.getElementById('btn-adm-salvar-avaliacao').addEventListener('click', adminSalvarAvaliacaoEGabarito);
    document.getElementById('btn-adm-excluir-avaliacao').addEventListener('click', adminExcluirAvaliacaoAtual);

    // Aba 2: Folha A4 (1, 2 ou 4 por A4)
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
    document.getElementById('btn-ir-configurar-gabarito').addEventListener('click', () => trocarAba('configurar'));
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

    // Aba 4: Resultados
    document.getElementById('filtro-resultados-avaliacao').addEventListener('change', (e) => {
      estado.filtroResultadosAvaliacao = e.target.value;
      renderizarResultados();
    });
    document.getElementById('btn-enviar-pendentes').addEventListener('click', enviarPendentesParaPlanilha);
    document.getElementById('btn-exportar-csv').addEventListener('click', exportarResultadosCSV);

    document.getElementById('lista-resultados').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-excluir-resultado]');
      if (!btn) return;
      if (!confirm('Deseja excluir esta prova dos resultados salvos neste aparelho?')) return;
      excluirResultado(btn.dataset.excluirResultado);
      estado.resultados = obterResultados();
      renderizarCabecalhoApp();
      renderizarResultados();
      mostrarToast('Resultado excluído.');
    });

    document.getElementById('btn-limpar-resultados').addEventListener('click', () => {
      if (estado.resultados.length === 0) return;
      if (!confirm('Apagar TODOS os resultados salvos neste aparelho?')) return;
      limparTodosResultados();
      estado.resultados = [];
      renderizarCabecalhoApp();
      renderizarResultados();
      mostrarToast('Todos os resultados locais foram removidos.');
    });

    // Modal de boas-vindas e créditos (fecha pelo botão, clique fora, Enter ou Esc)
    const modalBoasVindas = document.getElementById('modal-boas-vindas');
    const btnFecharBoasVindas = document.getElementById('btn-fechar-boas-vindas');
    if (btnFecharBoasVindas) {
      btnFecharBoasVindas.addEventListener('click', fecharModalBoasVindas);
    }
    if (modalBoasVindas) {
      modalBoasVindas.addEventListener('click', (e) => {
        if (e.target === modalBoasVindas) fecharModalBoasVindas();
      });
    }
    document.addEventListener('keydown', (e) => {
      if (!modalBoasVindasAberto()) return;
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        fecharModalBoasVindas();
      }
    });

    window.addEventListener('online', atualizarIndicadorConexao);
    window.addEventListener('offline', atualizarIndicadorConexao);
  }

  document.addEventListener('DOMContentLoaded', () => {
    garantirAvaliacaoLocalSeNecessario();
    atualizarIndicadorConexao();
    inicializarEventos();
    renderizarTudo();
    registrarServiceWorker();
    abrirModalBoasVindas();

    if (estado.sessao && !ehModoLocal() && estado.config.ultimaSincronizacao) {
      definirStatusConfig(
        `Sessão offline pronta (${estado.sessao.nome}). Última sincronização: ${formatarDataHoraBR(estado.config.ultimaSincronizacao)}.`,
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
      atualizarDadosDaPlanilha({ silencioso: true });
    }
  });
})();
