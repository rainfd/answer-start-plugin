const fs = require('fs')
const vm = require('vm')

let exported
class FakeEvent {
  constructor(type, init = {}) { this.type = type; this.bubbles = init.bubbles === true }
}
const window = { __ModuleLoader__: { load(definition) {
  exported = definition.factory((name) => {
    if (name === 'react') return { createElement: (type, props, ...children) => ({ type, props, children }) }
    throw new Error(`unexpected dependency: ${name}`)
  })
} } }
vm.runInNewContext(fs.readFileSync('lib/client.js', 'utf8'), { window, Event: FakeEvent })
if (!exported || typeof exported.apply !== 'function' || !Array.isArray(exported.inject)) throw new Error('client bundle did not export apply/inject')

/* ---- scroll fixtures for the answer-start (↑) button ---- */
const rows = []
const scrollport = {
  parentElement: null,
  scrollHeight: 2000,
  clientHeight: 500,
  scrollTop: 100,
  getBoundingClientRect: () => ({ top: 50 }),
  scrollTo(options) { this.lastScroll = options },
  querySelectorAll: () => rows,
}
function row(kind, top) {
  return {
    parentElement: scrollport,
    getAttribute(name) { return name === 'data-chat-flow-kind' ? kind : `${kind}-key` },
    getBoundingClientRect: () => ({ top }),
  }
}
const user = row('user', 100)
const context = row('context', 150)
const assistant = row('assistant-step', 200)
const tail = row('turn-tail', 800)
rows.push(user, context, assistant, tail)
const arrowButton = { closest(selector) { return selector === '[data-chat-anchor-key]' ? tail : null } }

/* ---- re-run fixtures ---- */
function makeSnapshot(answerBlocks) {
  return {
    locations: { getTurn: (turn) => (turn === 8 ? ['user-1', 'assistant-1', 'tail-1'] : []) },
    nodes: {
      get(key) {
        if (key === 'user-1') return { kind: 'user', data: { content: [{ type: 'text', text: '  把 README 改好  ' }, { type: 'image' }] } }
        if (key === 'assistant-1') return { kind: 'assistant-step', data: { blocks: answerBlocks } }
        return undefined
      },
    },
    timeline: { turnOrder: [7, 8] },
  }
}
/* Nothing delivered yet: the 429 / dead-connection case. */
const snapshot = makeSnapshot([])
/* A delivered prefix the Host kept in model history: the mid-answer case. */
const snapshotWithAnswer = makeSnapshot([{ kind: 'text', text: '  ## 现状  ' }, { kind: 'reasoning', text: '思考' }])
const calls = { prompt: [], cancel: 0, using: [], submissions: [] }
const session = {
  getSnapshot: () => ({ openState: 'open', running: true }),
  cancel: async () => { calls.cancel += 1; return { ok: true } },
  beginSubmission: (input) => {
    calls.submissions.push(input)
    return { requestId: `request-${calls.submissions.length}`, abandon: () => { calls.abandoned = (calls.abandoned ?? 0) + 1 } }
  },
  prompt: async (content, mode, signal, requestId) => {
    calls.prompt.push({ content, mode, requestId })
    return { ok: true }
  },
}
const sessions = {
  binding: (sessionId) => (sessionId === 'session-a' ? { sessionId, session } : undefined),
  using: async (sessionId, options, operation) => {
    calls.using.push({ sessionId, options })
    return operation({ binding: { session } })
  },
}
const uiConversation = { binding: () => ({ target: () => ({ getSnapshot: () => snapshot }) }) }
const rerunButton = { closest(selector) { return selector === '[data-turn-tail]' ? { getAttribute: () => '8' } : null } }


