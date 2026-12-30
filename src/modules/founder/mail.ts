export async function mail(to:string,subject:string,text:string,key:string) {
  if(!process.env.RESEND_API_KEY||!process.env.MAIL_FROM)return false;
  const r=await fetch('https://api.resend.com/emails',{
    method:'POST',headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':key},
    body:JSON.stringify({from:process.env.MAIL_FROM,to:[to],subject,text}),signal:AbortSignal.timeout(8000),
  });
  return r.ok;
}
