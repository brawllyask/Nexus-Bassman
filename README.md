# 🌐 Concentrador de URLs & Gerenciador de Favoritos

Uma aplicação moderna, rápida e completa para organizar, salvar, pesquisar e categorizar todos os seus links e recursos importantes em um painel pessoal elegante.

Desenvolvido com **Python (FastAPI)**, **SQLite** e um **Frontend Responsivo** com suporte a temas Claro/Escuro.

---

## 🚀 Como Iniciar Rápido

### Opção 1: Pelo arquivo executável (.bat ou .ps1)
- Dê dois cliques em `iniciar.bat` (ou execute `iniciar.ps1` no PowerShell).
- O navegador abrirá automaticamente em `http://localhost:8000`.

### Opção 2: Linha de comando
```bash
cd concentrador_urls
pip install -r requirements.txt
python app.py
```
Acesse no navegador: **[http://localhost:8000](http://localhost:8000)**  
Documentação interativa da API (Swagger): **[http://localhost:8000/docs](http://localhost:8000/docs)**

---

## ✨ Funcionalidades Principais

1. **Dashboard Visual com Visualização Dupla**:
   - Alterne entre visualização em **Grade (Cards)** ou **Lista Compacta**.
   - Favicons automáticos de cada domínio.

2. **Busca Rápida Instantânea & Atalhos**:
   - Digite para filtrar em tempo real por título, URL, descrição ou tags.
   - Pressione `Ctrl + K` ou `/` a qualquer momento para ir direto à barra de busca.
   - Tecla `Esc` fecha qualquer modal aberto.

3. **Pastas / Categorias Personalizadas**:
   - Crie, edite e organize pastas com cores de destaque personalizadas.
   - Contador de links por pasta em tempo real.

4. **Tags Dinâmicas**:
   - Atribua múltiplas tags separadas por vírgula (`#python`, `#dev`, `#artigos`).
   - Nuvem de tags na barra lateral para filtrar com 1 clique.

5. **Preenchimento Automático Inteligente (Auto-scraping)**:
   - Cole a URL e clique em **"⚡ Auto"** — o sistema busca automaticamente o título da página e a descrição meta direto da web.

6. **Contador de Cliques & Estatísticas**:
   - Cada vez que você acessa ou clica no link, a métrica de acessos é incrementada.
   - Filtro "Mais Acessados 🔥" para encontrar seus links mais frequentes.

7. **Importação e Exportação**:
   - **Exportar Backup JSON**: Salva todo o banco de dados em formato legível.
   - **Exportar Favoritos (HTML)**: Gera um arquivo no padrão *Netscape Bookmarks* compatível com Google Chrome, Microsoft Edge, Mozilla Firefox, Brave e Safari.
   - **Importar**: Arraste e solte o arquivo de favoritos do seu navegador ou backup JSON para importar centenas de links e pastas de uma só vez.

8. **Modo Escuro / Claro**:
   - Alternância instantânea com salvamento da preferência no navegador.

9. **Redirecionador Curto Embutido**:
   - Acesse `http://localhost:8000/go/{id}` para redirecionar instantaneamente para a URL de destino contabilizando o acesso.

---

## 📁 Estrutura de Arquivos

```
concentrador_urls/
├── app.py                  # Servidor FastAPI com banco SQLite e API REST
├── requirements.txt        # Dependências do Python (fastapi, uvicorn, etc.)
├── iniciar.bat             # Atalho para iniciar com 1 clique no Windows
├── iniciar.ps1             # Script PowerShell para inicialização
├── README.md               # Esta documentação
└── static/
    ├── index.html          # Interface do Dashboard
    ├── style.css           # Estilos modernos, variáveis e modo escuro/claro
    └── app.js              # Lógica reativa em JavaScript puro
```
