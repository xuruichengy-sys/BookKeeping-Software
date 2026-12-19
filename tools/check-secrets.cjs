// Scan tracked blobs only. Report object IDs, never matched text.
const {execFileSync}=require('node:child_process')
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:64*1024*1024})
const objects=new Set()
for(const entry of git('ls-files','--stage','-z').split('\0')){
  if(!entry)continue
  const [info,path]=entry.split('\t')
  if(/(^|\/)(\.env|credentials|secrets|api-key)|\.(?:pem|jks|keystore|key|har|apk)$/i.test(path))throw Error('Private file in index')
  objects.add(info.split(' ')[1])
}
if(process.argv.includes('--history')){
  for(const line of git('rev-list','--objects','--all').trim().split('\n')){
    const id=line.split(' ')[0]
    if(id)objects.add(id)
  }
}
const batch=execFileSync('git',['cat-file','--batch'],{
  input:[...objects].join('\n')+'\n',maxBuffer:128*1024*1024
})
let offset=0,scanned=0
for(const id of objects){
  const end=batch.indexOf(10,offset)
  const [oid,type,size]=batch.toString('ascii',offset,end).trim().split(' ')
  if(oid!==id||!Number.isSafeInteger(Number(size)))throw Error('Cannot scan object')
  const start=end+1
  offset=start+Number(size)+1
  if(!['blob','commit'].includes(type))continue
  const data=batch.toString('utf8',start,offset-1)
  scanned++
  if(/\bsk-[\w-]{16,}|Bearer\s+[\w.-]{20,}|-----BEGIN (?:RSA |EC )?PRIVATE KEY-----|(?:api[_-]?key|secret|token|password)\s*['"]?\s*[:=]\s*['"][\w.-]{18,}['"]/i.test(data)){
    console.error('Blocked potential secret in Git object '+id)
    process.exit(1)
  }
}
console.log('Checked '+scanned+' Git objects, no recognized key patterns')
