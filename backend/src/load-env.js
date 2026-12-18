import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const backendDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const projectDirectory = path.resolve(backendDirectory, '..');

dotenv.config({ path: path.join(projectDirectory, '.env.local') });
dotenv.config({ path: path.join(backendDirectory, '.env') });
