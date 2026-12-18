/**
 * omr.js — Módulo de Visão Computacional (OMR) e Gerador de Folha de Gabarito
 *
 * Responsabilidades exclusivas:
 * 1. Definir a grade matemática padronizada (coordenadas proporcionais aos 4 quadrados pretos).
 * 2. Desenhar a folha de gabarito pronta para impressão em A4 (1 ou 2 folhas por página) em Canvas 2D.
 * 3. Detectar automaticamente os 4 marcadores pretos nos cantos da imagem capturada.
 * 4. Aplicar correção de perspectiva (homografia projetiva 2D) para gerar a imagem retificada.
 * 5. Ler a intensidade de pixels escuros em cada bolinha usando limiar adaptativo/relativo.
 * 6. Desenhar a sobreposição visual de conferência (verde, vermelho e amarelo).
 *
 * 100% JavaScript puro + Canvas 2D, sem dependências externas e 100% offline.
 */
(function (global) {
  'use strict';

  const LETRAS = ['A', 'B', 'C', 'D', 'E'];

  // Dimensões canônicas da área retificada (entre os 4 marcadores + margem de respiro)
  const RECT_LARGURA = 880;
  const RECT_ALTURA = 928;
  const MARCADOR_MARGEM = 42; // Centro dos 4 quadrados pretos fica a 42px das bordas
  const MARCADOR_TAMANHO = 44; // Quadrado sólido 44x44px (maior que as bolinhas e com zona branca generosa)

  /**
   * Retorna a geometria exata da folha de respostas compartilhada entre
   * o gerador de folha (impressão) e o leitor OMR (câmera).
   *
   * @param {number} numQuestoes Quantidade de questões (5 a 30)
   * @param {number} numAlternativas Quantidade de alternativas (4 ou 5)
   */
  function obterLayoutOMR(numQuestoes, numAlternativas) {
    const totalQ = Math.max(5, Math.min(30, parseInt(numQuestoes, 10) || 10));
    const totalAlt = numAlternativas === 5 ? 5 : 4;
    const letras = LETRAS.slice(0, totalAlt);

    const marcadores = [
      { id: 'tl', nome: 'Superior Esquerdo', x: MARCADOR_MARGEM, y: MARCADOR_MARGEM },
      { id: 'tr', nome: 'Superior Direito', x: RECT_LARGURA - MARCADOR_MARGEM, y: MARCADOR_MARGEM },
      { id: 'br', nome: 'Inferior Direito', x: RECT_LARGURA - MARCADOR_MARGEM, y: RECT_ALTURA - MARCADOR_MARGEM },
      { id: 'bl', nome: 'Inferior Esquerdo', x: MARCADOR_MARGEM, y: RECT_ALTURA - MARCADOR_MARGEM }
    ];

    // Área útil interna bem afastada dos 4 marcadores pretos (zona branca limpa)
    const innerLeft = 92;
    const innerRight = RECT_LARGURA - 92;
    const innerTop = 94;
    const innerBottom = RECT_ALTURA - 90;
    const innerWidth = innerRight - innerLeft; // 696
    const innerHeight = innerBottom - innerTop; // 744

    const numColunas = totalQ > 15 ? 2 : 1;
    const linhasPorColuna = numColunas === 2 ? 15 : totalQ;
    const alturaCabecalho = 30;
    const alturaGrade = innerHeight - alturaCabecalho; // 714

    let rowStep;
    let raio;
    let colunasConfig = [];

    if (numColunas === 1) {
      rowStep = Math.min(58, alturaGrade / Math.max(totalQ, 10));
      raio = totalQ <= 12 ? 18 : 16.5;
      const colWidth = 464;
      const startX = innerLeft + (innerWidth - colWidth) / 2;
      colunasConfig.push({
        indice: 0,
        x: startX,
        largura: colWidth,
        labelLargura: 58
      });
    } else {
      rowStep = alturaGrade / 15; // ~47.6px por linha
      raio = 16;
      const gapColunas = 38;
      const colWidth = (innerWidth - gapColunas) / 2; // 329px
      colunasConfig.push(
        { indice: 0, x: innerLeft, largura: colWidth, labelLargura: 48 },
        { indice: 1, x: innerLeft + colWidth + gapColunas, largura: colWidth, labelLargura: 48 }
      );
    }

    // Centraliza verticalmente quando há poucas questões (ex: 5 a 10)
    const alturaTotalLinhas = linhasPorColuna * rowStep;
    const offsetY = innerTop + alturaCabecalho + Math.max(0, (alturaGrade - alturaTotalLinhas) / 2);
    const cabecalhoY = offsetY - 18;

    const cabecalhosColuna = colunasConfig.map((col) => {
      const areaAlts = col.largura - col.labelLargura;
      const altStep = areaAlts / totalAlt;
      return {
        coluna: col.indice,
        x: col.x,
        largura: col.largura,
        y: cabecalhoY,
        letras: letras.map((letra, idx) => ({
          letra,
          x: col.x + col.labelLargura + altStep * (idx + 0.5)
        }))
      };
    });

    const questoes = [];
    for (let q = 1; q <= totalQ; q++) {
      const colIdx = numColunas === 2 && q > 15 ? 1 : 0;
      const linhaIdx = colIdx === 0 ? q - 1 : q - 16;
      const col = colunasConfig[colIdx];
      const areaAlts = col.largura - col.labelLargura;
      const altStep = areaAlts / totalAlt;
      const cy = offsetY + rowStep * (linhaIdx + 0.5);

      const bolinhas = letras.map((letra, idx) => ({
        letra,
        x: col.x + col.labelLargura + altStep * (idx + 0.5),
        y: cy,
        raio
      }));

      questoes.push({
        numero: q,
        coluna: colIdx,
        linha: linhaIdx,
        labelX: col.x + col.labelLargura - 14,
        y: cy,
        bolinhas
      });
    }

    return {
      largura: RECT_LARGURA,
      altura: RECT_ALTURA,
      marcadorTamanho: MARCADOR_TAMANHO,
      marcadores,
      numQuestoes: totalQ,
      numAlternativas: totalAlt,
      numColunas,
      letras,
      raio,
      rowStep,
      innerLeft,
      innerRight,
      innerTop,
      innerBottom,
      colunas: colunasConfig,
      cabecalhosColuna,
      questoes
    };
  }

  // ============================================================================
  // 1. DESENHO DA FOLHA DE GABARITO (CANVAS 2D PARA TELA E IMPRESSÃO A4)
  // ============================================================================

  /**
   * Desenha a grade OMR (4 quadrados pretos + bolinhas) dentro de um retângulo
   * mantendo rigorosamente a mesma proporção do leitor.
   */
  function desenharAreaOMR(ctx, x, y, larguraDisp, alturaDisp, layout) {
    const escala = Math.min(larguraDisp / layout.largura, alturaDisp / layout.altura);
    const wReal = layout.largura * escala;
    const hReal = layout.altura * escala;
    const ox = x + (larguraDisp - wReal) / 2;
    const oy = y + (alturaDisp - hReal) / 2;

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(escala, escala);

    // Fundo branco puro garantindo contraste máximo e zona de silêncio limpa
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, layout.largura, layout.altura);

    // 4 quadrados pretos sólidos nos cantos (marcadores de alinhamento OMR)
    const meio = layout.marcadorTamanho / 2;
    ctx.fillStyle = '#000000';
    for (let i = 0; i < layout.marcadores.length; i++) {
      const m = layout.marcadores[i];
      ctx.fillRect(m.x - meio, m.y - meio, layout.marcadorTamanho, layout.marcadorTamanho);
    }

    // Linha divisória suave entre as duas colunas (quando houver 16 a 30 questões)
    if (layout.numColunas === 2) {
      const meioX = layout.largura / 2;
      ctx.save();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(meioX, layout.innerTop + 6);
      ctx.lineTo(meioX, layout.innerBottom - 6);
      ctx.stroke();
      ctx.restore();
    }

    // Cabeçalho das letras (A, B, C, D, [E]) acima de cada coluna
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 18px system-ui, -apple-system, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let c = 0; c < layout.cabecalhosColuna.length; c++) {
      const cab = layout.cabecalhosColuna[c];
      for (let l = 0; l < cab.letras.length; l++) {
        ctx.fillText(cab.letras[l].letra, cab.letras[l].x, cab.y);
      }
    }

    // Questões e bolinhas
    const fonteNumero = layout.numColunas === 2 ? '700 19px system-ui, -apple-system, Arial, sans-serif' : '700 21px system-ui, -apple-system, Arial, sans-serif';
    const fonteLetra = layout.numColunas === 2 ? '600 14px system-ui, -apple-system, Arial, sans-serif' : '600 15px system-ui, -apple-system, Arial, sans-serif';

    for (let i = 0; i < layout.questoes.length; i++) {
      const q = layout.questoes[i];

      // Linhas alternadas (zebradas) em cinza muito claro para o aluno não pular linha
      // Mantém margem branca pura ao redor dos 4 quadrados pretos e interior branco nas bolinhas
      if (q.linha % 2 === 1 && layout.colunas && layout.colunas[q.coluna]) {
        const col = layout.colunas[q.coluna];
        const faixaH = Math.max(q.bolinhas[0].raio * 2 + 6, layout.rowStep * 0.88);
        ctx.fillStyle = '#f1f5f9';
        ctx.fillRect(col.x - 4, q.y - faixaH / 2, col.largura + 8, faixaH);
      }

      // Número da questão (ex: 01, 02...)
      ctx.fillStyle = '#0f172a';
      ctx.font = fonteNumero;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(q.numero).padStart(2, '0'), q.labelX, q.y + 1);

      // Bolinhas das alternativas
      for (let b = 0; b < q.bolinhas.length; b++) {
        const bol = q.bolinhas[b];

        // Círculo branco com borda bem definida
        ctx.beginPath();
        ctx.arc(bol.x, bol.y, bol.raio, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.lineWidth = 2.3;
        ctx.strokeStyle = '#1e293b';
        ctx.stroke();

        // Letra cinza suave no centro: legível ao aluno e não confunde o leitor OMR
        ctx.fillStyle = '#9ca3af';
        ctx.font = fonteLetra;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(bol.letra, bol.x, bol.y + 1);
      }
    }

    ctx.restore();
  }

  /**
   * Quebra texto longo em até N linhas para caber perfeitamente no cabeçalho impresso.
   */
  function desenharTextoTruncado(ctx, texto, x, y, maxLargura) {
    const str = String(texto || '').trim();
    if (!str) return;
    if (ctx.measureText(str).width <= maxLargura) {
      ctx.fillText(str, x, y);
      return;
    }
    let curto = str;
    while (curto.length > 3 && ctx.measureText(curto + '…').width > maxLargura) {
      curto = curto.slice(0, -1);
    }
    ctx.fillText(curto + '…', x, y);
  }

  /**
   * Desenha os ícones visuais de instrução (Certo vs Errado) para os alunos.
   */
  function desenharExemploMarcacao(ctx, x, y, escala) {
    const r = 8.5 * escala;
    ctx.save();
    ctx.translate(x, y);

    // CERTO: bolinha totalmente preenchida
    ctx.beginPath();
    ctx.arc(r, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 ${Math.round(13 * escala)}px system-ui, Arial, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('CERTO', r * 2 + 6 * escala, 1);

    // ERRADO 1: X
    const xErr = 98 * escala;
    ctx.beginPath();
    ctx.arc(xErr, 0, r, 0, Math.PI * 2);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2 * escala;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(xErr - r * 0.55, -r * 0.55);
    ctx.lineTo(xErr + r * 0.55, r * 0.55);
    ctx.moveTo(xErr + r * 0.55, -r * 0.55);
    ctx.lineTo(xErr - r * 0.55, r * 0.55);
    ctx.stroke();

    // ERRADO 2: risco/parcial
    const xErr2 = xErr + r * 2.8;
    ctx.beginPath();
    ctx.arc(xErr2, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(xErr2 - r * 0.45, 0);
    ctx.lineTo(xErr2 - r * 0.05, r * 0.45);
    ctx.lineTo(xErr2 + r * 0.55, -r * 0.45);
    ctx.stroke();

    // ERRADO 3: metade
    const xErr3 = xErr2 + r * 2.8;
    ctx.beginPath();
    ctx.arc(xErr3, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(xErr3, 0, r * 0.65, -Math.PI / 2, Math.PI / 2);
    ctx.fillStyle = '#334155';
    ctx.fill();

    ctx.fillStyle = '#475569';
    ctx.fillText('ERRADO', xErr3 + r + 7 * escala, 1);
    ctx.restore();
  }

  /**
   * Desenha a página A4 completa pronta para impressão (1, 2 ou 4 folhas por página).
   * Resolução fixa de 1240x1754px (proporção exata A4 210x297mm em 150 DPI).
   *
   * @param {HTMLCanvasElement} canvas Canvas destino
   * @param {Object} config Configuração da prova (escola, professor, disciplina, turma, avaliacao...)
   * @param {'1-por-pagina'|'2-por-pagina'|'4-por-pagina'} modo Modo de impressão
   */
  function desenharFolhaA4(canvas, config, modo) {
    const W = 1240;
    const H = 1754;
    canvas.width = W;
    canvas.height = H;

    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    const layout = obterLayoutOMR(config.numQuestoes, config.numAlternativas);
    const escola = (config.escola || 'ESCOLA / INSTITUIÇÃO').trim();
    const professor = (config.professor || '').trim();
    const disciplina = (config.disciplina || 'Disciplina').trim();
    const turma = (config.turma || 'Turma').trim();
    const avaliacao = (config.avaliacao || 'Avaliação').trim();
    const dadosCab = { escola, professor, disciplina, turma, avaliacao };

    if (modo === '4-por-pagina') {
      // Grade 2x2 (4 cartões compactos por folha A4, ideal para até 10–12 questões)
      const cardW = 584;
      const cardH = 836;
      const posicoes = [
        { x: 18, y: 20 },
        { x: 638, y: 20 },
        { x: 18, y: 898 },
        { x: 638, y: 898 }
      ];

      for (let i = 0; i < posicoes.length; i++) {
        desenharQuartoFolha(ctx, posicoes[i].x, posicoes[i].y, cardW, cardH, layout, dadosCab);
      }

      // Linhas tracejadas de recorte (horizontal e vertical)
      ctx.save();
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.moveTo(20, H / 2);
      ctx.lineTo(W - 20, H / 2);
      ctx.moveTo(W / 2, 20);
      ctx.lineTo(W / 2, H - 20);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(W / 2 - 22, H / 2 - 14, 44, 28);
      ctx.fillStyle = '#475569';
      ctx.font = '700 18px system-ui, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✂', W / 2, H / 2);
      ctx.restore();
    } else if (modo === '2-por-pagina') {
      // Desenha duas folhas compactas empilhadas (metade superior e metade inferior)
      desenharMeiaFolha(ctx, 0, 26, W, 824, layout, dadosCab);

      // Linha tracejada de corte no centro exato da folha A4
      ctx.save();
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.moveTo(40, H / 2);
      ctx.lineTo(W - 40, H / 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(W / 2 - 120, H / 2 - 14, 240, 28);
      ctx.fillStyle = '#475569';
      ctx.font = '700 15px system-ui, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✂  RECORTE AQUI  ✂', W / 2, H / 2);
      ctx.restore();

      desenharMeiaFolha(ctx, 0, H / 2 + 27, W, 824, layout, dadosCab);
    } else {
      // 1 folha grande por página A4
      const marginX = 56;
      const boxW = W - marginX * 2; // 1128

      // Cabeçalho limpo e bem contrastado
      ctx.save();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(marginX, 52, boxW, 370);

      // Faixa superior do cabeçalho
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(marginX + 2, 54, boxW - 4, 106);
      ctx.beginPath();
      ctx.moveTo(marginX, 160);
      ctx.lineTo(marginX + boxW, 160);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = '800 26px system-ui, -apple-system, Arial, sans-serif';
      desenharTextoTruncado(ctx, escola.toUpperCase(), marginX + 24, 82, boxW - 220);

      ctx.fillStyle = '#1e293b';
      ctx.font = '700 19px system-ui, -apple-system, Arial, sans-serif';
      desenharTextoTruncado(
        ctx,
        `${avaliacao}  •  ${disciplina}  •  Turma: ${turma}`,
        marginX + 24,
        114,
        boxW - 220
      );

      ctx.fillStyle = '#475569';
      ctx.font = '600 17px system-ui, -apple-system, Arial, sans-serif';
      desenharTextoTruncado(
        ctx,
        professor ? `Professor(a): ${professor}` : 'Professor(a): ____________________________',
        marginX + 24,
        142,
        boxW - 220
      );

      // Quadro "NOTA" à direita
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.strokeRect(marginX + boxW - 170, 68, 148, 76);
      ctx.fillStyle = '#475569';
      ctx.font = '700 13px system-ui, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('NOTA', marginX + boxW - 96, 86);

      // Linhas de Nome do Aluno e Data
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 19px system-ui, Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('Nome do(a) Aluno(a):', marginX + 24, 206);
      ctx.beginPath();
      ctx.moveTo(marginX + 230, 214);
      ctx.lineTo(marginX + boxW - 24, 214);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.fillText('Data:', marginX + 24, 260);
      ctx.beginPath();
      ctx.moveTo(marginX + 86, 268);
      ctx.lineTo(marginX + 320, 268);
      ctx.stroke();

      ctx.fillStyle = '#475569';
      ctx.font = '600 17px system-ui, Arial, sans-serif';
      ctx.fillText(
        `Questões: ${layout.numQuestoes}  |  Alternativas: A–${layout.letras[layout.letras.length - 1]}`,
        marginX + 360,
        260
      );

      // Instrução visual destacada
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(marginX + 20, 298, boxW - 40, 104);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(marginX + 20, 298, boxW - 40, 104);

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 20px system-ui, Arial, sans-serif';
      ctx.fillText(
        'INSTRUÇÃO: Pinte toda a bolinha com caneta preta ou azul escura.',
        marginX + 38,
        328
      );
      desenharExemploMarcacao(ctx, marginX + 38, 372, 1.15);

      ctx.restore();

      // Folga branca generosa entre o cabeçalho e os 4 quadrados pretos
      desenharAreaOMR(ctx, marginX, 472, boxW, 1210, layout);

      // Rodapé discreto longe dos marcadores
      ctx.fillStyle = '#64748b';
      ctx.font = '500 14px system-ui, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        'Não rasure, não dobre e mantenha os 4 quadrados pretos dos cantos totalmente visíveis.',
        W / 2,
        H - 28
      );
    }

    return layout;
  }

  /**
   * Desenha uma meia-folha (para o modo 2 folhas por página A4):
   * Cabeçalho completo à esquerda e área OMR proporcional idêntica à direita.
   */
  function desenharMeiaFolha(ctx, x, y, largura, altura, layout, dados) {
    const padX = 42;
    const leftW = 368;
    const gap = 22;
    const omrX = x + padX + leftW + gap;
    const omrW = largura - padX * 2 - leftW - gap; // ~766

    ctx.save();

    // Painel esquerdo: cabeçalho e instruções
    const hY = y + 20;
    const hH = altura - 40;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + padX, hY, leftW, hH);

    // Faixa superior
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(x + padX + 2, hY + 2, leftW - 4, 152);
    ctx.beginPath();
    ctx.moveTo(x + padX, hY + 154);
    ctx.lineTo(x + padX + leftW, hY + 154);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '800 19px system-ui, Arial, sans-serif';
    desenharTextoTruncado(ctx, dados.escola.toUpperCase(), x + padX + 16, hY + 30, leftW - 32);

    ctx.fillStyle = '#1e293b';
    ctx.font = '700 16px system-ui, Arial, sans-serif';
    desenharTextoTruncado(ctx, dados.avaliacao, x + padX + 16, hY + 64, leftW - 32);

    ctx.fillStyle = '#475569';
    ctx.font = '600 14px system-ui, Arial, sans-serif';
    desenharTextoTruncado(ctx, `${dados.disciplina}  •  ${dados.turma}`, x + padX + 16, hY + 96, leftW - 32);

    ctx.fillStyle = '#334155';
    ctx.font = '600 14px system-ui, Arial, sans-serif';
    desenharTextoTruncado(
      ctx,
      dados.professor ? `Prof.: ${dados.professor}` : 'Prof.: _______________________',
      x + padX + 16,
      hY + 128,
      leftW - 32
    );

    // Campos de identificação do aluno
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 16px system-ui, Arial, sans-serif';
    ctx.fillText('Nome do(a) Aluno(a):', x + padX + 16, hY + 186);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x + padX + 16, hY + 220);
    ctx.lineTo(x + padX + leftW - 16, hY + 220);
    ctx.moveTo(x + padX + 16, hY + 266);
    ctx.lineTo(x + padX + leftW - 16, hY + 266);
    ctx.stroke();

    // Data + Caixa de Nota
    ctx.fillText('Data:', x + padX + 16, hY + 318);
    ctx.beginPath();
    ctx.moveTo(x + padX + 66, hY + 324);
    ctx.lineTo(x + padX + 206, hY + 324);
    ctx.stroke();

    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(x + padX + 224, hY + 292, 128, 60);
    ctx.fillStyle = '#475569';
    ctx.font = '700 12px system-ui, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('NOTA', x + padX + 288, hY + 308);

    // Quadro de instrução visual
    const instY = hY + 388;
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(x + padX + 14, instY, leftW - 28, 226);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x + padX + 14, instY, leftW - 28, 226);

    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'left';
    ctx.font = '800 15px system-ui, Arial, sans-serif';
    ctx.fillText('COMO MARCAR O GABARITO', x + padX + 26, instY + 28);

    ctx.font = '600 15px system-ui, Arial, sans-serif';
    ctx.fillStyle = '#1e293b';
    ctx.fillText('Pinte toda a bolinha com caneta', x + padX + 26, instY + 62);
    ctx.fillText('preta ou azul escura.', x + padX + 26, instY + 84);

    desenharExemploMarcacao(ctx, x + padX + 26, instY + 132, 0.9);

    ctx.fillStyle = '#475569';
    ctx.font = '500 13px system-ui, Arial, sans-serif';
    ctx.fillText('• Marque apenas 1 alternativa por questão.', x + padX + 26, instY + 176);
    ctx.fillText('• Não rasure os 4 quadrados pretos.', x + padX + 26, instY + 198);

    // Resumo no rodapé esquerdo
    ctx.fillStyle = '#475569';
    ctx.font = '600 14px system-ui, Arial, sans-serif';
    ctx.fillText(
      `Total: ${layout.numQuestoes} questões (A–${layout.letras[layout.letras.length - 1]})`,
      x + padX + 16,
      hY + hH - 36
    );

    ctx.restore();

    // Painel direito: área OMR exata com zona branca generosa ao redor dos 4 quadrados
    desenharAreaOMR(ctx, omrX, y + 10, omrW, altura - 20, layout);
  }

  /**
   * Desenha 1 cartão compacto (modo 4 folhas por página A4 — grade 2x2).
   * Ideal para provas de até 10–12 questões, preservando os 4 quadrados pretos
   * com margem branca generosa ao redor.
   */
  function desenharQuartoFolha(ctx, x, y, largura, altura, layout, dados) {
    const pad = 12;
    const headH = 204;

    ctx.save();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(x + pad, y + pad, largura - pad * 2, headH);

    // Faixa superior
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(x + pad + 1.5, y + pad + 1.5, largura - pad * 2 - 3, 84);
    ctx.beginPath();
    ctx.moveTo(x + pad, y + pad + 86);
    ctx.lineTo(x + largura - pad, y + pad + 86);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '800 16px system-ui, Arial, sans-serif';
    desenharTextoTruncado(ctx, dados.escola.toUpperCase(), x + pad + 10, y + pad + 20, largura - pad * 2 - 102);

    ctx.fillStyle = '#1e293b';
    ctx.font = '700 14px system-ui, Arial, sans-serif';
    desenharTextoTruncado(
      ctx,
      `${dados.avaliacao} • ${dados.disciplina}`,
      x + pad + 10,
      y + pad + 44,
      largura - pad * 2 - 102
    );

    ctx.fillStyle = '#475569';
    ctx.font = '600 13px system-ui, Arial, sans-serif';
    const linhaProfTurma = dados.professor
      ? `Turma: ${dados.turma} • Prof.: ${dados.professor}`
      : `Turma: ${dados.turma}`;
    desenharTextoTruncado(ctx, linhaProfTurma, x + pad + 10, y + pad + 68, largura - pad * 2 - 102);

    // Quadro NOTA
    const notaX = x + largura - pad - 88;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(notaX, y + pad + 10, 78, 66);
    ctx.fillStyle = '#475569';
    ctx.font = '700 11px system-ui, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('NOTA', notaX + 39, y + pad + 24);

    // Nome do aluno + Data
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'left';
    ctx.font = '700 14px system-ui, Arial, sans-serif';
    ctx.fillText('Aluno(a):', x + pad + 10, y + pad + 112);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(x + pad + 82, y + pad + 118);
    ctx.lineTo(x + largura - pad - 10, y + pad + 118);
    ctx.stroke();

    ctx.fillText('Data:', x + pad + 10, y + pad + 148);
    ctx.beginPath();
    ctx.moveTo(x + pad + 52, y + pad + 154);
    ctx.lineTo(x + pad + 190, y + pad + 154);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = '600 12px system-ui, Arial, sans-serif';
    ctx.fillText(
      `Qtd.: ${layout.numQuestoes} (A–${layout.letras[layout.letras.length - 1]})`,
      x + pad + 210,
      y + pad + 148
    );

    // Instrução compacta
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(x + pad + 8, y + pad + 168, largura - pad * 2 - 16, 28);
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 12px system-ui, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      'Pinte toda a bolinha com caneta preta ou azul escura.',
      x + largura / 2,
      y + pad + 182
    );
    ctx.restore();

    // Área OMR com folga branca ao redor dos 4 quadrados pretos
    const omrY = y + pad + headH + 14;
    const omrH = altura - pad * 2 - headH - 18;
    desenharAreaOMR(ctx, x + pad, omrY, largura - pad * 2, omrH, layout);
  }

  // ============================================================================
  // 2. PRÉ-PROCESSAMENTO E DETECÇÃO AUTOMÁTICA DOS 4 QUADRADOS PRETOS
  // ============================================================================

  /**
   * Converte pixels RGBA de um canvas para escala de cinza (Uint8Array).
   */
  function paraEscalaDeCinza(rgba, largura, altura) {
    const total = largura * altura;
    const cinza = new Uint8Array(total);
    for (let i = 0, p = 0; i < total; i++, p += 4) {
      // Luminância perceptiva padrão ITU-R BT.601
      cinza[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
    }
    return cinza;
  }

  /**
   * Constrói a imagem integral (Summed-Area Table) para calcular médias locais
   * em tempo constante O(1) — essencial para limiarização adaptativa rápida.
   */
  function construirImagemIntegral(cinza, w, h) {
    const stride = w + 1;
    const integral = new Uint32Array(stride * (h + 1));
    for (let y = 0; y < h; y++) {
      let somaLinha = 0;
      const offsetCinza = y * w;
      const offsetAtual = (y + 1) * stride;
      const offsetAnt = y * stride;
      for (let x = 0; x < w; x++) {
        somaLinha += cinza[offsetCinza + x];
        integral[offsetAtual + x + 1] = integral[offsetAnt + x + 1] + somaLinha;
      }
    }
    return integral;
  }

  /**
   * Aplica limiarização adaptativa local (estilo Bradley) para lidar com
   * sombras, flash e iluminação irregular.
   * Retorna Uint8Array onde 1 = pixel escuro e 0 = pixel claro.
   */
  function limiarizarAdaptativo(cinza, integral, w, h, raioJanela, fatorEscuro, tetoAbsoluto) {
    const binaria = new Uint8Array(w * h);
    const stride = w + 1;
    for (let y = 0; y < h; y++) {
      const y1 = Math.max(0, y - raioJanela);
      const y2 = Math.min(h - 1, y + raioJanela);
      const rowOff1 = y1 * stride;
      const rowOff2 = (y2 + 1) * stride;
      const rowOut = y * w;

      for (let x = 0; x < w; x++) {
        const x1 = Math.max(0, x - raioJanela);
        const x2 = Math.min(w - 1, x + raioJanela);
        const area = (x2 - x1 + 1) * (y2 - y1 + 1);
        const soma =
          integral[rowOff2 + (x2 + 1)] -
          integral[rowOff1 + (x2 + 1)] -
          integral[rowOff2 + x1] +
          integral[rowOff1 + x1];
        const mediaLocal = soma / area;
        const val = cinza[rowOut + x];
        if (val < mediaLocal * fatorEscuro && val < tetoAbsoluto) {
          binaria[rowOut + x] = 1;
        }
      }
    }
    return binaria;
  }

  /**
   * Calcula a média de cinza em uma região retangular usando a imagem integral.
   */
  function mediaRetanguloIntegral(integral, w, h, x1, y1, x2, y2) {
    const cx1 = Math.max(0, Math.min(w - 1, Math.floor(x1)));
    const cy1 = Math.max(0, Math.min(h - 1, Math.floor(y1)));
    const cx2 = Math.max(cx1, Math.min(w - 1, Math.floor(x2)));
    const cy2 = Math.max(cy1, Math.min(h - 1, Math.floor(y2)));
    const area = (cx2 - cx1 + 1) * (cy2 - cy1 + 1);
    if (area <= 0) return 255;
    const stride = w + 1;
    const soma =
      integral[(cy2 + 1) * stride + (cx2 + 1)] -
      integral[cy1 * stride + (cx2 + 1)] -
      integral[(cy2 + 1) * stride + cx1] +
      integral[cy1 * stride + cx1];
    return soma / area;
  }

  /**
   * Extrai componentes conectados escuros e filtra os candidatos que se parecem
   * com os quadrados pretos sólidos cercados por margem branca.
   */
  function encontrarCandidatosMarcadores(binaria, cinza, integral, w, h) {
    const visitado = new Uint8Array(w * h);
    const minDim = Math.min(w, h);
    const minLado = Math.max(6, Math.round(minDim * 0.012));
    const maxLado = Math.round(minDim * 0.13);
    const maxArea = maxLado * maxLado * 1.25;

    const candidatos = [];
    const pilha = new Int32Array(w * h);

    for (let y = 1; y < h - 1; y++) {
      const linha = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = linha + x;
        if (binaria[idx] !== 1 || visitado[idx] === 1) continue;

        let topo = 0;
        pilha[topo++] = idx;
        visitado[idx] = 1;

        let area = 0;
        let somaX = 0;
        let somaY = 0;
        let somaCinza = 0;
        let minX = x;
        let maxX = x;
        let minY = y;
        let maxY = y;
        let estourou = false;

        while (topo > 0) {
          const cur = pilha[--topo];
          const cy = (cur / w) | 0;
          const cx = cur - cy * w;

          area++;
          somaX += cx;
          somaY += cy;
          somaCinza += cinza[cur];
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;

          if (area > maxArea) {
            estourou = true;
          }

          // 4-conectividade (rápida e evita unir ruídos diagonais)
          if (cx > 0) {
            const n = cur - 1;
            if (binaria[n] === 1 && visitado[n] === 0) {
              visitado[n] = 1;
              if (topo < pilha.length) pilha[topo++] = n;
            }
          }
          if (cx + 1 < w) {
            const n = cur + 1;
            if (binaria[n] === 1 && visitado[n] === 0) {
              visitado[n] = 1;
              if (topo < pilha.length) pilha[topo++] = n;
            }
          }
          if (cy > 0) {
            const n = cur - w;
            if (binaria[n] === 1 && visitado[n] === 0) {
              visitado[n] = 1;
              if (topo < pilha.length) pilha[topo++] = n;
            }
          }
          if (cy + 1 < h) {
            const n = cur + w;
            if (binaria[n] === 1 && visitado[n] === 0) {
              visitado[n] = 1;
              if (topo < pilha.length) pilha[topo++] = n;
            }
          }
        }

        if (estourou) continue;

        const bw = maxX - minX + 1;
        const bh = maxY - minY + 1;
        if (bw < minLado || bh < minLado || bw > maxLado || bh > maxLado) continue;

        // Proporção próxima de 1:1 (tolerando inclinação/perspectiva)
        const razaoLados = Math.min(bw, bh) / Math.max(bw, bh);
        if (razaoLados < 0.60) continue;

        // Densidade de preenchimento (quadrado sólido tem alta densidade; letras/bolinhas vazias não)
        const preenchimento = area / (bw * bh);
        if (preenchimento < 0.56) continue;

        const cx = somaX / area;
        const cy = somaY / area;
        const mediaInterna = somaCinza / area;

        // Verifica margem branca (zona de silêncio) nos 4 lados ao redor do quadrado
        const margem = Math.max(3, Math.round(Math.max(bw, bh) * 0.45));
        const mediaCima = mediaRetanguloIntegral(integral, w, h, minX, minY - margem, maxX, minY - 2);
        const mediaBaixo = mediaRetanguloIntegral(integral, w, h, minX, maxY + 2, maxX, maxY + margem);
        const mediaEsq = mediaRetanguloIntegral(integral, w, h, minX - margem, minY, minX - 2, maxY);
        const mediaDir = mediaRetanguloIntegral(integral, w, h, maxX + 2, minY, maxX + margem, maxY);
        const mediaAnel = (mediaCima + mediaBaixo + mediaEsq + mediaDir) / 4;
        const minLadoAnel = Math.min(mediaCima, mediaBaixo, mediaEsq, mediaDir);
        const contraste = mediaAnel - mediaInterna;

        if (contraste < 32 || minLadoAnel - mediaInterna < 18) continue;

        // Pontuação de qualidade individual do marcador
        const qualidade =
          razaoLados * 0.30 +
          Math.min(1, preenchimento / 0.88) * 0.35 +
          Math.min(1, contraste / 120) * 0.35;

        candidatos.push({
          x: cx,
          y: cy,
          bw,
          bh,
          area,
          preenchimento,
          razaoLados,
          contraste,
          qualidade
        });
      }
    }

    candidatos.sort((a, b) => b.qualidade - a.qualidade);
    return candidatos;
  }

  /**
   * Verifica se os 4 pontos [tl, tr, br, bl] formam um quadrilátero convexo no sentido horário.
   */
  function ehConvexoHorario(tl, tr, br, bl) {
    const pts = [tl, tr, br, bl];
    for (let i = 0; i < 4; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % 4];
      const c = pts[(i + 2) % 4];
      const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      if (cross <= 0) return false;
    }
    return true;
  }

  function distancia(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  /**
   * Detecta automaticamente os 4 quadrados pretos sólidos nos 4 quadrantes da imagem.
   * Sempre retorna 4 pontos (mesmo em fallback) prontos para o ajuste manual.
   *
   * @param {HTMLCanvasElement|HTMLImageElement} imagemOrigem
   */
  function detectarCantos(imagemOrigem) {
    const origW = imagemOrigem.naturalWidth || imagemOrigem.width;
    const origH = imagemOrigem.naturalHeight || imagemOrigem.height;

    // Redimensiona para no máximo 800px para processamento ultra-rápido no celular
    const maxDim = 800;
    const escala = Math.min(1, maxDim / Math.max(origW, origH));
    const w = Math.max(120, Math.round(origW * escala));
    const h = Math.max(120, Math.round(origH * escala));

    const tmpCanvas = document.createElement('canvas');
    tmpCanvas.width = w;
    tmpCanvas.height = h;
    const ctx = tmpCanvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(imagemOrigem, 0, 0, w, h);

    const imgData = ctx.getImageData(0, 0, w, h);
    const cinza = paraEscalaDeCinza(imgData.data, w, h);
    const integral = construirImagemIntegral(cinza, w, h);

    const raioJanela = Math.max(22, Math.round(Math.min(w, h) * 0.065));
    const binaria = limiarizarAdaptativo(cinza, integral, w, h, raioJanela, 0.84, 175);
    const candidatos = encontrarCandidatosMarcadores(binaria, cinza, integral, w, h);

    // Ordena priorizando quadrados sólidos bem definidos e maiores (evita confundir com bolinhas pintadas)
    const ordenarCandidatos = (lista) =>
      lista
        .slice()
        .sort((a, b) => b.qualidade * Math.sqrt(b.area) - a.qualidade * Math.sqrt(a.area))
        .slice(0, 12);

    // Divide candidatos por quadrante (com leve margem de sobreposição para fotos levemente descentralizadas)
    const qTL = ordenarCandidatos(candidatos.filter((c) => c.x < w * 0.56 && c.y < h * 0.56));
    const qTR = ordenarCandidatos(candidatos.filter((c) => c.x > w * 0.44 && c.y < h * 0.56));
    const qBR = ordenarCandidatos(candidatos.filter((c) => c.x > w * 0.44 && c.y > h * 0.44));
    const qBL = ordenarCandidatos(candidatos.filter((c) => c.x < w * 0.56 && c.y > h * 0.44));

    let melhorQuad = null;
    let melhorScore = -1;

    const minLadoQuad = Math.min(w, h) * 0.22;
    const ratioAlvo = (RECT_LARGURA - 2 * MARCADOR_MARGEM) / (RECT_ALTURA - 2 * MARCADOR_MARGEM); // ~0.943

    for (let i = 0; i < qTL.length; i++) {
      for (let j = 0; j < qTR.length; j++) {
        if (qTR[j] === qTL[i] || qTR[j].x <= qTL[i].x + minLadoQuad * 0.6) continue;
        for (let k = 0; k < qBR.length; k++) {
          if (qBR[k] === qTL[i] || qBR[k] === qTR[j]) continue;
          for (let m = 0; m < qBL.length; m++) {
            const tl = qTL[i];
            const tr = qTR[j];
            const br = qBR[k];
            const bl = qBL[m];
            if (bl === tl || bl === tr || bl === br) continue;

            if (!ehConvexoHorario(tl, tr, br, bl)) continue;

            const top = distancia(tl, tr);
            const bottom = distancia(bl, br);
            const left = distancia(tl, bl);
            const right = distancia(tr, br);

            if (Math.min(top, bottom, left, right) < minLadoQuad) continue;

            // Consistência geométrica dos lados opostos
            const simHoriz = Math.min(top, bottom) / Math.max(top, bottom);
            const simVert = Math.min(left, right) / Math.max(left, right);
            if (simHoriz < 0.62 || simVert < 0.62) continue;

            // Proporção largura/altura compatível com o gabarito (tolerando perspectiva)
            const avgW = (top + bottom) / 2;
            const avgH = (left + right) / 2;
            const ratio = avgW / avgH;
            if (ratio < 0.55 || ratio > 1.48) continue;

            // Semelhança de tamanho entre os 4 quadrados marcadores
            const areas = [tl.area, tr.area, br.area, bl.area];
            const minA = Math.min(...areas);
            const maxA = Math.max(...areas);
            const simArea = minA / maxA;
            if (simArea < 0.42) continue;

            const mediaQualidade = (tl.qualidade + tr.qualidade + br.qualidade + bl.qualidade) / 4;
            const mediaPreench = (tl.preenchimento + tr.preenchimento + br.preenchimento + bl.preenchimento) / 4;
            const proximidadeRatio = 1 - Math.min(1, Math.abs(ratio - ratioAlvo) / 0.65);
            // Os 4 quadrados dos cantos sempre abrangem uma área maior que qualquer conjunto interno de bolinhas
            const tamanhoRelativo = Math.min(1, (avgW * avgH) / (w * h * 0.62));

            const score =
              mediaQualidade * 0.28 +
              Math.min(1, mediaPreench / 0.9) * 0.14 +
              simHoriz * 0.11 +
              simVert * 0.11 +
              simArea * 0.12 +
              proximidadeRatio * 0.08 +
              tamanhoRelativo * 0.16;

            if (score > melhorScore) {
              melhorScore = score;
              melhorQuad = [tl, tr, br, bl];
            }
          }
        }
      }
    }

    const invEscala = 1 / escala;

    if (melhorQuad) {
      return {
        detectado: true,
        confianca: 'alta',
        quantidadeEncontrados: 4,
        pontos: melhorQuad.map((p) => ({
          x: Math.round(p.x * invEscala),
          y: Math.round(p.y * invEscala)
        })),
        larguraImagem: origW,
        alturaImagem: origH,
        mensagem: 'Os 4 quadrados pretos foram detectados automaticamente. Confira os pontos e toque em "Ler Gabarito".'
      };
    }

    // Tentativa de recuperação com 3 marcadores (paralelogramo) caso 1 canto esteja parcialmente coberto
    const topQuadrantes = [qTL[0] || null, qTR[0] || null, qBR[0] || null, qBL[0] || null];
    const encontrados = topQuadrantes.filter(Boolean).length;
    if (encontrados === 3) {
      const pts = topQuadrantes.slice();
      if (!pts[0]) pts[0] = { x: pts[1].x + pts[3].x - pts[2].x, y: pts[1].y + pts[3].y - pts[2].y };
      if (!pts[1]) pts[1] = { x: pts[0].x + pts[2].x - pts[3].x, y: pts[0].y + pts[2].y - pts[3].y };
      if (!pts[2]) pts[2] = { x: pts[1].x + pts[3].x - pts[0].x, y: pts[1].y + pts[3].y - pts[0].y };
      if (!pts[3]) pts[3] = { x: pts[0].x + pts[2].x - pts[1].x, y: pts[0].y + pts[2].y - pts[1].y };

      if (ehConvexoHorario(pts[0], pts[1], pts[2], pts[3])) {
        return {
          detectado: true,
          confianca: 'parcial',
          quantidadeEncontrados: 3,
          pontos: pts.map((p) => ({
            x: Math.max(0, Math.min(origW, Math.round(p.x * invEscala))),
            y: Math.max(0, Math.min(origH, Math.round(p.y * invEscala)))
          })),
          larguraImagem: origW,
          alturaImagem: origH,
          mensagem: '3 quadrados foram detectados e o 4º foi estimado. Ajuste a alça correspondente antes de ler.'
        };
      }
    }

    // Fallback limpo: posiciona as 4 alças em um retângulo proporcional centralizado
    const padX = Math.round(origW * 0.12);
    const padY = Math.round(origH * 0.12);
    return {
      detectado: false,
      confianca: 'baixa',
      quantidadeEncontrados: encontrados,
      pontos: [
        { x: padX, y: padY },
        { x: origW - padX, y: padY },
        { x: origW - padX, y: origH - padY },
        { x: padX, y: origH - padY }
      ],
      larguraImagem: origW,
      alturaImagem: origH,
      mensagem: 'Não foi possível localizar automaticamente os 4 cantos. Arraste cada alça até o centro dos 4 quadrados pretos.'
    };
  }

  // ============================================================================
  // 3. HOMOGRAFIA PROJETIVA 2D E RETIFICAÇÃO DE PERSPECTIVA
  // ============================================================================

  /**
   * Resolve um sistema linear Ax = b (8x8) por eliminação de Gauss com pivoteamento parcial.
   */
  function resolverSistemaLinear(A, b) {
    const n = b.length;
    const M = A.map((linha, i) => linha.concat([b[i]]));

    for (let col = 0; col < n; col++) {
      // Pivoteamento parcial para estabilidade numérica
      let maxLinha = col;
      let maxVal = Math.abs(M[col][col]);
      for (let r = col + 1; r < n; r++) {
        const val = Math.abs(M[r][col]);
        if (val > maxVal) {
          maxVal = val;
          maxLinha = r;
        }
      }
      if (maxVal < 1e-12) return null;

      if (maxLinha !== col) {
        const tmp = M[col];
        M[col] = M[maxLinha];
        M[maxLinha] = tmp;
      }

      const pivo = M[col][col];
      for (let c = col; c <= n; c++) {
        M[col][c] /= pivo;
      }

      for (let r = 0; r < n; r++) {
        if (r === col) continue;
        const fator = M[r][col];
        if (fator === 0) continue;
        for (let c = col; c <= n; c++) {
          M[r][c] -= fator * M[col][c];
        }
      }
    }

    return M.map((linha) => linha[n]);
  }

  /**
   * Calcula a matriz de homografia 3x3 (h0..h8, com h8 = 1) que mapeia
   * os 4 pontos de origem `src` para os 4 pontos de destino `dst`.
   */
  function calcularHomografia(src, dst) {
    const A = [];
    const b = [];
    for (let i = 0; i < 4; i++) {
      const xs = src[i].x;
      const ys = src[i].y;
      const xd = dst[i].x;
      const yd = dst[i].y;

      A.push([xs, ys, 1, 0, 0, 0, -xd * xs, -xd * ys]);
      b.push(xd);

      A.push([0, 0, 0, xs, ys, 1, -yd * xs, -yd * ys]);
      b.push(yd);
    }

    const h = resolverSistemaLinear(A, b);
    if (!h) return null;
    return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
  }

  /**
   * Transforma a região delimitada pelos 4 pontos [tl, tr, br, bl] em um canvas
   * retangular padronizado (880x928) com interpolação bilinear.
   *
   * @param {HTMLCanvasElement|HTMLImageElement} imagemOrigem
   * @param {Array<{x:number,y:number}>} pontosOrigem [tl, tr, br, bl]
   * @param {Object} layout Retorno de obterLayoutOMR
   * @returns {HTMLCanvasElement}
   */
  function retificarImagem(imagemOrigem, pontosOrigem, layout) {
    const origW = imagemOrigem.naturalWidth || imagemOrigem.width;
    const origH = imagemOrigem.naturalHeight || imagemOrigem.height;

    // Limita a imagem fonte a no máximo 1800px para evitar consumo excessivo de RAM em celulares antigos
    const maxFonte = 1800;
    const escalaFonte = Math.min(1, maxFonte / Math.max(origW, origH));
    const srcW = Math.round(origW * escalaFonte);
    const srcH = Math.round(origH * escalaFonte);

    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = srcW;
    srcCanvas.height = srcH;
    const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
    srcCtx.drawImage(imagemOrigem, 0, 0, srcW, srcH);
    const srcData = srcCtx.getImageData(0, 0, srcW, srcH).data;

    const ptsEscalados = pontosOrigem.map((p) => ({
      x: p.x * escalaFonte,
      y: p.y * escalaFonte
    }));

    // Homografia inversa: de cada pixel do canvas retificado (dst) para a foto original (src)
    const H = calcularHomografia(layout.marcadores, ptsEscalados);

    const dstW = layout.largura;
    const dstH = layout.altura;
    const dstCanvas = document.createElement('canvas');
    dstCanvas.width = dstW;
    dstCanvas.height = dstH;
    const dstCtx = dstCanvas.getContext('2d', { willReadFrequently: true });
    const dstImageData = dstCtx.createImageData(dstW, dstH);
    const dstData = dstImageData.data;

    if (!H) {
      dstCtx.fillStyle = '#ffffff';
      dstCtx.fillRect(0, 0, dstW, dstH);
      return dstCanvas;
    }

    const h0 = H[0], h1 = H[1], h2 = H[2];
    const h3 = H[3], h4 = H[4], h5 = H[5];
    const h6 = H[6], h7 = H[7], h8 = H[8];

    const maxSrcX = srcW - 2;
    const maxSrcY = srcH - 2;

    for (let y = 0; y < dstH; y++) {
      const hy0 = h1 * y + h2;
      const hy1 = h4 * y + h5;
      const hy2 = h7 * y + h8;
      let dstIdx = y * dstW * 4;

      for (let x = 0; x < dstW; x++, dstIdx += 4) {
        const denom = h6 * x + hy2;
        if (Math.abs(denom) < 1e-8) continue;

        const sx = (h0 * x + hy0) / denom;
        const sy = (h3 * x + hy1) / denom;

        if (sx < 0 || sy < 0 || sx > maxSrcX || sy > maxSrcY) {
          dstData[dstIdx] = 255;
          dstData[dstIdx + 1] = 255;
          dstData[dstIdx + 2] = 255;
          dstData[dstIdx + 3] = 255;
          continue;
        }

        const ix = sx | 0;
        const iy = sy | 0;
        const fx = sx - ix;
        const fy = sy - iy;
        const invFx = 1 - fx;
        const invFy = 1 - fy;

        const w00 = invFx * invFy;
        const w10 = fx * invFy;
        const w01 = invFx * fy;
        const w11 = fx * fy;

        const p00 = (iy * srcW + ix) * 4;
        const p10 = p00 + 4;
        const p01 = p00 + srcW * 4;
        const p11 = p01 + 4;

        dstData[dstIdx] = (srcData[p00] * w00 + srcData[p10] * w10 + srcData[p01] * w01 + srcData[p11] * w11) | 0;
        dstData[dstIdx + 1] = (srcData[p00 + 1] * w00 + srcData[p10 + 1] * w10 + srcData[p01 + 1] * w01 + srcData[p11 + 1] * w11) | 0;
        dstData[dstIdx + 2] = (srcData[p00 + 2] * w00 + srcData[p10 + 2] * w10 + srcData[p01 + 2] * w01 + srcData[p11 + 2] * w11) | 0;
        dstData[dstIdx + 3] = 255;
      }
    }

    dstCtx.putImageData(dstImageData, 0, 0);
    return dstCanvas;
  }

  // ============================================================================
  // 4. LEITURA DAS BOLINHAS COM LIMIAR ADAPTATIVO E COMPARAÇÃO RELATIVA
  // ============================================================================

  /**
   * Calcula o brilho local do papel (percentil 78) em um anel ao redor da bolinha,
   * eliminando efeitos de sombra e variação de iluminação.
   */
  function estimarPapelLocal(cinza, w, h, cx, cy, raio) {
    const rMin = raio * 1.26;
    const rMax = raio * 1.66;
    const rMin2 = rMin * rMin;
    const rMax2 = rMax * rMax;

    const x1 = Math.max(0, Math.floor(cx - rMax));
    const x2 = Math.min(w - 1, Math.ceil(cx + rMax));
    const y1 = Math.max(0, Math.floor(cy - rMax));
    const y2 = Math.min(h - 1, Math.ceil(cy + rMax));

    const amostras = [];
    for (let y = y1; y <= y2; y += 2) {
      const dy = y - cy;
      const dy2 = dy * dy;
      const off = y * w;
      for (let x = x1; x <= x2; x += 2) {
        const dx = x - cx;
        const d2 = dx * dx + dy2;
        if (d2 >= rMin2 && d2 <= rMax2) {
          amostras.push(cinza[off + x]);
        }
      }
    }

    if (amostras.length === 0) return 225;
    amostras.sort((a, b) => a - b);
    const idx = Math.min(amostras.length - 1, Math.floor(amostras.length * 0.78));
    return Math.max(70, amostras[idx]);
  }

  /**
   * Mede o grau de preenchimento (0.0 a 1.0) do interior de uma bolinha,
   * amostrando apenas dentro de 68% do raio para ignorar a borda impressa.
   */
  function medirPreenchimentoBolinha(cinza, w, h, bolinha) {
    const papelLocal = estimarPapelLocal(cinza, w, h, bolinha.x, bolinha.y, bolinha.raio);
    const rAmostra = bolinha.raio * 0.68;
    const r2 = rAmostra * rAmostra;

    const x1 = Math.max(0, Math.floor(bolinha.x - rAmostra));
    const x2 = Math.min(w - 1, Math.ceil(bolinha.x + rAmostra));
    const y1 = Math.max(0, Math.floor(bolinha.y - rAmostra));
    const y2 = Math.min(h - 1, Math.ceil(bolinha.y + rAmostra));

    // Limiar local adaptativo calibrado para ignorar linhas alternadas (#F1F5F9/#EEEEEE) e sombras leves
    const limiarEscuro = Math.min(papelLocal * 0.72, papelLocal - 28);

    let totalPixels = 0;
    let pixelsEscuros = 0;
    let somaProfundidade = 0;

    for (let y = y1; y <= y2; y++) {
      const dy = y - bolinha.y;
      const dy2 = dy * dy;
      const off = y * w;
      for (let x = x1; x <= x2; x++) {
        const dx = x - bolinha.x;
        if (dx * dx + dy2 > r2) continue;

        const val = cinza[off + x];
        totalPixels++;

        if (val < limiarEscuro) {
          pixelsEscuros++;
        }

        const diff = papelLocal - val;
        if (diff > 22) {
          somaProfundidade += diff / papelLocal;
        }
      }
    }

    if (totalPixels === 0) return 0;

    const taxaEscuros = pixelsEscuros / totalPixels;
    const profundidadeMedia = somaProfundidade / totalPixels;
    const score = Math.min(1, taxaEscuros * 0.68 + Math.min(1, profundidadeMedia * 1.5) * 0.32);

    return Number(score.toFixed(4));
  }

  /**
   * Lê todas as questões da imagem retificada comparando as alternativas de cada
   * questão com limiar relativo (diferenciando marcada, em branco e dupla marcação).
   *
   * @param {HTMLCanvasElement} canvasRetificado
   * @param {Object} layout
   */
  function lerBolhas(canvasRetificado, layout) {
    const w = canvasRetificado.width;
    const h = canvasRetificado.height;
    const ctx = canvasRetificado.getContext('2d', { willReadFrequently: true });
    const rgba = ctx.getImageData(0, 0, w, h).data;
    const cinza = paraEscalaDeCinza(rgba, w, h);

    // Passo 1: mede o score de preenchimento de cada bolinha
    const matrizScores = layout.questoes.map((q) => ({
      numero: q.numero,
      itens: q.bolinhas.map((b) => ({
        letra: b.letra,
        score: medirPreenchimentoBolinha(cinza, w, h, b)
      }))
    }));

    // Passo 2: estima a linha de base global de bolinhas vazias (mediana dos mínimos por questão)
    const minimosPorLinha = matrizScores
      .map((row) => Math.min(...row.itens.map((i) => i.score)))
      .sort((a, b) => a - b);
    const globalBg =
      minimosPorLinha.length > 0
        ? minimosPorLinha[Math.floor(minimosPorLinha.length / 2)]
        : 0.08;

    // Passo 3: classifica cada questão usando comparação relativa + linha de base
    const questoesLidas = matrizScores.map((row) => {
      const scores = row.itens.map((i) => i.score);
      const minLinha = Math.min(...scores);
      const maxLinha = Math.max(...scores);

      // Protege contra o caso extremo de todas as bolinhas da linha estarem pintadas
      const baseline = Math.min(minLinha, globalBg + 0.06);

      // Piso mínimo acima da bolinha vazia + limiar relativo ao pico da própria questão
      const pisoAbsoluto = Math.max(0.24, baseline + 0.14);
      const pisoRelativo = baseline + (maxLinha - baseline) * 0.52;

      const marcadas = row.itens.filter(
        (item) => item.score >= pisoAbsoluto && item.score >= pisoRelativo
      );

      let status = 'branco';
      let resposta = '';

      if (marcadas.length === 1) {
        status = 'marcada';
        resposta = marcadas[0].letra;
      } else if (marcadas.length > 1) {
        status = 'dupla';
        resposta = 'DUPLA';
      }

      const mapaScores = {};
      row.itens.forEach((it) => {
        mapaScores[it.letra] = it.score;
      });

      return {
        numero: row.numero,
        resposta,
        status,
        bolinhasMarcadas: marcadas.map((m) => m.letra),
        scores: mapaScores
      };
    });

    return {
      questoes: questoesLidas,
      globalBg: Number(globalBg.toFixed(4))
    };
  }

  // ============================================================================
  // 5. DESENHO VISUAL DA CONFERÊNCIA (VERDE, VERMELHO E AMARELO)
  // ============================================================================

  /**
   * Desenha a imagem retificada no canvas de conferência e sobrepõe círculos
   * coloridos em cada questão:
   * - Verde: acerto
   * - Vermelho: erro (com indicação tracejada verde na alternativa correta)
   * - Amarelo: em branco ou dupla marcação
   */
  function desenharConferencia(canvasDestino, canvasRetificado, layout, respostasAtuais, gabaritoOficial, detalhesLeitura) {
    canvasDestino.width = layout.largura;
    canvasDestino.height = layout.altura;
    const ctx = canvasDestino.getContext('2d');

    ctx.drawImage(canvasRetificado, 0, 0, layout.largura, layout.altura);

    const mapaDetalhes = {};
    if (Array.isArray(detalhesLeitura)) {
      detalhesLeitura.forEach((d) => {
        mapaDetalhes[d.numero] = d;
      });
    }

    for (let i = 0; i < layout.questoes.length; i++) {
      const q = layout.questoes[i];
      const numStr = String(q.numero);
      const respAluno = respostasAtuais[numStr] || '';
      const respCorreta = (gabaritoOficial && gabaritoOficial[numStr]) || '';
      const detalhe = mapaDetalhes[q.numero];

      const encontrarBolinha = (letra) => q.bolinhas.find((b) => b.letra === letra);

      if (!respAluno || respAluno === 'DUPLA') {
        // AMARELO: em branco ou dupla marcação
        if (respAluno === 'DUPLA' && detalhe && detalhe.bolinhasMarcadas && detalhe.bolinhasMarcadas.length > 1) {
          detalhe.bolinhasMarcadas.forEach((letra) => {
            const b = encontrarBolinha(letra);
            if (b) desenharAnel(ctx, b.x, b.y, b.raio + 4, '#d97706', 'rgba(245, 158, 11, 0.28)', false);
          });
        } else {
          // Destaca suavemente a linha inteira como "em branco"
          const primeira = q.bolinhas[0];
          const ultima = q.bolinhas[q.bolinhas.length - 1];
          ctx.save();
          ctx.strokeStyle = '#d97706';
          ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
          ctx.lineWidth = 3;
          ctx.setLineDash([7, 5]);
          const rx = primeira.x - primeira.raio - 6;
          const ry = q.y - primeira.raio - 4;
          const rw = ultima.x - primeira.x + primeira.raio * 2 + 12;
          const rh = primeira.raio * 2 + 8;
          ctx.fillRect(rx, ry, rw, rh);
          ctx.strokeRect(rx, ry, rw, rh);
          ctx.restore();
        }

        // Indica de forma discreta qual seria o gabarito oficial
        if (respCorreta) {
          const bCorreta = encontrarBolinha(respCorreta);
          if (bCorreta) {
            desenharAnel(ctx, bCorreta.x, bCorreta.y, bCorreta.raio + 2, '#16a34a', null, true);
          }
        }
      } else if (respCorreta && respAluno === respCorreta) {
        // VERDE: acerto
        const b = encontrarBolinha(respAluno);
        if (b) {
          desenharAnel(ctx, b.x, b.y, b.raio + 4, '#16a34a', 'rgba(22, 163, 74, 0.28)', false);
        }
      } else if (respCorreta && respAluno !== respCorreta) {
        // VERMELHO: erro + anel tracejado verde na correta
        const bErrada = encontrarBolinha(respAluno);
        if (bErrada) {
          desenharAnel(ctx, bErrada.x, bErrada.y, bErrada.raio + 4, '#dc2626', 'rgba(220, 38, 38, 0.28)', false);
        }
        const bCorreta = encontrarBolinha(respCorreta);
        if (bCorreta) {
          desenharAnel(ctx, bCorreta.x, bCorreta.y, bCorreta.raio + 3, '#16a34a', null, true);
        }
      } else {
        // Sem gabarito oficial definido para esta questão: marca em azul
        const b = encontrarBolinha(respAluno);
        if (b) {
          desenharAnel(ctx, b.x, b.y, b.raio + 4, '#2563eb', 'rgba(37, 99, 235, 0.22)', false);
        }
      }
    }
  }

  function desenharAnel(ctx, x, y, raio, corBorda, corFundo, tracejado) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, raio, 0, Math.PI * 2);
    if (corFundo) {
      ctx.fillStyle = corFundo;
      ctx.fill();
    }
    ctx.strokeStyle = corBorda;
    ctx.lineWidth = tracejado ? 3.5 : 4.5;
    if (tracejado) ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.restore();
  }

  // Exporta API pública do módulo OMR
  global.OMR = {
    LETRAS,
    obterLayoutOMR,
    desenharFolhaA4,
    detectarCantos,
    retificarImagem,
    lerBolhas,
    desenharConferencia
  };
})(window);
