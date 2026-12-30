// Private Docker network only. No credentials or payloads in logs.
async function check(){
  const at=new Date().toISOString(),start=Date.now()
  try {
    const r=await fetch('http://api:3000/api/health/database',{signal:AbortSignal.timeout(5000)})
    await r.body?.cancel()
    const event={at,service:'database-readiness',status:r.status,ms:Date.now()-start}
    if(!r.ok) console.error(JSON.stringify(event))
    else console.log(JSON.stringify(event))
  } catch { console.error(JSON.stringify({at,service:'database-readiness',status:'unreachable'})) }
}
await check()
setInterval(check,60000)
