import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (file: string): string => fs.readFileSync(path.resolve(process.cwd(), file), 'utf-8');

/** The single-line `run:` commands of the CI workflow, in order. */
const runCommands = (): string[] =>
  [...read('.github/workflows/ci.yml').matchAll(/^\s*run: (.+)$/gm)].map((match) => match[1].trim());

describe('CI workflow', () => {
  it('harvests school holidays after seeding and before the build', () => {
    const runs = runCommands();
    const seed = runs.indexOf('pnpm db:seed && pnpm ingest:national');
    const holidays = runs.indexOf('pnpm harvest:holidays');
    expect(seed).toBeGreaterThanOrEqual(0);
    expect(holidays).toBeGreaterThan(seed);
    expect(runs.indexOf('pnpm build')).toBeGreaterThan(holidays);
  });

  it('tests the built pages right after the build, since the main suite runs before dist exists', () => {
    const runs = runCommands();
    expect(runs.indexOf('pnpm build')).toBeGreaterThanOrEqual(0);
    expect(runs.indexOf('pnpm vitest run tests/pages')).toBe(runs.indexOf('pnpm build') + 1);
  });
});

describe('pull request checklist', () => {
  it('harvests holidays before the build and tests the built pages after it', () => {
    const runbook = read('docs/runbooks/000-preflight-accounts-and-cf-cli.md');
    const steps = ['pnpm harvest:holidays', 'pnpm test', 'pnpm build', 'pnpm vitest run tests/pages'].map((step) =>
      runbook.indexOf(`     ${step}\n`)
    );
    expect(steps.every((index) => index >= 0)).toBe(true);
    expect([...steps].sort((a, b) => a - b)).toEqual(steps);
  });
});
