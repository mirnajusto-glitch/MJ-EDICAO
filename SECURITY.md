# Seguranca do MJ Estudio

## Regras

- Nunca coloque senhas, tokens ou secrets em arquivos JavaScript publicos.
- Mantenha o arquivo `.env` fora do controle de codigo.
- Use HTTPS em qualquer acesso pela internet.
- Autorize cada conta pela plataforma oficial por OAuth.
- Solicite apenas as permissoes necessarias.
- Envie e armazene arquivos apenas em volumes protegidos.
- Limite tamanho e formatos de upload no servidor.
- Nao use gravaçoes ou imagens sem autorização.
- Revise os videos antes de publicar qualquer conteudo.

## Dados locais

Os arquivos enviados ficam temporariamente em `uploads/`. Os cortes ficam em
`outputs/`. Remova os conteudos que nao sejam mais necessarios e faca backups
de qualquer material autorizado.

## Acesso privado

Configure `APP_PASSWORD` (no minimo 16 caracteres) e `SESSION_SECRET` (no
minimo 32 caracteres) como variaveis secretas no ambiente do servidor. O app
falha fechado e nao libera o painel nem o processamento se essas variaveis
estiverem ausentes ou fracas. A senha nao deve ser enviada por chat nem
armazenada no GitHub.

O painel usa cookie de sessao HttpOnly, SameSite Strict e Secure em HTTPS,
expirando apos oito horas. Tentativas incorretas sao limitadas. Os links de
convidado expiram apos quatro horas, permitem um convidado e so sao aceitos
enquanto a anfitria estiver conectada.

## Uso local no Windows

Use `Iniciar-MJ-Edicao-Local.cmd` para iniciar o editor neste computador com
legendas Whisper locais, sem chave de API. O iniciador pede uma senha a cada
execucao, gera uma chave de sessao temporaria e vincula o servidor a
`127.0.0.1`. Os convidados de streaming precisam usar a hospedagem publica; a
instancia local nao fica acessivel pela rede.

## Integracoes

Cada plataforma deve fornecer credenciais separadas no painel de desenvolvedor.
O aplicativo deve usar o redirect URI oficial da plataforma e guardar tokens
no servidor com criptografia e acesso restrito.
