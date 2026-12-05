import { spawnSync } from 'node:child_process'
const result = spawnSync(
  process.execPath,
  ['node_modules/jest/bin/jest.js', '--runInBand', '__tests__/integration/privacyEval.test.ts'],
  {
    stdio: 'inherit',
    env: { ...process.env, PRIVACY_EVAL_WRITE: '1' },
  }
)
process.exit(result.status ?? 1)
