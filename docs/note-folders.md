# Pastas e subpastas nas Anotações

- Migração aditiva: pastas antigas permanecem na raiz (parentId nulo). Nenhuma alteração em Note, cache de áudio ou marcações.
- Até oito níveis. + na barra superior cria pasta raiz; + na pasta cria subpasta. O botão de pasta permite mover a pasta e toda sua árvore, inclusive de volta à raiz.
- Pastas podem abrir independentemente. Notas continuam arrastáveis para qualquer pasta visível. Criar/importar notas usa a pasta selecionada ou explicitamente escolhida.
- A exclusão de pasta com subpastas é bloqueada. Excluir uma pasta folha continua exigindo confirmação e exclui as notas dela.
- O servidor valida propriedade, ciclos e profundidade e serializa mudanças na hierarquia por usuário. FK composta protege contra vínculo entre usuários.
- Aplicar npm run db:migrate antes de publicar a versão. Validar prisma generate, tsc, npm test e build; homologar criação, movimentação, importação, exclusão, links de agenda e reprodução de notas antigas.
