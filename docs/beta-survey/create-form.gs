/*
 * Creates a new MyTCFLab beta feedback form.
 * It only creates and configures the new Google Form. It does not send e-mail,
 * alter sharing settings, or change existing files.
 */

const LANG = 'pt'; // Use 'pt' or 'en'.

function createMyTCFLabBetaSurvey() {
  if (!['pt', 'en'].includes(LANG)) {
    throw new Error("LANG must be 'pt' or 'en'.");
  }

  const t = COPY[LANG];
  const form = FormApp.create(t.formTitle);

  form
    .setDescription(t.formDescription)
    .setConfirmationMessage(t.confirmationMessage)
    // E-mail collection remains off; a required, validated question collects it.
    .setCollectEmail(false)
    .setProgressBar(true);

  addSectionHeader(form, t.identification.title, t.identification.description);
  addText(form, t.questions.name, true);
  addEmail(form, t.questions.email, true);

  addPage(form, t.experience.title, t.experience.description);
  addMultipleChoice(form, t.questions.frequency, true);
  addCheckboxes(form, t.questions.usedFeatures, false);
  addScale(form, t.questions.correctionUseful, false);
  addScale(form, t.questions.correctionTrust, false);
  addScale(form, t.questions.exampleUseful, false);
  addScale(form, t.questions.exampleTrust, false);
  addGrid(form, t.questions.featureRating, false);
  addCheckboxes(form, t.questions.problems, false);
  addParagraph(form, t.questions.improvement, false);

  addPage(form, t.closing.title, t.closing.description);
  addScale(form, t.questions.nps, true);
  addParagraph(form, t.questions.testimonial, false);
  addMultipleChoice(form, t.questions.testimonialQuotePermission, false);
  addMultipleChoice(form, t.questions.contactPermission, true);

  Logger.log(t.editUrlLabel + ': ' + form.getEditUrl());
  Logger.log(t.publicUrlLabel + ': ' + form.getPublishedUrl());
}

function addSectionHeader(form, title, helpText) {
  form.addSectionHeaderItem().setTitle(title).setHelpText(helpText);
}

function addPage(form, title, helpText) {
  form.addPageBreakItem().setTitle(title).setHelpText(helpText);
}

function addMultipleChoice(form, question, required) {
  form
    .addMultipleChoiceItem()
    .setTitle(question.title)
    .setHelpText(question.help)
    .setChoiceValues(question.options)
    .setRequired(required);
}

function addCheckboxes(form, question, required) {
  form
    .addCheckboxItem()
    .setTitle(question.title)
    .setHelpText(question.help)
    .setChoiceValues(question.options)
    .setRequired(required);
}

function addScale(form, question, required) {
  form
    .addScaleItem()
    .setTitle(question.title)
    .setHelpText(question.help)
    .setBounds(question.low, question.high)
    .setLabels(question.lowLabel, question.highLabel)
    .setRequired(required);
}

function addGrid(form, question, required) {
  form
    .addGridItem()
    .setTitle(question.title)
    .setHelpText(question.help)
    .setRows(question.rows)
    .setColumns(question.columns)
    .setRequired(required);
}

function addParagraph(form, question, required) {
  form
    .addParagraphTextItem()
    .setTitle(question.title)
    .setHelpText(question.help)
    .setRequired(required);
}

function addText(form, question, required) {
  form
    .addTextItem()
    .setTitle(question.title)
    .setHelpText(question.help)
    .setRequired(required);
}

function addEmail(form, question, required) {
  const item = form
    .addTextItem()
    .setTitle(question.title)
    .setHelpText(question.help)
    .setRequired(required);

  const validation = FormApp.createTextValidation()
    .requireTextIsEmail()
    .setHelpText(question.validationHelp)
    .build();
  item.setValidation(validation);
}

