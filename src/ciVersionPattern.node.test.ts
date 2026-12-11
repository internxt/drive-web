import { describe, expect, test } from 'vitest';

const { spawnSync } = process.getBuiltinModule('node:child_process');
const { readFileSync } = process.getBuiltinModule('node:fs');
const { join } = process.getBuiltinModule('node:path');

const WORKFLOW_PATH = join(process.cwd(), '.github', 'workflows', 'ci.yml');
const PATTERN_LINE_REGEX = /^\s*semver='([^']*)'\s*$/gm;
const BASH_MATCH_SCRIPT = '[[ "$1" =~ $2 ]]';
const EXIT_MATCH = 0;
const EXIT_NO_MATCH = 1;

const readWorkflowPattern = (): string => {
  const matches = [...readFileSync(WORKFLOW_PATH, 'utf8').matchAll(PATTERN_LINE_REGEX)];
  expect(matches).toHaveLength(1);
  return matches[0][1];
};

const isAcceptedByBash = (version: string, pattern: string): boolean => {
  const result = spawnSync('bash', ['-c', BASH_MATCH_SCRIPT, '_', version, pattern], { encoding: 'utf8' });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== EXIT_MATCH && result.status !== EXIT_NO_MATCH) {
    throw new Error(`bash exited with status ${result.status}: ${result.stderr}`);
  }
  return result.status === EXIT_MATCH;
};

describe('CI version-bump semver pattern', () => {
  const pattern = readWorkflowPattern();

  test.each(['1.1.17', 'v1.1.17', '0.0.0', 'v0.10.20', 'v1.0.0', 'v10.200.3000'])(
    'When the version is %s, then it is accepted',
    (version) => {
      expect(isAcceptedByBash(version, pattern)).toBe(true);
    },
  );

  test.each([
    '',
    'undefined',
    'null',
    'v1.1',
    'v1.1.1.1',
    'v1.1.018',
    'v1.1.017',
    'v01.1.18',
    'v1.01.18',
    'v1.1.00',
    'V1.1.1',
    'vv1.1.1',
    'v1.1.-1',
    'v1.1.1-beta',
    'v1.1.1+build',
    ' v1.1.1',
    'v1.1.1 ',
    'v1.1.1\n',
    'v1.1.1\n::add-mask::x',
    '::error::x\nv1.1.1',
    'v1.1.$(id)',
    'v1.1.`id`',
    'v1.1.1;id',
    'v1.1.a[$(id)]',
  ])('When the version is %j, then it is rejected', (version) => {
    expect(isAcceptedByBash(version, pattern)).toBe(false);
  });
});
