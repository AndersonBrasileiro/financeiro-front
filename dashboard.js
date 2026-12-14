let contasDashCache = [];
let lancamentosDashCache = [];
let totalReceberDash = 0;
let totalPagarDash = 0;

function normalizarTextoDash(texto) {
    return (texto || '')
        .toString()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .replace(/_/g, ' ')
        .trim();
}

function extrairDataVencimentoISO(l) {
    const dt = l.dataVencimento;
    if (!dt) return '';
    if (Array.isArray(dt)) {
        const [ano, mes, dia] = dt;
        return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    }
    return dt.toString().split('T')[0];
}

function atualizarValoresCardsSuperior() {
    const switchLiquidez = document.getElementById('switchLiquidezDash');
    const apenasLiquidez = switchLiquidez ? switchLiquidez.checked : false;
    const tiposLiquidez = ['CORRENTE', 'CONTA CORRENTE', 'POUPANCA', 'INVESTIMENTO', 'INVESTIMENTOS', 'DINHEIRO'];

    let saldoCalculado = 0;
    contasDashCache.forEach(conta => {
        const valor = Number(conta.saldoAtual || 0);
        if (!apenasLiquidez || tiposLiquidez.includes(normalizarTextoDash(conta.tipoConta))) {
            saldoCalculado += valor;
        }
    });

    const apenasHoje = localStorage.getItem('dash_filtro_hoje') === 'true';
    const agora = new Date();
    const hojeISO = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
    const mesAtualISO = hojeISO.substring(0, 7);

    let somaReceber = 0;
    let somaPagar = 0;

    lancamentosDashCache.forEach(l => {
        if (l.pago) return;
        const dtVenc = extrairDataVencimentoISO(l);
        if (!dtVenc) return;

        const dentroDoFiltro = apenasHoje
            ? dtVenc === hojeISO
            : dtVenc.startsWith(mesAtualISO);

        if (!dentroDoFiltro) return;

        if (l.tipoLancamento === 'RECEITA') {
            somaReceber += Number(l.valor || 0);
        } else if (l.tipoLancamento === 'DESPESA') {
            somaPagar += Number(l.valor || 0);
        }
    });

    totalReceberDash = somaReceber;
    totalPagarDash = somaPagar;
    const projetado = saldoCalculado + totalReceberDash - totalPagarDash;

    const tituloSaldo = document.getElementById('tituloCardSaldo');
    const subtituloSaldo = document.getElementById('subtituloCardSaldo');
    if (tituloSaldo) tituloSaldo.textContent = apenasLiquidez ? 'Saldo Liquidez' : 'Saldo Disponível';
    if (subtituloSaldo) subtituloSaldo.textContent = apenasLiquidez ? 'Corrente, poupança, invest. e dinheiro' : 'Total disponível em contas';
    if (document.getElementById('txtSaldoAtual')) document.getElementById('txtSaldoAtual').textContent = formatarMoeda(saldoCalculado);

    const tituloRec = document.getElementById('tituloCardReceber');
    const subtituloRec = document.getElementById('subtituloCardReceber');
    if (tituloRec) tituloRec.textContent = apenasHoje ? 'A Receber (Hoje)' : 'A Receber (Mês)';
    if (subtituloRec) subtituloRec.textContent = apenasHoje ? 'Vencendo hoje em aberto' : 'Em aberto no mês atual';
    if (document.getElementById('txtTotalReceber')) document.getElementById('txtTotalReceber').textContent = formatarMoeda(totalReceberDash);

    const tituloPag = document.getElementById('tituloCardPagar');
    const subtituloPag = document.getElementById('subtituloCardPagar');
    if (tituloPag) tituloPag.textContent = apenasHoje ? 'A Pagar (Hoje)' : 'A Pagar (Mês)';
    if (subtituloPag) subtituloPag.textContent = apenasHoje ? 'Vencendo hoje em aberto' : 'Em aberto no mês atual';
    if (document.getElementById('txtTotalPagar')) document.getElementById('txtTotalPagar').textContent = formatarMoeda(totalPagarDash);

    if (document.getElementById('txtSaldoProjetado')) document.getElementById('txtSaldoProjetado').textContent = formatarMoeda(projetado);
}
document.addEventListener('DOMContentLoaded', async () => {
    const token = localStorage.getItem('token_financas');

    if (!token) {
        alert('Acesso negado. Por favor, faça login primeiro!');
        window.location.href = 'index.html';
        return;
    }

    const switchEl = document.getElementById('switchLiquidezDash');
    if (switchEl) {
        switchEl.checked = localStorage.getItem('dash_filtro_liquidez') === 'true';
        switchEl.addEventListener('change', (e) => {
            e.stopPropagation();
            localStorage.setItem('dash_filtro_liquidez', e.target.checked);
            atualizarValoresCardsSuperior();
        });
    }

    const switchesHoje = document.querySelectorAll('.switch-hoje-dash');
    const estadoHojeSalvo = localStorage.getItem('dash_filtro_hoje') === 'true';
    switchesHoje.forEach(sw => {
        sw.checked = estadoHojeSalvo;
        sw.addEventListener('change', (e) => {
            e.stopPropagation();
            const novoEstado = e.target.checked;
            localStorage.setItem('dash_filtro_hoje', novoEstado);
            switchesHoje.forEach(outro => { outro.checked = novoEstado; });
            atualizarValoresCardsSuperior();
        });
    });

    const switchCC = document.getElementById('switchCentroCustoDash');
    if (switchCC) {
        switchCC.checked = localStorage.getItem('dash_grafico_centro_custo') === 'true';
        switchCC.addEventListener('change', (e) => {
            localStorage.setItem('dash_grafico_centro_custo', e.target.checked);
            renderizarGraficoDespesasUnificado(lancamentosDashCache);
        });
    }

    vincularLinkCard('txtSaldoAtual', 'contas.html', 'Ver Contas Bancárias');
    vincularLinkCard('txtTotalReceber', 'receber.html', 'Ir para Contas a Receber');
    vincularLinkCard('txtTotalPagar', 'pagar.html', 'Ir para Contas a Pagar');

    try {
        const [respContas, respLanc] = await Promise.all([
            fetch(`${API_BASE_URL}/contas`, {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            }),
            fetch(`${API_BASE_URL}/lancamentos`, {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            })
        ]);

        if (respContas.ok) {
            contasDashCache = await respContas.json();
        }

        if (respLanc.ok) {
            lancamentosDashCache = await respLanc.json();
            if (typeof Chart !== 'undefined') {
                renderizarGraficoEvolucaoMensal(lancamentosDashCache);
                renderizarGraficoDespesasUnificado(lancamentosDashCache);
            }
        }

        atualizarValoresCardsSuperior();
    } catch (error) {
        console.error('Erro de conexão com o backend:', error);
    }
});

