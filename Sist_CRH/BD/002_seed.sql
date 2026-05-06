-- ============================================================
-- DATOS DE PRUEBA
-- Ejecutar después de 001_schema.sql
-- ============================================================

-- Usuario administrador (password: Admin1234!)
INSERT INTO usuarios (email, password_hash, nombre, apellido) VALUES
  ('admin@hemoterapia.gob.ar',
   '$2b$10$placeholderHashAqui',   -- reemplazar con bcrypt real
   'Admin', 'Sistema');

-- Donantes de ejemplo
INSERT INTO donantes (dni, nombre, apellido, fecha_nacimiento, sexo, tipo_sangre, factor_rh, telefono, email, email_opt_in, whatsapp_opt_in) VALUES
  ('27345678', 'Juan',    'García',    '1988-03-15', 'M', 'O',  '+', '3874001001', 'juan.garcia@email.com',   true, false),
  ('30456789', 'María',   'López',     '1992-07-22', 'F', 'A',  '+', '3874002002', 'maria.lopez@email.com',   true, true),
  ('25678901', 'Carlos',  'Rodríguez', '1985-11-08', 'M', 'B',  '-', '3874003003', 'carlos.rod@email.com',    true, false),
  ('33123456', 'Luciana', 'Martínez',  '1995-04-30', 'F', 'AB', '+', '3874004004', 'luciana.m@email.com',     false, true),
  ('28901234', 'Roberto', 'Sánchez',   '1980-09-12', 'M', 'O',  '-', '3874005005', NULL,                      false, false);

-- Donaciones de ejemplo
INSERT INTO donaciones (donante_id, fecha_donacion, tipo_donacion, estado, peso_kg, hemoglobina_gd, volumen_ml, proxima_fecha)
SELECT
  d.id,
  CURRENT_DATE - INTERVAL '60 days',
  'sangre_total',
  'completada',
  75.0, 14.2, 450,
  CASE d.sexo
    WHEN 'M' THEN (CURRENT_DATE - INTERVAL '60 days') + INTERVAL '90 days'
    WHEN 'F' THEN (CURRENT_DATE - INTERVAL '60 days') + INTERVAL '120 days'
  END
FROM donantes d WHERE d.dni = '27345678';
