/**
 * Replay real Session Turns through the built client bundle.
 *
 * The fixtures are trimmed copies of two Turns from an actual DSH Session log:
 *
 * - turn 1 ended with a 402 `insufficient_balance`. The Host recorded only an
 *   `assistant/attempt` whose stream holds `usage`/`finish`, so the Turn
 *   delivered no visible text and there is nothing to continue from.
 * - turn 3 ended `completed` after delivering real assistant text.
 *
 * Between them they pin the extremes of the control: a Turn with nothing to
 * continue from must replay its prompt, and a Turn that already answered in
 * full must not be quietly extended.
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

const ENVELOPE = '经常有各种原因导致会话中断，例如网络波动、dsh重启、余额耗尽，api 429等等，要加一个按钮让会话重新执行，位置就在原来添加的按钮的旁边'
const QUESTION = '如果是中间输出中断了，需要把整个输入重新发一次？'

function snapshotFor(turn) {
  const f = fixture[String(turn)]
  if (f === undefined) throw new Error(`no fixture for turn ${turn}`)
  const nodes = new Map(Object.entries(f.nodes))
  const tailData = { turn, closing: null }
  const location = {
    turn,
    end: f.end,
    data: { get: (key) => (key === 'turn-tail' ? tailData : undefined) },
  }
  return {
    locations: { getTurn: (candidate) => (candidate === turn ? f.keys : []) },
    nodes: { get: (key) => nodes.get(key) },
    // `timeline.turns` carries the Turn's recorded end reason. Reading only the
    // nodes cannot tell a normally completed Turn from a cut-off one.
    timeline: { turnOrder: [1, 3], turns: new Map([[turn, location]]) },
  }
}

const calls = { prompt: [], retain: [] }

/**
 * Mount one plugin instance over a snapshot, and return a clicker bound to it.
 * The two-click re-answer confirmation lives in the plugin's own state, so both
 * clicks must hit the same instance — a fresh mount per click would reset it.
 */
function mount(turn) {
  const snapshot = snapshotFor(turn)
  const session = {
    getSnapshot: () => ({ openState: 'open', running: false }),
    cancel: async () => ({ ok: true }),
    beginSubmission: () => ({ requestId: `request-${turn}`, abandon() {} }),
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
    effect(callback) { return callback() },
  })
  const tail = entries.find(candidate => candidate.options.name === 'conversation.chat.turnTail')
  if (tail === undefined) throw new Error('turnTail entry is missing')
  return () => {
    const row = tail.render({ turn: { turn, data: { get: () => ({ closing: null }) } }, seq: 1, sessionId: 'session-a' })
    if (row === null) throw new Error(`Turn ${turn} renders no action row`)
    calls.prompt.length = 0
    row.children[1].props.onClick({ currentTarget: { closest: () => ({ getAttribute: () => String(turn) }) } })
  }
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
  const clickFailed = mount(1)
  clickFailed()
  await drain()
  const replayed = sentText()
  if (replayed !== ENVELOPE) {
    throw new Error(`the no-output Turn must re-send its prompt, got: ${JSON.stringify(replayed)}`)
  }

  /* A completed Turn needs no repair. One click must not append anything, so an
     accidental press cannot put a duplicate question into the transcript. */
  const clickDone = mount(3)
  clickDone()
  await drain()
  if (calls.prompt.length !== 0) {
    throw new Error(`a completed Turn must not send on the first click, got: ${JSON.stringify(calls.prompt[0].content)}`)
  }

  /* The second click inside the window is the deliberate re-answer. */
  clickDone()
  await drain()
  const redone = sentText()
  if (redone !== QUESTION) {
    throw new Error(`the second click must re-ask the original prompt, got: ${JSON.stringify(redone)}`)
  }

  if (calls.retain.some(source => source !== 'answer-rerun')) {
    throw new Error(`unexpected retain sources: ${JSON.stringify(calls.retain)}`)
  }

  console.log('real Turn replay passed')
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
