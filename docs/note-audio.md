# Anotações: Markdown e áudio

## Ativação

- A integração usa a variável existente `GEMINI_API_KEY`, exclusivamente no servidor.
- Opcional: `GEMINI_NOTES_MARKDOWN_MODEL` (padrão `gemini-2.5-flash-lite`).
- Aplique a migration em DEV antes de iniciar a aplicação: `npm run db:migrate`, depois `npx prisma generate`.
- Acesse Configurações > Áudio e voz. Escolha Flash-Lite ou Flash TTS e uma voz.
- Em Anotações, cole texto, transforme em Markdown, revise e salve. A opção Ouvir aparece na visualização da nota salva.

## Comportamento

A narração usa a Interactions API do Google Gemini, com áudio WAV em trechos de até 2400 caracteres no modo contínuo ou 1000 no clássico para reduzir o tamanho das respostas. A próxima parte é gerada ao terminar a atual ou ao avançar. O áudio é reutilizado em memória enquanto o player estiver montado e em cache persistente PostgreSQL entre sessões (sujeito ao limite configurado); não é enviado ao Drive. A conversão não sobrescreve o banco automaticamente. Limites: 30 mil caracteres para conversão, 60 mil para narração.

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

## Falhas, quota e logs

O player exibe alerta persistente com trecho, HTTP, código de suporte e tentativa manual do mesmo trecho. Respeita Retry-After e RetryInfo quando presentes; para 429 sem indicação aplica espera mínima de 60 segundos (não significa que a cota foi renovada). Cota diária explicitamente identificada não é tratada como falha de curto prazo. Não há retries automáticos nem fallback para outro provedor. Logs JSON no servidor: note_audio.started/completed/failed, requestId, modelo, trecho, duração, caracteres/bytes, status e métricas de quota permitidas; nunca logar texto, chave, token ou resposta integral. Áudio em memória permanece disponível enquanto o player estiver montado. Consulte https://aistudio.google.com/rate-limit.

## Google Cloud WaveNet (opcional)

Desabilitado por padrão. Para disponibilizar: habilitar Text-to-Speech API e faturamento em projeto Google Cloud próprio, configurar Application Default Credentials (ADC) de identidade autorizada e definir no ambiente do servidor GOOGLE_CLOUD_TTS_ENABLED=true e GOOGLE_CLOUD_TTS_QUOTA_PROJECT=ID_DO_PROJETO. A identidade precisa de permissões de síntese e serviceusage.services.use no projeto de quota. Não colocar credenciais no Git ou NEXT_PUBLIC. Selecionar WaveNet e uma voz pt-BR na aba Áudio e voz; não há troca automática. O plano gratuito mensal é sujeito às regras da Cloud e excedentes podem ser cobrados; configure alertas e limites adequados antes de habilitar. A API do Gemini existente não autentica Cloud TTS. A opção usa LINEAR16/WAV e o mesmo player; nenhuma migration adicional. Referências: https://cloud.google.com/text-to-speech/pricing e https://docs.cloud.google.com/text-to-speech/docs/reference/rest/v1/text/synthesize.

Validar em DEV: 429 com e sem Retry-After, cota diária, 503, rede, retomada do trecho, reprodução de cache, logs e WaveNet com ADC real. Testes unitários: npx tsx --test src/anotacoes/audio/errors.test.ts.

## Formatação de parágrafos

A conversão Gemini pede parágrafos sem quebra artificial de largura e normaliza quebras simples dentro de texto de parágrafos de nível superior, preservando a estrutura Markdown. Quebras explícitas, listas, tabelas, citações e código são mantidos. Notas existentes podem usar Ajustar quebras de linha no editor sem nova chamada à API; revise, restaure se necessário e salve manualmente. Testes: npx tsx --test src/anotacoes/utils/normalizeMarkdownParagraphs.test.ts.

## Aparência do editor

Quebras visuais automáticas do textarea não são novas linhas no Markdown. Desmarque Quebra visual automática para verificar linhas reais com rolagem horizontal; a contagem mostra as linhas do conteúdo, não da tela. Espaçamento compacto reduz a altura das linhas no editor e a margem dos parágrafos no modo Ler, além do espaçamento na leitura acompanhada. Ambos os controles são somente visuais e não alteram conteúdo, marcações, áudio ou exportação PDF. Homologação: alternar ambos com texto longo, diálogos e nota não salva; confirmar que não muda o estado de edição nem reinicia o player ao alternar espaçamento.

