// Stop at the first failed gate, including browser assertion failures.
const {spawnSync}=require('node:child_process')
const list=['build.cjs','test.cjs','tests/book.cjs','tests/recovery.cjs','tests/report.cjs','tests/eval.cjs','tests/turns.cjs','tests/life.cjs','tests/walkthrough.cjs','tests/boundary.cjs','tests/vision.cjs','tests/batch.cjs','tests/movement.cjs','tests/insights.cjs','tests/daily.cjs','tests/ranges.cjs','smoke.cjs','tests/assistant-ui.cjs','tests/interrupt.cjs','tests/operations-ui.cjs','tests/categories.cjs','tests/human-ui.cjs','tests/provider-switch.cjs','browser-agent.cjs']
for(const script of list){
  console.log('→ '+script)
  const result=spawnSync(process.execPath,[script],{stdio:'inherit',timeout:180000})
  if(result.error)throw result.error
  if(result.status!==0)process.exit(result.status||1)
}
console.log('PASS '+list.length+' steps')
