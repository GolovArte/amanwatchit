import 'dotenv/config';
import { createDatabase } from './database.ts';
import { isEnvAdminConfigured, syncEnvAdmin } from '../services/authService.ts';

function main() {
  if (!isEnvAdminConfigured()) {
    console.error('Ошибка: задайте ADMIN_USERNAME (от 3 символов) и ADMIN_PASSWORD (от 6 символов) в переменных окружения.');
    process.exit(1);
  }

  const db = createDatabase();
  syncEnvAdmin(db);
  console.log(`Администратор "${process.env.ADMIN_USERNAME}" успешно создан или обновлён.`);
  db.close();
}

main();
