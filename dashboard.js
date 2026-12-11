document.addEventListener('DOMContentLoaded', async () => {
    // 1. Recupera o Token JWT que salvamos no momento do login
    const token = localStorage.getItem('token_financas');

    // 2. PROTEÇÃO DA TELA: Se o usuário tentar entrar no painel sem ter feito login, expulsa ele de volta
    if (!token) {
        alert('Acesso negado. Por favor, faça login primeiro!');
        window.location.href = 'index.html';
        return;
    }

    // 🌟 ATALHOS DE NAVEGAÇÃO NOS CARDS PRINCIPAIS
    vincularLinkCard('txtSaldoAtual', 'contas.html', 'Ver Contas Bancárias');
    vincularLinkCard('txtTotalReceber', 'receber.html', 'Ir para Contas a Receber');
    vincularLinkCard('txtTotalPagar', 'pagar.html', 'Ir para Contas a Pagar');

    try {
        // 3. REQUISIÇÃO PROTEGIDA MULTI-TENANT: Bate na rota genérica e o Java identifica quem é pelo Token!
        const response = await fetch(`${API_BASE_URL}/dashboard`, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            }
        });

        if (response.ok) {
            const dados = await response.json();

            // 🌟 CORREÇÃO CIRÚRGICA: Ajustando a captura para anular a inversão de chaves do JSON
            const saldoDisponivel = dados.saldoDisponivel || dados.saldo_disponivel || dados.saldoAtual || dados.saldo || 0;

            // Invertemos a leitura das propriedades para bater com o valor real enviado pelo Java
            const pagar = dados.totalContasPagarEmAberto ?? dados.total_contas_receber_em_aberto ?? 0;
            const receber = dados.totalContasReceberEmAberto ?? dados.total_contas_pagar_em_aberto ?? 0;

            // 🧮 CORREÇÃO DA MATEMÁTICA NO FRONT: Saldo Disponível + Receber - Pagar
            const projetado = saldoDisponivel + receber - pagar;

            // 4. ATUALIZAÇÃO DINÂMICA SIMULTÂNEA: Injeta nos cards corretos do HTML!
            if (document.getElementById('txtSaldoAtual')) document.getElementById('txtSaldoAtual').textContent = formatarMoeda(saldoDisponivel);
            if (document.getElementById('txtTotalReceber')) document.getElementById('txtTotalReceber').textContent = formatarMoeda(receber);
            if (document.getElementById('txtTotalPagar')) document.getElementById('txtTotalPagar').textContent = formatarMoeda(pagar);
            if (document.getElementById('txtSaldoProjetado')) document.getElementById('txtSaldoProjetado').textContent = formatarMoeda(projetado);
        } else {
            console.error('Erro ao buscar dados do dashboard:', response.status);
        }

        // 5. CARREGA OS GRÁFICOS INTERATIVOS DO DASHBOARD
        await carregarGraficosDashboard(token);


    } catch (error) {
        console.error('Erro de conexão com o backend:', error);
    }
});

// TRANSFORMA O CARD EM UM ATALHO CLICÁVEL COM EFEITO HOVER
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

// AÇÃO DO BOTÃO SAIR: Limpa o token da memória e faz o logout do sistema
document.getElementById('btnSair')?.addEventListener('click', () => {
    localStorage.removeItem('token_financas');
    window.location.href = 'index.html';
});

// FUNÇÃO AUXILIAR: Formata números puros (Ex: 2500) no padrão brasileiro (R$ 2.500,00)
function formatarMoeda(valor) {
    if (valor === null || valor === undefined) return 'R$ 0,00';
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valor);
}

// =========================================================================
// GRÁFICOS INTERATIVOS DO DASHBOARD (CHART.JS)
// =========================================================================
let chartEvolucaoMensal = null;
let chartDespesasCategoria = null;

async function carregarGraficosDashboard(token) {
    if (typeof Chart === 'undefined') return;

    try {
        const resp = await fetch(`${API_BASE_URL}/lancamentos`, {
            method: 'GET',
            headers: { 'Authorization': `Bearer ${token}` }
        });

        if (!resp.ok) return;
        const lancamentos = await resp.json();

        renderizarGraficoEvolucaoMensal(lancamentos);
        renderizarGraficoDespesasCategoria(lancamentos);
    } catch (e) {
        console.error('Erro ao carregar dados para gráficos do dashboard:', e);
    }
}

function renderizarGraficoEvolucaoMensal(lancamentos) {
    const ctx = document.getElementById('graficoEvolucaoMensal');
    if (!ctx) return;

    const hoje = new Date();
    const mesesNomes = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const chavesMeses = [];
    const labelsMeses = [];

    // Monta os últimos 6 meses (incluindo o mês atual)
    for (let i = 5; i >= 0; i--) {
        const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
        const ano = d.getFullYear();
        const mes = String(d.getMonth() + 1).padStart(2, '0');
        chavesMeses.push(`${ano}-${mes}`);
        labelsMeses.push(`${mesesNomes[d.getMonth()]}/${String(ano).slice(-2)}`);
    }

    const receitasPorMes = chavesMeses.map(() => 0);
    const despesasPorMes = chavesMeses.map(() => 0);

    lancamentos.forEach(l => {
        const dataRef = (l.pago && l.dataPagamento) ? l.dataPagamento : l.dataVencimento;
        if (!dataRef) return;

        const chave = dataRef.substring(0, 7);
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

    const hoje = new Date();
    const mesAtualChave = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;

    const mapaCategorias = new Map();

    lancamentos.forEach(l => {
        if (l.tipoLancamento !== 'DESPESA') return;
        const dataRef = (l.pago && l.dataPagamento) ? l.dataPagamento : l.dataVencimento;
        if (!dataRef || !dataRef.startsWith(mesAtualChave)) return;

        const nomeCat = l.categoria ? l.categoria.nome : 'Sem Categoria';
        mapaCategorias.set(nomeCat, (mapaCategorias.get(nomeCat) || 0) + Number(l.valor || 0));
    });

    const ordenado = Array.from(mapaCategorias.entries()).sort((a, b) => b[1] - a[1]);
    const labels = ordenado.length ? ordenado.map(e => e[0]) : ['Sem despesas no mês'];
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
                    position: 'right',
                    labels: { boxWidth: 12, font: { size: 11 } }
                },
                tooltip: {
                    callbacks: {
                        label: context => {
                            if (!ordenado.length) return ' Nenhuma despesa lançada neste mês';
                            return ` ${context.label}: ${formatarMoeda(context.raw)}`;
                        }
                    }
                }
            }
        }
    });
}
