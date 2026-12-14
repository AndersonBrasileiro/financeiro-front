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

    // 1. Calcula Saldo Disponível (Geral ou Liquidez)
    let saldoCalculado = 0;
    contasDashCache.forEach(conta => {
        const valor = Number(conta.saldoAtual || 0);
        if (!apenasLiquidez || tiposLiquidez.includes(normalizarTextoDash(conta.tipoConta))) {
            saldoCalculado += valor;
        }
    });

    // 2. Calcula A Receber e A Pagar em aberto (Mês Atual ou Hoje)
    const apenasHoje = localStorage.getItem('dash_filtro_hoje') === 'true';
    const agora = new Date();
    const hojeISO = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
    const mesAtualISO = hojeISO.substring(0, 7);

    let somaReceber = 0;
    let somaPagar = 0;

    lancamentosDashCache.forEach(l => {
        if (l.pago) return; // Apenas em aberto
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

    // Atualiza textos dos 4 cards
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

    // Restaura estado salvo do interruptor Liquidez
    const switchEl = document.getElementById('switchLiquidezDash');
    if (switchEl) {
        switchEl.checked = localStorage.getItem('dash_filtro_liquidez') === 'true';
        switchEl.addEventListener('change', (e) => {
            e.stopPropagation();
            localStorage.setItem('dash_filtro_liquidez', e.target.checked);
            atualizarValoresCardsSuperior();
        });
    }

    // Sincroniza os dois interruptores "Hoje" (A Receber e A Pagar)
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

    // Atalhos de navegação nos cards principais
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
                renderizarGraficoDespesasCategoria(lancamentosDashCache);
                renderizarGraficoDespesasCentroCusto(lancamentosDashCache);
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

// =========================================================================
// GRÁFICOS INTERATIVOS DO DASHBOARD (CHART.JS)
// =========================================================================
let chartEvolucaoMensal = null;
let chartDespesasCategoria = null;
let chartDespesasCentroCusto = null;



function extrairMesAno(l) {
    const dataRef = (l.pago && l.dataPagamento) ? l.dataPagamento : l.dataVencimento;
    if (!dataRef) return null;
    if (Array.isArray(dataRef)) {
        const [ano, mes] = dataRef;
        return `${ano}-${String(mes).padStart(2, '0')}`;
    }
    return dataRef.toString().substring(0, 7);
}

function renderizarGraficoEvolucaoMensal(lancamentos) {
    const ctx = document.getElementById('graficoEvolucaoMensal');
    if (!ctx) return;

    const hoje = new Date();
    const mesesNomes = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const chavesMeses = [];
    const labelsMeses = [];

    // Janela fixa: 2 meses anteriores (-2, -1) + Mês Atual (0) + 3 meses futuros (+1, +2, +3)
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
            interaction: {
                mode: 'index',
                intersect: false
            },
            plugins: {
                legend: {
                    position: 'top',
                    labels: { boxWidth: 12, font: { size: 11 } }
                },
                tooltip: {
                    callbacks: {
                        label: context => {
                            const val = Number(context.raw || 0);
                            if (val === 0) return null; // Oculta linhas zeradas no tooltip
                            return ` ${context.dataset.label}: ${formatarMoeda(val)}`;
                        },
                        footer: items => {
                            if (!items.length) return '';
                            const idx = items[0].dataIndex;
                            const totRec = receitasBaixadas[idx] + receitasAbertas[idx];
                            const totDesp = despesasBaixadas[idx] + despesasAbertas[idx];
                            return `\nTotal Receitas: ${formatarMoeda(totRec)}\nTotal Despesas: ${formatarMoeda(totDesp)}`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    stacked: true
                },
                y: {
                    stacked: true,
                    beginAtZero: true,
                    ticks: {
                        callback: valor => formatarMoeda(valor)
                    }
                }
            }
        }
    });
}



function renderizarGraficoDespesasCategoria(lancamentos) {
    const ctx = document.getElementById('graficoDespesasCategoria');
    if (!ctx) return;

    const mesesNomes = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const despesas = lancamentos.filter(l => l.tipoLancamento === 'DESPESA');

    const hoje = new Date();
    const mesHoje = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
    const mesesDespesas = Array.from(new Set(despesas.map(extrairMesAno).filter(Boolean))).sort();

    const mesAlvo = mesesDespesas.includes(mesHoje)
        ? mesHoje
        : (mesesDespesas.at(-1) || mesHoje);

    const [anoAlvo, mesNumAlvo] = mesAlvo.split('-');
    const tituloCat = document.getElementById('tituloGraficoCategoria');
    if (tituloCat) {
        tituloCat.textContent = ` Por Categorias (${mesesNomes[parseInt(mesNumAlvo, 10) - 1]}/${anoAlvo.slice(-2)})`;
    }

    const mapaCategorias = new Map();
    despesas.forEach(l => {
        if (extrairMesAno(l) !== mesAlvo) return;
        const nomeCat = l.categoria ? l.categoria.nome : 'Sem Categoria';
        mapaCategorias.set(nomeCat, (mapaCategorias.get(nomeCat) || 0) + Number(l.valor || 0));
    });

    const ordenado = Array.from(mapaCategorias.entries()).sort((a, b) => b[1] - a[1]);
    const labels = ordenado.length ? ordenado.map(e => e[0]) : ['Sem despesas no período'];
    const valores = ordenado.length ? ordenado.map(e => e[1]) : [0.0001];
    const cores = ordenado.length
        ? ['#0d6efd', '#dc3545', '#fd7e14', '#20c997', '#6f42c1', '#ffc107', '#0dcaf0', '#6c757d']
        : ['#e9ecef'];

    if (chartDespesasCategoria) chartDespesasCategoria.destroy();

    chartDespesasCategoria = new Chart(ctx, {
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


function renderizarGraficoDespesasCentroCusto(lancamentos) {
    const ctx = document.getElementById('graficoDespesasCentroCusto');
    if (!ctx) return;

    const mesesNomes = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const despesas = lancamentos.filter(l => l.tipoLancamento === 'DESPESA');

    const hoje = new Date();
    const mesHoje = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
    const mesesDespesas = Array.from(new Set(despesas.map(extrairMesAno).filter(Boolean))).sort();

    const mesAlvo = mesesDespesas.includes(mesHoje)
        ? mesHoje
        : (mesesDespesas.at(-1) || mesHoje);

    const [anoAlvo, mesNumAlvo] = mesAlvo.split('-');
    const tituloCC = document.getElementById('tituloGraficoCentroCusto');
    if (tituloCC) {
        tituloCC.textContent = `Por Centro de Custo (${mesesNomes[parseInt(mesNumAlvo, 10) - 1]}/${anoAlvo.slice(-2)})`;
    }

    const mapaCentroCusto = new Map();
    despesas.forEach(l => {
        if (extrairMesAno(l) !== mesAlvo) return;
        const nomeCC = l.centroCusto ? l.centroCusto.nome : 'Sem Centro de Custo';
        mapaCentroCusto.set(nomeCC, (mapaCentroCusto.get(nomeCC) || 0) + Number(l.valor || 0));
    });

    const ordenado = Array.from(mapaCentroCusto.entries()).sort((a, b) => b[1] - a[1]);
    const labels = ordenado.length ? ordenado.map(e => e[0]) : ['Sem despesas no período'];
    const valores = ordenado.length ? ordenado.map(e => e[1]) : [0.0001];
    const cores = ordenado.length
        ? ['#6f42c1', '#0dcaf0', '#20c997', '#fd7e14', '#0d6efd', '#dc3545', '#ffc107', '#6c757d']
        : ['#e9ecef'];

    if (chartDespesasCentroCusto) chartDespesasCentroCusto.destroy();

    chartDespesasCentroCusto = new Chart(ctx, {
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
