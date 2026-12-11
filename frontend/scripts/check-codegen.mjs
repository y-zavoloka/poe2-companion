import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

const path = new URL('../src/api/generated.ts', import.meta.url)
const committed = readFileSync(path)

try {
  execFileSync('pnpm', ['codegen'], { stdio: 'inherit' })
  if (!committed.equals(readFileSync(path))) {
    console.error('The API client has changed. Run pnpm codegen and commit the generated client.')
    process.exitCode = 1
  }
} finally {
  writeFileSync(path, committed)
}
