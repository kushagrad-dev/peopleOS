// Produce a static-only Vercel upload without copying environment files or repository metadata.
const {execFileSync} = require("node:child_process");
const {mkdirSync,cpSync,writeFileSync,existsSync} = require("node:fs");
const {resolve,join} = require("node:path");
const [out, origin] = process.argv.slice(2);
if (!out || !origin || (origin !== "--preview" && !/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(origin))) {
  throw Error("Pass an output directory and either --preview or the Render HTTPS origin");
}
const preview = origin === "--preview";
const destination = resolve(out);
if (existsSync(join(destination,"dist"))) throw Error("Use a fresh output directory");
const cwd = resolve(__dirname,"../frontend");
execFileSync("npm",["run","build"],{cwd,stdio:"inherit",env:{
  ...process.env,VITE_API_BASE_URL:"/api",VITE_PREVIEW_ONLY:String(preview)
}});
mkdirSync(destination,{recursive:true});
cpSync(join(cwd,"dist"),join(destination,"dist"),{recursive:true});
const policy = "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:";
const config = {
  framework:null, buildCommand:null, outputDirectory:"dist",
  headers:[{source:"/(.*)",headers:Object.entries({
    "Content-Security-Policy":policy,
    "Cross-Origin-Opener-Policy":"same-origin","Cross-Origin-Resource-Policy":"same-origin",
    "Permissions-Policy":"camera=(), microphone=(), geolocation=()",
    "X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Frame-Options":"DENY"
  }).map(([key,value])=>({key,value}))},
  {source:"/api/:path*",headers:[{key:"Cache-Control",value:"private, no-store"}]}],
  rewrites:preview ? [] : [{source:"/api/:path*",destination:origin+"/api/:path*"}],
};
writeFileSync(join(destination,"vercel.json"),JSON.stringify(config,null,2));
writeFileSync(join(destination,".vercelignore"),".env*\n.git\nnode_modules\n");
