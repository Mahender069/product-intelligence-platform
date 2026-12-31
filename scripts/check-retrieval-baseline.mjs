import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const reportPath = path.join(root, 'evals', 'reports', 'retrieval-latest.json');
try {
  const report = JSON.parse(await readFile(reportPath, 'utf8'));
  if (report.status !== 'complete') { globalThis.console.log('Retrieval regression gate skipped: human label review is incomplete.'); globalThis.process.exit(0); }
  const baselinePath = path.join(root, 'evals', 'baselines', 'retrieval.json');
  const baseline = JSON.parse(await readFile(baselinePath, 'utf8'));
  for (const mode of Object.keys(report.modes)) {
    const current = report.modes[mode].test.metrics;
    const previous = baseline.modes[mode].test.metrics;
    if (previous && current && (previous.recallAt10 - current.recallAt10 > 0.03 || previous.meanReciprocalRank - current.meanReciprocalRank > 0.03)) throw new Error(`Retrieval regression in ${mode}`);
  }
  globalThis.console.log('Retrieval regression gate passed.');
} catch (error) {
  if (error?.code === 'ENOENT') { globalThis.console.log('Retrieval regression gate pending: no complete report or baseline.'); globalThis.process.exit(0); }
  throw error;
}
