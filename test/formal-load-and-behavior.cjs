const fs = require('fs')
const vm = require('vm')

let exported
const window = { __ModuleLoader__: { load(definition) {
  exported = definition.factory((name) => {
    if (name === 'react') return { createElement: (type, props, ...children) => ({ type, props, children }) }
    throw new Error(`unexpected dependency: ${name}`)
  })
} } }
vm.runInNewContext(fs.readFileSync('lib/client.js', 'utf8'), { window })
if (!exported || typeof exported.apply !== 'function' || !Array.isArray(exported.inject)) throw new Error('client bundle did not export apply/inject')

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
const button = {
  closest(selector) { return selector === '[data-chat-anchor-key]' ? tail : null },
}
let registered
const slots = {
  inject(_name, callback) { return callback() },
  register(_options, render) { registered = render; return () => {} },
}
const ctx = {
  get(name) { return name === 'slots' ? slots : undefined },
  slots,
  effect(callback) { return callback() },
}
exported.apply(ctx)
const rendered = registered()
rendered.props.onClick({ currentTarget: button })
if (!scrollport.lastScroll || scrollport.lastScroll.behavior !== 'smooth') throw new Error('scroll behavior was not smooth')
if (scrollport.lastScroll.top !== 234) throw new Error(`unexpected target scrollTop: ${scrollport.lastScroll.top}`)
console.log('formal client load and behavior passed')
