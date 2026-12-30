import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

test('keeps the chat response contract and handles provider errors without leaking credentials', { timeout: 12_000 }, async (t) => {
  const key = 'local-fixture-credential'
  const requests = []
  const upstream = createServer(async (request, response) => {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const payload = JSON.parse(Buffer.concat(chunks).toString())
    requests.push({ path: request.url, payload })
    response.setHeader('content-type', 'application/json')
    if (payload.input === 'fail') {
      response.writeHead(400).end(JSON.stringify({ error: { message: key } }))
      return
    }
    response.end(JSON.stringify({
      object: 'response',
      output: payload.input === 'no visible text'
        ? []
        : [{ type: 'message', content: [{ type: 'output_text', text: 'Fixture reply' }] }]
    }))
  })
  upstream.listen(0, '127.0.0.1')
  t.after(() => new Promise((resolve) => upstream.close(resolve)))
  await once(upstream, 'listening')

  const cwd = await mkdtemp(join(tmpdir(), 'llmgptclone-test-'))
  t.after(() => rm(cwd, { recursive: true }))
  const child = spawn(process.execPath, [fileURLToPath(new URL('../server.js', import.meta.url))], {
    cwd,
    env: {
      PATH: process.env.PATH,
      PORT: '0',
      OPENAI_API_KEY: key,
      OPENAI_BASE_URL: `http://127.0.0.1:${upstream.address().port}/v1`
    }
  })
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill()
      await once(child, 'exit')
    }
  })
  let logs = ''
  child.stderr.on('data', (chunk) => { logs += chunk })
  const port = await new Promise((resolve, reject) => {
    child.on('error', reject)
    child.on('exit', (code) => reject(new Error(`Server exited with status ${code}: ${logs}`)))
    child.stdout.on('data', (chunk) => {
      logs += chunk
      const match = logs.match(/AI server started on http:\/\/localhost:(\d+)/)
      if (match) resolve(Number(match[1]))
    })
  })
  const url = `http://127.0.0.1:${port}/`
  const post = (prompt) => fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt })
  })

  assert.equal((await fetch(url)).status, 200)
  assert.equal((await post('   ')).status, 400)
  assert.equal(requests.length, 0)
  const success = await post('fixture prompt')
  assert.equal(success.status, 200)
  assert.deepEqual(await success.json(), { bot: 'Fixture reply' })
  assert.equal(requests[0].path, '/v1/responses')
  assert.equal(requests[0].payload.input, 'fixture prompt')
  assert.equal(requests[0].payload.model, 'gpt-6-luna')
  assert.equal(requests[0].payload.store, false)

  const empty = await post('no visible text')
  assert.equal(empty.status, 502)
  assert.equal(await empty.text(), 'The provider returned no text.')

  const failure = await post('fail')
  assert.equal(failure.status, 500)
  assert.equal((await failure.text()).includes(key), false)
  assert.equal(logs.includes(key), false)
})
