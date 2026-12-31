import {randomBytes, randomUUID} from 'node:crypto';
import {protect, reveal} from './record-privacy';
it('reads rotated records only under their original identity and retained key',()=>{
  const previous=process.env.RECORD_KEYS;
  const identity={tenantId:randomUUID(),employeeId:randomUUID(),id:randomUUID()};
  const key=randomBytes(32).toString('hex');
  const next=randomBytes(32).toString('hex');
  try {
    process.env.RECORD_KEYS=key;
    const original={...identity,...protect(identity,'private',Buffer.from('data'))};
    process.env.RECORD_KEYS=next+','+key;
    expect(reveal(original).notes).toBe('private');
    expect(()=>reveal({...original,id:randomUUID()})).toThrow();
    const rotated={...identity,...protect(identity,reveal(original).notes,reveal(original).file)};
    process.env.RECORD_KEYS=next;
    expect(()=>reveal(original)).toThrow();
    expect(reveal(rotated).file?.toString()).toBe('data');
  } finally {if(previous===undefined) delete process.env.RECORD_KEYS;else process.env.RECORD_KEYS=previous;}
});
