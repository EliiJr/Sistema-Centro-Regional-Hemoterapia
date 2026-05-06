-- ============================================================
-- SISTEMA DE HEMOTERAPIA - Esquema de base de datos
-- PostgreSQL 15+
-- ============================================================

-- Extensiones necesarias
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "citext";   -- emails case-insensitive

-- ============================================================
-- USUARIOS DEL SISTEMA (personal del centro)
-- ============================================================
CREATE TABLE usuarios (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email         CITEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  nombre        VARCHAR(100) NOT NULL,
  apellido      VARCHAR(100) NOT NULL,
  activo        BOOLEAN NOT NULL DEFAULT true,
  ultimo_login  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- DONANTES
-- ============================================================
CREATE TABLE donantes (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

  -- Identificación
  dni               VARCHAR(15) NOT NULL UNIQUE,
  nombre            VARCHAR(100) NOT NULL,
  apellido          VARCHAR(100) NOT NULL,
  fecha_nacimiento  DATE NOT NULL,
  sexo              CHAR(1) NOT NULL CHECK (sexo IN ('M', 'F')),

  -- Datos médicos
  tipo_sangre       VARCHAR(3) NOT NULL CHECK (tipo_sangre IN ('A', 'B', 'AB', 'O')),
  factor_rh         VARCHAR(2) NOT NULL CHECK (factor_rh IN ('+', '-')),

  -- Contacto
  telefono          VARCHAR(20),
  email             CITEXT,

  -- Preferencias de notificación
  whatsapp_opt_in   BOOLEAN NOT NULL DEFAULT false,
  email_opt_in      BOOLEAN NOT NULL DEFAULT false,

  -- Estado
  activo            BOOLEAN NOT NULL DEFAULT true,

  -- Auditoría
  creado_por        UUID REFERENCES usuarios(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_donantes_dni       ON donantes(dni);
CREATE INDEX idx_donantes_apellido  ON donantes(apellido);
CREATE INDEX idx_donantes_activo    ON donantes(activo);
CREATE INDEX idx_donantes_email     ON donantes(email);

-- ============================================================
-- DONACIONES
-- ============================================================
CREATE TYPE tipo_donacion_enum AS ENUM (
  'sangre_total',
  'plaquetas',
  'plasma',
  'globulos_rojos'
);

CREATE TYPE estado_donacion_enum AS ENUM (
  'completada',
  'diferida',    -- No pudo donar ese día, pero puede en el futuro
  'rechazada'    -- Excluida permanentemente
);

CREATE TABLE donaciones (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  donante_id      UUID NOT NULL REFERENCES donantes(id) ON DELETE RESTRICT,

  -- Datos de la donación
  fecha_donacion  DATE NOT NULL,
  tipo_donacion   tipo_donacion_enum NOT NULL DEFAULT 'sangre_total',
  estado          estado_donacion_enum NOT NULL DEFAULT 'completada',

  -- Datos médicos pre-donación
  peso_kg         DECIMAL(5,1),
  tension_sistol  INTEGER,   -- mmHg
  tension_diast   INTEGER,   -- mmHg
  hemoglobina_gd  DECIMAL(4,1),  -- g/dL
  pulso_bpm       INTEGER,

  -- Resultado
  volumen_ml      INTEGER,
  proxima_fecha   DATE,      -- calculada automáticamente por el backend

  -- Notas
  observaciones   TEXT,

  -- Auditoría
  registrado_por  UUID REFERENCES usuarios(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_donaciones_donante_id    ON donaciones(donante_id);
CREATE INDEX idx_donaciones_fecha         ON donaciones(fecha_donacion);
CREATE INDEX idx_donaciones_proxima_fecha ON donaciones(proxima_fecha);

-- ============================================================
-- EXCLUSIONES / CONTRAINDICACIONES
-- ============================================================
CREATE TABLE exclusiones (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  donante_id      UUID NOT NULL REFERENCES donantes(id) ON DELETE CASCADE,

  motivo          VARCHAR(200) NOT NULL,
  fecha_inicio    DATE NOT NULL,
  fecha_fin       DATE,          -- NULL = exclusión permanente
  permanente      BOOLEAN NOT NULL DEFAULT false,
  observaciones   TEXT,

  registrado_por  UUID REFERENCES usuarios(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_exclusiones_donante_id ON exclusiones(donante_id);
CREATE INDEX idx_exclusiones_fecha_fin  ON exclusiones(fecha_fin);

-- ============================================================
-- NOTIFICACIONES
-- ============================================================
CREATE TYPE canal_enum  AS ENUM ('email', 'whatsapp');
CREATE TYPE tipo_notif_enum AS ENUM (
  'recordatorio_7_dias',   -- 7 días antes de la próxima fecha
  'recordatorio_dia',      -- el mismo día que puede donar
  'bienvenida',
  'manual'                 -- enviada manualmente desde el panel
);
CREATE TYPE estado_notif_enum AS ENUM (
  'pendiente',
  'enviada',
  'fallida',
  'cancelada'
);

CREATE TABLE notificaciones (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  donante_id      UUID NOT NULL REFERENCES donantes(id) ON DELETE CASCADE,
  donacion_id     UUID REFERENCES donaciones(id),

  canal           canal_enum NOT NULL,
  tipo            tipo_notif_enum NOT NULL,
  estado          estado_notif_enum NOT NULL DEFAULT 'pendiente',

  asunto          VARCHAR(200),
  mensaje         TEXT NOT NULL,

  programado_para TIMESTAMPTZ NOT NULL,
  enviado_at      TIMESTAMPTZ,
  intentos        INTEGER NOT NULL DEFAULT 0,
  error_detalle   TEXT,

  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notif_donante_id       ON notificaciones(donante_id);
CREATE INDEX idx_notif_estado           ON notificaciones(estado);
CREATE INDEX idx_notif_programado_para  ON notificaciones(programado_para);

-- ============================================================
-- FUNCIÓN: actualizar updated_at automáticamente
-- ============================================================
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_usuarios_updated_at
  BEFORE UPDATE ON usuarios
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_donantes_updated_at
  BEFORE UPDATE ON donantes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_donaciones_updated_at
  BEFORE UPDATE ON donaciones
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