/** Apply the plugin against a session whose prompt behaves as given. */
function applyWith(session, prompt, view = snapshot) {
  const local = []
  const localSlots = {
    inject(_name, callback) { return callback() },
    register(options, render) { local.push({ options, render }); return () => {} },
  }
  exported.apply({
    get(name) { return name === 'slots' ? localSlots : undefined },
    slots: localSlots,
    sessions: {
      binding: (sessionId) => (sessionId === 'session-a' ? { sessionId, session } : undefined),
      // Record every prompt even when the test supplies its own behaviour, so
      // assertions read this send rather than an earlier one.
      using: async (_id, _o, operation) => operation({
        binding: {
          session: {
            ...session,
            prompt: async (content, mode, signal, requestId) => {
              calls.prompt.push({ content, mode, requestId })
              return prompt(content, mode)
            },
          },
        },
      }),
    },
    uiConversation: { binding: () => ({ target: () => ({ getSnapshot: () => view }) }) },
    effect(callback) { return callback() },
  })
  return local
}

/* ---- slot registry ---- */
const entries = []
const slots = {
  inject(_name, callback) { return callback() },
  register(options, render) { entries.push({ options, render }); return () => {} },
}
const ctx = {
  get(name) { return name === 'slots' ? slots : undefined },
  slots,
  sessions,
  uiConversation,
  effect(callback) { return callback() },
}
exported.apply(ctx)

function entry(slot, id) {
  const found = entries.find(candidate => candidate.options.name === slot && candidate.options.id === id)
  if (found === undefined) throw new Error(`missing registration ${slot}/${id}`)
  return found
}
const arrowRender = entry('conversation.chat.assistant-actions', 'answer-start').render
const assistantRerunRender = entry('conversation.chat.assistant-actions', 'answer-rerun').render
const tailRerunRender = entry('conversation.chat.turnTail', 'answer-rerun').render
if (entries.length !== 3) throw new Error(`unexpected registration count: ${entries.length}`)
for (const candidate of entries) {
  if (candidate.options.name !== 'conversation.chat.turnTail' && candidate.options.name !== 'conversation.chat.assistant-actions') {
    throw new Error(`unexpected slot: ${candidate.options.name}`)
  }
}

/* ---- ↑ behaviour is unchanged ---- */
const arrow = arrowRender()
if (arrow.children[0] !== '↑') throw new Error('answer-start glyph changed')
arrow.props.onClick({ currentTarget: arrowButton })
if (!scrollport.lastScroll || scrollport.lastScroll.behavior !== 'smooth') throw new Error('scroll behavior was not smooth')
if (scrollport.lastScroll.top !== 234) throw new Error(`unexpected target scrollTop: ${scrollport.lastScroll.top}`)

/* ---- ↑ targets its own Turn's laid-out answer, not a folded process row ----
   A completed Turn folds its reasoning rows with `hidden`, which keeps them in
   the DOM at zero height. The first assistant row is therefore not the answer,
   and a Turn opened by a steering/batch input has no user row to walk back to.
   The action row names its Turn, so resolution must use that number. */
function foldedRow(kind, top, turn, hidden = false) {
  return {
    parentElement: null,
    getAttribute(name) {
      if (name === 'data-chat-flow-kind') return kind
      if (name === 'data-chat-turn') return String(turn)
      if (name === 'data-chat-anchor-key') return `${kind}-${turn}-${top}`
      return null
    },
    closest(selector) {
      if (selector === '[hidden]') return hidden ? {} : null
      return null
    },
    getBoundingClientRect: () => ({ top }),
  }
}
function foldedButton(tail, turn) {
  return {
    closest(selector) {
      if (selector === '[data-chat-anchor-key]') return tail
      if (selector === '[data-turn-tail]') {
        return { getAttribute: name => (name === 'data-turn-tail' ? String(turn) : null) }
      }
      return null
    },
  }
}
const foldedRows = [
  foldedRow('user', 100, 1),
  foldedRow('assistant-step', 150, 1, true),
  foldedRow('assistant-step', 500, 1),
  foldedRow('turn-tail', 800, 1),
  // Turn 2 starts without a user row: a steering/batch claim opens it.
  foldedRow('assistant-step', 900, 2, true),
  foldedRow('assistant-step', 1200, 2),
  foldedRow('turn-tail', 1500, 2),
]
const foldedScrollport = {
  parentElement: null,
  scrollHeight: 2000,
  clientHeight: 500,
  scrollTop: 100,
  getBoundingClientRect: () => ({ top: 50 }),
  scrollTo(options) { this.lastScroll = options },
  querySelectorAll: () => foldedRows,
}
for (const row of foldedRows) row.parentElement = foldedScrollport
arrow.props.onClick({ currentTarget: foldedButton(foldedRows[3], 1) })
if (foldedScrollport.lastScroll?.top !== 534) {
  throw new Error(`↑ must skip the folded reasoning row of Turn 1: ${foldedScrollport.lastScroll?.top}`)
}
foldedScrollport.lastScroll = undefined
arrow.props.onClick({ currentTarget: foldedButton(foldedRows[6], 2) })
if (foldedScrollport.lastScroll?.top !== 1234) {
  throw new Error(`↑ must stay inside Turn 2 without a user row: ${foldedScrollport.lastScroll?.top}`)
}