## Cache persistente de áudio

Aplique a migration 20261206010000_add_note_audio_cache antes do deploy e gere o Prisma Client. A API consulta o PostgreSQL antes de chamar qualquer TTS, inclusive quando as credenciais estão indisponíveis. Chave SHA-256 por nota + texto exato narrado + modelo + voz + contrato de síntese: somente trechos cujo texto efetivo muda precisam ser gerados novamente, mas resegmentação após edições pode mudar limites de vários trechos. As revisões da nota continuam verificadas por requisição. O cache é privado à nota do usuário, removido em cascata ao apagar a nota, e não altera updatedAt da nota nem as marcações. Lease de 180s evita gerações concorrentes do mesmo áudio; falhas liberam a lease. O player indica HIT (reaproveitado), SAVED (gerado/salvo) e UNSAVED (somente sessão). Limite padrão de 512 MiB de bytes de áudio por usuário, configurável via NOTE_AUDIO_CACHE_MAX_BYTES; expurga áudios menos recentemente usados ao salvar novos. Não é limite físico do banco (índices, MVCC, backups etc. não inclusos). Zero impede novos salvamentos. Não existe upload para Drive. Áudios anteriores não são recuperáveis pelo cache novo. Testes unitários: npx tsx --test src/anotacoes/audio/cacheKey.test.ts. Homologar: gerar, recarregar, ouvir sem API; alterar voz/modelo/trecho; duas requisições concorrentes; cota e expurgo; exclusão da nota; usuários distintos; perda da conexão. Logs note_audio.cache_hit/cache_miss/cache_write_failed e cacheSaved no completed.

## Layout de leitura compacto

O player usa uma única faixa flexível em telas largas e quebra os controles em telas estreitas, mantendo o mesmo elemento de áudio. Os modos de leitura, marcações, acompanhamento de rolagem e espaçamento ficam na mesma barra responsiva. A leitura acompanhada e o Markdown usam largura de até max-w-7xl; a escala de fonte do cabeçalho é aplicada também à leitura acompanhada. O botão Revisões leva à lista e interrompe apenas a rolagem automática, não o áudio. Não há mudança nos dados narrados, hashes, marcações ou migrations. Homologar desktop/mobile, apresentação, zoom de texto, navegação, seleção e alternância de espaçamento durante reprodução.

## Narração contínua

O modo contínuo é o padrão da interface: até 2.400 unidades UTF-16 e 4.800 bytes UTF-8 por trecho; prioriza limites de parágrafos fora de sequências de diálogo, depois outros parágrafos, frases e palavras. A heurística não entende semanticamente cenas e pode dividir conversas longas. Modo clássico mantém exatamente a divisão anterior e os respectivos áudios do cache; alternar o modo reinicia o player. O cache continua vinculado ao texto exato, voz e modelo, portanto novos blocos normalmente exigem geração uma vez. Marcações da mesma versão textual são remapeadas por posição quando inteiramente contidas em um novo trecho, sem atualizar o banco; as demais permanecem listadas e acessíveis no modo original. Sem migrations. Testar ambos os modos, acentos/Unicode, diálogos, geração real, timeouts, cache clássico, marcas e mudança de modo.

## Edição pontual e divisão estável

Migration 20261210010000_add_stable_narration_plan adiciona plano JSONB opcional. Notas antigas continuam usando a mesma divisão até a primeira edição. Edições preservam partes completas fora do intervalo alterado em ambos os modos; somente o intervalo afetado é repartido quando exceder os limites. Edições amplas no Markdown podem afetar vários blocos. O cache continua endereçado pelo texto exato, modelo e voz. Em leitura acompanhada use Editar seleção, Corrigir na lista de revisões ou Editar trecho. O servidor aplica a mudança mínima no Markdown e verifica a narração completa; se a alteração não for mapeável com segurança (por exemplo, atravessa formatação ou altera o título), exige seleção menor ou editor geral. A edição pausa o áudio; não gera automaticamente; após salvar, o player seleciona o trecho corrigido. Marcações não afetadas são remapeadas transacionalmente; marcações alteradas ou que cruzem novos limites ficam históricas. Homologar concorrência, formato, ambos os modos, cache, marcações e exclusão em DEV.

