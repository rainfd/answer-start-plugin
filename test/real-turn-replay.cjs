/**
 * Replay real Session Turns through the built client bundle.
 *
 * The fixtures are trimmed copies of two Turns from an actual DSH Session log:
 *
 * - turn 1 ended with a 402 `insufficient_balance`. The Host recorded only an
 *   `assistant/attempt` whose stream holds `usage`/`finish`, so the Turn
 *   delivered no visible text and there is nothing to continue from.
 * - turn 3 delivered real assistant text before it ended.
 *
 * These two cases are the reason the control cannot simply replay the prompt:
 * only the first one has nothing in model history.
 */
const fs = require('fs')
const vm = require('vm')

let exported
const window = { __ModuleLoader__: { load(definition) {
  exported = definition.factory(() => ({
    createElement: (type, props, ...children) => ({ type, props, children }),
  }))
} } }
vm.runInNewContext(fs.readFileSync('lib/client.js', 'utf8'), { window })

const fixture = JSON.parse(fs.readFileSync('test/fixtures-real-turns.json', 'utf8'))

function snapshotFor(turn) {
  const f = fixture[String(turn)]
  if (f === undefined) throw new Error(`no fixture for turn ${turn}`)
  const nodes = new Map(Object.entries(f.nodes))
  return {
    locations: { getTurn: (candidate) => (candidate === turn ? f.keys : []) },
    nodes: { get: (key) => nodes.get(key) },
    timeline: { turnOrder: [1, 3] },
  }
}

const calls = { prompt: [], retain: [] }

function clickRerun(turn) {
  const snapshot = snapshotFor(turn)
  const session = {
    getSnapshot: () => ({ openState: 'open', running: false }),
    cancel: async () => ({ ok: true }),
    beginSubmission: (input) => {
      calls.prompt.length = 0
      return { requestId: `request-${turn}`, abandon() {} }
    },
    prompt: async (content, mode) => { calls.prompt.push({ content, mode }); return { ok: true } },
  }
  const entries = []
  const slots = {
    inject(_name, callback) { return callback() },
    register(options, render) { entries.push({ options, render }); return () => {} },
  }
  exported.apply({
    get: (name) => (name === 'slots' ? slots : undefined),
    slots,
    sessions: {
      binding: () => ({ session }),
      using: async (_id, options, operation) => {
        calls.retain.push(options.source)
        return operation({ binding: { session } })
      },
    },
    uiConversation: { binding: () => ({ target: () => ({ getSnapshot: () => snapshot }) }) },
    effect: (callback) => callback(),
  })
  const tail = entries.find(candidate => candidate.options.name === 'conversation.chat.turnTail')
  if (tail === undefined) throw new Error('turnTail entry is missing')
  const row = tail.render({ turn: { turn, data: { get: () => ({ closing: null }) } }, seq: 1, sessionId: 'session-a' })
  if (row === null) throw new Error(`the interrupted Turn ${turn} renders no action row`)
  row.children[1].props.onClick({ currentTarget: { closest: () => ({ getAttribute: () => String(turn) }) } })
}

function sentText() {
  if (calls.prompt.length !== 1) throw new Error(`expected one prompt, got ${calls.prompt.length}`)
  const { content, mode } = calls.prompt[0]
  if (mode !== 'queue') throw new Error(`unexpected prompt mode: ${mode}`)
  if (content.length !== 1 || content[0].type !== 'text') throw new Error(`unexpected content: ${JSON.stringify(content)}`)
  return content[0].text
}

async function drain() { await new Promise((resolve) => setImmediate(resolve)) }

void (async () => {
  /* The 402 Turn delivered nothing, so its own prompt is re-sent verbatim. */
  clickRerun(1)
  await drain()
  const replayed = sentText()
  if (replayed !== '经常有各种原因导致会话中断，例如网络波动、dsh重启、余额耗尽，api 429等等，要加一个按钮让会话重新执行，位置就在原来添加的按钮的旁边') {
    throw new Error(`the no-output Turn must re-send its prompt, got: ${JSON.stringify(replayed)}`)
  }

  /* The Turn that answered stays in history, so continuing is the only send
     that neither duplicates the question nor discards the delivered text. */
  clickRerun(3)
  await drain()
  const continued = sentText()
  if (continued !== '继续') throw new Error(`the answered Turn must continue, got: ${JSON.stringify(continued)}`)

  if (calls.retain.length !== 2 || calls.retain.some(source => source !== 'answer-rerun')) {
    throw new Error(`unexpected retain sources: ${JSON.stringify(calls.retain)}`)
  }

  console.log('real Turn replay passed')
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
