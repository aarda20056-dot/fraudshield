import { readFileSync, readdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { load } from 'js-yaml'

const __dirname = dirname(fileURLToPath(import.meta.url))
const frontendDir = resolve(__dirname, '..')
const openapiPath = resolve(frontendDir, '../contracts/openapi/gateway.yaml')
const handlersDir = resolve(frontendDir, 'src/mocks/handlers')

const spec = load(readFileSync(openapiPath, 'utf8'))
const methods = ['get', 'post', 'put', 'patch', 'delete']

const normalizePath = (p) => p.replace(/\{(\w+)\}/g, ':$1')

const specOps = new Set()
for (const [path, item] of Object.entries(spec.paths)) {
  for (const method of methods) {
    if (item[method]) {
      specOps.add(`${method.toUpperCase()} ${normalizePath(path)}`)
    }
  }
}

const handlerOps = new Set()
const handlerFiles = readdirSync(handlersDir).filter(
  (file) => file.endsWith('.js') && file !== 'health.js' && file !== 'scenarios.js'
)

const routeRegex = /http\.(get|post|put|patch|delete)\(\s*['"]\*\/api\/v1([^'"]+)['"]/g

for (const file of handlerFiles) {
  const src = readFileSync(resolve(handlersDir, file), 'utf8')
  let match
  while ((match = routeRegex.exec(src)) !== null) {
    const method = match[1].toUpperCase()
    const path = normalizePath(match[2])
    handlerOps.add(`${method} ${path}`)
  }
}

const missing = [...specOps].filter((op) => !handlerOps.has(op)).sort((a, b) => a.localeCompare(b))
const extra = [...handlerOps].filter((op) => !specOps.has(op)).sort((a, b) => a.localeCompare(b))

if (missing.length > 0 || extra.length > 0) {
  console.error('MSW handler kapsama denetimi başarısız!')
  if (missing.length > 0) {
    console.error('Eksik uçlar:\n  - ' + missing.join('\n  - '))
  }
  if (extra.length > 0) {
    console.error('Fazla uçlar:\n  - ' + extra.join('\n  - '))
  }
  process.exit(1)
}

console.log(`check-mocks OK: ${handlerOps.size}/${specOps.size} gateway.yaml operasyonu kapsanıyor.`)
