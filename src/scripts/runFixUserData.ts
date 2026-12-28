/**
 * Uso:
 *   npm run migrate:fix-user-data                                  (solo muestra los cambios)
 *   npm run migrate:fix-user-data -- --id-usuario admin            (vista previa con idUsuario)
 *   npm run migrate:fix-user-data -- --id-usuario admin --apply    (escribe en la base de datos)
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { fixUserData } from './fixUserData';

dotenv.config();

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const idIndex = args.indexOf('--id-usuario');
const idUsuario = idIndex >= 0 ? args[idIndex + 1] : undefined;

async function main() {
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI no está definida.');
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGODB_URI);
  try {
    const changes = await fixUserData({ apply, idUsuario });

    if (changes.length === 0) {
      console.log('No hay usuarios que corregir.');
      return;
    }

    for (const change of changes) {
      console.log(`Usuario ${change.id}:`, JSON.stringify(change.set));
      if (change.skipped) console.log(`  Sin cambio de idUsuario: ${change.skipped}`);
    }
    console.log(apply ? 'Cambios aplicados.' : 'Vista previa: no se escribió nada. Usa --apply para aplicar.');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error('Error en la migración:', error);
  process.exit(1);
});
