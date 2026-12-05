# Cursos FPRJ

Aplicação independente para Cursos FPRJ. A etapa inicial entrega acesso administrativo e autorização por perfil e região.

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

Administrador geral acessa todas as regiões e a configuração. Gestor estadual acessa cursos, financeiro e presença em todas as regiões. Financeiro e operador de presença acessam a respectiva área nas regiões vinculadas à conta. A API aplica a autorização em cada área. A primeira conta é criada como administrador geral. O cadastro de operadores e os módulos operacionais serão entregues em etapas posteriores.
