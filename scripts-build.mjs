import { readFile, writeFile } from 'node:fs/promises'

const source = (await readFile('src/client.js', { encoding: 'utf8' }))
  .replace(/^import React from 'react'\n\n/, '')
  .replace('export const inject =', 'const inject =')
  .replace('export function apply(', 'function apply(')

const bundle = `window.__ModuleLoader__.load({
  id: "dsh-answer-start-plugin",
  factory: (require) => {
    const React = require("react")
    const module = { exports: {} }
    const exports = module.exports
${source.split('\n').map((line) => `    ${line}`).join('\n')}
    exports.inject = inject
    exports.apply = apply
    return module.exports
  }
})
`
await writeFile('lib/client.js', bundle)
await writeFile('lib/index.js', 'export function apply() {}\n')
