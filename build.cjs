const fs = require('node:fs')
const read = path => fs.readFileSync(path,'utf8').replaceAll('\r\n','\n')
const seed = JSON.stringify(JSON.parse(read('acceptance/sample.json')))
// Initialize pure modules before features that depend on them. Each script
// remains directly importable in Node for isolated tests.
const modules=[
  'book','report','language','grounding','share','insights','categories','undo','movement',
  'ledger','dialogue','device-store','intent','batch','vision','agent','assistant'
]
const scripts=modules.map(name=>read('src/'+name+'.js')).join('\n')
const html = read('src/phone.html')
  .replace('/* sample */', () => JSON.stringify({...JSON.parse(seed),entries:[],budgets:[],exportedAt:'2020-01-01T00:00:00Z'}))
  .replace('<!-- assistant styles -->', () => '<style>'+read('src/day.css')+read('src/categories.css')+read('src/assistant.css')+'</style>')
  .replace('/* assistant scripts */', () => scripts)
fs.writeFileSync('index.html',html)
