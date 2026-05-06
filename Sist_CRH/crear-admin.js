// Corre este script UNA sola vez para crear el usuario administrador
// Uso: node crear-admin.js

require('dotenv').config();
const bcrypt = require('bcrypt');
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function crearAdmin() {
  const email    = 'admin@hemoterapia.local';
  const password = 'Admin1234!';
  const nombre   = 'Administrador';
  const apellido = 'Sistema';

  const hash = await bcrypt.hash(password, 10);

  await pool.query(
    `INSERT INTO usuarios (email, password_hash, nombre, apellido)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO UPDATE SET password_hash = $2`,
    [email, hash, nombre, apellido]
  );

  console.log('✓ Usuario admin creado');
  console.log('  Email:    ', email);
  console.log('  Password: ', password);
  console.log('\n  Cambiá la contraseña desde el panel antes de mostrar la demo.');
  await pool.end();
}

crearAdmin().catch(err => { console.error(err); process.exit(1); });
