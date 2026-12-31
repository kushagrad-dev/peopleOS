import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { createCipheriv,createDecipheriv,randomBytes,createHash } from 'node:crypto';
import { createConnection } from 'node:net';

type Scope = {id:string; tenantId:string; employeeId:string};
type Stored = Scope & {keyId:string|null; notes:string; file?:Uint8Array|null};
const unavailable=()=> new ServiceUnavailableException('Record protection unavailable');
function ring() {
  const values = (process.env.RECORD_KEYS??'').split(',');
  if(values.some(k=>!/^[a-f0-9]{64}$/i.test(k))) throw unavailable();
  return values.map(k=>{
    const key=Buffer.from(k,'hex');
    return {key,id:createHash('sha256').update(key).digest('hex').slice(0,24)};
  });
}
function context(scope:Scope,field:string) {
  return Buffer.from([scope.tenantId,scope.employeeId,scope.id,field].join(':'));
}
export function protect(scope:Scope,notes:string,file?:Uint8Array|null) {
  const [{key,id}] = ring();
  function seal(bytes:Uint8Array,field:string) {
    const iv=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(context(scope,field));
    const ciphertext=Buffer.concat([cipher.update(bytes),cipher.final()]);
    return Buffer.concat([iv,cipher.getAuthTag(),ciphertext]);
  }
  return {keyId:id,notes:seal(Buffer.from(notes),'notes').toString('base64'),file:file?new Uint8Array(seal(file,'file')):null};
}
export function reveal(row:Stored) {
  if(!row.keyId) return {notes:row.notes,file:row.file};
  const entry=ring().find(k=>k.id===row.keyId);
  if(!entry)throw unavailable();
  function open(bytes:Uint8Array,field:string) {
    const cipher=createDecipheriv('aes-256-gcm',entry!.key,bytes.subarray(0,12));
    cipher.setAAD(context(row,field));
    cipher.setAuthTag(bytes.subarray(12,28));
    return Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]);
  }
  return {notes:open(Buffer.from(row.notes,'base64'),'notes').toString(),file:row.file?open(row.file,'file'):null};
}

export async function scanDocument(bytes:Uint8Array) {
  const host=process.env.CLAMD_HOST;
  if(!host && process.env.NODE_ENV==='test')return;
  if(!host) throw unavailable();
  await new Promise<void>((resolve,reject)=>{
    const socket=createConnection({host,port:Number(process.env.CLAMD_PORT??3310)});
    let result='';
    const timer=setTimeout(()=>finish(unavailable()),3000);
    function finish(error?:Error) {
      clearTimeout(timer);
      socket.destroy();
      if(error) reject(error); else resolve();
    }
    socket.on('error',()=>finish(unavailable()));
    socket.on('end',()=>finish(unavailable()));
    socket.on('connect',()=>{
      const size=Buffer.alloc(4);
      size.writeUInt32BE(bytes.byteLength);
      socket.write(Buffer.concat([Buffer.from('zINSTREAM\0'),size,bytes,Buffer.alloc(4)]));
    });
    socket.on('data',chunk=>{
      result+=chunk.toString();
      if(result.length>1024) return finish(unavailable());
      if(!result.includes('\0'))return;
      if(result==='stream: OK\0') finish();
      else if(result.endsWith(' FOUND\0')) finish(new BadRequestException('Document rejected by scanner'));
      else finish(unavailable());
    });
  });
}