/* ---- at the floor, ↑ lands now and releases tail follow ----
   The Conversation keeps following the tail until it samples reader movement
   500 ms later. A Turn streaming in that window would pull the view back, so
   the click must settle its landing immediately instead of racing a smooth
   animation it is about to lose. */
const floorRows = [
  foldedRow('user', -600, 3),
  foldedRow('assistant-step', -200, 3),
  foldedRow('turn-tail', 400, 3),
]
const floorScrollport = {
  parentElement: null,
  scrollHeight: 2000,
  clientHeight: 500,
  scrollTop: 1500,
  events: [],
  getBoundingClientRect: () => ({ top: 50 }),
  scrollTo(options) { this.lastScroll = options },
  dispatchEvent(event) { this.events.push(event.type); return true },
  querySelectorAll: () => floorRows,
}
for (const row of floorRows) row.parentElement = floorScrollport
arrow.props.onClick({ currentTarget: foldedButton(floorRows[2], 3) })
if (floorScrollport.lastScroll !== undefined) throw new Error('↑ at the floor must not start a losing smooth scroll')
if (floorScrollport.scrollTop !== 1234) throw new Error(`↑ at the floor must land immediately: ${floorScrollport.scrollTop}`)
if (floorScrollport.events.join(',') !== 'scroll,scrollend') {
  throw new Error(`↑ at the floor must settle its scroll: ${floorScrollport.events.join(',')}`)
}

/* ---- re-run sits beside ↑ in a completed Turn ---- */
const completed = assistantRerunRender({ sessionId: 'session-a', messageId: 'message-1' })
if (completed.type !== 'button' || completed.children[0] !== '↻') throw new Error('answer-rerun glyph is wrong')
if (completed.props.title !== '继续或重新执行这一轮（中断则续跑，已完整回答则需再点一次确认）') throw new Error('answer-rerun title is wrong')
if (completed.props['aria-label'] !== '重新执行这一轮') throw new Error('answer-rerun aria-label is wrong')
if (entries[2].options.order !== 40 || entries[1].options.order !== 30) throw new Error('action row ordering changed')

/* ---- re-run fills the tail row of an interrupted Turn ---- */
const closingTail = { turn: { turn: 8, data: { get: () => ({ closing: null }) } }, seq: 30, sessionId: 'session-a' }
const tailRow = tailRerunRender(closingTail)
if (tailRow === null || tailRow.type !== 'div') throw new Error('turnTail re-run row is missing')
if (tailRow.children[0].children[0] !== '↑') throw new Error('turnTail row lost the answer-start arrow')
if (tailRow.children[1].children[0] !== '↻') throw new Error('turnTail row is missing the re-run glyph beside the arrow')
const durable = { turn: { turn: 8, data: { get: () => ({ closing: { finalNode: { messageId: 'message-1' } } }) } }, seq: 30, sessionId: 'session-a' }
if (tailRerunRender(durable) !== null) throw new Error('turnTail re-run should defer to the standard action row')

