import os, re, shutil, sys
SRC='/home/user/regent-company-website'
DST=sys.argv[1]
if os.path.exists(DST): shutil.rmtree(DST)
shutil.copytree(SRC, DST, ignore=shutil.ignore_patterns('.git','.github'))
for rel in ['regent-enquiries.html','assets/enquiry-admin.css','assets/enquiry-admin.js','CNAME','.nojekyll','sitemap.xml','robots.txt']:
    fp=os.path.join(DST,rel)
    if os.path.exists(fp): os.remove(fp)
BANNER='<div role="note" style="background:#321A45;color:#FCF8F2;font:14px/1.4 DM Sans,Arial,sans-serif;padding:10px 20px;text-align:center">Private preview. Enquiries are simulated and nothing is sent to Regent.</div>'
for root,_,fs in os.walk(DST):
    for f in fs:
        p=os.path.join(root,f)
        if not f.endswith('.html'): continue
        s=open(p,encoding='utf-8').read()
        s=re.sub(r'(href|src)="/"', r'\1="index.html"', s)
        s=re.sub(r'(href|src)="/(?!/)', r'\1="', s)
        s=re.sub(r'<meta name="robots" content="[^"]*">','<meta name="robots" content="noindex,nofollow">',s)
        s=re.sub(r"(<meta http-equiv=\"Content-Security-Policy\" content=\")[^\"]*(\">)", lambda m: m.group(1)+"default-src 'none'; script-src 'self'; script-src-attr 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'"+m.group(2), s)
        s=re.sub(r'(<title>[^<]*</title>)', lambda m: m.group(1)+'<meta name="claude:search" content="Private preview of The Regent Collection website, a London venture development company. Pages cover services for founders and established businesses, the approach, client work, its in-development courier venture and a project enquiry form. Enquiries are simulated in this preview.">', s, count=1)
        s=re.sub(r'(<body[^>]*>)', lambda m: m.group(1)+BANNER, s, count=1)
        if f=='start-a-venture.html':
            s=s.replace('<script src="assets/enquiry.js', '<script src="assets/preview-mock.js"></script>\n<script src="assets/enquiry.js',1)
        open(p,'w',encoding='utf-8').write(s)
css=os.path.join(DST,'assets','site.css')
c=open(css,encoding='utf-8').read().replace("url('/assets/fonts/","url('fonts/").replace('url("/assets/fonts/','url("fonts/')
open(css,'w',encoding='utf-8').write(c)
open(os.path.join(DST,'assets','preview-mock.js'),'w',encoding='utf-8').write(r"""// PREVIEW ONLY. Answers the enquiry endpoint with fictitious responses. Not part of the public site.
(() => {
  const endpoint = 'https://anmrzqcvzxhjvmitkczc.supabase.co/functions/v1/regent-venture-enquiries';
  const realFetch = window.fetch.bind(window);
  let failNext = new URLSearchParams(location.search).has('preview-fail');
  let count = 0;
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    if (url !== endpoint) return realFetch(input, init);
    return new Promise(resolve => setTimeout(() => {
      if (failNext) { failNext = false; resolve(new Response(JSON.stringify({ error: 'Simulated outage in the preview. Your details are still in the form.' }), { status: 500, headers: { 'Content-Type': 'application/json' } })); return; }
      count += 1;
      resolve(new Response(JSON.stringify({ reference: 'PREVIEW-' + String(count).padStart(4, '0') }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    }, 900));
  };
})();
""")
open(os.path.join(DST,'PREVIEW-README.txt'),'w',encoding='utf-8').write("""The Regent Collection: private preview of the redesigned website

HOW TO OPEN
1. Unzip this folder anywhere on your computer.
2. Double-click index.html (or drag it into a browser window).
   No server, internet connection or installation is needed.

WHAT TO TRY
- Enquiry failure and retry: open start-a-venture.html?preview-fail=1 and send the form.
  The first send fails on purpose; the second succeeds with a fictitious reference.
- Presets: start-a-venture.html?audience=founders&service=assessment (or service=strategy,
  branding, systems, operations; audience=businesses).

WHAT IS NOT REAL IN THIS PREVIEW
- Enquiries are simulated by a preview-only script (assets/preview-mock.js). Nothing is sent to Regent.
- Regent Mile is in development. Its pages say so; they do not take bookings.
- Pages are marked noindex and carry a preview banner. The public site is not changed by this preview.
""")
print('preview written to', DST)