function vincularLinkCard(elementoId, destinoUrl, dicaTitulo) {
    const elementoTexto = document.getElementById(elementoId);
    if (!elementoTexto) return;

    const card = elementoTexto.closest('.card') || elementoTexto.parentElement;
    if (!card) return;

    card.style.cursor = 'pointer';
    card.style.transition = 'transform 0.15s ease, box-shadow 0.15s ease';
    card.title = dicaTitulo;

    card.addEventListener('mouseenter', () => {
        card.style.transform = 'translateY(-3px)';
        card.classList.add('shadow');
    });

    card.addEventListener('mouseleave', () => {
        card.style.transform = 'translateY(0)';
        card.classList.remove('shadow');
    });

    card.addEventListener('click', () => {
        window.location.href = destinoUrl;
    });
}

document.getElementById('btnSair')?.addEventListener('click', () => {
    localStorage.removeItem('token_financas');
    window.location.href = 'index.html';
});

function formatarMoeda(valor) {
    if (valor === null || valor === undefined) return 'R$ 0,00';
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valor);
}
let chartEvolucaoMensal = null;
let chartDespesasUnificado = null;
let centrosSelecionadosEvolucao = new Set();

function extrairMesAno(l) {
    const dataRef = (l.pago && l.dataPagamento) ? l.dataPagamento : l.dataVencimento;
    if (!dataRef) return null;
    if (Array.isArray(dataRef)) {
        const [ano, mes] = dataRef;
        return `${ano}-${String(mes).padStart(2, '0')}`;
    }
    return dataRef.toString().substring(0, 7);
}

