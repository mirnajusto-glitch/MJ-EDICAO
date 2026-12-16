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

## Integracoes

Cada plataforma deve fornecer credenciais separadas no painel de desenvolvedor.
O aplicativo deve usar o redirect URI oficial da plataforma e guardar tokens
no servidor com criptografia e acesso restrito.
