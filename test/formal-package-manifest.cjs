const fs = require('fs')
const manifest = JSON.parse(fs.readFileSync('package.json', 'utf8'))
if (manifest.main !== './lib/index.js') throw new Error('invalid host entry')
if (manifest.exports['./client'] !== './lib/client.js') throw new Error('invalid client export')
if (!manifest.dsh || !manifest.dsh.client || manifest.dsh.client.platform !== 'web') throw new Error('missing web client declaration')
for (const file of [manifest.main, manifest.exports['./client']]) {
  if (!fs.existsSync(file)) throw new Error(`missing built artifact: ${file}`)
}
console.log('formal package manifest and artifacts passed')