## Piper TTS local (uso pessoal)

Configure no ambiente de execução do ZenCatalog PIPER_TTS_ENABLED=true, PIPER_TTS_URL=http://piper-k9mhicyu9xvtksu3ojjiosp3:5000 e PIPER_TTS_TIMEOUT_MS=100000 (máximo efetivo 105000 ms para respeitar os limites atuais da rota/lease/player). Use a rede privada Docker/Coolify; não publique portas nem domínio. A API Piper 1.3.0 foi validada no host com POST / JSON {text}, retornando WAV. O cliente HTTP Node força IPv4 apenas neste provedor, sem redirecionamentos. Escolha Piper/Dii em Configurações. A licença da voz Dii deve ser respeitada (uso pessoal, não comercial). O cache usa modelo e voz separados do Gemini, portanto os primeiros áudios Piper são novos; manter o mesmo modelo ONNX e mudar a identificação se substituir o modelo. Não há fallback, pré-carregamento ou dicionário nesta entrega. Há uma geração Piper simultânea por processo ZenCatalog; usar uma réplica para o teste. O limite não é global entre réplicas ou outros clientes, e uma síntese remota pode continuar após timeout. A API Piper original não tem autenticação própria: manter somente serviços confiáveis na rede; não expor publicamente. Nenhuma migration específica do Piper; aplicar migrations pendentes, inclusive plano estável, antes do deploy. Homologar cache, concorrência, 503/timeout, configuração desabilitada e retorno ao Gemini.

### Conversão de capítulos longos em Markdown

O editor aceita até 120 mil caracteres por conversão, com solicitações sequenciais de até 12 mil caracteres ao Gemini. Cada solicitação mantém o limite defensivo de 30 mil na API. A divisão prefere blocos Markdown completos e linhas de prosa; blocos indivisíveis acima do limite são rejeitados. O resultado só substitui o texto ao concluir todos os blocos, mantendo a opção de desfazer. Revise a saída do Gemini, pois a formatação é generativa. A narração ainda tem limite separado de 60 mil caracteres (título + conteúdo).

### Recriar áudio e acompanhar frases

Recriar áudio força nova síntese apenas da chave de cache (nota, texto, modelo e voz), inclusive se já houver áudio em memória; textos idênticos na mesma nota compartilham a chave. O lease protege a substituição: o áudio anterior permanece se a geração falhar, e somente a síntese válida e completa substitui o registro. O Piper passa a sintetizar unidades de frase/linha em sequência, validar WAV PCM e concatenar amostras, guardando tempos reais de cada unidade no chunk RIFF ztim. Áudios existentes sem mapa e provedores Google mantêm a indicação de leitura estimada até que haja tempos reais. Não há alinhamento palavra por palavra nem garantia de que o sintetizador não omita palavras dentro de uma frase. Recriar trechos antigos individualmente, sem apagar todo o cache. Sem nova migration. Homologar tempo total no hardware real, em especial a geração de 2400 caracteres; limite de timeout permanece 105s.

### Ajuste de timeout para Piper em hardware limitado (dezembro 2026)

PIPER_TTS_TIMEOUT_MS=240000 (4 minutos) no ambiente do ZenCatalog. O valor antigo de 100000 continua válido, portanto deve ser atualizado explicitamente no Coolify e no .env local. O teto do Piper passa a 240000 ms, rota 270 s, navegador 285 s e lease Piper 330 s; Google mantém o limite de síntese de 100 s e lease de 180 s. Logs note_audio.piper_budget, note_audio.piper_progress (a cada 5 unidades e final) e note_audio.piper_error ajudam a identificar o ponto da falha sem registrar o texto. Geração continua sequencial, sem aumentar recursos do Piper. Falhas não substituem o cache anterior; não há reaproveitamento de síntese parcial nesta entrega. Se o proxy HTTP tiver deadline menor, verificar a configuração do proxy antes de ampliar mais o timeout. Modo Clássica reduz o tamanho por geração como alternativa. Sem nova migration.
