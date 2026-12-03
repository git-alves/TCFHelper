# Como criar e enviar a pesquisa do beta

Este material cria um Google Form novo para pessoas cujo acesso beta ao MyTCFLab acabou. O formulário serve apenas para entender a experiência no beta. O script não envia mensagens, não muda compartilhamentos e não altera arquivos existentes.

## Criar o formulário (uma vez)

1. Abra [script.google.com](https://script.google.com/) com a conta Google que será dona do formulário.
2. Clique em **Novo projeto**.
3. Apague o conteúdo do editor e cole todo o conteúdo de `create-form.gs`.
4. No começo do arquivo, deixe `const LANG = 'pt';` para criar a versão em português. Para criar uma versão em inglês, troque somente para `const LANG = 'en';` e execute de novo. Isso cria outro formulário, sem substituir o primeiro.
5. No seletor de função, escolha `createMyTCFLabBetaSurvey` e clique em **Executar**.
6. Na primeira execução, o Google pedirá autorização. Escolha sua conta, avance pelas telas de permissão e permita a criação/edição do formulário. O script cria apenas esse novo formulário.
7. Abra **Executions** (ou o registro de execução) e copie a linha **URL público para responder**. Esse é o link a enviar. A linha **URL para editar** fica com a pessoa que administra o formulário.
8. Faça uma resposta de teste pelo link público. Confirme o idioma, as perguntas obrigatórias de nome/e-mail e a escolha de contato antes de enviar aos beta testers.

O script deixa a coleta automática de e-mail desativada. Mesmo assim, o formulário pede e valida um e-mail como resposta obrigatória, junto com o nome. Não adicione campos de telefone, documentos, CPF, SIN ou endereço.

## Vincular respostas a uma planilha do Google

1. Abra o formulário criado e entre na aba **Respostas**.
2. Clique no ícone verde do Google Sheets.
3. Escolha **Criar uma nova planilha** (recomendado) ou selecione uma existente.
4. Dê à planilha um nome claro, por exemplo `Pesquisa beta MyTCFLab — respostas`.

Não é preciso exportar nem copiar respostas manualmente: as novas respostas aparecerão nessa planilha. Restrinja o acesso à planilha a quem realmente vai analisar a pesquisa, pois ela conterá nome, e-mail e comentários dos participantes.

## Texto de envio

**Assunto de e-mail:** Como foi sua experiência no beta do MyTCFLab?

**E-mail**

Olá! Seu acesso beta ao MyTCFLab chegou ao fim.

Você pode contar como foi sua experiência? A pesquisa leva cerca de 5 minutos e vai nos ajudar a entender o que funcionou e o que precisa melhorar. Ela pede somente nome e e-mail.

Responda aqui: **[cole o link do formulário]**

Obrigado por ter participado do beta.

**WhatsApp**

Olá! Seu acesso beta ao MyTCFLab terminou. Pode contar como foi sua experiência? A pesquisa leva cerca de 5 minutos e vai nos ajudar a entender o que funcionou e o que precisa melhorar. Ela pede somente nome e e-mail: **[cole o link do formulário]** Obrigado por participar do beta.

## Antes de enviar

- Envie apenas para pessoas que receberam acesso beta e cujo código expirou. Esse grupo consegue relatar a experiência completa, inclusive a mensagem de fim de acesso.
- Diga até quando a pesquisa aceitará respostas, por exemplo, em 7 dias.
- Não faça promessas em troca da resposta.
- Use o e-mail apenas para identificar a resposta e, quando a pessoa autorizar, convidá-la para uma conversa sobre a pesquisa.
- Ao analisar, separe respostas por frequência de uso. Trate comentários individuais como evidência qualitativa, não como prova isolada.
