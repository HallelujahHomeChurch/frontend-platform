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
  if (new Set(samples.map(sample => sample.id)).size !== (process.argv.includes('--full') ? 227 : 7)) {
    throw new Error('Unexpected synthetic case count');
  }
  const groups = new Map();
  const minimum = {'glare-linear':45, 'glare-radial':16, 'glare-white':12,
    'shadow-linear':42, 'shadow-radial':process.argv.includes('--webkit') ? 15 : 16};
  let glareAttempts = 0, strongExact = 0;
  for(const sample of samples) {
    const result = await page.evaluate(async ({sample,raw}) => {
      const {file,expected} = await window.fixture(sample);
      const signal = AbortSignal.timeout(30000);
      const start = performance.now();
      window.attempts = 0;
      const ready = raw ? file : await window.scanner.preparePassportPhoto(file,signal);
      const base = location.origin+'/assets/';
      let lighting;
      const reading = await Promise.race([window.scanner.scanPassport(ready,signal,{
        workerPath:base+'worker.min.js', corePath:base+'core.wasm.js', langPath:base.slice(0,-1)
      }, issue => { lighting = issue; }), new Promise((_, reject) => signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))]);
      const keys = Object.keys(expected);
      const fields = {...expected,birth:'1990-11-22',gender:'female',issuer:'TW',nationality:'TW'};
      const wrong = Object.keys(fields).filter(k=>reading?.[k] !== undefined && reading[k] !== fields[k]);
      const missing = keys.filter(k=>!reading?.[k]);
      const exact = !sample.invalid && !!expected.given && !wrong.length && !missing.length;
      const unsafe = sample.invalid ? !!reading : !!wrong.length || (!expected.given && !!(reading?.family || reading?.given));
      return {id:sample.id, lighting, exact, unsafe, rejected:!reading, wrong, missing, attempts:window.attempts,ms:Math.round(performance.now()-start)};
    }, {sample,raw:process.argv.includes('--raw')});
    console.log(JSON.stringify(result));
    const single = sample.name === 'SOLO';
    const required = !sample.invalid && !single && sample.opacity === undefined;
    if (sample.opacity !== undefined) {
      const key = sample.white ? 'glare-white' : sample.effect + (sample.holdout ? '-radial' : '-linear');
      const group = groups.get(key) ?? {exact:0, total:0};
      group.total++;
      if (result.exact) group.exact++;
      groups.set(key, group);
      if (sample.effect === 'glare' && !sample.white) {
        glareAttempts += result.attempts;
        if (sample.opacity === .8 && result.exact) strongExact++;
      }
    }
    if (['shadow-90-600-0.5', 'shadow-180-300-0.8', 'shadow-270-300-0.8', 'white-90-380-0.78', 'white-270-380-0.6'].includes(sample.id) && !result.exact) process.exitCode = 1;
    if (result.attempts > 15 || result.unsafe || (required && !result.exact) ||
        (single && result.missing.some(key => key === 'number' || key === 'expiry')) ||
        (sample.blocked && !result.lighting) ||
        (result.lighting && (!result.rejected || result.lighting !== sample.effect))) process.exitCode = 1;
  }
  for (const [key, group] of groups) {
    console.error(key, group.exact + '/' + group.total);
    if (group.exact < group.total * 0.75 || group.exact < minimum[key]) process.exitCode = 1;
  }
  if (process.argv.includes('--full')) {
    console.error('strong glare', strongExact + '/16', 'original glare attempts', glareAttempts);
    // The faster of the two previous browser runs used 237 jobs for 64 glare cases.
    if (groups.size !== 5 || strongExact < 12 || glareAttempts >= 237) process.exitCode = 1;
  }
} finally {
  await browser?.close();
  await server.close();
}
