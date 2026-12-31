-- Claudete: initial schema (PostgreSQL 14+).
-- One clinic per database. Every table keeps an "extra" JSONB column for fields the
-- front end adds later, so new features don't need a migration to start saving data.

CREATE TABLE configuracoes (
  id          smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  dados       jsonb NOT NULL DEFAULT '{}'::jsonb,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
INSERT INTO configuracoes (id, dados) VALUES (1, '{
  "nomeClinica": "Minha Clínica", "duracaoPadrao": 30, "horaInicio": "08:00",
  "horaFim": "18:00", "prazoRetornoDias": 180
}'::jsonb);

CREATE TABLE usuarios (
  id               text PRIMARY KEY,
  nome             text NOT NULL,
  login            text NOT NULL,
  senha_hash       text NOT NULL,          -- bcrypt of the browser's SHA-256
  senha_temporaria boolean NOT NULL DEFAULT false,
  admin            boolean NOT NULL DEFAULT false,
  prestador_id     text,
  extra            jsonb NOT NULL DEFAULT '{}'::jsonb,
  criado_em        timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX usuarios_login_uq ON usuarios (lower(login));

CREATE TABLE sessoes (
  token_hash  text PRIMARY KEY,            -- sha256 of the bearer token
  usuario_id  text NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  criado_em   timestamptz NOT NULL DEFAULT now(),
  expira_em   timestamptz NOT NULL
);
CREATE INDEX sessoes_usuario_idx ON sessoes (usuario_id);

CREATE TABLE prestadores (
  id            text PRIMARY KEY,
  nome          text NOT NULL,
  apelido       text,
  cro           text,
  especialidade text,
  cor           text,
  ativo         boolean NOT NULL DEFAULT true,
  extra         jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE procedimentos (
  id        text PRIMARY KEY,
  nome      text NOT NULL,
  categoria text,
  valor     numeric(12,2) NOT NULL DEFAULT 0,
  extra     jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE pacientes (
  id          text PRIMARY KEY,
  nome        text NOT NULL,
  nascimento  date,
  sexo        text,
  cpf         text,
  telefone    text,
  celular     text,
  email       text,
  endereco    text,
  cidade      text,
  convenio    text,
  observacoes text,
  ativo       boolean NOT NULL DEFAULT true,
  criado_em   date,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX pacientes_nome_idx ON pacientes (lower(nome));
CREATE INDEX pacientes_cpf_idx ON pacientes (cpf);

-- Links to patients/providers below are indexed but not enforced on purpose: the app keeps
-- past appointments and financial records when a patient or provider is removed.
CREATE TABLE agendamentos (
  id           text PRIMARY KEY,
  paciente_id  text,
  prestador_id text,
  data         date NOT NULL,
  hora         text NOT NULL,
  duracao      integer NOT NULL DEFAULT 30,
  status       text NOT NULL DEFAULT 'agendado',
  observacao   text,
  extra        jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX agendamentos_data_idx ON agendamentos (data, prestador_id);
CREATE INDEX agendamentos_paciente_idx ON agendamentos (paciente_id);

CREATE TABLE anamneses (
  id          text PRIMARY KEY,
  paciente_id text NOT NULL REFERENCES pacientes (id) ON DELETE CASCADE,
  data        date NOT NULL,
  respostas   jsonb NOT NULL DEFAULT '{}'::jsonb,
  observacoes text,
  extra       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX anamneses_paciente_idx ON anamneses (paciente_id);

CREATE TABLE contas_receber (
  id              text PRIMARY KEY,
  paciente_id     text,
  descricao       text NOT NULL,
  valor           numeric(12,2) NOT NULL,
  vencimento      date NOT NULL,
  pago_em         date,
  forma_pagamento text,
  extra           jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX contas_receber_venc_idx ON contas_receber (vencimento);
CREATE INDEX contas_receber_paciente_idx ON contas_receber (paciente_id);

CREATE TABLE ficha_itens (
  id                text PRIMARY KEY,
  paciente_id       text NOT NULL REFERENCES pacientes (id) ON DELETE CASCADE,
  dente             text,
  faces             text,
  procedimento_id   text,
  descricao         text NOT NULL,
  valor             numeric(12,2) NOT NULL DEFAULT 0,
  status            text NOT NULL DEFAULT 'planejado',
  prestador_id      text,
  data              date,
  conta_receber_id  text,
  extra             jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX ficha_itens_paciente_idx ON ficha_itens (paciente_id);

CREATE TABLE evolucoes (
  id           text PRIMARY KEY,
  paciente_id  text NOT NULL REFERENCES pacientes (id) ON DELETE CASCADE,
  data         date NOT NULL,
  texto        text NOT NULL,
  prestador_id text,
  extra        jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX evolucoes_paciente_idx ON evolucoes (paciente_id);

CREATE TABLE contas_pagar (
  id              text PRIMARY KEY,
  fornecedor      text,
  categoria       text,
  descricao       text NOT NULL,
  valor           numeric(12,2) NOT NULL,
  vencimento      date NOT NULL,
  pago_em         date,
  forma_pagamento text,
  extra           jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX contas_pagar_venc_idx ON contas_pagar (vencimento);

CREATE TABLE produtos (
  id         text PRIMARY KEY,
  nome       text NOT NULL,
  unidade    text,
  quantidade numeric(12,3) NOT NULL DEFAULT 0,
  minimo     numeric(12,3) NOT NULL DEFAULT 0,
  custo      numeric(12,2) NOT NULL DEFAULT 0,
  extra      jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE movimentos_estoque (
  id         text PRIMARY KEY,
  produto_id text NOT NULL REFERENCES produtos (id) ON DELETE CASCADE,
  tipo       text NOT NULL CHECK (tipo IN ('entrada', 'saida')),
  quantidade numeric(12,3) NOT NULL,
  data       date NOT NULL,
  obs        text,
  extra      jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX movimentos_produto_idx ON movimentos_estoque (produto_id, data);

CREATE TABLE modelos_texto (
  id       text PRIMARY KEY,
  titulo   text NOT NULL,
  tipo     text NOT NULL DEFAULT 'outro',
  conteudo text NOT NULL DEFAULT '',
  extra    jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE leads (
  id        text PRIMARY KEY,
  nome      text NOT NULL,
  telefone  text,
  email     text,
  interesse text,
  valor     numeric(12,2),
  etapa     text NOT NULL DEFAULT 'novo',
  criado_em date,
  obs       text,
  extra     jsonb NOT NULL DEFAULT '{}'::jsonb
);

-- Payments module: charges sent to patients (Pix QR code, payment link, boleto, card).
CREATE TABLE cobrancas (
  id               text PRIMARY KEY,        -- random UUID, used in the public payment link
  paciente_id      text,
  conta_receber_id text,
  descricao        text NOT NULL,
  valor            numeric(12,2) NOT NULL CHECK (valor > 0),
  metodo           text NOT NULL CHECK (metodo IN ('pix', 'link', 'boleto', 'cartao')),
  status           text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'pago', 'cancelado')),
  vencimento       date NOT NULL,
  criado_em        date NOT NULL,
  pago_em          date,
  pix_copia_cola   text,
  link_url         text,
  gateway          text,
  gateway_id       text,
  obs              text,
  extra            jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX cobrancas_status_idx ON cobrancas (status, vencimento);
CREATE UNIQUE INDEX cobrancas_gateway_uq ON cobrancas (gateway, gateway_id) WHERE gateway_id IS NOT NULL;

-- Raw provider notifications, kept for auditing.
CREATE TABLE eventos_pagamento (
  id          bigserial PRIMARY KEY,
  gateway     text NOT NULL,
  evento      text,
  cobranca_id text,
  payload     jsonb NOT NULL,
  recebido_em timestamptz NOT NULL DEFAULT now()
);
