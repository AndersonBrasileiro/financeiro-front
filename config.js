// Configuração central da URL da API (Produção Saldus + Fallback Vercel/Local)
const API_BASE_URL = window.location.hostname.endsWith('saldus.app.br')
    ? 'https://fin.saldus.app.br/api'
    : 'https://financeiro-api-11dj.onrender.com/api';