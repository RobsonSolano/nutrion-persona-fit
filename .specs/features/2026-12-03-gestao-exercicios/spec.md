# Spec — Gestão de exercícios (painel) + classificação por coluna

Origem: 2026-12-03. O gerador de treino deduz do NOME do exercício o foco de perna, se precisa de academia, se o
cárdio serve de finalização e quais são os básicos (regex em `supabase/functions/_shared/planSkeleton.ts` e
`planValidation.ts`). Exercício de professor (nome livre) escapa, dado errado engana ("AGACHAMENTO PÊNDULO" como
"peso corporal") e corrigir exige deploy. O painel admin (`../painel`, repo `nutrion-painel`) não tem nenhuma tela de
exercícios. Decisões do dev: gestão completa no painel; bi-set NÃO entra (é montado no treino); ocultar em vez de
apagar; plano reserva reaproveita o catálogo (item 3 do backlog) entra junto. OTA (se houver mudança no app) sai
amanhã, junto.

## Contrato (todas as partes seguem exatamente)

### Colunas novas em `public.exercises`
| coluna | tipo | significado |
|---|---|---|
| `muscle_focus` | `text[] not null default '{}'`, check `muscle_focus <@ array['gluteo','quadriceps','posterior']` | foco dentro de perna |
| `movement_pattern` | `text` null | padrão de movimento (ex.: `agachamento`, `cadeira extensora`) — 2 variações do mesmo no dia, no máximo |
| `needs_gym` | `boolean` null (null = não classificado) | precisa de aparelho de academia |
| `finisher_ok` | `boolean not null default false` | cárdio simples que serve de finalização da musculação |
| `priority` | `smallint` null | 1..N = básico (menor = mais básico); 900 = incomum/evitar; null = neutro |
| `classified_manually` | `boolean not null default false` | true = alguém editou no painel; o automático não mexe mais |
| `archived_at` | `timestamptz` null | oculto do catálogo (não apaga; treinos existentes seguem com imagem/vídeo) |

### Classificação automática
- `public.classify_exercise(p_name text, p_equipment text, p_group_slug text, p_modality text)` → `(muscle_focus text[],
  movement_pattern text, needs_gym boolean, finisher_ok boolean, priority smallint)`: porta em SQL as regras atuais do TS
  (FOCUS, isNoGymExercise, CARDIO_INTENSO_RE, BASICOS, familia, INCOMUM_RE). Mesma saída do TS para o catálogo atual.
- Trigger `before insert or update of name, equipment, group_id, modality` em `exercises`: se `classified_manually` é
  false, preenche as 5 colunas com `classify_exercise`. Vale para exercício novo de professor.
- Migration faz o backfill de todas as linhas.

### Funções admin (security definer, só admin — mesmo check das `admin_*` existentes)
- `admin_list_exercises(p_search text, p_group_slug text, p_modality text, p_owner_id uuid, p_only_unclassified boolean,
  p_include_archived boolean, p_limit int, p_offset int)` → linhas com: `id, name, group_slug, group_name, modality,
  equipment, description, video_url, image_urls, is_compound, requires_lower_limbs, visibility, owner_id, owner_name,
  muscle_focus, movement_pattern, needs_gym, finisher_ok, priority, classified_manually, archived_at, usage_count
  (rotinas + templates que usam), total_count`. `p_owner_id` com o uuid zero (`00000000-…`) = só catálogo global.
  "Não classificado" = `needs_gym is null`.
- `admin_list_exercise_owners()` → `(owner_id, owner_name, total)` dos professores que têm exercício próprio.
- `admin_upsert_exercise(p_id uuid, p_data jsonb)` → `uuid`. Cria (p_id null) ou edita: name, group_slug, modality,
  equipment, description, video_url, image_urls, is_compound, requires_lower_limbs, visibility, e os campos de
  classificação. Se vier qualquer campo de classificação, grava `classified_manually = true`. Exercício criado pelo
  admin nasce global (`owner_id null`, visibility `publico`).
- `admin_set_exercise_archived(p_id uuid, p_archived boolean)`.
- Upload de imagem pelo painel: mesmo bucket/caminho que o app usa hoje; policy de storage que permite admin.

### Gerador (edge functions)
- `fetchCatalog` lê as colunas novas e ignora `archived_at` não nulo.
- Foco, sem academia, finalização, básico e padrão de movimento vêm da COLUNA; regex só como fallback se a coluna for
  null/vazia (exercício ainda não classificado).
- Item 3: quando a IA falha, `generatePlan` devolve o contexto (esqueleto, catálogo, restrições) e `buildFallbackPlan`
  aceita esse contexto opcional, sem buscar o catálogo de novo.

### App
- Seletor/busca de exercícios (professor e usuário montando treino) não mostra exercício com `archived_at`. Telas que
  abrem um treino existente continuam mostrando o exercício oculto (imagem/vídeo). Vai no OTA de amanhã.

### Painel — página "Exercícios"
- Menu + rota. Lista paginada com busca e filtros: grupo muscular, modalidade (tipo de esporte), professor (lista de
  `admin_list_exercise_owners` + "Catálogo do app"), "sem classificação", "mostrar ocultos".
- Colunas: miniatura, nome, grupo, modalidade, equipamento, professor (nome ou "Catálogo"), foco (chips), uso, estado
  (oculto).
- Criar e editar no mesmo formulário: nome, grupo, modalidade, equipamento, descrição, vídeo do YouTube, imagens
  (upload, várias, ordem), composto, exige membros inferiores, visibilidade, e a classificação (foco, precisa de
  academia, serve de finalização, prioridade de básico, padrão de movimento). Botão Ocultar/Reexibir.
- Segue o padrão visual e de dados das páginas atuais do painel.

## Fora do escopo
- Bi-set no cadastro (é do treino).
- Professor editar a classificação pelo app.
