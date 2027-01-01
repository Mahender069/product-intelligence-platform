import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

export type Environment = Record<string, string | undefined>;

export function findEnvironmentFile(startDir = process.cwd()): string | null {
  let directory = path.resolve(startDir);
  while (true) {
    const candidate = path.join(directory, '.env');
    if (existsSync(candidate)) return candidate;
    if (existsSync(path.join(directory, '.git'))) return null;
    const parent = path.dirname(directory);
    if (parent === directory) return null;
    directory = parent;
  }
}

export function loadEnvironment(
  options: { startDir?: string; environment?: Environment } = {},
): string | null {
  const environment = options.environment ?? process.env;
  const envFile = findEnvironmentFile(options.startDir ?? process.cwd());
  if (!envFile) return null;
  const parsed = parseEnv(readFileSync(envFile, 'utf8')) as Record<string, string>;
  let uploadDirFromFile = false;
  for (const [key, value] of Object.entries(parsed)) {
    if (environment[key] === undefined) {
      environment[key] = value;
      if (key === 'UPLOAD_DIR') uploadDirFromFile = true;
    }
  }
  if (
    uploadDirFromFile &&
    environment.UPLOAD_DIR &&
    !path.isAbsolute(environment.UPLOAD_DIR)
  ) {
    environment.UPLOAD_DIR = path.resolve(
      path.dirname(envFile),
      environment.UPLOAD_DIR,
    );
  }
  return envFile;
}
