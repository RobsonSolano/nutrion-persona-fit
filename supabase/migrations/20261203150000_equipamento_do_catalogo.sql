-- Troca o equipamento genérico "equipamento" pelo equipamento de verdade nos
-- 37 exercícios do catálogo original que nasceram assim (seeds de abril a
-- agosto). No app o equipamento aparece como etiqueta no seletor de
-- exercícios, e "equipamento" não diz nada.
--
-- Só toca exercício do catálogo global (owner_id null) que ainda está com o
-- valor genérico: não sobrescreve correção feita depois pelo painel.
--
-- Fora de propósito: os 13 exercícios em CAIXA ALTA ("AGACHAMENTO PÊNDULO"
-- etc.) vieram da importação de treino de um professor e estão nos treinos dos
-- alunos dele — ficam como estão (decisão do dev em 2026-12-03).

update public.exercises e
set equipment = v.equipamento
from (values
  -- crossfit / strongman
  ('Arrasto de trenó com cinto', 'trenó'),
  ('Arrasto de trenó para trás', 'trenó'),
  ('Arrasto frontal com press', 'trenó'),
  ('Atlas stone (simulador)', 'atlas stone'),
  ('Bear crawl com arrasto de trenó', 'trenó'),
  ('Box jump em série', 'caixa'),
  ('Box jump lateral', 'caixa'),
  ('Box skip', 'caixa'),
  ('Crucifix (sustentação com halteres)', 'halteres'),
  ('Depth jump', 'caixa'),
  ('Deslocamento lateral no step', 'step'),
  ('Golpes de marreta', 'marreta e pneu'),
  ('Levantamento terra com axle', 'barra axle'),
  ('Log lift (tronco)', 'log'),
  ('Rickshaw carry', 'rickshaw'),
  ('Saltos laterais no cone', 'cones'),
  ('Saltos sobre barreiras', 'barreiras'),
  ('Sandbag load (carregar saco)', 'sandbag'),
  ('Tire flip (virar pneu)', 'pneu'),
  ('Yoke walk (caminhada com yoke)', 'yoke'),
  -- mobilidade
  ('Alongamento de panturrilha no step', 'step'),
  ('Suspensão unilateral na barra', 'barra fixa'),
  -- musculação
  ('Aero jump (cama elástica)', 'cama elástica'),
  ('Barra fixa assistida com elástico', 'barra fixa e elástico'),
  ('Bicicleta (ao ar livre)', 'bicicleta'),
  ('Caminhada (ao ar livre)', 'peso corporal'),
  ('Corrida (ao ar livre)', 'peso corporal'),
  ('Natação', 'piscina'),
  ('Patinação', 'patins'),
  ('Prowler sprint (trenó)', 'trenó'),
  ('Pular corda', 'corda'),
  ('Remada invertida na fita', 'fita de suspensão'),
  ('Remada no trenó', 'trenó'),
  ('Step (aeróbico)', 'step'),
  ('Subida de escada (ao ar livre)', 'peso corporal'),
  ('Svend press (anilha)', 'anilha'),
  ('Trekking', 'peso corporal')
) as v(nome, equipamento)
where e.name = v.nome
  and e.owner_id is null
  and e.equipment = 'equipamento';
