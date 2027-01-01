import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { findEnvironmentFile, loadEnvironment } from './env.js';

const temporaryDirectories: string[] = [];

function tempRepo(): string {
  const directory = mkdtempSync(path.join(tmpdir(), 'pip-env-'));
  temporaryDirectories.push(directory);
  mkdirSync(path.join(directory, '.git'));
  return directory;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe('environment loading', () => {
  it('finds the nearest .env from nested workspace packages', () => {
    const root = tempRepo();
    const nested = path.join(root, 'apps', 'api');
    mkdirSync(nested, { recursive: true });
    writeFileSync(path.join(root, '.env'), 'API_PORT=4100\n');

    expect(findEnvironmentFile(nested)).toBe(path.join(root, '.env'));
  });

  it('loads values without overriding the process environment and resolves UPLOAD_DIR against .env', () => {
    const root = tempRepo();
    const nested = path.join(root, 'apps', 'worker');
    mkdirSync(nested, { recursive: true });
    writeFileSync(
      path.join(root, '.env'),
      'API_PORT=4100\nDATABASE_URL=postgresql://from-file\nUPLOAD_DIR=./.data/uploads\n',
    );
    const environment = { API_PORT: '3000' };

    const loaded = loadEnvironment({ startDir: nested, environment });

    expect(loaded).toBe(path.join(root, '.env'));
    expect(environment).toEqual({
      API_PORT: '3000',
      DATABASE_URL: 'postgresql://from-file',
      UPLOAD_DIR: path.join(root, '.data', 'uploads'),
    });
  });

  it('does not read a parent .env outside the repository', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'pip-no-env-'));
    temporaryDirectories.push(directory);
    mkdirSync(path.join(directory, '.git'));

    expect(findEnvironmentFile(path.join(directory, 'nested'))).toBeNull();
    expect(loadEnvironment({ startDir: directory, environment: {} })).toBeNull();
  });
});
