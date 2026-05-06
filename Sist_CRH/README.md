# Hemoterapia API

Backend del sistema de gestión de donantes del Centro Regional de Hemoterapia.

## Stack

- **Runtime:** Node.js 18+
- **Framework:** Express 4
- **Base de datos:** PostgreSQL 15 (Railway)
- **Email:** Resend
- **Scheduler:** node-cron
- **Auth:** JWT

---

## Setup local

```bash
# 1. Clonar e instalar
git clone <repo>
cd hemoterapia-api
npm install

# 2. Variables de entorno
cp .env.example .env
# Completar .env con valores reales

# 3. Crear base de datos
psql $DATABASE_URL -f sql/001_schema.sql
psql $DATABASE_URL -f sql/002_seed.sql

# 4. Iniciar en desarrollo
npm run dev
```

---

## Estructura de carpetas

```
src/
├── app.js                    # Punto de entrada
├── config/                   # (futuras configuraciones)
├── db/
│   └── pool.js               # Conexión y helpers de PostgreSQL
├── middleware/
│   ├── autenticar.js         # Validación JWT
│   └── errores.js            # Validaciones y error handler global
├── modules/
│   ├── auth/
│   │   └── auth.routes.js    # Login, me, cambiar-password
│   ├── donantes/
│   │   └── donantes.routes.js
│   ├── donaciones/
│   │   └── donaciones.routes.js
│   ├── notificaciones/
│   │   ├── notificaciones.routes.js
│   │   └── notificaciones.service.js  # Envío y programación
│   └── dashboard/
│       └── dashboard.routes.js
├── scheduler/
│   └── index.js              # Cron job diario
└── utils/
    └── fechas.js             # Cálculo de próximas fechas
```

---

## API Reference

Todos los endpoints (excepto `/health` y `/api/auth/login`) requieren header:
```
Authorization: Bearer <token>
```

### Auth

| Método | Endpoint                    | Descripción              |
|--------|-----------------------------|--------------------------|
| POST   | /api/auth/login             | Iniciar sesión           |
| GET    | /api/auth/me                | Datos del usuario actual |
| POST   | /api/auth/cambiar-password  | Cambiar contraseña       |

**Login - body:**
```json
{ "email": "admin@hemoterapia.gob.ar", "password": "Admin1234!" }
```

**Login - respuesta:**
```json
{
  "token": "eyJhbGci...",
  "usuario": { "id": "...", "email": "...", "nombre": "Admin" }
}
```

---

### Donantes

| Método | Endpoint                     | Descripción                         |
|--------|------------------------------|-------------------------------------|
| GET    | /api/donantes                | Lista paginada (con búsqueda)       |
| GET    | /api/donantes/:id            | Detalle con historial               |
| POST   | /api/donantes                | Crear donante                       |
| PUT    | /api/donantes/:id            | Actualizar donante                  |
| DELETE | /api/donantes/:id            | Desactivar (soft delete)            |
| GET    | /api/donantes/:id/aptitud    | ¿Puede donar hoy?                   |

**Parámetros GET /api/donantes:**
```
?buscar=garcia        # busca en nombre, apellido, DNI
?tipo_sangre=O        # filtra por tipo de sangre
?activo=true          # true (default) | false
?pagina=1&limite=20
```

**POST /api/donantes - body:**
```json
{
  "dni": "27345678",
  "nombre": "Juan",
  "apellido": "García",
  "fecha_nacimiento": "1988-03-15",
  "sexo": "M",
  "tipo_sangre": "O",
  "factor_rh": "+",
  "telefono": "3874001001",
  "email": "juan@email.com",
  "email_opt_in": true,
  "whatsapp_opt_in": false
}
```

---

### Donaciones

| Método | Endpoint                       | Descripción                          |
|--------|--------------------------------|--------------------------------------|
| GET    | /api/donaciones                | Lista general con filtros            |
| GET    | /api/donaciones/:id            | Detalle de una donación              |
| POST   | /api/donaciones                | Registrar nueva donación             |
| GET    | /api/donaciones/proximas       | Donantes habilitados próximamente    |

**POST /api/donaciones - body:**
```json
{
  "donante_id": "uuid-del-donante",
  "fecha_donacion": "2024-02-15",
  "tipo_donacion": "sangre_total",
  "estado": "completada",
  "peso_kg": 75.0,
  "hemoglobina_gd": 14.2,
  "tension_sistol": 120,
  "tension_diast": 80,
  "pulso_bpm": 72,
  "volumen_ml": 450,
  "observaciones": "Sin inconvenientes"
}
```

**Respuesta incluye `proxima_fecha` calculada automáticamente:**
```json
{
  "id": "...",
  "proxima_fecha": "2024-05-15",
  "proxima_fecha_formato": "15/05/2024"
}
```

**Intervalos calculados:**
- Sangre total hombre: 90 días
- Sangre total mujer: 120 días
- Plaquetas / Plasma: 14 días
- Glóbulos rojos: 120 días

**GET /api/donaciones/proximas:**
```
?dias=7     # Donantes habilitados en los próximos 7 días (default)
```

---

### Notificaciones

| Método | Endpoint                          | Descripción                |
|--------|-----------------------------------|----------------------------|
| GET    | /api/notificaciones               | Lista con filtros          |
| POST   | /api/notificaciones/:id/reenviar  | Reintentar notif. fallida  |

**Parámetros GET:**
```
?estado=pendiente|enviada|fallida|cancelada
?canal=email|whatsapp
?donante_id=uuid
```

**Cuándo se programan automáticamente:**
Al registrar una donación completada, el sistema crea automáticamente:
- Recordatorio 7 días antes de la próxima fecha (9:00 AM)
- Recordatorio el día de la próxima fecha (9:00 AM)

Para cada canal habilitado (email y/o WhatsApp).

---

### Dashboard

| Método | Endpoint                    | Descripción                        |
|--------|-----------------------------|------------------------------------|
| GET    | /api/dashboard/resumen      | Métricas clave del panel           |
| GET    | /api/dashboard/exportar-csv | Descarga CSV de donantes activos   |

**GET /api/dashboard/resumen - respuesta:**
```json
{
  "total_donantes": 342,
  "donaciones_este_mes": 28,
  "proximos_7_dias": 15,
  "notificaciones_pendientes": 6,
  "donaciones_por_tipo": [
    { "tipo_donacion": "sangre_total", "cantidad": "24" },
    { "tipo_donacion": "plaquetas", "cantidad": "4" }
  ]
}
```

---

## Lógica del scheduler

El cron job corre todos los días a las **8:00 AM (hora Salta)**.

1. Busca notificaciones con `estado = 'pendiente'` y `programado_para <= NOW()`
2. Envía de a máximo 50 por ciclo
3. Si falla: incrementa `intentos`, reintenta hasta 3 veces
4. Al 3er intento fallido: marca como `'fallida'`
5. Las fallidas pueden reactivarse desde el panel con `POST /api/notificaciones/:id/reenviar`

---

## Deploy en Railway

```bash
# Conectar repo a Railway, agregar variables de entorno en el dashboard
# Railway detecta automáticamente Node.js y corre npm start

# Variables mínimas para producción:
DATABASE_URL=postgresql://...   # Railway la provee automáticamente
JWT_SECRET=secreto-largo
RESEND_API_KEY=re_xxx
EMAIL_FROM=notificaciones@tudominio.com
EMAIL_FROM_NAME=Centro Regional de Hemoterapia
NODE_ENV=production
FRONTEND_URL=https://tudominio.vercel.app
```
