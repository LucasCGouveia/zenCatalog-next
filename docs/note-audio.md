# Anotações: Markdown e áudio

## Ativação

- A integração usa a variável existente `GEMINI_API_KEY`, exclusivamente no servidor.
- Opcional: `GEMINI_NOTES_MARKDOWN_MODEL` (padrão `gemini-2.5-flash-lite`).
- Aplique a migration em DEV antes de iniciar a aplicação: `npm run db:migrate`, depois `npx prisma generate`.
- Acesse Configurações > Áudio e voz. Escolha Flash-Lite ou Flash TTS e uma voz.
- Em Anotações, cole texto, transforme em Markdown, revise e salve. A opção Ouvir aparece na visualização da nota salva.

## Comportamento

A narração usa a Interactions API do Google Gemini, com áudio WAV em trechos de até 1000 caracteres para reduzir o tamanho das respostas. A próxima parte é gerada ao terminar a atual ou ao avançar. O áudio é reutilizado enquanto o player estiver montado, mas não é persistido em banco ou Drive. A conversão não sobrescreve o banco automaticamente. Limites: 30 mil caracteres para conversão, 60 mil para narração.

Os novos endpoints exigem sessão; o áudio só é gerado para notas pertencentes ao usuário. O modelo e a voz são validados no servidor. A chave nunca é enviada ao navegador. O provedor recebe o conteúdo e pode cobrar pelo uso. Em produção pública, configure cotas e limitação de requisições por usuário antes de liberar o recurso.

## Homologação

- `npx tsx --test src/anotacoes/audio/narration.test.ts`
- `npx tsc --noEmit` e `npm run build`
- Verificar nota nova, nota com título repetido, conversão/restauração e salvamento.
- Ouvir em desktop e mobile, avançar, pausar, repetir; mudar de nota durante geração.
- Verificar 401 sem sessão e 404 ao tentar ouvir nota de outro usuário.
- Testar chave real em DEV, quotas/429, ambos os modelos e vozes.
- Conferir limite de payload e timeout do ambiente de deploy.

Documentação: https://ai.google.dev/gemini-api/docs/speech-generation

## Leitura acompanhada e revisão

A leitura mostra os mesmos trechos enviados ao TTS. O trecho atual é exato; a frase destacada é uma estimativa proporcional ao tempo do áudio, não um alinhamento palavra por palavra. Markdown continua disponível. Selecione texto dentro de um trecho ou marque a frase atual. As marcações são persistidas separadamente, permanecem listadas após editar a nota e são identificadas como versão anterior. Não alteram o Markdown nem a revisão do áudio. A migration adicional cria NoteReviewMark. Testar seleção, rolagem, pausa, avanço, recarregamento, edição e isolamento entre usuários em DEV.

## Começar por outro trecho

Use o seletor no player ou o botão Ouvir daqui de qualquer trecho da leitura acompanhada. A primeira chamada pode começar em qualquer índice válido; as chamadas seguintes mantêm a revisão retornada pelo servidor. Não são gerados os áudios anteriores. A geração sequencial, cache em memória, volume e marcações permanecem disponíveis. Homologar início no trecho 6, avanço para 7, retorno a trecho não gerado, repetição do trecho atual e troca de nota durante geração.
