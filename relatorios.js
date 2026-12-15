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
    // =========================================================================
    // MÓDULO 2: FLUXO DE CAIXA (DIÁRIO E MENSAL)
    // =========================================================================
    let contasSistema = [];
    let todosLancamentosCache = [];
    let todasMovimentacoesCache = [];
    let fluxoJaInicializado = false;
    const periodosFluxoExpandidos = new Set();

    function extrairDataISO(dataBruta) {
        if (!dataBruta) return '';
        if (Array.isArray(dataBruta)) {
            const [ano, mes, dia] = dataBruta;
            return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
        }
        return dataBruta.toString().split('T').at(0);
    }

    document.getElementById('fcDataInicio').value = primeiroDia;
    document.getElementById('fcDataFim').value = ultimoDia;

    document.getElementById('tab-fluxo-btn')?.addEventListener('click', () => {
        if (!fluxoJaInicializado) {
            fluxoJaInicializado = true;
            carregarDadosFluxoCaixa();
        }
    });

    setTimeout(() => {
        if (!fluxoJaInicializado) {
            fluxoJaInicializado = true;
            carregarDadosFluxoCaixa();
        }
    }, 300);

    document.getElementById('btnGerarFluxo')?.addEventListener('click', carregarDadosFluxoCaixa);
    document.getElementById('fcCheckAnalitico')?.addEventListener('change', () => {
        periodosFluxoExpandidos.clear();
        renderizarFluxoCaixa();
    });

    document.querySelectorAll('input[name="fcPeriodicidade"]').forEach(radio => {
        radio.addEventListener('change', () => {
            periodosFluxoExpandidos.clear();
            renderizarFluxoCaixa();
        });
    });

    async function carregarDadosFluxoCaixa() {
        const tbody = document.getElementById('tabelaFluxoCaixa');
        tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-4">Calculando fluxo de caixa...</td></tr>`;

        try {
            const [respContas, respLanc] = await Promise.all([
                fetch(`${API_BASE_URL}/contas`, { headers: { 'Authorization': `Bearer ${token}` } }),
                fetch(`${API_BASE_URL}/lancamentos`, { headers: { 'Authorization': `Bearer ${token}` } })
            ]);

            if (!respContas.ok || !respLanc.ok) {
                exibirAlerta('Erro ao carregar dados para o Fluxo de Caixa.', 'danger');
                return;
            }

            contasSistema = await respContas.json();
            todosLancamentosCache = await respLanc.json();

            const extratosPorConta = await Promise.all(
                contasSistema.map(async (c) => {
                    let r = await fetch(`${API_BASE_URL}/movimentacoes/conta/${c.id}`, {
                        headers: { 'Authorization': `Bearer ${token}` }
                    });
                    if (!r.ok) {
                        r = await fetch(`${API_BASE_URL}/movimentacoes?contaId=${c.id}`, {
                            headers: { 'Authorization': `Bearer ${token}` }
                        });
                    }
                    if (!r.ok) return [];
                    const lista = await r.json();
                    return lista.map(m => ({ ...m, conta: m.conta || c }));
                })
            );
            todasMovimentacoesCache = extratosPorConta.flat();

            const selectConta = document.getElementById('fcConta');
            const valorAtual = selectConta.value;
            selectConta.innerHTML = `<option value="TODAS">Todas as Contas (Consolidado)</option>`;
            contasSistema.forEach(c => {
                selectConta.innerHTML += `<option value="${c.id}">🏦 ${c.nome}</option>`;
            });
            if (valorAtual) selectConta.value = valorAtual;

            periodosFluxoExpandidos.clear();
            renderizarFluxoCaixa();

        } catch (e) {
            console.error(e);
            exibirAlerta('Falha de comunicação ao gerar Fluxo de Caixa.', 'danger');
        }
    }

    function renderizarFluxoCaixa() {
        const contaId = document.getElementById('fcConta').value;
        const dataInicio = document.getElementById('fcDataInicio').value;
        const dataFim = document.getElementById('fcDataFim').value;
        const regime = document.getElementById('fcRegime').value;
        const periodicidade = document.querySelector('input[name="fcPeriodicidade"]:checked')?.value || 'DIARIO';
        const isAnalitico = document.getElementById('fcCheckAnalitico').checked;

        const contasFiltradas = contaId === 'TODAS'
            ? contasSistema
            : contasSistema.filter(c => String(c.id) === String(contaId));

        const lancDaConta = todosLancamentosCache.filter(l => {
            if (contaId !== 'TODAS' && (!l.conta || String(l.conta.id) !== String(contaId))) return false;
            return true;
        });

        // Calcula Saldo Inicial exato na Data Inicial somando o histórico real do extrato antes da dataInicio
        let saldoAnterior = 0;
        contasFiltradas.forEach(conta => {
            const movsDaConta = todasMovimentacoesCache
                .filter(m => m.conta && String(m.conta.id) === String(conta.id))
                .map(m => ({ ...m, dataISO: extrairDataISO(m.dataHora || m.dataMovimentacao || m.data) }))
                .sort((a, b) => a.dataISO.localeCompare(b.dataISO) || a.id - b.id);

            if (dataInicio) {
                movsDaConta.forEach(m => {
                    if (m.dataISO && m.dataISO < dataInicio) {
                        const tipo = (m.tipoMovimentacao || m.tipo || 'SAIDA').toString().toUpperCase();
                        const isEntrada = tipo === 'ENTRADA' || tipo === 'RECEITA';
                        saldoAnterior += isEntrada ? Number(m.valor) : -Number(m.valor);
                    }
                });
            }
        });
        // Filtra lançamentos dentro do período e regime escolhidos
        const movsPeriodo = lancDaConta.filter(l => {
            if (regime === 'REALIZADO' && !l.pago) return false;
            if (regime === 'ABERTO' && l.pago) return false;

            const dtRef = (l.pago && l.dataPagamento) ? l.dataPagamento : l.dataVencimento;
            if (dataInicio && dtRef < dataInicio) return false;
            if (dataFim && dtRef > dataFim) return false;
            return true;
        });

        // Inclui Transferências entre contas (apenas quando uma conta específica estiver filtrada)
        if (regime !== 'ABERTO' && contaId !== 'TODAS') {
            todasMovimentacoesCache.forEach(m => {
                if (!m.conta || String(m.conta.id) !== String(contaId)) return;

                const desc = m.historico || m.descricao || '';
                const isTransferencia = !m.lancamento && desc.toLowerCase().includes('transfer');
                if (!isTransferencia) return;

                const dtMov = extrairDataISO(m.dataHora || m.dataMovimentacao || m.data);
                if (dataInicio && dtMov < dataInicio) return;
                if (dataFim && dtMov > dataFim) return;

                const tipo = (m.tipoMovimentacao || m.tipo || 'SAIDA').toString().toUpperCase();
                const isEntrada = tipo === 'ENTRADA' || tipo === 'RECEITA';

                movsPeriodo.push({
                    descricao: desc,
                    valor: Number(m.valor),
                    tipoLancamento: isEntrada ? 'RECEITA' : 'DESPESA',
                    pago: true,
                    dataPagamento: dtMov,
                    dataVencimento: dtMov,
                    conta: m.conta
                });
            });
        }

        // Agrupa por Dia (YYYY-MM-DD) ou Mês (YYYY-MM)
        const mapa = new Map();
        movsPeriodo.forEach(l => {
            const dtRef = (l.pago && l.dataPagamento) ? l.dataPagamento : l.dataVencimento;
            const chave = periodicidade === 'MENSAL' ? dtRef.substring(0, 7) : dtRef;

            if (!mapa.has(chave)) {
                mapa.set(chave, { chave, entradas: 0, saidas: 0, itens: [] });
            }
            const grupo = mapa.get(chave);
            if (l.tipoLancamento === 'RECEITA') {
                grupo.entradas += l.valor;
            } else {
                grupo.saidas += l.valor;
            }
            grupo.itens.push(l);
        });

        const periodosOrdenados = Array.from(mapa.values()).sort((a, b) => a.chave.localeCompare(b.chave));
        const tbody = document.getElementById('tabelaFluxoCaixa');
        tbody.innerHTML = '';

        // Linha de Saldo Anterior
        const trInicial = document.createElement('tr');
        trInicial.className = 'table-secondary fw-bold';
        trInicial.innerHTML = `
            <td colspan="4">💰 SALDO ANTERIOR (EM ${dataInicio ? new Date(dataInicio).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : 'INÍCIO'})</td>
            <td class="text-end ${saldoAnterior >= 0 ? 'text-dark' : 'text-danger'} text-nowrap">${formatarMoeda(saldoAnterior)}</td>
        `;
        tbody.appendChild(trInicial);

        let saldoAcumulado = saldoAnterior;
        let totalEntradas = 0;
        let totalSaidas = 0;

        if (periodosOrdenados.length === 0) {
            tbody.innerHTML += `<tr><td colspan="5" class="text-center text-muted py-4">Nenhuma movimentação encontrada para o filtro selecionado.</td></tr>`;
        } else {
            periodosOrdenados.forEach(p => {
                const saldoPeriodo = p.entradas - p.saidas;
                saldoAcumulado += saldoPeriodo;
                totalEntradas += p.entradas;
                totalSaidas += p.saidas;

                const estaExpandido = isAnalitico || periodosFluxoExpandidos.has(p.chave);
                const iconeSeta = estaExpandido ? '▾' : '▸';
                const labelPeriodo = formatarLabelPeriodoFluxo(p.chave, periodicidade);

                const tr = document.createElement('tr');
                tr.style.cursor = 'pointer';
                tr.innerHTML = `
                    <td class="fw-bold text-dark"><span class="me-2 text-primary">${iconeSeta}</span>${labelPeriodo}</td>
                    <td class="text-end text-success text-nowrap">${p.entradas > 0 ? formatarMoeda(p.entradas) : '—'}</td>
                    <td class="text-end text-danger text-nowrap">${p.saidas > 0 ? formatarMoeda(p.saidas) : '—'}</td>
                    <td class="text-end fw-semibold ${saldoPeriodo >= 0 ? 'text-primary' : 'text-danger'} text-nowrap">${formatarMoeda(saldoPeriodo)}</td>
                    <td class="text-end fw-bold ${saldoAcumulado >= 0 ? 'text-dark' : 'text-danger bg-danger-subtle'} text-nowrap">${formatarMoeda(saldoAcumulado)}</td>
                `;

                tr.addEventListener('click', () => {
                    if (isAnalitico) return;
                    if (periodosFluxoExpandidos.has(p.chave)) {
                        periodosFluxoExpandidos.delete(p.chave);
                    } else {
                        periodosFluxoExpandidos.add(p.chave);
                    }
                    renderizarFluxoCaixa();
                });

                tbody.appendChild(tr);

                if (estaExpandido) {
                    p.itens.forEach(item => {
                        const isRec = item.tipoLancamento === 'RECEITA';
                        const statusTag = item.pago
                            ? '<span class="badge bg-success-subtle text-success border border-success-subtle ms-1">Realizado</span>'
                            : '<span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle ms-1">Previsto</span>';
                        const nomeConta = item.conta ? item.conta.nome : 'N/A';

                        const trItem = document.createElement('tr');
                        trItem.className = 'table-light';
                        trItem.innerHTML = `
                            <td class="ps-4 small">
                                <span class="text-dark fw-semibold">${item.descricao}</span>
                                <span class="text-muted ms-1" style="font-size:0.75rem;">(🏦 ${nomeConta})</span>
                                ${statusTag}
                            </td>
                            <td class="text-end small text-success text-nowrap">${isRec ? formatarMoeda(item.valor) : ''}</td>
                            <td class="text-end small text-danger text-nowrap">${!isRec ? formatarMoeda(item.valor) : ''}</td>
                            <td colspan="2"></td>
                        `;
                        tbody.appendChild(trItem);
                    });
                }
            });
        }

        const resultadoTotal = totalEntradas - totalSaidas;
        document.getElementById('fcFooterEntradas').textContent = formatarMoeda(totalEntradas);
        document.getElementById('fcFooterSaidas').textContent = formatarMoeda(totalSaidas);

        const elRes = document.getElementById('fcFooterResultado');
        elRes.textContent = formatarMoeda(resultadoTotal);
        elRes.className = `text-end fw-bold ${resultadoTotal >= 0 ? 'text-primary' : 'text-danger'} text-nowrap`;

        const elFinal = document.getElementById('fcFooterSaldoFinal');
        elFinal.textContent = formatarMoeda(saldoAcumulado);
        elFinal.className = `text-end fw-bold ${saldoAcumulado >= 0 ? 'text-dark' : 'text-danger'} text-nowrap`;
    }

    function formatarLabelPeriodoFluxo(chave, periodicidade) {
        if (periodicidade === 'MENSAL') {
            const [ano, mes] = chave.split('-');
            const meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
            return `${meses[parseInt(mes, 10) - 1]}/${ano}`;
        }
        return new Date(chave).toLocaleDateString('pt-BR', { timeZone: 'UTC' });
    }

    // =========================================================================
    // MÓDULO 3: EVOLUÇÃO PATRIMONIAL (SALDO MÊS A MÊS)
    // =========================================================================
    let chartEvolucaoPatrimonial = null;
    let promessaCarregamentoEvolucao = null;

    function normalizarTextoRel(texto) {
        return (texto || '')
            .toString()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toUpperCase()
            .replace(/_/g, ' ')
            .trim();
    }

    async function garantirDadosCarregadosParaEvolucao() {
        if (contasSistema.length > 0) return;
        if (!promessaCarregamentoEvolucao) {
            fluxoJaInicializado = true;
            promessaCarregamentoEvolucao = carregarDadosFluxoCaixa();
        }
        await promessaCarregamentoEvolucao;
    }

    document.getElementById('tab-evolucao-btn')?.addEventListener('click', async () => {
        popularAnosEvolucao(); // Preenche imediatamente pelo menos o ano atual
        await garantirDadosCarregadosParaEvolucao();
        popularAnosEvolucao(true); // Atualiza com anos anteriores encontrados no histórico
        renderizarEvolucaoPatrimonial();
    });

    document.querySelectorAll('input[name="evModoPeriodo"]').forEach(radio => {
        radio.addEventListener('change', () => {
            const isModoAno = document.getElementById('evModoAno')?.checked;
            const selectAno = document.getElementById('evSelectAno');
            if (selectAno) selectAno.disabled = !isModoAno;
            renderizarEvolucaoPatrimonial();
        });
    });

    document.getElementById('evSelectAno')?.addEventListener('change', renderizarEvolucaoPatrimonial);
    document.getElementById('evSwitchLiquidez')?.addEventListener('change', renderizarEvolucaoPatrimonial);

    function popularAnosEvolucao(forcarAtualizacao = false) {
        const selectAno = document.getElementById('evSelectAno');
        if (!selectAno) return;
        if (selectAno.dataset.populado === 'true' && !forcarAtualizacao) return;

        const anoAtual = new Date().getFullYear();
        const valorAnterior = selectAno.value || String(anoAtual);
        const anosSet = new Set([anoAtual]);

        todasMovimentacoesCache.forEach(m => {
            const dt = extrairDataISO(m.dataHora || m.dataMovimentacao || m.data);
            if (dt && dt.length >= 4) {
                const ano = parseInt(dt.substring(0, 4), 10);
                if (ano > 2000 && ano <= anoAtual) anosSet.add(ano);
            }
        });

        todosLancamentosCache.forEach(l => {
            const dt = extrairDataISO(l.dataPagamento || l.dataVencimento);
            if (dt && dt.length >= 4) {
                const ano = parseInt(dt.substring(0, 4), 10);
                if (ano > 2000 && ano <= anoAtual) anosSet.add(ano);
            }
        });

        const anosOrdenados = Array.from(anosSet).sort((a, b) => b - a);
        selectAno.innerHTML = '';
        anosOrdenados.forEach(ano => {
            const opt = document.createElement('option');
            opt.value = String(ano);
            opt.textContent = String(ano);
            if (String(ano) === valorAnterior) opt.selected = true;
            selectAno.appendChild(opt);
        });

        if (contasSistema.length > 0) {
            selectAno.dataset.populado = 'true';
        }
    }

    function calcularSaldoFechamentoMes(anoMes, apenasLiquidez) {
        const tiposLiquidez = ['CORRENTE', 'CONTA CORRENTE', 'POUPANCA', 'INVESTIMENTO', 'INVESTIMENTOS', 'DINHEIRO'];
        const ultimoDiaMes = `${anoMes}-31`;

        const contasAlvo = contasSistema.filter(c => {
            if (!apenasLiquidez) return true;
            return tiposLiquidez.includes(normalizarTextoRel(c.tipoConta));
        });

        let saldoTotal = 0;
        contasAlvo.forEach(conta => {
            const movs = todasMovimentacoesCache.filter(m => m.conta && String(m.conta.id) === String(conta.id));

            if (movs.length > 0) {
                movs.forEach(m => {
                    const dtISO = extrairDataISO(m.dataHora || m.dataMovimentacao || m.data);
                    if (dtISO && dtISO <= ultimoDiaMes) {
                        const tipo = (m.tipoMovimentacao || m.tipo || 'SAIDA').toString().toUpperCase();
                        const isEntrada = tipo === 'ENTRADA' || tipo === 'RECEITA';
                        saldoTotal += isEntrada ? Number(m.valor || 0) : -Number(m.valor || 0);
                    }
                });
            } else {
                saldoTotal += Number(conta.saldoAtual || 0);
            }
        });

        return saldoTotal;
    }

    function obterMesesJanelaEvolucao(modo, anoAtual, mesAtualNum) {
        const mesAtualStr = `${anoAtual}-${String(mesAtualNum).padStart(2, '0')}`;
        const chavesMeses = [];

        if (modo === 'ANO') {
            const anoSelecionado = parseInt(document.getElementById('evSelectAno')?.value || anoAtual, 10);
            const mesLimite = anoSelecionado === anoAtual ? mesAtualNum : 12;
            for (let m = 1; m <= mesLimite; m++) {
                chavesMeses.push(`${anoSelecionado}-${String(m).padStart(2, '0')}`);
            }
        } else if (modo === '6M' || modo === '12M') {
            const qtd = modo === '6M' ? 6 : 12;
            const hoje = new Date();
            for (let i = qtd - 1; i >= 0; i--) {
                const d = new Date(anoAtual, hoje.getMonth() - i, 1);
                chavesMeses.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
            }
        } else if (modo === 'MAX') {
            let menorMes = mesAtualStr;
            todasMovimentacoesCache.forEach(m => {
                const dt = extrairDataISO(m.dataHora || m.dataMovimentacao || m.data);
                if (dt && dt.length >= 7) {
                    const ym = dt.substring(0, 7);
                    if (ym < menorMes) menorMes = ym;
                }
            });
            const [anoIni, mesIni] = menorMes.split('-').map(Number);
            let cursor = new Date(anoIni, mesIni - 1, 1);
            const fim = new Date(anoAtual, mesAtualNum - 1, 1);
            while (cursor <= fim) {
                chavesMeses.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`);
                cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
            }
        }

        return chavesMeses;
    }
    function renderizarEvolucaoPatrimonial() {
        const ctx = document.getElementById('graficoEvolucaoPatrimonial');
        if (!ctx || typeof Chart === 'undefined') return;

        const modo = document.querySelector('input[name="evModoPeriodo"]:checked')?.value || 'ANO';
        const apenasLiquidez = document.getElementById('evSwitchLiquidez')?.checked || false;
        const agora = new Date();
        const anoAtual = agora.getFullYear();
        const mesAtualNum = agora.getMonth() + 1;
        const mesesNomes = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

        const chavesMeses = obterMesesJanelaEvolucao(modo, anoAtual, mesAtualNum);
        const labels = chavesMeses.map(ym => {
            const [a, m] = ym.split('-');
            return `${mesesNomes[parseInt(m, 10) - 1]}/${a.slice(-2)}`;
        });

        const [primeiroAno, primeiroMes] = chavesMeses[0].split('-').map(Number);
        const dAnterior = new Date(primeiroAno, primeiroMes - 2, 1);
        const chaveBaseAnterior = `${dAnterior.getFullYear()}-${String(dAnterior.getMonth() + 1).padStart(2, '0')}`;
        const saldoBaseAnterior = calcularSaldoFechamentoMes(chaveBaseAnterior, apenasLiquidez);

        const saldos = chavesMeses.map(ym => calcularSaldoFechamentoMes(ym, apenasLiquidez));

        const tituloEl = document.getElementById('evTituloGrafico');
        const subtituloEl = document.getElementById('evSubtituloGrafico');
        const badgeVarEl = document.getElementById('evBadgeVariacaoTotal');

        if (tituloEl) {
            tituloEl.textContent = apenasLiquidez
                ? '💧 Evolução do Saldo Liquidez'
                : '📈 Evolução do Saldo Geral';
        }
        if (subtituloEl) {
            subtituloEl.textContent = apenasLiquidez
                ? 'Fechamento mensal (Corrente, Poupança, Investimentos e Dinheiro)'
                : 'Fechamento mensal consolidado de todas as contas bancárias';
        }

        if (badgeVarEl && saldos.length > 0) {
            const diffTotal = saldos[saldos.length - 1] - saldos[0];
            const sinal = diffTotal > 0 ? '+' : '';
            badgeVarEl.textContent = `Variação no período: ${sinal}${formatarMoeda(diffTotal)}`;
            badgeVarEl.className = `badge border px-3 py-2 ${diffTotal >= 0 ? 'bg-success-subtle text-success border-success-subtle' : 'bg-danger-subtle text-danger border-danger-subtle'}`;
        }

        const corPrincipal = apenasLiquidez ? 'rgba(13, 202, 240, 0.85)' : 'rgba(13, 110, 253, 0.85)';
        const corLinha = apenasLiquidez ? '#087990' : '#0a58ca';

        if (chartEvolucaoPatrimonial) chartEvolucaoPatrimonial.destroy();

        chartEvolucaoPatrimonial = new Chart(ctx, {
            data: {
                labels,
                datasets: [
                    {
                        type: 'line',
                        label: 'Tendência',
                        data: saldos,
                        borderColor: corLinha,
                        backgroundColor: corLinha,
                        borderWidth: 2,
                        pointRadius: 4,
                        pointHoverRadius: 6,
                        tension: 0.2,
                        order: 1
                    },
                    {
                        type: 'bar',
                        label: apenasLiquidez ? 'Saldo Liquidez' : 'Saldo Geral',
                        data: saldos,
                        backgroundColor: saldos.map(v => v < 0 ? 'rgba(220, 53, 69, 0.82)' : corPrincipal),
                        borderRadius: 6,
                        maxBarThickness: 46,
                        order: 2
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label: context => {
                                if (context.dataset.type === 'line') return null;
                                return ` ${context.dataset.label}: ${formatarMoeda(context.raw)}`;
                            },
                            afterBody: items => {
                                if (!items.length) return '';
                                const idx = items[0].dataIndex;
                                const atual = saldos[idx];
                                const anterior = idx === 0 ? saldoBaseAnterior : saldos[idx - 1];
                                const diff = atual - anterior;
                                const sinal = diff > 0 ? '+' : '';
                                const pct = anterior !== 0
                                    ? ` (${sinal}${((diff / Math.abs(anterior)) * 100).toFixed(1).replace('.', ',')}%)`
                                    : '';

                                return [
                                    `─────────────────────`,
                                    `Variação vs. Mês Anterior: ${sinal}${formatarMoeda(diff)}${pct}`
                                ];
                            }
                        }
                    }
                },
                scales: {
                    y: {
                        ticks: { callback: valor => formatarMoeda(valor) }
                    }
                }
            }
        });

        renderizarTabelaMatrizContasMensal(chavesMeses, labels, apenasLiquidez);
        renderizarPosicaoDataEspecifica();

    }

    // =========================================================================
    // POSIÇÃO EM DATA ESPECÍFICA + MATRIZ MÊS A MÊS POR CONTA
    // =========================================================================
    function calcularSaldoContaAteData(conta, dataLimiteISO) {
        const movs = todasMovimentacoesCache.filter(m => m.conta && String(m.conta.id) === String(conta.id));
        if (movs.length === 0) return Number(conta.saldoAtual || 0);

        let saldo = 0;
        movs.forEach(m => {
            const dtISO = extrairDataISO(m.dataHora || m.dataMovimentacao || m.data);
            if (dtISO && dtISO <= dataLimiteISO) {
                const tipo = (m.tipoMovimentacao || m.tipo || 'SAIDA').toString().toUpperCase();
                const isEntrada = tipo === 'ENTRADA' || tipo === 'RECEITA';
                saldo += isEntrada ? Number(m.valor || 0) : -Number(m.valor || 0);
            }
        });
        return saldo;
    }

    function inicializarDataConsultaEvolucao() {
        const inputData = document.getElementById('evDataConsulta');
        if (!inputData) return;

        if (!inputData.value) {
            const agora = new Date();
            inputData.value = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
        }

        if (inputData.dataset.vinculado !== 'true') {
            inputData.addEventListener('change', renderizarPosicaoDataEspecifica);
            inputData.dataset.vinculado = 'true';
        }
    }

    function renderizarPosicaoDataEspecifica() {
        const tbody = document.getElementById('tabelaSaldoDataEspecifica');
        const inputData = document.getElementById('evDataConsulta');
        if (!tbody || !inputData) return;

        inicializarDataConsultaEvolucao();
        const dataAlvo = inputData.value;
        if (!dataAlvo || contasSistema.length === 0) return;

        const tiposLiquidez = ['CORRENTE', 'CONTA CORRENTE', 'POUPANCA', 'INVESTIMENTO', 'INVESTIMENTOS', 'DINHEIRO'];
        let totalGeral = 0;
        let totalLiquidez = 0;

        const linhas = contasSistema.map(conta => {
            const saldo = calcularSaldoContaAteData(conta, dataAlvo);
            const isLiq = tiposLiquidez.includes(normalizarTextoRel(conta.tipoConta));
            totalGeral += saldo;
            if (isLiq) totalLiquidez += saldo;
            return { nome: conta.nome, tipo: conta.tipoConta || 'Conta', saldo, isLiq };
        }).sort((a, b) => b.saldo - a.saldo);

        const elGeral = document.getElementById('evCardGeralData');
        const elLiq = document.getElementById('evCardLiquidezData');
        if (elGeral) {
            elGeral.textContent = formatarMoeda(totalGeral);
            elGeral.className = `fw-bold mb-0 mt-1 ${totalGeral >= 0 ? 'text-primary' : 'text-danger'}`;
        }
        if (elLiq) {
            elLiq.textContent = formatarMoeda(totalLiquidez);
            elLiq.className = `fw-bold mb-0 mt-1 ${totalLiquidez >= 0 ? 'text-info' : 'text-danger'}`;
        }

        tbody.innerHTML = '';
        linhas.forEach(item => {
            const pct = totalGeral !== 0 ? ((item.saldo / Math.abs(totalGeral)) * 100).toFixed(1).replace('.', ',') : '0,0';
            const badgeLiq = item.isLiq
                ? '<span class="badge bg-info-subtle text-info-emphasis ms-1" style="font-size: 0.68rem;">Liquidez</span>'
                : '';

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td class="fw-semibold text-dark">🏦 ${item.nome} ${badgeLiq}</td>
                <td class="small text-muted">${item.tipo}</td>
                <td class="text-end small text-muted">${pct}%</td>
                <td class="text-end fw-bold ${item.saldo >= 0 ? 'text-dark' : 'text-danger'} text-nowrap">${formatarMoeda(item.saldo)}</td>
            `;
            tbody.appendChild(tr);
        });
    }
    function renderizarTabelaMatrizContasMensal(chavesMeses, labelsMeses, apenasLiquidez) {
        const thead = document.getElementById('theadMatrizContasMensal');
        const tbody = document.getElementById('tbodyMatrizContasMensal');
        const tfoot = document.getElementById('tfootMatrizContasMensal');
        if (!thead || !tbody || !tfoot) return;

        const tiposLiquidez = ['CORRENTE', 'CONTA CORRENTE', 'POUPANCA', 'INVESTIMENTO', 'INVESTIMENTOS', 'DINHEIRO'];
        const contasAlvo = contasSistema
            .filter(c => !apenasLiquidez || tiposLiquidez.includes(normalizarTextoRel(c.tipoConta)))
            .sort((a, b) => a.nome.localeCompare(b.nome));

        thead.innerHTML = `
            <tr>
                <th class="text-nowrap" style="min-width: 170px;">Conta Bancária</th>
                ${labelsMeses.map(lbl => `<th class="text-end text-nowrap">${lbl}</th>`).join('')}
            </tr>
        `;

        tbody.innerHTML = '';
        const totaisPorMes = chavesMeses.map(() => 0);

        contasAlvo.forEach(conta => {
            const celulas = chavesMeses.map((ym, idx) => {
                const saldo = calcularSaldoContaAteData(conta, `${ym}-31`);
                totaisPorMes[idx] += saldo;
                const cor = saldo < 0 ? 'text-danger' : 'text-dark';
                return `<td class="text-end small ${cor} text-nowrap">${formatarMoeda(saldo)}</td>`;
            }).join('');

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td class="fw-semibold text-dark text-nowrap">🏦 ${conta.nome}</td>
                ${celulas}
            `;
            tbody.appendChild(tr);
        });

        tfoot.innerHTML = `
            <tr>
                <td class="text-nowrap">TOTAL CONSOLIDADO</td>
                ${totaisPorMes.map(tot => `<td class="text-end ${tot >= 0 ? 'text-primary' : 'text-danger'} text-nowrap">${formatarMoeda(tot)}</td>`).join('')}
            </tr>
        `;
    }


});
