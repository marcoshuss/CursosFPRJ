# Cursos FPRJ

Aplicação independente para Cursos FPRJ. Inclui acesso administrativo por perfil e região e cadastro de cursos com publicação pública.

## Ambiente local

Requer Docker com Compose. O servidor de desenvolvimento escuta apenas em loopback.

```sh
docker compose up --build -d
docker compose exec app php bin/admin.php migrate
docker compose exec app php bin/admin.php create-first
```

Abra [o login administrativo](http://localhost:8087/admin/login). O comando solicita o e-mail e a senha; guarde a senha em um gerenciador. A migração inicial pode ser executada novamente.

O banco usa um volume persistente. O valor padrão de `DB_PASSWORD` é para desenvolvimento local. Para implantação, use configuração própria, servidor web de produção e HTTPS com a variável de servidor `HTTPS` habilitada para o cookie seguro.

## Permissões

Administrador geral acessa todas as regiões e a configuração. Gestor estadual acessa cursos, financeiro e presença em todas as regiões. Financeiro e operador de presença acessam a respectiva área nas regiões vinculadas à conta. A API aplica a autorização em cada área. A primeira conta é criada como administrador geral. Administrador geral e gestor estadual podem cadastrar e publicar cursos. O cadastro de operadores será entregue em etapa posterior.

## Cadastro de cursos

Em uma instalação existente, reconstrua o contêiner e execute a migração:

```sh
docker compose up --build -d
docker compose exec app php bin/admin.php migrate
```

A migração inclui o catálogo estadual de graduações e a Região Norte. Para cadastrar outra região, use `docker compose exec app php bin/admin.php add-region "Nome da região"`.

Abra **Cursos** no painel, crie um rascunho e preencha os dados, preços por graduação e programação. Em **Revisão**, confira a prévia, anexe opcionalmente um PDF de até 5 MB e publique. Um curso encerrado mantém o link público. Inscrições e pagamentos serão implementados em etapa posterior. Datas e horários do curso são informados no fuso America/Sao_Paulo.

## Ponto de retomada

- **Etapa 1 concluída.** Login e saída de administradores, autorização por perfil e região e interface Material UI.
- **Etapa 2 concluída.** Rascunho, preços por graduação, programação, prévia, PDF, publicação e encerramento de cursos. O fluxo foi homologado pela API e no Chrome.
- **Próxima etapa.** Planejar o cadastro federativo e o fluxo de inscrições antes de implementar. A confirmação de inscrições, a reserva de vagas, o Pix e a análise de comprovantes estão pendentes.
