document.addEventListener('DOMContentLoaded', () => {
    const token = localStorage.getItem('token_financas');

    if (!token) {
        window.location.href = 'index.html';
        return;
    }

    let contasCache = [];
    let idEmEdicao = null;
    let idContaFechamento = null;

    const formConta = document.getElementById('formConta');
    const inputSaldoInicial = document.getElementById('saldoInicial');
    const btnSubmit = formConta.querySelector('button[type="submit"]');
    const textoOriginalBtn = btnSubmit ? btnSubmit.innerHTML : 'Salvar Conta';

    const btnCancelarEdicao = document.createElement('button');
    btnCancelarEdicao.type = 'button';
    btnCancelarEdicao.className = 'btn btn-outline-secondary ms-2 d-none';
    btnCancelarEdicao.textContent = 'Cancelar Edição';
    if (btnSubmit) {
        btnSubmit.insertAdjacentElement('afterend', btnCancelarEdicao);
    }

    btnCancelarEdicao.addEventListener('click', resetarModoEdicao);

    criarModalFechamento();
    listarContas();

    function resetarModoEdicao() {
        idEmEdicao = null;
        formConta.reset();
        if (inputSaldoInicial) inputSaldoInicial.disabled = false;
        if (btnSubmit) btnSubmit.innerHTML = textoOriginalBtn;
        btnCancelarEdicao.classList.add('d-none');
    }

    // CRIA O MODAL BOOTSTRAP DE FECHAMENTO / CONCILIAÇÃO DINAMICAMENTE
    function criarModalFechamento() {
        if (document.getElementById('modalFechamentoConta')) return;

        const modalHtml = `
        <div class="modal fade" id="modalFechamentoConta" tabindex="-1" aria-hidden="true">
            <div class="modal-dialog modal-dialog-centered">
                <div class="modal-content border-0 shadow">
                    <div class="modal-header bg-dark text-white">
                        <h5 class="modal-title">🔒 Fechamento / Conciliação de Conta</h5>
                        <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Fechar"></button>
                    </div>
                    <div class="modal-body">
                        <p class="mb-2">Conta: <strong id="nomeContaFechamento"></strong></p>
                        <p class="small text-muted mb-3">
                            Ao definir uma data de fechamento, o sistema bloqueará qualquer baixa, estorno ou movimentação com data anterior ou igual a ela, protegendo o saldo já conciliado.
                        </p>
                        <div class="mb-3">
                            <label for="inputDataFechamento" class="form-label fw-bold">Fechar movimentações até:</label>
                            <input type="date" id="inputDataFechamento" class="form-control">
                        </div>
                    </div>
                    <div class="modal-footer justify-content-between">
                        <button type="button" id="btnReabrirConta" class="btn btn-outline-warning d-none">
                            🔓 Reabrir Período (Remover Trava)
                        </button>
                        <div class="ms-auto">
                            <button type="button" class="btn btn-secondary me-1" data-bs-dismiss="modal">Cancelar</button>
                            <button type="button" id="btnSalvarFechamento" class="btn btn-success">Salvar Fechamento</button>
                        </div>
                    </div>
                </div>
            </div>
        </div>`;

        document.body.insertAdjacentHTML('beforeend', modalHtml);

        document.getElementById('btnSalvarFechamento').addEventListener('click', async () => {
            const dataEscolhida = document.getElementById('inputDataFechamento').value;
            if (!dataEscolhida) {
                alert('Selecione uma data válida para fechar o período.');
                return;
            }
            await enviarFechamento(idContaFechamento, dataEscolhida);
        });

        document.getElementById('btnReabrirConta').addEventListener('click', async () => {
            if (!confirm('Deseja realmente reabrir o período desta conta? Isso permitirá lançamentos e estornos retroativos novamente.')) {
                return;
            }
            await enviarFechamento(idContaFechamento, null);
        });
    }

    function abrirModalFechamento(id) {
        const conta = contasCache.find(c => c.id === id);
        if (!conta) return;

        idContaFechamento = id;
        document.getElementById('nomeContaFechamento').textContent = `${conta.nome} (Saldo atual: ${formatarMoeda(conta.saldoAtual)})`;

        const dataAtualFechamento = extrairDataISO(conta.dataFechamento);
        const hojeISO = new Date().toISOString().split('T').at(0);

        document.getElementById('inputDataFechamento').value = dataAtualFechamento || hojeISO;

        const btnReabrir = document.getElementById('btnReabrirConta');
        if (dataAtualFechamento) {
            btnReabrir.classList.remove('d-none');
        } else {
            btnReabrir.classList.add('d-none');
        }

        const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('modalFechamentoConta'));
        modal.show();
    }
    async function enviarFechamento(id, dataFechamentoISO) {
        const alerta = document.getElementById('mensagemAlerta');
        alerta.classList.add('d-none');

        try {
            const response = await fetch(`${API_BASE_URL}/contas/${id}/fechamento`, {
                method: 'PUT',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ dataFechamento: dataFechamentoISO })
            });

            const modalEl = document.getElementById('modalFechamentoConta');
            bootstrap.Modal.getInstance(modalEl)?.hide();

            if (response.ok) {
                alerta.textContent = dataFechamentoISO
                    ? `Período fechado até ${formatarDataBR(dataFechamentoISO)} com sucesso!`
                    : 'Período da conta reaberto com sucesso!';
                alerta.classList.remove('d-none', 'alert-danger');
                alerta.classList.add('alert-success');
                listarContas();
            } else {
                const err = await response.json().catch(() => ({}));
                alerta.textContent = err.mensagem || err.message || 'Erro ao atualizar data de fechamento.';
                alerta.classList.remove('d-none', 'alert-success');
                alerta.classList.add('alert-danger');
            }
        } catch (error) {
            alerta.textContent = 'Erro de conexão com o servidor.';
            alerta.classList.remove('d-none', 'alert-success');
            alerta.classList.add('alert-danger');
        }
    }

    // 1. CADASTRAR OU ATUALIZAR CONTA (POST / PUT)
    formConta.addEventListener('submit', async (event) => {
        event.preventDefault();

        const nome = document.getElementById('nomeConta').value.trim();
        const tipoConta = document.getElementById('tipoConta').value;
        const saldoInicial = parseFloat(inputSaldoInicial.value) || 0;
        const alerta = document.getElementById('mensagemAlerta');

        alerta.classList.add('d-none');

        const url = idEmEdicao ? `${API_BASE_URL}/contas/${idEmEdicao}` : `${API_BASE_URL}/contas`;
        const metodo = idEmEdicao ? 'PUT' : 'POST';

        const payload = idEmEdicao
            ? { nome, tipoConta }
            : { nome, tipoConta, saldoInicial, javaMoeda: { id: 1 } };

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
                alerta.textContent = idEmEdicao
                    ? 'Conta bancária atualizada com sucesso!'
                    : 'Conta cadastrada com sucesso!';
                alerta.classList.remove('d-none', 'alert-danger');
                alerta.classList.add('alert-success');

                resetarModoEdicao();
                listarContas();
            } else {
                const erroData = await response.json().catch(() => ({}));
                alerta.textContent = erroData.mensagem || erroData.message || `Erro ao salvar a conta (HTTP ${response.status}).`;
                alerta.classList.remove('d-none', 'alert-success');
                alerta.classList.add('alert-danger');
            }
        } catch (error) {
            alerta.textContent = 'Erro de conexão com o servidor.';
            alerta.classList.remove('d-none', 'alert-success');
            alerta.classList.add('alert-danger');
        }
    });
    // 2. LISTAR CONTAS NA TABELA
    async function listarContas() {
        const tabela = document.getElementById('tabelaContas');

        try {
            const response = await fetch(`${API_BASE_URL}/contas`, {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            });

            if (response.status === 401 || response.status === 403) {
                localStorage.removeItem('token_financas');
                window.location.href = 'index.html';
                return;
            }

            if (response.ok) {
                contasCache = await response.json();
                contasCache.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }));
                tabela.innerHTML = '';

                if (contasCache.length === 0) {
                    tabela.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">Nenhuma conta cadastrada para este usuário.</td></tr>`;
                    return;
                }

                contasCache.forEach(conta => {
                    const dataFechamentoISO = extrairDataISO(conta.dataFechamento);
                    const badgeStatus = dataFechamentoISO
                        ? `<span class="badge bg-warning text-dark ms-2" title="Bloqueada para movimentações até esta data">🔒 Fechada até ${formatarDataBR(dataFechamentoISO)}</span>`
                        : `<span class="badge bg-success-subtle text-success border border-success-subtle ms-2">🔓 Aberta</span>`;

                    const btnFechamentoClasse = dataFechamentoISO ? 'btn-warning' : 'btn-outline-secondary';
                    const btnFechamentoTitulo = dataFechamentoISO ? 'Alterar data ou reabrir período' : 'Fechar/Conciliar período até uma data';

                    const linha = document.createElement('tr');
                    linha.innerHTML = `
                        <td><span class="badge bg-secondary">${conta.id}</span></td>
                        <td class="fw-bold text-dark">${conta.nome} ${badgeStatus}</td>
                        <td class="text-nowrap"><span class="badge bg-light text-dark border">${conta.tipoConta}</span></td>
                        <td class="text-end fw-bold text-primary text-nowrap">${formatarMoeda(conta.saldoAtual)}</td>
                        <td class="text-center text-nowrap" style="width: 1%; white-space: nowrap;">
                            <div class="d-inline-flex gap-1">
                                <button class="btn btn-sm ${btnFechamentoClasse} btn-fechar-conta" data-id="${conta.id}" title="${btnFechamentoTitulo}">🔒</button>
                                <button class="btn btn-sm btn-outline-primary btn-editar-conta" data-id="${conta.id}" title="Editar conta">✏️</button>
                                <button class="btn btn-sm btn-outline-danger btn-excluir-conta" data-id="${conta.id}" data-nome="${conta.nome}" title="Excluir conta">🗑️</button>
                            </div>
                        </td>
                    `;
                    tabela.appendChild(linha);
                });

                document.querySelectorAll('.btn-fechar-conta').forEach(btn => {
                    btn.addEventListener('click', () => abrirModalFechamento(parseInt(btn.dataset.id)));
                });

                document.querySelectorAll('.btn-editar-conta').forEach(btn => {
                    btn.addEventListener('click', () => iniciarEdicao(parseInt(btn.dataset.id)));
                });

                document.querySelectorAll('.btn-excluir-conta').forEach(btn => {
                    btn.addEventListener('click', () => excluirConta(parseInt(btn.dataset.id), btn.dataset.nome));
                });
            } else {
                tabela.innerHTML = `<tr><td colspan="5" class="text-center text-danger">Erro ao carregar contas do banco de dados.</td></tr>`;
            }
        } catch (error) {
            tabela.innerHTML = `<tr><td colspan="5" class="text-center text-danger">Erro de comunicação com o backend.</td></tr>`;
        }
    }

    function iniciarEdicao(id) {
        const conta = contasCache.find(c => c.id === id);
        if (!conta) return;

        idEmEdicao = id;
        document.getElementById('nomeConta').value = conta.nome;
        document.getElementById('tipoConta').value = conta.tipoConta;

        if (inputSaldoInicial) {
            inputSaldoInicial.value = conta.saldoInicial ?? conta.saldoAtual;
            inputSaldoInicial.disabled = true;
        }

        if (btnSubmit) btnSubmit.innerHTML = 'Atualizar Conta';
        btnCancelarEdicao.classList.remove('d-none');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    async function excluirConta(id, nome) {
        if (!confirm(`Deseja realmente excluir a conta "${nome}"?\n\nObservação: Contas com lançamentos ou movimentações no extrato não podem ser excluídas.`)) {
            return;
        }

        const alerta = document.getElementById('mensagemAlerta');
        alerta.classList.add('d-none');

        try {
            const response = await fetch(`${API_BASE_URL}/contas/${id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (response.ok) {
                alerta.textContent = `Conta "${nome}" excluída com sucesso!`;
                alerta.classList.remove('d-none', 'alert-danger');
                alerta.classList.add('alert-success');
                listarContas();
            } else {
                const err = await response.json().catch(() => ({}));
                alerta.textContent = err.mensagem || err.message || `Não foi possível excluir a conta (HTTP ${response.status}).`;
                alerta.classList.remove('d-none', 'alert-success');
                alerta.classList.add('alert-danger');
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }
        } catch (error) {
            alerta.textContent = 'Erro de conexão ao tentar excluir a conta.';
            alerta.classList.remove('d-none', 'alert-success');
            alerta.classList.add('alert-danger');
        }
    }

    function extrairDataISO(dataBruta) {
        if (!dataBruta) return '';
        if (Array.isArray(dataBruta)) {
            const [ano, mes, dia] = dataBruta;
            return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
        }
        return dataBruta.toString().split('T').at(0);
    }

    function formatarDataBR(dataISO) {
        if (!dataISO) return '';
        const [ano, mes, dia] = dataISO.split('-');
        return `${dia}/${mes}/${ano}`;
    }

    document.getElementById('btnSair')?.addEventListener('click', () => {
        localStorage.removeItem('token_financas');
        window.location.href = 'index.html';
    });

    function formatarMoeda(valor) {
        return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valor);
    }
});
// 2. LISTAR CONTAS NA TABELA
async function listarContas() {
    const tabela = document.getElementById('tabelaContas');

    try {
        const response = await fetch(`${API_BASE_URL}/contas`, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            }
        });

        if (response.status === 401 || response.status === 403) {
            localStorage.removeItem('token_financas');
            window.location.href = 'index.html';
            return;
        }

        if (response.ok) {
            contasCache = await response.json();
            contasCache.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }));
            tabela.innerHTML = '';

            if (contasCache.length === 0) {
                tabela.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">Nenhuma conta cadastrada para este usuário.</td></tr>`;
                return;
            }

            const svgCadeadoFechado = `<svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"/></svg>`;
            const svgCadeadoAberto = `<svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M13.5 10.5V6.75a4.5 4.5 0 119 0v3.75M3.75 21.75h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H3.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"/></svg>`;
            const svgEditar = `<svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z"/></svg>`;
            const svgExcluir = `<svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0"/></svg>`;

            contasCache.forEach(conta => {
                const dataFechamentoISO = extrairDataISO(conta.dataFechamento);
                const badgeStatus = dataFechamentoISO
                    ? `<span class="badge bg-warning text-dark ms-2" title="Bloqueada para movimentações até esta data">🔒 Fechada até ${formatarDataBR(dataFechamentoISO)}</span>`
                    : `<span class="badge bg-success-subtle text-success border border-success-subtle ms-2">🔓 Aberta</span>`;

                const btnFechamentoCor = dataFechamentoISO ? 'text-warning' : 'text-secondary';
                const btnFechamentoIcone = dataFechamentoISO ? svgCadeadoFechado : svgCadeadoAberto;
                const btnFechamentoTitulo = dataFechamentoISO ? 'Alterar data ou reabrir período' : 'Fechar/Conciliar período até uma data';

                const linha = document.createElement('tr');
                linha.innerHTML = `
                        <td><span class="badge bg-secondary">${conta.id}</span></td>
                        <td class="fw-bold text-dark">${conta.nome} ${badgeStatus}</td>
                        <td class="text-nowrap"><span class="badge bg-light text-dark border">${conta.tipoConta}</span></td>
                        <td class="text-end fw-bold text-primary text-nowrap">${formatarMoeda(conta.saldoAtual)}</td>
                        <td class="text-center text-nowrap" style="width: 1%; white-space: nowrap;">
                            <div class="d-inline-flex align-items-center gap-1">
                                <button type="button" class="btn btn-sm border-0 ${btnFechamentoCor} p-1 btn-fechar-conta" data-id="${conta.id}" title="${btnFechamentoTitulo}">${btnFechamentoIcone}</button>
                                <button type="button" class="btn btn-sm border-0 text-primary p-1 btn-editar-conta" data-id="${conta.id}" title="Editar conta">${svgEditar}</button>
                                <button type="button" class="btn btn-sm border-0 text-danger p-1 btn-excluir-conta" data-id="${conta.id}" data-nome="${conta.nome}" title="Excluir conta">${svgExcluir}</button>
                            </div>
                        </td>
                    `;
                tabela.appendChild(linha);
            });

            document.querySelectorAll('.btn-fechar-conta').forEach(btn => {
                btn.addEventListener('click', () => abrirModalFechamento(parseInt(btn.dataset.id)));
            });

            document.querySelectorAll('.btn-editar-conta').forEach(btn => {
                btn.addEventListener('click', () => iniciarEdicao(parseInt(btn.dataset.id)));
            });

            document.querySelectorAll('.btn-excluir-conta').forEach(btn => {
                btn.addEventListener('click', () => excluirConta(parseInt(btn.dataset.id), btn.dataset.nome));
            });
        } else {
            tabela.innerHTML = `<tr><td colspan="5" class="text-center text-danger">Erro ao carregar contas do banco de dados.</td></tr>`;
        }
    } catch (error) {
        tabela.innerHTML = `<tr><td colspan="5" class="text-center text-danger">Erro de comunicação com o backend.</td></tr>`;
    }
}

