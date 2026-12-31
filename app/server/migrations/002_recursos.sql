-- Claudete: clinic features added after the first release (treatments, recalls, suppliers,
-- insurance, receipts, commissions, prosthetic work, settings tables, notices, messages, audit trail).
-- Like 001, every table keeps an "extra" JSONB column for fields the front end adds later.

CREATE TABLE unidades (
  id          text PRIMARY KEY,
  nome             text,
  endereco         text,
  bairro           text,
  cidade           text,
  uf               text,
  telefone         text,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE fornecedores (
  id          text PRIMARY KEY,
  nome             text,
  segmento         text,
  documento        text,
  telefone         text,
  email            text,
  ativo            boolean NOT NULL DEFAULT false,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE convenios (
  id          text PRIMARY KEY,
  nome             text,
  codigo           text,
  tabela           text,
  valor_u_s        numeric(12,2),
  prestador_id     text,
  unidade_id       text,
  ativo            boolean NOT NULL DEFAULT false,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE tratamentos (
  id          text PRIMARY KEY,
  paciente_id      text,
  prestador_id     text,
  titulo           text,
  abertura         date,
  situacao         text,
  convenio_id      text,
  guia             text,
  unidade_id       text,
  desconto         numeric(12,2),
  aprovado_em      date,
  finalizado_em    date,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE retornos (
  id          text PRIMARY KEY,
  paciente_id      text,
  prestador_id     text,
  previsao         date,
  motivo           text,
  realizado_em     date,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE historico_paciente (
  id          text PRIMARY KEY,
  paciente_id      text,
  data             date,
  tipo             text,
  titulo           text,
  texto            text,
  arquivo_nome     text,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE orientacoes (
  id          text PRIMARY KEY,
  especialidade    text,
  titulo           text,
  texto            text,
  video_url        text,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE recibos (
  id          text PRIMARY KEY,
  numero           integer,
  emissao          date,
  paciente_id      text,
  responsavel      text,
  cpf_responsavel  text,
  prestador_id     text,
  valor            numeric(12,2),
  referente        text,
  conta_receber_id text,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE regras_comissao (
  id          text PRIMARY KEY,
  prestador_id     text,
  percentual       numeric(12,2),
  especialidade    text,
  procedimento_id  text,
  vigencia_inicio  date,
  base             text,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE comissoes_pagas (
  id          text PRIMARY KEY,
  prestador_id     text,
  periodo          text,
  valor            numeric(12,2),
  pago_em          date,
  conta_pagar_id   text,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE servicos_proteticos (
  id          text PRIMARY KEY,
  criacao          date,
  paciente_id      text,
  servico          text,
  prestador_id     text,
  fornecedor_id    text,
  situacao         text,
  valor            numeric(12,2),
  envio            date,
  previsao         date,
  entrega          date,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE tabelas_auxiliares (
  id          text PRIMARY KEY,
  tabela           text,
  codigo           text,
  nome             text,
  descricao        text,
  valor            numeric(12,2),
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE plano_contas (
  id          text PRIMARY KEY,
  tipo             text,
  grupo            text,
  nome             text,
  tributavel       boolean NOT NULL DEFAULT false,
  carne_leao       boolean NOT NULL DEFAULT false,
  codigo           text,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE contas_bancarias (
  id          text PRIMARY KEY,
  nome             text,
  prestador_id     text,
  banco            text,
  agencia          text,
  conta            text,
  saldo_inicial    numeric(12,2),
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE perfis (
  id          text PRIMARY KEY,
  nome             text,
  descricao        text,
  modulos          jsonb NOT NULL DEFAULT '[]'::jsonb,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE perguntas_anamnese (
  id          text PRIMARY KEY,
  ordem            integer,
  pergunta         text,
  alerta           boolean NOT NULL DEFAULT false,
  so_feminino      boolean NOT NULL DEFAULT false,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE campos_livres (
  id          text PRIMARY KEY,
  ordem            integer,
  nome             text,
  dica             text,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE taxas_cobranca (
  id          text PRIMARY KEY,
  forma_pagamento  text,
  calculo          text,
  valor            numeric(12,2),
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE agendas (
  id          text PRIMARY KEY,
  prestador_id     text,
  unidade_id       text,
  inicio           text,
  fim              text,
  duracao          integer,
  dias             jsonb NOT NULL DEFAULT '[]'::jsonb,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE avisos (
  id          text PRIMARY KEY,
  titulo           text,
  texto            text,
  inicio           date,
  fim              date,
  ativo            boolean NOT NULL DEFAULT false,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE mensagens_enviadas (
  id          text PRIMARY KEY,
  quando           text,
  canal            text,
  destinatario     text,
  endereco         text,
  assunto          text,
  paciente_id      text,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE auditoria (
  id          text PRIMARY KEY,
  quando           text,
  usuario          text,
  modulo           text,
  ocorrencia       text,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX tratamentos_paciente_id_idx ON tratamentos (paciente_id);
CREATE INDEX retornos_previsao_idx ON retornos (previsao);
CREATE INDEX historico_paciente_paciente_id_idx ON historico_paciente (paciente_id);
CREATE INDEX recibos_numero_idx ON recibos (numero);
CREATE INDEX servicos_proteticos_situacao_idx ON servicos_proteticos (situacao);
CREATE INDEX tabelas_auxiliares_tabela_idx ON tabelas_auxiliares (tabela);
CREATE INDEX auditoria_quando_idx ON auditoria (quando);
CREATE INDEX mensagens_enviadas_quando_idx ON mensagens_enviadas (quando);

-- Starter lookup tables, so a new clinic doesn't begin with empty pick-lists.
INSERT INTO tabelas_auxiliares (id, tabela, codigo, nome) VALUES
  ('aux-tipos-agendamento-1', 'tipos-agendamento', '1', 'Avaliação'),
  ('aux-tipos-agendamento-2', 'tipos-agendamento', '2', 'Consulta'),
  ('aux-tipos-agendamento-3', 'tipos-agendamento', '3', 'Retorno'),
  ('aux-tipos-agendamento-4', 'tipos-agendamento', '4', 'Urgência'),
  ('aux-tipos-agendamento-5', 'tipos-agendamento', '5', 'Manutenção'),
  ('aux-origens-1', 'origens', '1', 'Indicação de paciente'),
  ('aux-origens-2', 'origens', '2', 'Instagram'),
  ('aux-origens-3', 'origens', '3', 'Google'),
  ('aux-origens-4', 'origens', '4', 'Convênio'),
  ('aux-origens-5', 'origens', '5', 'Passou na frente'),
  ('aux-motivos-retorno-1', 'motivos-retorno', '1', 'Revisão periódica'),
  ('aux-motivos-retorno-2', 'motivos-retorno', '2', 'Limpeza'),
  ('aux-motivos-retorno-3', 'motivos-retorno', '3', 'Manutenção ortodôntica'),
  ('aux-motivos-retorno-4', 'motivos-retorno', '4', 'Controle pós-tratamento'),
  ('aux-segmentos-fornecedor-1', 'segmentos-fornecedor', '1', 'Materiais odontológicos'),
  ('aux-segmentos-fornecedor-2', 'segmentos-fornecedor', '2', 'Laboratório de prótese'),
  ('aux-segmentos-fornecedor-3', 'segmentos-fornecedor', '3', 'Serviços'),
  ('aux-segmentos-fornecedor-4', 'segmentos-fornecedor', '4', 'Equipamentos'),
  ('aux-formas-pagamento-1', 'formas-pagamento', '1', 'Boleto'),
  ('aux-formas-pagamento-2', 'formas-pagamento', '2', 'Cartão de crédito'),
  ('aux-formas-pagamento-3', 'formas-pagamento', '3', 'Cartão de débito'),
  ('aux-formas-pagamento-4', 'formas-pagamento', '4', 'Cheque'),
  ('aux-formas-pagamento-5', 'formas-pagamento', '5', 'Cheque pré-datado'),
  ('aux-formas-pagamento-6', 'formas-pagamento', '6', 'Débito em conta'),
  ('aux-formas-pagamento-7', 'formas-pagamento', '7', 'Depósito'),
  ('aux-formas-pagamento-8', 'formas-pagamento', '8', 'Dinheiro'),
  ('aux-formas-pagamento-9', 'formas-pagamento', '9', 'Pix'),
  ('aux-formas-pagamento-10', 'formas-pagamento', '10', 'Transferência'),
  ('aux-formas-pagamento-11', 'formas-pagamento', '11', 'Outro'),
  ('aux-especialidades-1', 'especialidades', '1', 'Cirurgia'),
  ('aux-especialidades-2', 'especialidades', '2', 'Dentística'),
  ('aux-especialidades-3', 'especialidades', '3', 'Endodontia'),
  ('aux-especialidades-4', 'especialidades', '4', 'Estética'),
  ('aux-especialidades-5', 'especialidades', '5', 'Implantodontia'),
  ('aux-especialidades-6', 'especialidades', '6', 'Odontopediatria'),
  ('aux-especialidades-7', 'especialidades', '7', 'Ortodontia'),
  ('aux-especialidades-8', 'especialidades', '8', 'Periodontia'),
  ('aux-especialidades-9', 'especialidades', '9', 'Prevenção'),
  ('aux-especialidades-10', 'especialidades', '10', 'Prótese'),
  ('aux-especialidades-11', 'especialidades', '11', 'Radiologia'),
  ('aux-especialidades-12', 'especialidades', '12', 'Clínica'),
  ('aux-grupos-material-1', 'grupos-material', '1', 'Consumo'),
  ('aux-grupos-material-2', 'grupos-material', '2', 'Instrumental'),
  ('aux-grupos-material-3', 'grupos-material', '3', 'Medicamentos'),
  ('aux-grupos-material-4', 'grupos-material', '4', 'Descartáveis'),
  ('aux-motivos-finalizacao-1', 'motivos-finalizacao', '1', 'Tratamento concluído'),
  ('aux-motivos-finalizacao-2', 'motivos-finalizacao', '2', 'Desistência do paciente'),
  ('aux-motivos-finalizacao-3', 'motivos-finalizacao', '3', 'Mudança de clínica'),
  ('aux-motivos-finalizacao-4', 'motivos-finalizacao', '4', 'Outro');
INSERT INTO plano_contas (id, tipo, grupo, nome, tributavel, carne_leao) VALUES
  ('cat-1', 'receita', 'Receitas clínicas', 'Tratamentos particulares', true, true),
  ('cat-2', 'receita', 'Receitas clínicas', 'Convênios', true, true),
  ('cat-3', 'receita', 'Outras receitas', 'Rendimentos', false, false),
  ('cat-4', 'receita', 'Outras receitas', 'Outras receitas', false, false),
  ('cat-5', 'despesa', 'Despesas fixas', 'Aluguel', true, true),
  ('cat-6', 'despesa', 'Despesas fixas', 'Energia elétrica', true, true),
  ('cat-7', 'despesa', 'Despesas fixas', 'Água', true, true),
  ('cat-8', 'despesa', 'Despesas fixas', 'Internet e telefone', true, true),
  ('cat-9', 'despesa', 'Despesas fixas', 'Salários', true, true),
  ('cat-10', 'despesa', 'Despesas variáveis', 'Materiais', true, true),
  ('cat-11', 'despesa', 'Despesas variáveis', 'Laboratório de prótese', true, true),
  ('cat-12', 'despesa', 'Despesas variáveis', 'Comissões', true, true),
  ('cat-13', 'despesa', 'Despesas variáveis', 'Marketing', true, true),
  ('cat-14', 'despesa', 'Despesas variáveis', 'Impostos', true, true),
  ('cat-15', 'despesa', 'Despesas variáveis', 'Outras despesas', true, true);
INSERT INTO unidades (id, nome, cidade, uf) VALUES ('unidade-1', 'Unidade principal', NULL, NULL);
INSERT INTO contas_bancarias (id, nome, saldo_inicial) VALUES ('conta-caixa', 'Caixa da clínica', 0);
INSERT INTO taxas_cobranca (id, forma_pagamento, calculo, valor) VALUES
  ('taxa-credito', 'Cartão de crédito', 'percentual', 3.5),
  ('taxa-debito', 'Cartão de débito', 'percentual', 1.5);
INSERT INTO perfis (id, nome, descricao, modulos) VALUES
  ('perfil-recepcao', 'Recepção', 'Agenda, pacientes e recebimentos', '["dashboard", "agenda", "pacientes", "retornos", "receber", "recibos", "mala-direta", "mensagens"]'::jsonb),
  ('perfil-dentista', 'Dentista', 'Atendimento clínico', '["dashboard", "agenda", "pacientes", "anamnese", "ficha", "tratamentos", "retornos", "timeline", "orientacoes", "editor"]'::jsonb);
