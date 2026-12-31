import { Injectable, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { createServer, Server } from 'node:http';
import { statSync, readFileSync } from 'node:fs';

const bounds=[0.025,0.05,0.1,0.25,0.5,1,2,5,10];
const buckets=bounds.map(()=>0);
let count=0, errors=0, latency=0, jobs=0;
export function recordHttp(status:number,seconds:number) {
  count++;
  if(status>=500)errors++;
  latency+=seconds;
  bounds.forEach((upper,i)=>{if(seconds<=upper)buckets[i]++});
}
export function failedJob() { jobs++; }

function render() {
  const lines=[
    'peopleos_http_total '+count, 'peopleos_http_errors_total '+errors,
    'peopleos_failed_jobs_total '+jobs, 'peopleos_resident_bytes '+process.memoryUsage().rss,
    '# TYPE peopleos_latency_seconds histogram',
    ...bounds.map((upper,i)=>'peopleos_latency_seconds_bucket{le="'+upper+'"} '+buckets[i]),
    'peopleos_latency_seconds_bucket{le="+Inf"} '+count,
    'peopleos_latency_seconds_sum '+latency,'peopleos_latency_seconds_count '+count,
  ];
  try {
    lines.push('peopleos_jobs_index_timestamp '+statSync('/jobs/workspaces').mtimeMs/1000);
    lines.push('peopleos_backup_timestamp '+statSync('/jobs/backup-ok').mtimeMs/1000);
    const size=Number(readFileSync('/jobs/database-bytes','utf8'));
    if(Number.isFinite(size))lines.push('peopleos_database_bytes '+size);
  } catch { /* absent time series trigger separate alerts */ }
  return lines.join('\n')+'\n';
}

@Injectable()
export class Metrics implements OnApplicationBootstrap, OnApplicationShutdown {
  private server?:Server;
  onApplicationBootstrap(){
    if(process.env.INTERNAL_METRICS!=='true')return;
    this.server=createServer((req,res)=>{
      if(req.url!=='/metrics'||req.method!=='GET'){res.writeHead(404).end();return;}
      res.writeHead(200,{'Content-Type':'text/plain; version=0.0.4','Cache-Control':'no-store'});
      res.end(render());
    }).listen(9100,'0.0.0.0');
  }
  onApplicationShutdown(){this.server?.close();}
}