function iniciarEdicao(id) {
    const conta = contasCache.find(c => c.id === id);
    if (!conta) return;

    idEmEdicao = id;
    document.getElementById('nomeConta').value = conta.nome;
    document.getElementById('tipoConta').value = conta.tipoConta;

    if (inputSaldoInicial) {
        inputSaldoInicial.value = conta.saldoInicial ?? conta.saldoAtual;
        inputSaldoInicial.disabled = true;
    }

    if (btnSubmit) btnSubmit.innerHTML = 'Atualizar Conta';
    btnCancelarEdicao.classList.remove('d-none');
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function excluirConta(id, nome) {
    if (!confirm(`Deseja realmente excluir a conta "${nome}"?\n\nObservação: Contas com lançamentos ou movimentações no extrato não podem ser excluídas.`)) {
        return;
    }

    const alerta = document.getElementById('mensagemAlerta');
    alerta.classList.add('d-none');

    try {
        const response = await fetch(`${API_BASE_URL}/contas/${id}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
        });

        if (response.ok) {
            alerta.textContent = `Conta "${nome}" excluída com sucesso!`;
            alerta.classList.remove('d-none', 'alert-danger');
            alerta.classList.add('alert-success');
            listarContas();
        } else {
            const err = await response.json().catch(() => ({}));
            alerta.textContent = err.mensagem || err.message || `Não foi possível excluir a conta (HTTP ${response.status}).`;
            alerta.classList.remove('d-none', 'alert-success');
            alerta.classList.add('alert-danger');
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    } catch (error) {
        alerta.textContent = 'Erro de conexão ao tentar excluir a conta.';
        alerta.classList.remove('d-none', 'alert-success');
        alerta.classList.add('alert-danger');
    }
}

function extrairDataISO(dataBruta) {
    if (!dataBruta) return '';
    if (Array.isArray(dataBruta)) {
        const [ano, mes, dia] = dataBruta;
        return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    }
    return dataBruta.toString().split('T').at(0);
}

function formatarDataBR(dataISO) {
    if (!dataISO) return '';
    const [ano, mes, dia] = dataISO.split('-');
    return `${dia}/${mes}/${ano}`;
}

document.getElementById('btnSair')?.addEventListener('click', () => {
    localStorage.removeItem('token_financas');
    window.location.href = 'index.html';
});

function formatarMoeda(valor) {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valor);
}
});