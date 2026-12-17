document.addEventListener('DOMContentLoaded', () => {
    const urlParams = new URLSearchParams(window.location.search);
    const tokenRecuperacao = urlParams.get('token');

    if (tokenRecuperacao && typeof bootstrap !== 'undefined') {
        const modalRedefinir = new bootstrap.Modal(document.getElementById('modalRedefinirSenha'));
        modalRedefinir.show();
    }

    // 1. LOGIN PADRÃO
    document.getElementById('formLogin').addEventListener('submit', async (event) => {
        event.preventDefault();

        const email = document.getElementById('email').value;
        const senha = document.getElementById('senha').value;
        const msgErro = document.getElementById('mensagemErro');
        const msgSucesso = document.getElementById('mensagemSucesso');

        msgErro.classList.add('d-none');
        msgSucesso.classList.add('d-none');

        try {
            const response = await fetch(`${API_BASE_URL}/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, senha })
            });

            if (response.ok) {
                const data = await response.json();
                localStorage.setItem('token_financas', data.token);
                window.location.href = 'dashboard.html';
            } else {
                const erroData = await response.json().catch(() => ({}));
                msgErro.textContent = erroData.mensagem || 'E-mail ou senha inválidos.';
                msgErro.classList.remove('d-none');
            }
        } catch (error) {
            msgErro.textContent = 'Erro ao conectar com o servidor. Tente novamente em instantes.';
            msgErro.classList.remove('d-none');
        }
    });

    // 2. ABRIR MODAL "ESQUECI MINHA SENHA"
    document.getElementById('linkEsqueciSenha')?.addEventListener('click', (e) => {
        e.preventDefault();
        const emailDigitado = document.getElementById('email').value;
        if (emailDigitado) {
            document.getElementById('emailRecuperacao').value = emailDigitado;
        }
        document.getElementById('alertaRecuperacao').classList.add('d-none');
        new bootstrap.Modal(document.getElementById('modalEsqueciSenha')).show();
    });

    // 3. ENVIAR SOLICITAÇÃO DE RECUPERAÇÃO DE SENHA
    document.getElementById('formEsqueciSenha')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('emailRecuperacao').value.trim();
        const alerta = document.getElementById('alertaRecuperacao');
        const btn = document.getElementById('btnEnviarRecuperacao');

        alerta.classList.add('d-none');
        btn.disabled = true;
        btn.textContent = 'Enviando...';

        try {
            const resp = await fetch(`${API_BASE_URL}/auth/esqueci-senha`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email })
            });

            const data = await resp.json().catch(() => ({}));
            if (resp.ok) {
                alerta.className = 'alert alert-success small mt-2 mb-0';
                alerta.textContent = data.mensagem || 'Verifique sua caixa de entrada (e spam) para redefinir sua senha.';
            } else {
                alerta.className = 'alert alert-danger small mt-2 mb-0';
                alerta.textContent = data.mensagem || 'Não foi possível enviar o e-mail de recuperação.';
            }
            alerta.classList.remove('d-none');
        } catch (err) {
            alerta.className = 'alert alert-danger small mt-2 mb-0';
            alerta.textContent = 'Erro de comunicação com o servidor.';
            alerta.classList.remove('d-none');
        } finally {
            btn.disabled = false;
            btn.textContent = 'Enviar Link de Recuperação';
        }
    });

    // 4. SALVAR NOVA SENHA REDEFINIDA
    document.getElementById('formRedefinirSenha')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const novaSenha = document.getElementById('novaSenha').value;
        const confirmarNovaSenha = document.getElementById('confirmarNovaSenha').value;
        const alerta = document.getElementById('alertaRedefinir');
        const btn = document.getElementById('btnSalvarNovaSenha');

        alerta.classList.add('d-none');

        if (novaSenha !== confirmarNovaSenha) {
            alerta.className = 'alert alert-danger small mt-2 mb-0';
            alerta.textContent = 'As senhas digitadas não conferem.';
            alerta.classList.remove('d-none');
            return;
        }

        btn.disabled = true;
        btn.textContent = 'Salvando...';

        try {
            const resp = await fetch(`${API_BASE_URL}/auth/redefinir-senha`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token: tokenRecuperacao, novaSenha })
            });

            const data = await resp.json().catch(() => ({}));
            if (resp.ok) {
                const modalEl = document.getElementById('modalRedefinirSenha');
                bootstrap.Modal.getInstance(modalEl)?.hide();

                window.history.replaceState({}, document.title, window.location.pathname);

                const msgSucesso = document.getElementById('mensagemSucesso');
                msgSucesso.textContent = data.mensagem || 'Senha atualizada com sucesso! Faça login abaixo.';
                msgSucesso.classList.remove('d-none');
            } else {
                alerta.className = 'alert alert-danger small mt-2 mb-0';
                alerta.textContent = data.mensagem || 'Link inválido ou expirado.';
                alerta.classList.remove('d-none');
            }
        } catch (err) {
            alerta.className = 'alert alert-danger small mt-2 mb-0';
            alerta.textContent = 'Erro de comunicação com o servidor.';
            alerta.classList.remove('d-none');
        } finally {
            btn.disabled = false;
            btn.textContent = 'Salvar Nova Senha';
        }
    });
});