const COPY = {
  pt: {
    formTitle: 'Pesquisa de encerramento do beta — MyTCFLab',
    formDescription:
      'Obrigado por testar o MyTCFLab. Seu acesso beta terminou e queremos aprender com sua experiência. Esta pesquisa leva cerca de 5 minutos. Não há resposta certa: conte-nos o que funcionou, o que não funcionou e o que seria mais útil para sua preparação. Usaremos seu nome e e-mail apenas para identificar sua resposta e, se você autorizar, entrar em contato sobre esta pesquisa.',
    confirmationMessage:
      'Obrigado por responder. Sua experiência vai ajudar a orientar as próximas melhorias do MyTCFLab.',
    editUrlLabel: 'URL para editar',
    publicUrlLabel: 'URL público para responder',
    identification: {
      title: '1. Identificação',
      description: 'Pedimos somente nome e e-mail. Não pedimos telefone, documentos, CPF, SIN ou endereço.',
    },
    experience: {
      title: '2. Sua experiência no beta',
      description: 'Responda com base na sua experiência. Você pode pular perguntas sobre recursos que não usou.',
    },
    closing: {
      title: '3. Fechamento',
      description: 'O depoimento e sua permissão de citação são opcionais. A escolha sobre contato deve ser respondida.',
    },
    questions: {
      name: {
        title: 'Seu nome',
        help: '',
      },
      email: {
        title: 'Seu e-mail',
        help: 'Usaremos apenas para identificar sua resposta e, se você autorizar ao fim, falar sobre esta pesquisa.',
        validationHelp: 'Digite um endereço de e-mail válido.',
      },
      frequency: {
        title: 'Com que frequência você usou o MyTCFLab durante o beta?',
        help: '',
        options: ['Não usei', '1 vez', '2–4 vezes', '5–9 vezes', '10 vezes ou mais'],
      },
      usedFeatures: {
        title: 'Quais recursos você usou? Marque todos os que se aplicam.',
        help: 'Se escolher “Não usei nenhum recurso”, não marque outras opções.',
        options: ['Escolher Tâche 1, 2 ou 3 e escrever uma resposta', 'Receber correção por IA', 'Gerar texto-modelo/exemplo', 'Tradução do rascunho', 'Exercícios de prática', 'Simulate (prática cronometrada)', 'Histórico', 'Abrir chamado de suporte', 'Não usei nenhum recurso'],
      },
      correctionUseful: {
        title: 'Se você recebeu uma correção por IA, quão útil ela foi para revisar seu texto?',
        help: 'Se você não recebeu uma correção, pule esta pergunta.',
        low: 1,
        high: 5,
        lowLabel: 'Nada útil',
        highLabel: 'Extremamente útil',
      },
      correctionTrust: {
        title: 'Se você recebeu uma correção por IA, quanto você confiou nela como apoio para estudar?',
        help: 'Se você não recebeu uma correção, pule esta pergunta.',
        low: 1,
        high: 5,
        lowLabel: 'Não confiei',
        highLabel: 'Confiei totalmente',
      },
      exampleUseful: {
        title: 'Se você gerou um texto-modelo/exemplo, quão útil ele foi para sua preparação?',
        help: 'Se você não gerou um texto, pule esta pergunta.',
        low: 1,
        high: 5,
        lowLabel: 'Nada útil',
        highLabel: 'Extremamente útil',
      },
      exampleTrust: {
        title: 'Se você gerou um texto-modelo/exemplo, quanto você confiou nele como referência de estudo?',
        help: 'Se você não gerou um texto, pule esta pergunta.',
        low: 1,
        high: 5,
        lowLabel: 'Não confiei',
        highLabel: 'Confiei totalmente',
      },
      featureRating: {
        title: 'Como você avaliaria os recursos abaixo? Para um recurso não usado, marque “Não usei”.',
        help: 'Esta pergunta é opcional.',
        rows: ['Correção por IA', 'Textos-modelo/exemplo', 'Tradução', 'Exercícios de prática', 'Simulate (prática cronometrada)', 'Histórico'],
        columns: ['Muito insatisfatório', 'Insatisfatório', 'Nem satisfatório nem insatisfatório', 'Satisfatório', 'Muito satisfatório', 'Não usei'],
      },
      problems: {
        title: 'Durante o beta, quais situações você encontrou? Marque todas as que se aplicam.',
        help: 'Se escolher “Não encontrei problemas”, não marque outras opções.',
        options: ['A correção por IA demorou muito', 'A correção por IA falhou ou não ficou disponível', 'Um texto-modelo passou do limite de palavras', 'O nível indicado (B2/C1/C2) não pareceu adequado', 'Recebi temas repetidos no Simulate', 'Tive dificuldade para entender como usar um recurso', 'Tive outro problema', 'Não encontrei problemas'],
      },
      improvement: {
        title: 'Qual é a principal melhoria ou recurso que faria mais diferença para sua preparação?',
        help: '',
      },
      nps: {
        title: 'De 0 a 10, qual a probabilidade de você recomendar o MyTCFLab a outra pessoa que vai fazer o TCF Canada?',
        help: '',
        low: 0,
        high: 10,
        lowLabel: 'Nada provável',
        highLabel: 'Extremamente provável',
      },
      testimonial: {
        title: 'Se quiser, deixe um breve depoimento sobre sua experiência.',
        help: '',
      },
      testimonialQuotePermission: {
        title: 'Podemos citar seu depoimento publicamente?',
        help: '',
        options: ['Sim, sem meu nome', 'Sim, com meu primeiro nome', 'Não, apenas para uso interno'],
      },
      contactPermission: {
        title: 'Podemos entrar em contato por e-mail para uma conversa curta sobre suas respostas?',
        help: '',
        options: ['Sim, autorizo contato sobre esta pesquisa', 'Não, prefiro não ser contatado(a)'],
      },
    },
  },
  en: {
    formTitle: 'MyTCFLab beta wrap-up survey',
    formDescription:
      'Thank you for testing MyTCFLab. Your beta access has ended and we want to learn from your experience. This survey takes about 5 minutes. There are no right answers: tell us what worked, what did not, and what would be most useful for your preparation. We will use your name and e-mail only to identify your response and, if you give permission, contact you about this survey.',
    confirmationMessage:
      'Thank you for responding. Your experience will help guide MyTCFLab’s next improvements.',
    editUrlLabel: 'Edit URL',
    publicUrlLabel: 'Public response URL',
    identification: {
      title: '1. Identification',
      description: 'We ask only for your name and e-mail. We do not ask for a phone number, documents, CPF, SIN, or address.',
    },
    experience: {
      title: '2. Your beta experience',
      description: 'Answer based on your experience. You can skip questions about features you did not use.',
    },
    closing: {
      title: '3. Closing',
      description: 'The testimonial and quote permission are optional. The contact choice must be answered.',
    },
    questions: {
      name: { title: 'Your name', help: '' },
      email: {
        title: 'Your e-mail',
        help: 'We will use it only to identify your response and, if you agree at the end, discuss this survey.',
        validationHelp: 'Enter a valid e-mail address.',
      },
      frequency: {
        title: 'How often did you use MyTCFLab during the beta?',
        help: '',
        options: ['I did not use it', 'Once', '2–4 times', '5–9 times', '10 or more times'],
      },
      usedFeatures: {
        title: 'Which features did you use? Select all that apply.',
        help: 'If you choose “I did not use any feature”, do not select other options.',
        options: ['Choose Tâche 1, 2, or 3 and write a response', 'Receive AI feedback', 'Generate a model/example text', 'Draft translation', 'Practice exercises', 'Simulate (timed practice)', 'History', 'Open a support ticket', 'I did not use any feature'],
      },
      correctionUseful: {
        title: 'If you received AI feedback, how useful was it when revising your text?',
        help: 'Skip this question if you did not receive feedback.',
        low: 1,
        high: 5,
        lowLabel: 'Not at all useful',
        highLabel: 'Extremely useful',
      },
      correctionTrust: {
        title: 'If you received AI feedback, how much did you trust it as study support?',
        help: 'Skip this question if you did not receive feedback.',
        low: 1,
        high: 5,
        lowLabel: 'Did not trust it',
        highLabel: 'Trusted it completely',
      },
      exampleUseful: {
        title: 'If you generated a model/example text, how useful was it for your preparation?',
        help: 'Skip this question if you did not generate a text.',
        low: 1,
        high: 5,
        lowLabel: 'Not at all useful',
        highLabel: 'Extremely useful',
      },
      exampleTrust: {
        title: 'If you generated a model/example text, how much did you trust it as a study reference?',
        help: 'Skip this question if you did not generate a text.',
        low: 1,
        high: 5,
        lowLabel: 'Did not trust it',
        highLabel: 'Trusted it completely',
      },
      featureRating: {
        title: 'How would you rate the features below? For a feature you did not use, choose “Did not use”.',
        help: 'This question is optional.',
        rows: ['AI feedback', 'Model/example texts', 'Translation', 'Practice exercises', 'Simulate (timed practice)', 'History'],
        columns: ['Very dissatisfied', 'Dissatisfied', 'Neither satisfied nor dissatisfied', 'Satisfied', 'Very satisfied', 'Did not use'],
      },
      problems: {
        title: 'During the beta, which situations did you encounter? Select all that apply.',
        help: 'If you choose “I did not encounter problems”, do not select other options.',
        options: ['AI feedback took too long', 'AI feedback failed or was unavailable', 'A model text exceeded the word limit', 'The stated level (B2/C1/C2) did not seem appropriate', 'I received repeated topics in Simulate', 'I had difficulty understanding how to use a feature', 'I had another problem', 'I did not encounter problems'],
      },
      improvement: {
        title: 'What single improvement or feature would make the greatest difference to your preparation?',
        help: '',
      },
      nps: {
        title: 'From 0 to 10, how likely are you to recommend MyTCFLab to someone else taking the TCF Canada?',
        help: '',
        low: 0,
        high: 10,
        lowLabel: 'Not at all likely',
        highLabel: 'Extremely likely',
      },
      testimonial: {
        title: 'If you wish, leave a short testimonial about your experience.',
        help: '',
      },
      testimonialQuotePermission: {
        title: 'May we quote your testimonial publicly?',
        help: '',
        options: ['Yes, without my name', 'Yes, with my first name', 'No, for internal use only'],
      },
      contactPermission: {
        title: 'May we contact you by e-mail for a short conversation about your responses?',
        help: '',
        options: ['Yes, I authorize contact about this survey', 'No, I prefer not to be contacted'],
      },
    },
  },
};
