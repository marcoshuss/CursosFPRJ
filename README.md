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

Abra **Cursos** no painel, crie um rascunho e preencha os dados e a programação. Em **Preços**, selecione as graduações e informe o valor de cada grupo. Use **Adicionar grupo** para criar outra coluna. Em **Dados gerais**, você pode anexar um programa em PDF de até 5 MB. Em **Revisão**, confira a prévia e publique. Um curso encerrado mantém o link público. A publicação abre as inscrições até o prazo informado. Datas e horários do curso são informados no fuso America/Sao_Paulo.

## Cadastro federativo e inscrições

Entre como administrador geral e abra **Atletas** para consultar a lista por regional e graduação. Em **Importar cadastro**, baixe o modelo CSV e preencha uma linha por atleta. Salve em UTF-8 e mantenha CPF e número de registro como texto para preservar zeros iniciais. O Registro FPRJ deve ter exatamente cinco dígitos numéricos. O importador aceita ponto e vírgula ou vírgula como separador. Use os nomes de regional e graduação exatamente como aparecem no painel.

Use **Conferir arquivo** para ver a prévia. Quando não houver inconsistências, confirme a importação. Registros existentes com o mesmo CPF e número de registro recebem os dados atualizados. CPF e registro já vinculados a cadastros diferentes precisam ser corrigidos na origem.

Na página pública, **Ver detalhes** abre uma janela com a programação e os preços. Com o prazo aberto, **Inscrever-se** leva a uma página separada. Um único campo aceita Registro FPRJ de cinco dígitos ou CPF de onze dígitos. A inscrição usa a regional e a graduação cadastradas para aplicar a elegibilidade, o preço e a programação. A confirmação abre o comprovante com o protocolo, disponível na mesma sessão por uma hora. O sistema impede duplicidade por atleta e curso. Reserva de vagas, Pix e análise de comprovantes ficam para a próxima etapa.

## Ponto de retomada

- **Etapa 1 concluída.** Login e saída de administradores, autorização por perfil e região e interface Material UI.
- **Etapa 2 concluída.** Rascunho, preços por graduação, programação, prévia, PDF, publicação e encerramento de cursos. O fluxo foi homologado pela API e no Chrome.
- **Cadastro federativo e inscrição.** Importação administrativa do CSV, consulta pública e confirmação com protocolo. Reserva de vagas, Pix e análise de comprovantes estão pendentes.
