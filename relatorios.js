document.addEventListener('DOMContentLoaded', () => {
    const token = localStorage.getItem('token_financas');

    if (!token) {
        window.location.href = 'index.html';
        return;
    }

    let lancamentosCarregados = [];
    const gruposExpandidos = new Set();

    // Inicializa período padrão (1º ao último dia do mês atual)
    const hoje = new Date();
    const primeiroDia = new Date(hoje.getFullYear(), hoje.getMonth(), 1).toISOString().split('T')[0];
    const ultimoDia = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).toISOString().split('T')[0];

    document.getElementById('relDataInicio').value = primeiroDia;
    document.getElementById('relDataFim').value = ultimoDia;

    // Eventos dos botões e seletores
    document.getElementById('btnGerarRelatorio')?.addEventListener('click', carregarDadosRelatorio);
    document.getElementById('btnImprimirRelatorio')?.addEventListener('click', () => window.print());

    document.querySelectorAll('input[name="tipoQuebra"]').forEach(radio => {
        radio.addEventListener('change', () => {
            gruposExpandidos.clear();
            renderizarRelatorio();
        });
    });

    document.querySelectorAll('input[name="nivelDetalhe"]').forEach(radio => {
        radio.addEventListener('change', () => {
            gruposExpandidos.clear();
            renderizarRelatorio();
        });
    });

    // Gera automaticamente ao abrir a tela
    carregarDadosRelatorio();

    // 1. BUSCA OS LANÇAMENTOS DO PERÍODO
    async function carregarDadosRelatorio() {
        const dataInicio = document.getElementById('relDataInicio').value;
        const dataFim = document.getElementById('relDataFim').value;
        const regime = document.getElementById('relRegime').value;

        document.getElementById('tabelaRelRecebimentos').innerHTML =
            `<tr><td colspan="4" class="text-center text-muted py-4">Processando recebimentos...</td></tr>`;
        document.getElementById('tabelaRelPagamentos').innerHTML =
            `<tr><td colspan="4" class="text-center text-muted py-4">Processando pagamentos...</td></tr>`;

        const params = new URLSearchParams();
        if (dataInicio) params.append('dataInicio', dataInicio);
        if (dataFim) params.append('dataFim', dataFim);

        try {
            let dados = [];
            const respFiltro = await fetch(`${API_BASE_URL}/lancamentos/filtrar?${params.toString()}`, {
                method: 'GET',
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (respFiltro.ok) {
                dados = await respFiltro.json();
            } else {
                const respTodos = await fetch(`${API_BASE_URL}/lancamentos`, {
                    method: 'GET',
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (!respTodos.ok) {
                    exibirAlerta(`Erro ao buscar lançamentos (HTTP ${respTodos.status}).`, 'danger');
                    return;
                }
                dados = await respTodos.json();
            }

            // Garante filtro de data e regime no front-end
            lancamentosCarregados = dados.filter(l => {
                const dataRef = (regime === 'REALIZADO' && l.dataPagamento) ? l.dataPagamento : l.dataVencimento;
                if (dataInicio && dataRef < dataInicio) return false;
                if (dataFim && dataRef > dataFim) return false;

                if (regime === 'REALIZADO') return Boolean(l.pago);
                if (regime === 'ABERTO') return !l.pago;
                return true;
            });

            gruposExpandidos.clear();
            atualizarCabecalhoPeriodo(dataInicio, dataFim, regime);
            renderizarRelatorio();

        } catch (e) {
            console.error(e);
            exibirAlerta('Falha de comunicação com o servidor.', 'danger');
        }
    }

    function atualizarCabecalhoPeriodo(inicio, fim, regime) {
        const el = document.getElementById('cabecalhoPeriodoRelatorio');
        if (!el) return;

        const fmtData = (d) => d ? new Date(d).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : 'Início';
        const labelsRegime = {
            REALIZADO: 'Apenas Realizados (Pagos / Recebidos)',
            ABERTO: 'Apenas Em Aberto (Previstos)',
            TODOS: 'Todos (Realizados + Previstos)'
        };

        el.innerHTML = `📅 <strong>Período:</strong> ${fmtData(inicio)} até ${fmtData(fim)} &nbsp;|&nbsp; 📌 <strong>Filtro:</strong> ${labelsRegime[regime] || regime}`;
    }
    // 2. AGRUPA E RENDERIZA OS DADOS CONFORME A QUEBRA E O NÍVEL SELECIONADOS
    function renderizarRelatorio() {
        const tipoQuebra = document.querySelector('input[name="tipoQuebra"]:checked')?.value || 'CENTRO';
        const nivelDetalhe = document.querySelector('input[name="nivelDetalhe"]:checked')?.value || 'SINTETICO';

        const nomesQuebra = {
            CENTRO: 'Centro de Custo / Receita',
            CONTA: 'Conta Bancária',
            CATEGORIA: 'Categoria'
        };
        document.querySelectorAll('.labelQuebraAtual').forEach(el => {
            el.textContent = nomesQuebra[tipoQuebra];
        });

        const receitas = lancamentosCarregados.filter(l => l.tipoLancamento === 'RECEITA');
        const despesas = lancamentosCarregados.filter(l => l.tipoLancamento === 'DESPESA');

        const totalReceitas = receitas.reduce((acc, item) => acc + item.valor, 0);
        const totalDespesas = despesas.reduce((acc, item) => acc + item.valor, 0);
        const saldoLiquido = totalReceitas - totalDespesas;

        document.getElementById('cardTotalRecebimentos').textContent = formatarMoeda(totalReceitas);
        document.getElementById('cardTotalPagamentos').textContent = formatarMoeda(totalDespesas);

        const elSaldo = document.getElementById('cardSaldoLiquido');
        elSaldo.textContent = formatarMoeda(saldoLiquido);
        elSaldo.className = `fw-bold mb-0 mt-1 ${saldoLiquido >= 0 ? 'text-primary' : 'text-danger'}`;

        document.getElementById('footerTotalRecebimentos').textContent = formatarMoeda(totalReceitas);
        document.getElementById('footerTotalPagamentos').textContent = formatarMoeda(totalDespesas);

        renderizarTabelaAgrupada('tabelaRelRecebimentos', receitas, totalReceitas, tipoQuebra, nivelDetalhe, 'RECEITA');
        renderizarTabelaAgrupada('tabelaRelPagamentos', despesas, totalDespesas, tipoQuebra, nivelDetalhe, 'DESPESA');
    }

    function obterChaveGrupo(item, tipoQuebra) {
        if (tipoQuebra === 'CONTA') {
            return item.conta ? item.conta.nome : 'Sem Conta Definida';
        }
        if (tipoQuebra === 'CATEGORIA') {
            return item.categoria ? item.categoria.nome : 'Sem Categoria Definida';
        }
        return item.centroCusto ? item.centroCusto.nome : 'Sem Centro Definido (Padrão)';
    }

    function renderizarTabelaAgrupada(tbodyId, lista, totalGeral, tipoQuebra, nivelDetalhe, tipoFluxo) {
        const tbody = document.getElementById(tbodyId);
        tbody.innerHTML = '';

        if (lista.length === 0) {
            tbody.innerHTML = `<tr><td colspan="4" class="text-center text-muted py-4">Nenhum lançamento encontrado no período.</td></tr>`;
            return;
        }

        const mapa = new Map();
        lista.forEach(item => {
            const nomeGrupo = obterChaveGrupo(item, tipoQuebra);
            if (!mapa.has(nomeGrupo)) {
                mapa.set(nomeGrupo, { nome: nomeGrupo, total: 0, itens: [] });
            }
            const grupo = mapa.get(nomeGrupo);
            grupo.total += item.valor;
            grupo.itens.push(item);
        });

        const gruposOrdenados = Array.from(mapa.values()).sort((a, b) => b.total - a.total);
        const corValor = tipoFluxo === 'RECEITA' ? 'text-success' : 'text-danger';

        gruposOrdenados.forEach((grupo, index) => {
            const chaveUnica = `${tipoFluxo}_${tipoQuebra}_${index}`;
            const estaExpandido = nivelDetalhe === 'ANALITICO' || gruposExpandidos.has(chaveUnica);
            const percentual = totalGeral > 0 ? ((grupo.total / totalGeral) * 100).toFixed(1) : '0.0';
            const iconeSeta = estaExpandido ? '▾' : '▸';

            // Linha consolidada do Grupo
            const trGrupo = document.createElement('tr');
            trGrupo.className = 'table-light cursor-pointer';
            trGrupo.style.cursor = 'pointer';
            trGrupo.innerHTML = `
                <td class="fw-bold text-dark">
                    <span class="me-2 text-primary">${iconeSeta}</span>${grupo.nome}
                </td>
                <td class="text-center small text-muted">${grupo.itens.length}</td>
                <td class="text-end small text-muted">${percentual.replace('.', ',')}%</td>
                <td class="text-end fw-bold ${corValor} text-nowrap">${formatarMoeda(grupo.total)}</td>
            `;

            trGrupo.addEventListener('click', () => {
                if (nivelDetalhe === 'ANALITICO') return;
                if (gruposExpandidos.has(chaveUnica)) {
                    gruposExpandidos.delete(chaveUnica);
                } else {
                    gruposExpandidos.add(chaveUnica);
                }
                renderizarRelatorio();
            });

            tbody.appendChild(trGrupo);

            // Linhas de composição (se Analítico ou clicado pelo usuário)
            if (estaExpandido) {
                const itensOrdenados = [...grupo.itens].sort((a, b) => a.dataVencimento.localeCompare(b.dataVencimento));

                itensOrdenados.forEach(item => {
                    const dataExibida = item.pago && item.dataPagamento ? item.dataPagamento : item.dataVencimento;
                    const dataFmt = new Date(dataExibida).toLocaleDateString('pt-BR', { timeZone: 'UTC' });
                    const statusTag = item.pago
                        ? '<span class="badge bg-success-subtle text-success border border-success-subtle">Baixado</span>'
                        : '<span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle">Em Aberto</span>';

                    const detalheComplementar = montarDetalheComplementar(item, tipoQuebra);

                    const trItem = document.createElement('tr');
                    trItem.innerHTML = `
                        <td class="ps-4 small">
                            <span class="text-muted me-2">${dataFmt}</span>
                            <span class="text-dark fw-semibold">${item.descricao}</span>
                            <span class="text-muted ms-2" style="font-size: 0.75rem;">${detalheComplementar}</span>
                        </td>
                        <td class="text-center">${statusTag}</td>
                        <td class="text-end text-muted small">—</td>
                        <td class="text-end small ${corValor} text-nowrap">${formatarMoeda(item.valor)}</td>
                    `;
                    tbody.appendChild(trItem);
                });
            }
        });
    }
    function montarDetalheComplementar(item, tipoQuebra) {
        const conta = item.conta ? item.conta.nome : 'N/A';
        const cat = item.categoria ? item.categoria.nome : 'N/A';
        const centro = item.centroCusto ? item.centroCusto.nome : 'Padrão';

        if (tipoQuebra === 'CENTRO') return `(🏦 ${conta} • 📁 ${cat})`;
        if (tipoQuebra === 'CONTA') return `(🏢 ${centro} • 📁 ${cat})`;
        return `(🏢 ${centro} • 🏦 ${conta})`;
    }

    function formatarMoeda(valor) {
        return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valor);
    }

    function exibirAlerta(texto, tipo) {
        const alerta = document.getElementById('mensagemAlerta');
        if (!alerta) return;
        alerta.textContent = texto;
        alerta.className = `alert alert-${tipo} small no-print`;
        alerta.classList.remove('d-none');
    }
});
