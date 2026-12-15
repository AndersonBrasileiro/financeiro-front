document.addEventListener('DOMContentLoaded', () => {
    const token = localStorage.getItem('token_financas');

    if (!token) {
        window.location.href = 'index.html';
        return;
    }

    let listaDespesasAtual = [];

    function definirDataVencimentoHoje() {
        const inputVenc = document.getElementById('dataVencimento');
        if (!inputVenc) return;
        const agora = new Date();
        inputVenc.value = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
    }
    definirDataVencimentoHoje();

    function definirFiltroMesAtual() {
        const inputInicio = document.getElementById('filtroDataInicio');
        const inputFim = document.getElementById('filtroDataFim');
        if (!inputInicio || !inputFim) return;

        const agora = new Date();
        const ano = agora.getFullYear();
        const mes = agora.getMonth(); // 0 a 11

        const primeiroDia = `${ano}-${String(mes + 1).padStart(2, '0')}-01`;
        const ultimoDiaNum = new Date(ano, mes + 1, 0).getDate();
        const ultimoDia = `${ano}-${String(mes + 1).padStart(2, '0')}-${String(ultimoDiaNum).padStart(2, '0')}`;

        inputInicio.value = primeiroDia;
        inputFim.value = ultimoDia;
    }
    definirFiltroMesAtual();



    // Inicializa a tela
    carregarDropdownContas();
    carregarDropdownCategoriasReais();
    carregarDropdownCentros();
    listarLancamentosPagar();

    document.getElementById('checkReplicar')?.addEventListener('change', (e) => {
        const box = document.getElementById('boxOpcoesReplicar');
        if (box) box.classList.toggle('d-none', !e.target.checked);
    });

    // 1. CARREGA AS CONTAS EM ORDEM ALFABÉTICA (Formulário + Filtro)
    async function carregarDropdownContas() {
        const selectForm = document.getElementById('selectConta');
        const selectFiltro = document.getElementById('filtroConta');
        try {
            const response = await fetch(`${API_BASE_URL}/contas`, {
                method: 'GET',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (response.ok) {
                const contas = await response.json();
                contas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }));
                selectForm.innerHTML = '<option value="">-- Selecione a Conta --</option>';
                selectFiltro.innerHTML = '<option value="">Todas</option>';
                contas.forEach(c => {
                    selectForm.innerHTML += `<option value="${c.id}">${c.nome} (Saldo: R$ ${c.saldoAtual.toFixed(2)})</option>`;
                    selectFiltro.innerHTML += `<option value="${c.id}">${c.nome}</option>`;
                });
            }
        } catch (e) { console.error('Erro ao carregar contas', e); }
    }

    // Helper para identificar Categoria Pai em qualquer nomenclatura
    function obterCategoriaPai(categoria) {
        return categoria.categoriaPai || categoria.pai || categoria.categoriaPrincipal || null;
    }

    // 2. CARREGA APENAS AS CATEGORIAS ANALÍTICAS DE CUSTO EM ORDEM ALFABÉTICA (A-Z)
    async function carregarDropdownCategoriasReais() {
        const selectForm = document.getElementById('selectCategoria');
        const selectFiltro = document.getElementById('filtroCategoria');
        try {
            const response = await fetch(`${API_BASE_URL}/categorias`, {
                method: 'GET',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (response.ok) {
                const categorias = await response.json();

                const analiticasDespesa = categorias
                    .filter(cat => {
                        const valorFluxo = cat.fluxo || cat.tipo || 'DESPESA';
                        return valorFluxo.toString().toUpperCase() !== 'RECEITA' && Boolean(obterCategoriaPai(cat));
                    })
                    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }));

                selectForm.innerHTML = '<option value="">-- Selecione a Categoria --</option>';
                selectFiltro.innerHTML = '<option value="">Todas as Analíticas</option>';

                analiticasDespesa.forEach(cat => {
                    selectForm.innerHTML += `<option value="${cat.id}">${cat.nome}</option>`;
                    selectFiltro.innerHTML += `<option value="${cat.id}">${cat.nome}</option>`;
                });
            }
        } catch (e) { console.error('Erro ao carregar categorias', e); }
    }

    // 3. CARREGA OS CENTROS DE CUSTO EM ORDEM ALFABÉTICA (Formulário + Filtro)
    async function carregarDropdownCentros() {
        const selectForm = document.getElementById('selectCentroCusto');
        const selectFiltro = document.getElementById('filtroCentroCusto');
        try {
            const response = await fetch(`${API_BASE_URL}/centros-custo/filtrar?fluxo=DESPESA`, {
                method: 'GET',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (response.ok) {
                const centros = await response.json();
                centros.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }));
                selectForm.innerHTML = '<option value="">-- Selecione o Centro de Custo --</option>';
                selectFiltro.innerHTML = '<option value="">Todos</option>';
                centros.forEach(centro => {
                    selectForm.innerHTML += `<option value="${centro.id}">${centro.nome}</option>`;
                    selectFiltro.innerHTML += `<option value="${centro.id}">${centro.nome}</option>`;
                });
            }
        } catch (e) { console.error('Erro ao carregar centros de custo', e); }
    }

    // 4. SALVA OU ATUALIZA UMA DESPESA
    document.getElementById('formPagar').addEventListener('submit', async (event) => {
        event.preventDefault();

        const idEdicao = document.getElementById('lancamentoId').value;
        const descricao = document.getElementById('descricao').value;
        const valor = parseFloat(document.getElementById('valor').value);
        const dataVencimento = document.getElementById('dataVencimento').value;
        const contaId = document.getElementById('selectConta').value;
        const categoriaId = document.getElementById('selectCategoria').value;
        const centroCustoId = document.getElementById('selectCentroCusto').value;
        const pago = document.getElementById('pago').checked;
        const alerta = document.getElementById('mensagemAlerta');

        alerta.classList.add('d-none');

        const payload = {
            descricao,
            valor,
            dataVencimento,
            pago,
            dataPagamento: pago ? dataVencimento : null,
            tipoLancamento: "DESPESA",
            conta: { id: parseInt(contaId) },
            categoria: { id: parseInt(categoriaId) },
            centroCusto: centroCustoId ? { id: parseInt(centroCustoId) } : null
        };

        const replicar = !idEdicao && document.getElementById('checkReplicar')?.checked;
        const qtdParcelas = parseInt(document.getElementById('qtdParcelas')?.value || '2');
        const numerar = document.getElementById('checkNumerarParcelas')?.checked ?? true;

        const url = idEdicao
            ? `${API_BASE_URL}/lancamentos/${idEdicao}`
            : (replicar
                ? `${API_BASE_URL}/lancamentos/replicar?quantidade=${qtdParcelas}&numerar=${numerar}`
                : `${API_BASE_URL}/lancamentos`);
        const metodo = idEdicao ? 'PUT' : 'POST';

        try {
            const response = await fetch(url, {
                method: metodo,
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(payload)
            });

            if (response.ok) {
                exibirAlerta(
                    idEdicao ? 'Despesa alterada com sucesso!'
                        : (replicar ? `${qtdParcelas} despesas provisionadas com sucesso!` : 'Despesa cadastrada com sucesso!'),
                    'success'
                );
                resetarFormulario();
                carregarDropdownContas();
                listarLancamentosPagar();
            } else {
                const msg = await extrairMensagemErro(response, 'Operação não permitida pelo servidor.');
                exibirAlerta(`⚠️ ${msg}`, 'danger');
            }
        } catch (error) {
            console.error(error);
            exibirAlerta('Erro de comunicação com o servidor.', 'danger');
        }
    });
    // 5. EVENTOS DOS BOTÕES DE FILTRO, BAIXA INDIVIDUAL E BAIXA EM LOTE
    document.getElementById('btnAplicarFiltros').addEventListener('click', () => listarLancamentosPagar());
    document.getElementById('btnLimparFiltros').addEventListener('click', () => {
        document.getElementById('filtroDataInicio').value = '';
        document.getElementById('filtroDataFim').value = '';
        document.getElementById('filtroConta').value = '';
        document.getElementById('filtroCentroCusto').value = '';
        document.getElementById('filtroCategoria').value = '';
        document.getElementById('filtroStatus').value = '';
        listarLancamentosPagar();
    });
    document.getElementById('btnCancelarEdicao').addEventListener('click', resetarFormulario);

    // Baixa Individual
    document.getElementById('btnConfirmarBaixaModal').addEventListener('click', async () => {
        const id = document.getElementById('baixaLancamentoId').value;
        const dataPagamento = document.getElementById('baixaDataPagamento').value;
        if (!dataPagamento) {
            alert('Por favor, informe a data do pagamento.');
            return;
        }

        const url = `${API_BASE_URL}/lancamentos/${id}/baixar?dataPagamento=${dataPagamento}`;
        try {
            const response = await fetch(url, {
                method: 'PUT',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (response.ok) {
                const modalEl = document.getElementById('modalBaixa');
                const modalInstance = bootstrap.Modal.getInstance(modalEl);
                if (modalInstance) modalInstance.hide();

                exibirAlerta('Título baixado com sucesso!', 'success');
                carregarDropdownContas();
                listarLancamentosPagar();
            } else {
                const msg = await extrairMensagemErro(response, 'Falha no servidor.');
                alert(`⚠️ ${msg}`);
            }
        } catch (e) { console.error(e); }
    });

    // Controles da Seleção e Baixa em Lote
    document.getElementById('checkSelecionarTodos')?.addEventListener('change', (e) => {
        document.querySelectorAll('.check-item-lote').forEach(cb => {
            cb.checked = e.target.checked;
        });
        atualizarBarraLote();
    });

    document.getElementById('btnLimparSelecao')?.addEventListener('click', () => {
        document.querySelectorAll('.check-item-lote').forEach(cb => cb.checked = false);
        const checkTodos = document.getElementById('checkSelecionarTodos');
        if (checkTodos) checkTodos.checked = false;
        atualizarBarraLote();
    });

    document.querySelectorAll('input[name="modoDataLote"]').forEach(radio => {
        radio.addEventListener('change', (e) => {
            const boxUnica = document.getElementById('boxDataUnicaLote');
            if (boxUnica) boxUnica.classList.toggle('d-none', e.target.value !== 'UNICA');
        });
    });

    document.getElementById('btnAbrirModalBaixaLote')?.addEventListener('click', () => {
        const selecionados = obterItensSelecionados();
        if (selecionados.length === 0) return;

        const soma = selecionados.reduce((acc, item) => acc + item.valor, 0);
        document.getElementById('loteResumoQtd').textContent = `${selecionados.length} título(s) selecionado(s)`;
        document.getElementById('loteResumoValor').textContent = `Valor Total: ${formatarMoeda(soma)}`;

        document.getElementById('radioDataVencimento').checked = true;
        document.getElementById('boxDataUnicaLote').classList.add('d-none');
        document.getElementById('loteDataPagamentoUnica').value = new Date().toISOString().split('T')[0];

        new bootstrap.Modal(document.getElementById('modalBaixaLote')).show();
    });

    document.getElementById('btnConfirmarBaixaLoteModal')?.addEventListener('click', async () => {
        const selecionados = obterItensSelecionados();
        if (selecionados.length === 0) return;

        const modoData = document.querySelector('input[name="modoDataLote"]:checked')?.value;
        const dataUnica = document.getElementById('loteDataPagamentoUnica').value;

        if (modoData === 'UNICA' && !dataUnica) {
            alert('Por favor, informe a data única de pagamento.');
            return;
        }

        const ids = selecionados.map(item => item.id);
        const url = modoData === 'UNICA'
            ? `${API_BASE_URL}/lancamentos/baixar-lote?dataPagamento=${dataUnica}`
            : `${API_BASE_URL}/lancamentos/baixar-lote`;

        try {
            const response = await fetch(url, {
                method: 'PUT',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(ids)
            });

            if (response.ok) {
                const modalInstance = bootstrap.Modal.getInstance(document.getElementById('modalBaixaLote'));
                if (modalInstance) modalInstance.hide();

                exibirAlerta(`⚡ ${ids.length} título(s) baixado(s) em lote com sucesso!`, 'success');
                carregarDropdownContas();
                listarLancamentosPagar();
                window.scrollTo({ top: 0, behavior: 'smooth' });
            } else {
                const msg = await extrairMensagemErro(response, 'Falha ao processar baixa em lote.');
                alert(`⚠️ ${msg}`);
            }
        } catch (e) {
            console.error(e);
            alert('Erro de comunicação com o servidor.');
        }
    });

    function obterItensSelecionados() {
        const idsMarcados = Array.from(document.querySelectorAll('.check-item-lote:checked'))
            .map(cb => parseInt(cb.dataset.id));
        return listaDespesasAtual.filter(d => idsMarcados.includes(d.id));
    }

    function atualizarBarraLote() {
        const selecionados = obterItensSelecionados();
        const barra = document.getElementById('barraAcaoLote');
        if (!barra) return;

        if (selecionados.length === 0) {
            barra.classList.add('d-none');
        } else {
            const soma = selecionados.reduce((acc, item) => acc + item.valor, 0);
            document.getElementById('qtdSelecionados').textContent = selecionados.length;
            document.getElementById('valorTotalSelecionados').textContent = formatarMoeda(soma);
            barra.classList.remove('d-none');
        }

        const todosChecks = document.querySelectorAll('.check-item-lote');
        const checkTodos = document.getElementById('checkSelecionarTodos');
        if (checkTodos) {
            checkTodos.checked = todosChecks.length > 0 && selecionados.length === todosChecks.length;
        }
    }

    function formatarMoeda(valor) {
        return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valor);
    }

    function formatarNumero(valor) {
        return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(valor);
    }

    // 6. LISTA AS DESPESAS APLICANDO OS FILTROS + TOTALIZADOR EM ABERTO
    async function listarLancamentosPagar() {
        const tabela = document.getElementById('tabelaPagar');
        tabela.innerHTML = `<tr><td colspan="7" class="text-center text-muted py-4">Buscando lançamentos...</td></tr>`;

        const checkTodos = document.getElementById('checkSelecionarTodos');
        if (checkTodos) checkTodos.checked = false;
        document.getElementById('barraAcaoLote')?.classList.add('d-none');

        const params = new URLSearchParams({ tipo: 'DESPESA' });

        const dataInicio = document.getElementById('filtroDataInicio').value;
        const dataFim = document.getElementById('filtroDataFim').value;
        const contaId = document.getElementById('filtroConta').value;
        const centroCustoId = document.getElementById('filtroCentroCusto').value;
        const categoriaId = document.getElementById('filtroCategoria').value;
        const statusFiltro = document.getElementById('filtroStatus').value;

        if (dataInicio) params.append('dataInicio', dataInicio);
        if (dataFim) params.append('dataFim', dataFim);
        if (contaId) params.append('contaId', contaId);
        if (centroCustoId) params.append('centroCustoId', centroCustoId);
        if (categoriaId) params.append('categoriaId', categoriaId);

        try {
            let response = await fetch(`${API_BASE_URL}/lancamentos/filtrar?${params.toString()}`, {
                method: 'GET',
                headers: { 'Authorization': `Bearer ${token}` }
            });

            let despesas = [];

            if (response.ok) {
                despesas = await response.json();
            } else {
                const fallbackResp = await fetch(`${API_BASE_URL}/lancamentos`, {
                    method: 'GET',
                    headers: { 'Authorization': `Bearer ${token}` }
                });

                if (!fallbackResp.ok) {
                    tabela.innerHTML = `<tr><td colspan="7" class="text-center text-danger py-4">Erro ao carregar dados (HTTP ${fallbackResp.status}).</td></tr>`;
                    return;
                }

                const todos = await fallbackResp.json();
                despesas = todos.filter(l => {
                    if (l.tipoLancamento !== 'DESPESA') return false;
                    if (dataInicio && l.dataVencimento < dataInicio) return false;
                    if (dataFim && l.dataVencimento > dataFim) return false;
                    if (contaId && (!l.conta || l.conta.id != contaId)) return false;
                    if (centroCustoId && (!l.centroCusto || l.centroCusto.id != centroCustoId)) return false;
                    if (categoriaId && (!l.categoria || l.categoria.id != categoriaId)) return false;
                    return true;
                });
            }

            if (statusFiltro === 'ABERTO') {
                despesas = despesas.filter(l => !l.pago);
            } else if (statusFiltro === 'PAGO') {
                despesas = despesas.filter(l => l.pago);
            }

            // Ordena: 1º Data de vencimento crescente -> 2º Descrição (A-Z)
            despesas.sort((a, b) => {
                const dataA = (a.dataVencimento || '').toString();
                const dataB = (b.dataVencimento || '').toString();
                if (dataA !== dataB) {
                    return dataA.localeCompare(dataB);
                }
                return (a.descricao || '').localeCompare(b.descricao || '', 'pt-BR', { sensitivity: 'base' });
            });


            listaDespesasAtual = despesas;

            const somaEmAberto = despesas
                .filter(l => !l.pago)
                .reduce((acumulador, item) => acumulador + item.valor, 0);

            const elTotalAberto = document.getElementById('totalPagarAberto');
            if (elTotalAberto) {
                elTotalAberto.textContent = formatarMoeda(somaEmAberto);
            }

            tabela.innerHTML = '';

            if (despesas.length === 0) {
                tabela.innerHTML = `<tr><td colspan="7" class="text-center text-muted py-4">Nenhuma despesa encontrada para os filtros selecionados.</td></tr>`;
                return;
            }

            despesas.forEach(l => {
                const statusBadge = l.pago
                    ? `<span class="badge bg-success">Paga</span>${l.dataPagamento ? `<br><small class="text-muted" style="font-size:0.7rem;">em ${new Date(l.dataPagamento).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}</small>` : ''}`
                    : '<span class="badge bg-warning text-dark">Em Aberto</span>';

                const categoriaNome = l.categoria ? l.categoria.nome : 'N/A';
                const centroNome = l.centroCusto ? l.centroCusto.nome : 'Padrão';

                const colunaCheck = l.pago
                    ? `<span class="text-muted">—</span>`
                    : `<input class="form-check-input check-item-lote" type="checkbox" data-id="${l.id}">`;

                const botoesAcao = l.pago
                    ? `<button type="button" class="btn btn-sm border-0 text-warning p-1 btn-estornar" data-id="${l.id}" title="Estornar lançamento">
                        <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3"/></svg>
                       </button>`
                    : `
                        <div class="d-inline-flex align-items-center gap-1">
                            <button type="button" class="btn btn-sm border-0 text-success p-1 btn-baixar" data-id="${l.id}" title="Baixar título">
                                <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>
                            </button>
                            <button type="button" class="btn btn-sm border-0 text-primary p-1 btn-editar" data-id="${l.id}" title="Alterar título">
                                <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z"/></svg>
                            </button>
                            <button type="button" class="btn btn-sm border-0 text-danger p-1 btn-excluir" data-id="${l.id}" title="Excluir título">
                                <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0"/></svg>
                            </button>
                        </div>
                      `;

                const line = document.createElement('tr');
                line.innerHTML = `
                    <td class="text-center text-nowrap">${colunaCheck}</td>
                    <td class="text-nowrap small">${new Date(l.dataVencimento).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}</td>
                    <td>
                        <div class="fw-bold text-dark">${l.descricao}</div>
                        <small class="text-muted" style="font-size: 0.75rem;">📁 ${categoriaNome} • 🏢 ${centroNome}</small>
                    </td>
                    <td class="text-nowrap"><span class="badge bg-light text-dark border fw-normal">${l.conta ? l.conta.nome : 'N/A'}</span></td>
                    <td class="text-center text-nowrap">${statusBadge}</td>
                    <td class="text-end text-nowrap fw-bold text-danger small">- ${formatarNumero(l.valor)}</td>
                    <td class="text-center text-nowrap">${botoesAcao}</td>
                `;

                tabela.appendChild(line);
            });

            vincularEventosBotoes(despesas);

        } catch (e) {
            console.error(e);
            tabela.innerHTML = `<tr><td colspan="7" class="text-center text-danger py-4">Falha de conexão com a API.</td></tr>`;
        }
    }
    // 7. VINCULA EVENTOS DOS BOTÕES E CHECKBOXES DA TABELA
    function vincularEventosBotoes(despesas) {
        document.querySelectorAll('.check-item-lote').forEach(cb => {
            cb.addEventListener('change', atualizarBarraLote);
        });

        document.querySelectorAll('.btn-baixar').forEach(btn => {
            btn.addEventListener('click', () => {
                const item = despesas.find(d => d.id == btn.dataset.id);
                if (!item) return;

                document.getElementById('baixaLancamentoId').value = item.id;
                document.getElementById('baixaDescricao').textContent = item.descricao;
                document.getElementById('baixaValor').textContent = `Valor: R$ ${item.valor.toFixed(2)}`;
                document.getElementById('baixaDataPagamento').value = item.dataVencimento;

                const modalEl = document.getElementById('modalBaixa');
                const modal = new bootstrap.Modal(modalEl);
                modal.show();
            });
        });

        document.querySelectorAll('.btn-estornar').forEach(btn => {
            btn.addEventListener('click', async () => {
                if (!confirm('Deseja estornar este pagamento? O registro no extrato será removido e o saldo da conta recomposto.')) return;
                try {
                    const response = await fetch(`${API_BASE_URL}/lancamentos/${btn.dataset.id}/estornar`, {
                        method: 'PUT',
                        headers: { 'Authorization': `Bearer ${token}` }
                    });
                    if (response.ok) {
                        exibirAlerta('Título estornado com sucesso!', 'success');
                        carregarDropdownContas();
                        listarLancamentosPagar();
                    } else {
                        const msg = await extrairMensagemErro(response, 'Não foi possível estornar este título.');
                        exibirAlerta(`🔒 ${msg}`, 'danger');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                } catch (e) {
                    console.error(e);
                    exibirAlerta('Erro de rede ao tentar estornar.', 'danger');
                }
            });
        });

        document.querySelectorAll('.btn-excluir').forEach(btn => {
            btn.addEventListener('click', () => excluirLancamento(btn.dataset.id));
        });

        document.querySelectorAll('.btn-editar').forEach(btn => {
            btn.addEventListener('click', () => {
                const item = despesas.find(d => d.id == btn.dataset.id);
                if (item) carregarParaEdicao(item);
            });
        });
    }

    async function excluirLancamento(id) {
        if (!confirm('Tem certeza que deseja excluir esta despesa em aberto?')) return;
        try {
            const response = await fetch(`${API_BASE_URL}/lancamentos/${id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (response.ok) {
                exibirAlerta('Despesa excluída com sucesso!', 'success');
                listarLancamentosPagar();
            } else {
                const msg = await extrairMensagemErro(response, 'Não é permitido excluir este lançamento.');
                exibirAlerta(msg, 'danger');
            }
        } catch (e) { console.error(e); }
    }

    function carregarParaEdicao(item) {
        document.getElementById('lancamentoId').value = item.id;
        document.getElementById('descricao').value = item.descricao;
        document.getElementById('valor').value = item.valor;
        document.getElementById('dataVencimento').value = item.dataVencimento;
        document.getElementById('selectConta').value = item.conta ? item.conta.id : '';
        document.getElementById('selectCentroCusto').value = item.centroCusto ? item.centroCusto.id : '';
        document.getElementById('selectCategoria').value = item.categoria ? item.categoria.id : '';

        document.getElementById('tituloFormulario').textContent = `Editando Despesa #${item.id}`;
        document.getElementById('btnSalvarPagar').textContent = 'Salvar Alterações';
        document.getElementById('btnCancelarEdicao').classList.remove('d-none');
        document.getElementById('boxCheckPago').classList.add('d-none');
        document.getElementById('checkReplicar')?.closest('.col-12')?.classList.add('d-none');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function resetarFormulario() {
        document.getElementById('formPagar').reset();
        definirDataVencimentoHoje();
        document.getElementById('lancamentoId').value = '';
        document.getElementById('tituloFormulario').textContent = 'Nova Despesa';
        document.getElementById('btnSalvarPagar').textContent = 'Salvar Despesa';
        document.getElementById('btnCancelarEdicao').classList.add('d-none');
        document.getElementById('boxCheckPago').classList.remove('d-none');
        document.getElementById('checkReplicar')?.closest('.col-12')?.classList.remove('d-none');
        document.getElementById('boxOpcoesReplicar')?.classList.add('d-none');
    }

    function exibirAlerta(texto, tipo) {
        const alerta = document.getElementById('mensagemAlerta');
        alerta.textContent = texto;
        alerta.className = `alert alert-${tipo} small`;
        alerta.classList.remove('d-none');
    }

    async function extrairMensagemErro(response, padrao) {
        const texto = await response.text().catch(() => '');
        if (!texto) return padrao;
        try {
            const json = JSON.parse(texto);
            return json.mensagem || json.message || json.erro || json.error || padrao;
        } catch (e) {
            return texto;
        }
    }
});
