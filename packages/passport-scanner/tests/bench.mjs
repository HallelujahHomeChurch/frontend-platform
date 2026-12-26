import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createServer} from 'vite';
import {chromium, webkit} from 'playwright';
import {cases} from './fixtures.mjs';

const root = resolve(import.meta.dirname, '..');
const assets = {
  'worker.min.js':'tesseract.js/dist/worker.min.js',
  'core.wasm.js':'tesseract.js-core/tesseract-core-lstm.wasm.js',
  'mrz.traineddata.gz':'web-mrz-reader/public/model/mrz.traineddata.gz'
};
const server = await createServer({root,configFile:false,logLevel:'error',
  server:{host:'127.0.0.1',port:0,hmr:false},
  plugins:[{name:'synthetic-assets',configureServer(server){
    server.middlewares.use((req,res,next)=>{
      if(req.url === '/') { res.setHeader('Content-Type','text/html'); return res.end('<!doctype html><title>Synthetic OCR</title>'); }
      const file = req.url.split('/').at(-1);
      if(!Object.hasOwn(assets,file)) return next();
      res.setHeader('Content-Type',file.endsWith('.js') ? 'text/javascript':'application/octet-stream');
      res.end(readFileSync(resolve(root,'node_modules',assets[file])));
    });
  }}]});
let browser;
try {
  await server.listen();
  browser = await (process.argv.includes('--webkit') ? webkit : chromium).launch();
  const page = await browser.newPage();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.goto(origin);
  await page.evaluate(async () => {
    window.scanner = await import('/src/index.ts');
    window.fixture = (await import('/tests/fixtures.mjs')).fixture;
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function(message,...rest) {
      if(message.action === 'recognize') window.attempts++;
      return send.call(this,message,...rest);
    };
  });
  const samples = process.argv.includes('--full') ? cases : cases.slice(0,7);
  for(const sample of samples) {
    const result = await page.evaluate(async ({sample,raw}) => {
      const {file,expected} = await window.fixture(sample);
      const signal = AbortSignal.timeout(30000);
      const start = performance.now();
      window.attempts = 0;
      const ready = raw ? file : await window.scanner.preparePassportPhoto(file,signal);
      const base = location.origin+'/assets/';
      const reading = await Promise.race([window.scanner.scanPassport(ready,signal,{
        workerPath:base+'worker.min.js', corePath:base+'core.wasm.js', langPath:base.slice(0,-1)
      }), new Promise((_, reject) => signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))]);
      const keys = Object.keys(expected);
      const fields = {...expected,birth:'1990-11-22',gender:'female',issuer:'TW',nationality:'TW'};
      const wrong = Object.keys(fields).filter(k=>reading?.[k] !== undefined && reading[k] !== fields[k]);
      const missing = keys.filter(k=>!reading?.[k]);
      const exact = !sample.invalid && !!expected.given && !wrong.length && !missing.length;
      const unsafe = sample.invalid ? !!reading : !!wrong.length || (!expected.given && !!(reading?.family || reading?.given));
      return {id:sample.id, exact, unsafe, rejected:!reading, wrong, missing, attempts:window.attempts,ms:Math.round(performance.now()-start)};
    }, {sample,raw:process.argv.includes('--raw')});
    console.log(JSON.stringify(result));
    if(result.unsafe || (samples.indexOf(sample)<6 && !result.exact)) process.exitCode = 1;
  }
} finally {
  await browser?.close();
  await server.close();
}
