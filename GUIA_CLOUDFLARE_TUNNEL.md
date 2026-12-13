# 🌐 Guia Completo: Cloudflare Tunnel para o Concentrador de URLs

O **Cloudflare Tunnel** conecta sua aplicação local (`http://localhost:8000`) diretamente aos servidores globais da Cloudflare através de um túnel criptografado e seguro de saída (outbound).

**Principais vantagens:**
- ✅ **Zero portas abertas:** Não precisa mexer no roteador nem fazer port-forward.
- ✅ **HTTPS automático:** Certificado SSL/TLS gratuito da Cloudflare.
- ✅ **Acesso universal:** Acesse do seu celular (4G/5G), notebook ou de qualquer lugar do mundo.
- ✅ **Seu IP fica 100% oculto:** Ninguém na internet vê o IP da sua casa.

---

## ⚡ Método 1: Acesso Imediato (Sem Conta e Sem Domínio)

Já deixamos o executável `cloudflared.exe` baixado e configurado na pasta do seu projeto!

### Como usar agora:
1. Dê dois cliques no arquivo:
   👉 **`iniciar_com_internet.bat`**
2. Ele vai:
   - Iniciar o servidor Python FastAPI.
   - Abrir o túnel seguro da Cloudflare.
   - Exibir na tela um link público HTTPS como este:  
     `https://exemplo-palavra-aleatoria.trycloudflare.com`
   - O link é **automaticamente copiado para a sua área de transferência**.
3. Abra esse link no navegador do seu **celular ou de qualquer outro aparelho**. Seu concentrador de URLs estará funcionando instantaneamente!
4. Para fechar, basta pressionar qualquer tecla na janela do terminal.

---

## 🔒 Método 2: Domínio Fixo Permanente com Tela de Login (Recomendado para uso a longo prazo)

Se você tem (ou quer registrar) um domínio próprio (ex: `meusite.com` ou `ariovaldo.com.br`) na Cloudflare, você pode ter uma URL fixa (como `https://links.meusite.com`) com uma tela de autenticação onde só você entra com seu e-mail do Google.

### Passo a Passo:

#### 1. Criar a conta gratuita no Cloudflare Zero Trust
1. Acesse: **[https://one.dash.cloudflare.com/](https://one.dash.cloudflare.com/)**
2. Crie sua conta gratuita ou faça login se já tiver.
3. Escolha um nome para sua organização (ex: `meu-acesso-pessoal`) e selecione o plano **Free ($0)**.

#### 2. Criar o Túnel no Painel
1. No menu lateral esquerdo, clique em **Networks** > **Tunnels**.
2. Clique no botão **Add a tunnel**.
3. Escolha a opção **Cloudflared** e clique em **Next**.
4. Dê um nome para o túnel (ex: `meu-concentrador-urls`) e clique em **Save tunnel**.

#### 3. Instalar o Túnel no seu Windows
1. Na página seguinte, selecione a aba **Windows**.
2. A Cloudflare exibirá um comando parecido com este:
   ```cmd
   cloudflared.exe service install eyJh...[SEU_TOKEN_SECRETO]...
   ```
3. Abra o **PowerShell como Administrador**, vá até a pasta do projeto:
   ```powershell
   cd "C:\Users\ariov\OneDrive\Tecnologia\Antigravity\Policy-Audit\concentrador_urls"
   ```
4. Cole o comando com o seu token que a Cloudflare forneceu.
5. Pronto! O túnel agora roda como um **Serviço do Windows** em segundo plano automaticamente sempre que você ligar o computador!

#### 4. Configurar a Rota / Domínio (Public Hostname)
1. No painel da Cloudflare (onde você estava configurando o túnel), clique em **Next**.
2. Na aba **Public Hostnames**:
   - **Subdomain**: `links` (ou o nome que preferir)
   - **Domain**: selecione seu domínio na lista (ex: `meudominio.com`)
   - **Type**: `HTTP`
   - **URL**: `localhost:8000`
3. Clique em **Save Hostname**.

A partir desse momento, ao acessar `https://links.meudominio.com`, seu concentrador de URLs abrirá de forma 100% segura!

#### 5. (Opcional, mas muito recomendado): Proteger com Login do Google (Cloudflare Access)
Para garantir que ninguém descubra seu link e mexa nos seus favoritos:
1. No painel Zero Trust, vá em **Access** > **Applications**.
2. Clique em **Add an application** > **Self-hosted**.
3. Em **Application name**, coloque `Links Pessoais`.
4. Em **Application domain**, coloque `links.meudominio.com`.
5. Em **Rules**, defina:
   - **Rule action**: `Allow`
   - **Include**: `Emails` -> digite o seu e-mail pessoal (ex: `seu.email@gmail.com`).
6. Salve.
Agora, ao acessar a página, a Cloudflare exige que você digite seu e-mail e envie um código PIN de 6 dígitos (ou faça login com o Google) antes de liberar a visualização do concentrador!
