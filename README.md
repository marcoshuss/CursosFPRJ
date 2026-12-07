# Cursos FPRJ

Aplicação independente para Cursos FPRJ. Inclui acesso administrativo por perfil e região e cadastro de cursos com publicação pública.

## Ambiente local

Requer Docker com Compose. O servidor de desenvolvimento escuta apenas em loopback.

```sh
docker compose up --build -d
docker compose exec app php bin/admin.php migrate
docker compose exec app php bin/admin.php create-first
```

Abra [o login administrativo](http://localhost:8082/admin/login). O comando solicita o e-mail e a senha; guarde a senha em um gerenciador. A migração inicial pode ser executada novamente.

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

Abra **Cursos** no painel, crie um rascunho e preencha os dados e a programação. Em **Preços**, dê um nome a cada grupo, selecione as graduações e informe o valor. O nome do grupo aparece na página pública e na confirmação da inscrição. Use **Adicionar grupo** para criar outra coluna. Em **Dados gerais**, você pode anexar um programa em PDF de até 5 MB. Em **Revisão**, confira a prévia e publique. Um curso encerrado mantém o link público. A publicação abre as inscrições até o prazo informado. Datas e horários do curso são informados no fuso America/Sao_Paulo.

## Cadastro federativo e inscrições

Entre como administrador geral e abra **Atletas** para consultar a lista por regional e graduação. Em **Importar cadastro**, baixe o modelo CSV e preencha uma linha por atleta. Salve em UTF-8 e mantenha CPF e número de registro como texto para preservar zeros iniciais. O Registro FPRJ deve ter exatamente cinco dígitos numéricos. O importador aceita ponto e vírgula ou vírgula como separador. Use os nomes de regional e graduação exatamente como aparecem no painel.

Use **Conferir arquivo** para ver a prévia. Quando não houver inconsistências, confirme a importação. Registros existentes com o mesmo CPF e número de registro recebem os dados atualizados. CPF e registro já vinculados a cadastros diferentes precisam ser corrigidos na origem.

Na página pública, **Ver detalhes** abre uma janela com a programação e os preços. Com o prazo aberto, **Inscrever-se** leva a uma página separada. Um único campo aceita Registro FPRJ de cinco dígitos ou CPF de onze dígitos. A inscrição usa a regional e a graduação cadastradas para aplicar a elegibilidade, o preço e a programação. A confirmação abre uma página de pagamento com protocolo, valor e dados bancários. O sistema impede duplicidade por atleta e curso e mantém as inscrições no banco para consulta administrativa.

## Dados de pagamento da inscrição

Antes de receber inscrições pagas, entre como administrador geral e abra **Configuração** para cadastrar o beneficiário, CPF/CNPJ, dados da conta, chave PIX e cidade do beneficiário. A chave PIX e o documento são validados antes de serem usados.

Na inscrição, o participante escolhe PIX ou transferência bancária. Para cada cobrança PIX, o sistema monta um BR Code individual com o valor calculado e uma referência exclusiva; a página exibe o QR Code e o código Copia e Cola correspondentes. A geração segue o padrão BR Code estático e não usa uma API bancária. Cada nova cobrança guarda uma cópia dos dados bancários vigentes naquele momento. Inscrições gratuitas não geram cobrança.

Para atualizar uma instalação existente, reconstrua a aplicação e aplique a nova migração:

```sh
docker compose up --build -d
docker compose exec app php bin/admin.php migrate
```

Na página do comprovante da inscrição há um cartão destacado para envio de comprovante PDF, JPG ou PNG, até 10 MB. Em celulares, o botão **Tirar foto** solicita a câmera quando o navegador oferece esse recurso. Uma prévia local é mostrada antes do envio. Depois de enviado, o pagamento fica **Em análise**; o envio não confirma o recebimento. O participante pode consultar o status e o histórico no mesmo link seguro da confirmação e substituir um comprovante após a administração recusá-lo. Na própria página de inscrição, o atleta pode buscar pelo Registro FPRJ ou CPF. Se já houver inscrição com cobrança, essa busca abre diretamente a página segura do pagamento, inclusive após o encerramento das novas inscrições. O sistema não possui conta/senha de aluno.

Na página da cobrança, o resumo inicial mostra curso, participante, protocolo e valor. Os botões **Enviar comprovante** e **Seguir para pagamento** abrem seus respectivos painéis; **Cancelar participação** pede confirmação e mantém o registro marcado como cancelado. Participações com pagamento confirmado não podem ser canceladas pelo participante e devem ser tratadas pela organização.

No painel administrativo, a área **Financeiro** permite selecionar um curso e consultar inscrições com participante, registro, academia, graduação, valor, situação do pagamento, protocolo e data. A busca aceita nome, academia ou Registro FPRJ, com paginação e restrição de acesso conforme as regionais permitidas ao administrador. O status **Em análise** abre o histórico de comprovantes em um popup com prévia de PDF e imagens.

Os comprovantes ficam em um volume Docker privado (`payment_proofs`) e são acessíveis somente pelo link seguro da inscrição. O link usa um token aleatório no fragmento da URL, armazenado no banco apenas como hash, com validade de um ano. Faça backup também do volume `payment_proofs` para preservar os arquivos enviados.

## Ponto de retomada

- **Etapa 1 concluída.** Login e saída de administradores, autorização por perfil e região e interface Material UI.
- **Etapa 2 concluída.** Rascunho, preços por graduação, programação, prévia, PDF, publicação e encerramento de cursos. O fluxo foi homologado pela API e no Chrome.
- **Cadastro federativo, inscrição e pagamentos.** Importação administrativa do CSV, consulta pública, confirmação com protocolo, dados bancários por cobrança e envio protegido de comprovantes com histórico e status de análise. A conferência administrativa dos comprovantes e a confirmação financeira ainda são etapas futuras.
