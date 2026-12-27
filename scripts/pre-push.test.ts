import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

const PRIVATE = 'someone@example.com', NOREPLY = '1+someone@users.noreply.github.com'

test('a push with a real email address stops, and any other push reaches Git LFS as it came', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'anify-pre-push-'))
  t.after(() => rmSync(root, { recursive: true }))
  const [work, bin] = [join(root, 'work'), join(root, 'bin')]
  mkdirSync(bin)
  // Stands for Git LFS and writes down what it is given.
  writeFileSync(join(bin, 'git-lfs'), `#!/bin/sh\necho "$@" > '${root}/lfs'\ncat >> '${root}/lfs'\n`)
  chmodSync(join(bin, 'git-lfs'), 0o755)
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' }
  const git = (...args: string[]) => execFileSync('git', args, { cwd: work, encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  const commit = (author: string, committer: string) => execFileSync('git', ['commit', '-q', '--no-verify', '--allow-empty', '-m', 'Change'], { cwd: work,
    env: { ...env, GIT_AUTHOR_NAME: 'A', GIT_AUTHOR_EMAIL: author, GIT_COMMITTER_NAME: 'A', GIT_COMMITTER_EMAIL: committer } })
  const push = (...args: string[]) => spawnSync('git', ['push', 'origin', ...args], { cwd: work, encoding: 'utf8', env })

  execFileSync('git', ['init', '-q', '--bare', join(root, 'remote.git')], { env })
  execFileSync('git', ['init', '-q', '-b', 'dev', work], { env })
  git('remote', 'add', 'origin', join(root, 'remote.git'))
  // Already public, so it holds up nobody.
  commit(PRIVATE, PRIVATE)
  git('push', '-q', 'origin', 'dev')
  git('config', 'core.hooksPath', join(import.meta.dirname, '../.githooks'))

  commit(NOREPLY, 'noreply@github.com')
  const good = git('rev-parse', 'HEAD')
  assert.equal(push('dev').status, 0)
  assert.match(readFileSync(join(root, 'lfs'), 'utf8'), new RegExp(`^pre-push origin .*\nrefs/heads/dev ${good} refs/heads/dev [0-9a-f]{40}\n$`))

  for (const [author, committer] of [[PRIVATE, NOREPLY], [NOREPLY, PRIVATE], [`${NOREPLY}.example.com`, NOREPLY]] as const) {
    git('checkout', '-q', '-B', 'change', good)
    commit(author, committer)
    // Below a good one, on a new branch.
    commit(NOREPLY, NOREPLY)
    const refused = push('change')
    assert.equal(refused.status, 1)
    assert.match(refused.stderr, new RegExp(`${git('rev-parse', '--short', 'HEAD~')} ${author.replaceAll('+', '\\+')} `))
    assert.match(refused.stderr, /git push --no-verify/)
  }
  assert.equal(push('--no-verify', 'change').status, 0)
  assert.equal(push('--delete', 'change').status, 0)
})
