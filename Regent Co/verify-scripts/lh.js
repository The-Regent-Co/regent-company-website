// Run Lighthouse (mobile) over every page; write JSON summary. Usage: node lh.js <base> <out.json> [pages...]
const fs=require('fs');
(async()=>{const {default:lighthouse}=await import('lighthouse');const chromeLauncher=await import('chrome-launcher');
const base=process.argv[2],out=process.argv[3];let pages=process.argv.slice(4);
if(!pages.length)pages=fs.readdirSync('/home/user/regent-company-website').filter(f=>f.endsWith('.html')).sort();
const chrome=await chromeLauncher.launch({chromePath:'/opt/pw-browsers/chromium',chromeFlags:['--headless=new','--no-sandbox']});
const res={};
for(const p of pages){const r=await lighthouse(base+'/'+p,{port:chrome.port,output:'json',logLevel:'error',onlyCategories:['performance','accessibility','best-practices','seo']});
 const l=r.lhr,c=l.categories;const s=k=>Math.round(c[k].score*100);
 const fails=[];for(const k of Object.keys(c))for(const a of c[k].auditRefs){const au=l.audits[a.id];if(a.weight>0&&au.score!==null&&au.score<1)fails.push(`${k}:${a.id}(${au.score})`);}
 const items=(l.audits['network-requests'].details||{}).items||[];
 const bytes=t=>items.filter(i=>t(i)).reduce((a,i)=>a+(i.transferSize||0),0);
 res[p]={perf:s('performance'),a11y:s('accessibility'),bp:s('best-practices'),seo:s('seo'),lcp:Math.round(l.audits['largest-contentful-paint'].numericValue),cls:+l.audits['cumulative-layout-shift'].numericValue.toFixed(3),tbt:Math.round(l.audits['total-blocking-time'].numericValue),
  codeKB:+(bytes(i=>['Document','Stylesheet','Script'].includes(i.resourceType))/1024).toFixed(1),fontKB:+(bytes(i=>i.resourceType==='Font')/1024).toFixed(1),imgKB:+(bytes(i=>i.resourceType==='Image')/1024).toFixed(1),totalKB:+(bytes(()=>true)/1024).toFixed(1),fails};
 console.log(p,JSON.stringify(res[p]));}
await chrome.kill();fs.writeFileSync(out,JSON.stringify(res,null,1));})();
