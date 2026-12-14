let contasDashCache = [];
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

function atualizarValoresCardsSuperior() {
    const switchLiquidez = document.getElementById('switchLiquidezDash');
    const tituloEl = document.getElementById('tituloCardSaldo');
    const subtituloEl = document.getElementById('subtituloCardSaldo');
    const saldoEl = document.getElementById('txtSaldoAtual');
    const projetadoEl = document.getElementById('txtSaldoProjetado');

    const apenasLiquidez = switchLiquidez ? switchLiquidez.checked : false;
    const tiposLiquidez = ['CORRENTE', 'CONTA CORRENTE', 'POUPANCA', 'INVESTIMENTO', 'INVESTIMENTOS', 'DINHEIRO'];

    let saldoCalculado = 0;
    contasDashCache.forEach(conta => {
        const valor = Number(conta.saldoAtual || 0);
        if (!apenasLiquidez || tiposLiquidez.includes(normalizarTextoDash(conta.tipoConta))) {
            saldoCalculado += valor;
        }
    });

    const projetado = saldoCalculado + totalReceberDash - totalPagarDash;

    if (tituloEl) tituloEl.textContent = apenasLiquidez ? 'Saldo Liquidez' : 'Saldo Disponível';
    if (subtituloEl) subtituloEl.textContent = apenasLiquidez ? 'Corrente, poupança, invest. e dinheiro' : 'Total disponível em contas';
    if (saldoEl) saldoEl.textContent = formatarMoeda(saldoCalculado);
    if (projetadoEl) projetadoEl.textContent = formatarMoeda(projetado);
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

    // Atalhos de navegação nos cards principais
    vincularLinkCard('txtSaldoAtual', 'contas.html', 'Ver Contas Bancárias');
    vincularLinkCard('txtTotalReceber', 'receber.html', 'Ir para Contas a Receber');
    vincularLinkCard('txtTotalPagar', 'pagar.html', 'Ir para Contas a Pagar');

    // Carrega os gráficos em paralelo sem atrasar os 4 cards superiores
    carregarGraficosDashboard(token);

    try {
        const [respDash, respContas] = await Promise.all([
            fetch(`${API_BASE_URL}/dashboard`, {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            }),
            fetch(`${API_BASE_URL}/contas`, {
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

        if (respDash.ok) {
            const dados = await respDash.json();

            totalPagarDash = dados.totalContasPagarEmAberto ?? dados.total_contas_receber_em_aberto ?? 0;
            totalReceberDash = dados.totalContasReceberEmAberto ?? dados.total_contas_pagar_em_aberto ?? 0;

            if (document.getElementById('txtTotalReceber')) document.getElementById('txtTotalReceber').textContent = formatarMoeda(totalReceberDash);
            if (document.getElementById('txtTotalPagar')) document.getElementById('txtTotalPagar').textContent = formatarMoeda(totalPagarDash);

            // Se /contas não respondeu, usa o saldoDisponivel vindo de /dashboard como fallback
            if (!contasDashCache.length) {
                const saldoFallback = dados.saldoDisponivel || dados.saldo_disponivel || dados.saldoAtual || dados.saldo || 0;
                contasDashCache = [{ tipoConta: 'CORRENTE', saldoAtual: saldoFallback }];
            }

            atualizarValoresCardsSuperior();
        } else {
            console.error('Erro ao buscar dados do dashboard:', respDash.status);
        }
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

async function carregarGraficosDashboard(token) {
    if (typeof Chart === 'undefined') {
        console.warn('Chart.js não foi carregado no dashboard.html.');
        return;
    }

    try {
        const resp = await fetch(`${API_BASE_URL}/lancamentos`, {
            method: 'GET',
            headers: { 'Authorization': `Bearer ${token}` }
        });

        if (!resp.ok) return;
        const lancamentos = await resp.json();

        renderizarGraficoEvolucaoMensal(lancamentos);
        renderizarGraficoDespesasCategoria(lancamentos);
        renderizarGraficoDespesasCentroCusto(lancamentos);
    } catch (e) {
        console.error('Erro ao carregar dados para gráficos do dashboard:', e);
    }
}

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

    // Sempre monta a janela fixa: Mês Atual (i = 0) + 5 Meses Futuros (i = 1 a 5)
    for (let i = 0; i <= 5; i++) {
        const d = new Date(hoje.getFullYear(), hoje.getMonth() + i, 1);
        const ano = d.getFullYear();
        const mes = String(d.getMonth() + 1).padStart(2, '0');
        chavesMeses.push(`${ano}-${mes}`);
        labelsMeses.push(`${mesesNomes[d.getMonth()]}/${String(ano).slice(-2)}`);
    }

    const tituloEvolucao = document.getElementById('tituloGraficoEvolucao');
    if (tituloEvolucao) {
        tituloEvolucao.textContent = '📈 Projeção: Receitas vs. Despesas';
    }

    const receitasPorMes = chavesMeses.map(() => 0);
    const despesasPorMes = chavesMeses.map(() => 0);

    lancamentos.forEach(l => {
        const chave = extrairMesAno(l);
        const idx = chavesMeses.indexOf(chave);
        if (idx === -1) return;

        if (l.tipoLancamento === 'RECEITA') {
            receitasPorMes[idx] += Number(l.valor || 0);
        } else if (l.tipoLancamento === 'DESPESA') {
            despesasPorMes[idx] += Number(l.valor || 0);
        }
    });

    if (chartEvolucaoMensal) chartEvolucaoMensal.destroy();

    chartEvolucaoMensal = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labelsMeses,
            datasets: [
                {
                    label: 'Receitas',
                    data: receitasPorMes,
                    backgroundColor: 'rgba(25, 135, 84, 0.82)',
                    borderRadius: 6
                },
                {
                    label: 'Despesas',
                    data: despesasPorMes,
                    backgroundColor: 'rgba(220, 53, 69, 0.82)',
                    borderRadius: 6
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { position: 'top' },
                tooltip: {
                    callbacks: {
                        label: context => ` ${context.dataset.label}: ${formatarMoeda(context.raw)}`
                    }
                }
            },
            scales: {
                y: {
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
