// Static server with gzip, mimicking GitHub Pages. Usage: node serve.js <root> <port>
const http=require('http'),fs=require('fs'),path=require('path'),zlib=require('zlib');
const root=path.resolve(process.argv[2]),port=+process.argv[3]||8731;
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.ico':'image/x-icon','.ttf':'font/ttf','.woff2':'font/woff2','.xml':'application/xml','.txt':'text/plain','.json':'application/json'};
http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';let f=path.join(root,p);
 if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){if(fs.existsSync(f+'.html'))f+='.html';else{res.writeHead(404,{'content-type':types['.html']});return res.end(fs.readFileSync(path.join(root,'404.html')));}}
 const ext=path.extname(f),body=fs.readFileSync(f),h={'content-type':types[ext]||'application/octet-stream','cache-control':'max-age=600'};
 if(/gzip/.test(req.headers['accept-encoding']||'')&&/html|css|javascript|svg|xml|json|plain|ttf/.test(h['content-type'])){h['content-encoding']='gzip';res.writeHead(200,h);return res.end(zlib.gzipSync(body));}
 res.writeHead(200,h);res.end(body);}).listen(port,'127.0.0.1');