function atualizarLabelFiltroCentroCustoEvolucao(totalDisponivel) {
    const labelEl = document.getElementById('labelFiltroCentroCustoEvolucao');
    if (!labelEl) return;

    const qtd = centrosSelecionadosEvolucao.size;
    if (qtd === 0 || qtd === totalDisponivel) {
        labelEl.textContent = '🏢 Todos os Centros';
        return;
    }

    const checkboxesMarcados = Array.from(document.querySelectorAll('.chk-cc-evolucao:checked'));
    const primeiroNome = checkboxesMarcados[0]?.dataset.nome || 'Selecionados';
    labelEl.textContent = qtd === 1
        ? `🏢 ${primeiroNome}`
        : `🏢 ${primeiroNome} +${qtd - 1}`;
}

function popularFiltroCentroCustoEvolucao(lancamentos) {
    const container = document.getElementById('listaCheckboxesCentroCustoEvolucao');
    if (!container || container.dataset.populado === 'true') return;

    const centrosMap = new Map();
    let temSemCentro = false;

    lancamentos.forEach(l => {
        if (l.centroCusto && l.centroCusto.id) {
            const id = String(l.centroCusto.id);
            if (!centrosMap.has(id)) {
                centrosMap.set(id, {
                    id,
                    nome: l.centroCusto.nome,
                    temReceita: false,
                    temDespesa: false
                });
            }
            const item = centrosMap.get(id);
            if (l.tipoLancamento === 'RECEITA') item.temReceita = true;
            if (l.tipoLancamento === 'DESPESA') item.temDespesa = true;
        } else {
            temSemCentro = true;
        }
    });

    const ordenados = Array.from(centrosMap.values()).sort((a, b) => a.nome.localeCompare(b.nome));
    if (temSemCentro) {
        ordenados.push({ id: 'SEM_CC', nome: 'Sem Centro de Custo', temReceita: false, temDespesa: false });
    }

    container.innerHTML = '';
    ordenados.forEach(cc => {
        let badgeTipo = '';
        if (cc.temReceita && !cc.temDespesa) {
            badgeTipo = '<span class="badge bg-success-subtle text-success ms-1" style="font-size: 0.65rem;">Receita</span>';
        } else if (cc.temDespesa && !cc.temReceita) {
            badgeTipo = '<span class="badge bg-danger-subtle text-danger ms-1" style="font-size: 0.65rem;">Custo</span>';
        } else if (cc.temReceita && cc.temDespesa) {
            badgeTipo = '<span class="badge bg-secondary-subtle text-secondary ms-1" style="font-size: 0.65rem;">Misto</span>';
        }

        const div = document.createElement('div');
        div.className = 'form-check px-2 py-1 rounded m-0 d-flex align-items-center';
        div.innerHTML = `
            <input class="form-check-input chk-cc-evolucao m-0 me-2" type="checkbox" value="${cc.id}" data-nome="${cc.nome}" id="chk_cc_${cc.id}" style="cursor: pointer;">
            <label class="form-check-label small text-dark d-flex align-items-center justify-content-between w-100" for="chk_cc_${cc.id}" style="cursor: pointer; font-size: 0.78rem;">
                <span>${cc.nome}</span>
                ${badgeTipo}
            </label>
        `;
        container.appendChild(div);
    });

    const totalItens = ordenados.length;

    container.querySelectorAll('.chk-cc-evolucao').forEach(chk => {
        chk.addEventListener('change', () => {
            centrosSelecionadosEvolucao.clear();
            container.querySelectorAll('.chk-cc-evolucao:checked').forEach(c => {
                centrosSelecionadosEvolucao.add(c.value);
            });
            atualizarLabelFiltroCentroCustoEvolucao(totalItens);
            renderizarGraficoEvolucaoMensal(lancamentosDashCache);
        });
    });

    document.getElementById('btnTodosCentrosEvolucao')?.addEventListener('click', () => {
        container.querySelectorAll('.chk-cc-evolucao').forEach(c => { c.checked = false; });
        centrosSelecionadosEvolucao.clear();
        atualizarLabelFiltroCentroCustoEvolucao(totalItens);
        renderizarGraficoEvolucaoMensal(lancamentosDashCache);
    });

    container.dataset.populado = 'true';
}
function renderizarGraficoEvolucaoMensal(lancamentos) {
    const ctx = document.getElementById('graficoEvolucaoMensal');
    if (!ctx) return;

    popularFiltroCentroCustoEvolucao(lancamentos);

    const filtrarPorSelecao = centrosSelecionadosEvolucao.size > 0;
    const hoje = new Date();
    const mesesNomes = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const chavesMeses = [];
    const labelsMeses = [];

    for (let i = -2; i <= 3; i++) {
        const d = new Date(hoje.getFullYear(), hoje.getMonth() + i, 1);
        const ano = d.getFullYear();
        const mes = String(d.getMonth() + 1).padStart(2, '0');
        chavesMeses.push(`${ano}-${mes}`);
        labelsMeses.push(`${mesesNomes[d.getMonth()]}/${String(ano).slice(-2)}`);
    }

    const tituloEvolucao = document.getElementById('tituloGraficoEvolucao');
    if (tituloEvolucao) {
        tituloEvolucao.textContent = '📈 Receitas vs. Despesas (Realizado + Previsto)';
    }

    const receitasBaixadas = chavesMeses.map(() => 0);
    const receitasAbertas = chavesMeses.map(() => 0);
    const despesasBaixadas = chavesMeses.map(() => 0);
    const despesasAbertas = chavesMeses.map(() => 0);

    lancamentos.forEach(l => {
        if (filtrarPorSelecao) {
            const idCC = (l.centroCusto && l.centroCusto.id) ? String(l.centroCusto.id) : 'SEM_CC';
            if (!centrosSelecionadosEvolucao.has(idCC)) return;
        }

        const chave = extrairMesAno(l);
        const idx = chavesMeses.indexOf(chave);
        if (idx === -1) return;

        const valor = Number(l.valor || 0);
        if (l.tipoLancamento === 'RECEITA') {
            if (l.pago) {
                receitasBaixadas[idx] += valor;
            } else {
                receitasAbertas[idx] += valor;
            }
        } else if (l.tipoLancamento === 'DESPESA') {
            if (l.pago) {
                despesasBaixadas[idx] += valor;
            } else {
                despesasAbertas[idx] += valor;
            }
        }
    });

    if (chartEvolucaoMensal) chartEvolucaoMensal.destroy();

    chartEvolucaoMensal = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labelsMeses,
            datasets: [
                {
                    label: 'Receitas (Baixadas)',
                    data: receitasBaixadas,
                    backgroundColor: 'rgba(25, 135, 84, 0.88)',
                    stack: 'receitas',
                    borderRadius: { bottomLeft: 6, bottomRight: 6 }
                },
                {
                    label: 'Receitas (Em Aberto)',
                    data: receitasAbertas,
                    backgroundColor: 'rgba(25, 135, 84, 0.22)',
                    borderColor: 'rgba(25, 135, 84, 0.65)',
                    borderWidth: 1,
                    stack: 'receitas',
                    borderRadius: { topLeft: 6, topRight: 6 }
                },
                {
                    label: 'Despesas (Baixadas)',
                    data: despesasBaixadas,
                    backgroundColor: 'rgba(220, 53, 69, 0.88)',
                    stack: 'despesas',
                    borderRadius: { bottomLeft: 6, bottomRight: 6 }
                },
                {
                    label: 'Despesas (Em Aberto)',
                    data: despesasAbertas,
                    backgroundColor: 'rgba(220, 53, 69, 0.22)',
                    borderColor: 'rgba(220, 53, 69, 0.65)',
                    borderWidth: 1,
                    stack: 'despesas',
                    borderRadius: { topLeft: 6, topRight: 6 }
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { position: 'top', labels: { boxWidth: 12, font: { size: 11 } } },
                tooltip: {
                    callbacks: {
                        label: context => {
                            const val = Number(context.raw || 0);
                            if (val === 0) return null;
                            return ` ${context.dataset.label}: ${formatarMoeda(val)}`;
                        },
                        footer: items => {
                            if (!items.length) return '';
                            const idx = items[0].dataIndex;
                            const recBaix = receitasBaixadas[idx];
                            const despBaix = despesasBaixadas[idx];
                            const totRec = recBaix + receitasAbertas[idx];
                            const totDesp = despBaix + despesasAbertas[idx];
                            const fluxoRealizado = recBaix - despBaix;
                            const fluxoEsperado = totRec - totDesp;
                            const sinalRealizado = fluxoRealizado > 0 ? '+' : '';
                            const sinalEsperado = fluxoEsperado > 0 ? '+' : '';

                            return [
                                '',
                                `Total Receitas: ${formatarMoeda(totRec)}`,
                                `Total Despesas: ${formatarMoeda(totDesp)}`,
                                `─────────────────────`,
                                `Fluxo Realizado: ${sinalRealizado}${formatarMoeda(fluxoRealizado)}`,
                                `Fluxo Esperado: ${sinalEsperado}${formatarMoeda(fluxoEsperado)}`
                            ];
                        }
                    }
                }
            },
            scales: {
                x: { stacked: true },
                y: {
                    stacked: true,
                    beginAtZero: true,
                    ticks: { callback: valor => formatarMoeda(valor) }
                }
            }
        }
    });
}
function renderizarGraficoDespesasUnificado(lancamentos) {
    const ctx = document.getElementById('graficoDespesasUnificado');
    if (!ctx) return;

    const porCentroCusto = document.getElementById('switchCentroCustoDash')?.checked || false;
    const mesesNomes = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const despesas = lancamentos.filter(l => l.tipoLancamento === 'DESPESA');

    const hoje = new Date();
    const mesHoje = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
    const mesesDespesas = Array.from(new Set(despesas.map(extrairMesAno).filter(Boolean))).sort();

    const mesAlvo = mesesDespesas.includes(mesHoje)
        ? mesHoje
        : (mesesDespesas.at(-1) || mesHoje);

    const [anoAlvo, mesNumAlvo] = mesAlvo.split('-');
    const sufixoMes = `(${mesesNomes[parseInt(mesNumAlvo, 10) - 1]}/${anoAlvo.slice(-2)})`;

    const tituloEl = document.getElementById('tituloGraficoDespesas');
    if (tituloEl) {
        tituloEl.textContent = porCentroCusto
            ? `🏢 Por Centro de Custo ${sufixoMes}`
            : `📁 Por Categorias ${sufixoMes}`;
    }

    const mapa = new Map();
    despesas.forEach(l => {
        if (extrairMesAno(l) !== mesAlvo) return;
        const chave = porCentroCusto
            ? (l.centroCusto ? l.centroCusto.nome : 'Sem Centro de Custo')
            : (l.categoria ? l.categoria.nome : 'Sem Categoria');
        mapa.set(chave, (mapa.get(chave) || 0) + Number(l.valor || 0));
    });

    const ordenado = Array.from(mapa.entries()).sort((a, b) => b[1] - a[1]);
    const labels = ordenado.length ? ordenado.map(e => e[0]) : ['Sem despesas no período'];
    const valores = ordenado.length ? ordenado.map(e => e[1]) : [0.0001];

    const paletaCategorias = ['#0d6efd', '#dc3545', '#fd7e14', '#20c997', '#6f42c1', '#ffc107', '#0dcaf0', '#6c757d'];
    const paletaCentros = ['#6f42c1', '#0dcaf0', '#20c997', '#fd7e14', '#0d6efd', '#dc3545', '#ffc107', '#6c757d'];
    const cores = ordenado.length
        ? (porCentroCusto ? paletaCentros : paletaCategorias)
        : ['#e9ecef'];

    if (chartDespesasUnificado) chartDespesasUnificado.destroy();

    chartDespesasUnificado = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels,
            datasets: [{
                data: valores,
                backgroundColor: cores,
                borderWidth: 2,
                borderColor: '#ffffff'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '62%',
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: { boxWidth: 10, font: { size: 11 } }
                },
                tooltip: {
                    callbacks: {
                        label: context => {
                            if (!ordenado.length) return ' Nenhuma despesa lançada';
                            return ` ${context.label}: ${formatarMoeda(context.raw)}`;
                        }
                    }
                }
            }
        }
    });
}