/* ---- clicking re-sends this Turn's opening text, cancelling the stuck execution ---- */
async function drain() { await new Promise((resolve) => setImmediate(resolve)) }
async function click(rerender) {
  calls.prompt.length = 0
  calls.cancel = 0
  rerender().props.onClick({ currentTarget: rerunButton })
  await drain()
}
function checkSent(expected) {
  if (calls.prompt.length !== 1) throw new Error(`expected one prompt, got ${calls.prompt.length}`)
  if (calls.prompt[0].mode !== 'queue') throw new Error(`unexpected prompt mode: ${calls.prompt[0].mode}`)
  const content = calls.prompt[0].content
  if (content.length !== 1 || content[0].type !== 'text' || content[0].text !== expected) {
    throw new Error(`unexpected prompt content: ${JSON.stringify(content)}`)
  }
  if (calls.cancel !== 1) throw new Error(`expected one cancel of the running Turn, got ${calls.cancel}`)
  const submission = calls.submissions.at(-1)
  if (submission === undefined || submission.mode !== 'queue' || submission.text !== expected) {
    throw new Error(`unexpected submission echo: ${JSON.stringify(submission)}`)
  }
  if (calls.prompt[0].requestId !== `request-${calls.submissions.length}`) throw new Error('prompt did not carry the echo identity')
  if ((calls.abandoned ?? 0) !== 0) throw new Error('a successful send abandoned its echo')
  const last = calls.using.at(-1)
  if (last.sessionId !== 'session-a' || last.options.source !== 'answer-rerun') throw new Error('unexpected retain options')
}

const tailGlyph = () => tailRow.children[1]
const assistantGlyph = () => completed
void (async () => {
  /* Nothing was delivered, so the Turn's own opening text is re-sent. */
  await click(tailGlyph)
  checkSent('把 README 改好')
  await click(assistantGlyph)
  checkSent('把 README 改好')

  /* A delivered prefix stays in model history, so the click asks to continue
     it rather than replaying the prompt and losing that prefix. */
  calls.submissions.length = 0
  calls.prompt.length = 0
  const answeredCtx = applyWith(session, async () => ({ ok: true }), snapshotWithAnswer)
  const answered = answeredCtx.find(candidate => candidate.options.name === 'conversation.chat.turnTail')
    .render({ ...closingTail, turn: { turn: 8, data: { get: () => ({ closing: null }) } } })
  answered.children[1].props.onClick({ currentTarget: rerunButton })
  await drain()
  if (calls.prompt.length !== 1) throw new Error(`expected one prompt, got ${calls.prompt.length}`)
  if (calls.prompt[0].content[0].text !== '继续') {
    throw new Error(`a Turn with delivered output must continue, not replay: ${JSON.stringify(calls.prompt[0].content)}`)
  }

  /* ---- a rejected send retires its echo and reports the failure ---- */
  calls.abandoned = 0
  calls.submissions.length = 0
  const rejectCtx = applyWith(session, async () => ({ ok: false, error: { code: 'RATE_LIMIT', message: 'too many requests' } }))
  const rejected = rejectCtx.find(candidate => candidate.options.name === 'conversation.chat.turnTail').render(closingTail)
  rejected.children[1].props.onClick({ currentTarget: rerunButton })
  await drain()
  if (calls.abandoned !== 0) throw new Error('a rejected send must let the identifiable echo retire itself')

  /* ---- a thrown send abandons its echo so no phantom turn is left behind ---- */
  calls.abandoned = 0
  calls.submissions.length = 0
  const throwCtx = applyWith(session, async () => { throw new Error('transport down') })
  const thrown = throwCtx.find(candidate => candidate.options.name === 'conversation.chat.turnTail').render(closingTail)
  thrown.children[1].props.onClick({ currentTarget: rerunButton })
  await drain()
  if (calls.abandoned !== 1) throw new Error('a thrown send must abandon its echo exactly once')

  console.log('formal client load and behavior passed')
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
