// Draws the pictures in the README with HAC's own card and control code, inside a
// mock-up of the app. Run: bun docs/images/make-images.ts <folder>, then open each
// page in a browser at 2x and save the element #w as docs/images/hac-<page>.png
// (cards, four, one-way).
const R=new URL('../../hooks/',import.meta.url).pathname
const S=await import(R+'svg.ts'); const L=await import(R+'looks.ts'); const {shade}=await import(R+'shade.ts')
const look=L.BUILT_IN.colorful, pal=look.palette
const out=process.argv[2]
const esc=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;')
const css=`*{box-sizing:border-box;margin:0}body{font-family:-apple-system,system-ui,sans-serif;background:#F4F3EF;color:#1F1F1E;-webkit-font-smoothing:antialiased}
.wrap{padding:28px;display:inline-block}.panel{background:#fff;border:1px solid #E3E1DA;border-radius:16px;padding:24px 26px;width:WIDTHpx;box-shadow:0 2px 14px #0000000d}
h1{font-size:18px;margin-bottom:12px}.q{font-size:15px;font-weight:600;line-height:1.35}.two{color:#1B7A57;font-size:12.5px;margin-top:3px}.one{color:#C0392B;font-weight:600;font-size:12.5px;margin-top:3px}
.pick{font-size:12.5px;line-height:1.4;margin:2px 0 12px}.star{color:${look.pick}}.gray{color:#6b6a65;font-size:12.5px;margin:3px 0}.cards{display:flex;flex-wrap:wrap;gap:16px 20px;margin-top:10px}
.card{width:208px}.card p{font-size:13px;line-height:1.35;margin:5px 0 4px}svg{display:block}.row{display:flex;gap:12px;margin:9px 0}.row b{font-size:14.5px;font-weight:600}.row i{font-style:normal;font-size:14.5px}.row p{font-size:12.8px;color:#6b6a65;margin-top:1px}.row em{font-style:normal;font-size:12px}
.btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:18px}.btn{background:#F1F0EC;border-radius:9px;padding:8px 13px;font-size:13.5px}.btn.p{background:#1A1A19;color:#fff}.btn.d{color:#77756e}.val{font-weight:600;font-size:15px;margin-top:6px}`
const door=(d:string)=>d==='one'?'<div class="one">One-way door · hard to undo</div>':'<div class="two">Two-way door · easy to change later</div>'
const buttons=(one:boolean,ready=!one)=>`<div class="btns"><span class="btn ${ready?'p':'d'}">Choose</span>${one?'':'<span class="btn">Decide for me</span><span class="btn">Park for later</span>'}<span class="btn d">Add a note</span><span class="btn d">Something else</span><span class="btn d">Dismiss</span></div>`
const card=(o:any,i:number,sel:boolean,faded:boolean)=>{const h=S.head(o,{accent:pal[i%pal.length],isSelected:sel,isFaded:faded,...(o.pick?{pick:o.pick}:{}),isRisky:!!o.risky,isUsual:!!o.usual},look);return `<div class="card">${h.source}<p>${esc(o.summary)}</p>${o.meters?S.meters(o.meters).source:''}</div>`}
const q=(prompt:string,d:string,pick:string|undefined,body:string)=>`<div class="q">${esc(prompt)}</div>${door(d)}${pick?`<div class="pick"><span class="star">★</span> ${esc(pick)}</div>`:''}${body}`
const pages:Record<string,{w:number,html:string}>={}
pages['cards']={w:500,html:`<h1>Customer pilot</h1>`+q('Which customers should try it first?','two','They know us well and will tell us what is wrong.',`<div class="cards">${[
 {label:'Five loyal customers',icon:'heart',summary:'Small, friendly, quick to learn from',meters:{effort:2,cost:1,risk:1},pick:78},
 {label:'One large account',icon:'building',summary:'Big signal, big expectations',meters:{effort:4,cost:3,risk:4},risky:true},
 {label:'New sign-ups',icon:'person',summary:'Fresh eyes, less patience',meters:{effort:3,cost:2,risk:3}},
 {label:'Our own staff',icon:'home',summary:'Safe, but not the real market',meters:{effort:1,cost:1,risk:1}}].map((o,i)=>card(o,i,false,false)).join('')}</div>`)+buttons(false,false)}
const sw=(on:boolean,l:string,p:string,c:boolean)=>`<div class="row">${S.toggle(on,pal[0])}<div>${on?`<b>${l}</b>`:`<i>${l}</i>`}<p>${p}</p><em><span class="star">★</span> Claude would say ${c?'yes':'no'}</em></div></div>`
pages['switches']={w:500,html:`<h1>Customer pilot</h1>`+q('What is included from day one?','two',undefined,'<div style="height:8px"></div>'+sw(true,'A named contact person','Someone the customer can call',true)+sw(true,'Weekly feedback call','Thirty minutes, same time each week',true)+sw(false,'Custom reports','Useful later, slows the start',false)+sw(true,'Discount after the pilot','A thank you for early trust',false))+buttons(false)}
const stops=(n:number,at:number)=>{const w=Math.floor(340/n);return `<div style="display:flex;margin-top:8px">${Array.from({length:n},(_,i)=>S.stop(i,n,at,w)).join('')}</div>`}
pages['slider']={w:500,html:`<h1>Customer pilot</h1>`+q('How long should the pilot run?',"two","Claude's pick: 6 weeks · 70% sure · Long enough to see a habit form.",stops(11,4)+'<div class="gray">2 weeks, quick signal &nbsp;⟷&nbsp; 12 weeks, solid evidence</div><div class="btns" style="margin-top:8px;align-items:center"><span class="btn">−</span><b>6 weeks</b><span class="btn">＋</span></div>')+buttons(false)}
const g=S.gauge(1/3,'2')
pages['dial']={w:500,html:`<h1>Customer pilot</h1>`+q('How much may the assistant do alone when a customer writes in?','two',"Claude's pick: 2 · 80% sure · Let it draft, and let a person send.",`<div style="margin:6px 0 2px">${g.source.replace('width="208" height="116"','width="290" height="162"')}</div><div class="gray">1 Only suggest &nbsp;⟷&nbsp; 4 Reply on its own</div>`)+buttons(false)}
pages['map']={w:500,html:`<h1>Customer pilot</h1>`+q('Where should this pilot sit?','two',"Claude's pick: fast, with a moderate level of finish · 65% sure",`<div class="gray">↑ more Polish</div>${S.mapPicture({x:3,y:2},look).replace(/width="210" height="210"/,'width="270" height="270"')}<div class="gray">more Speed →</div><div class="val">Speed 70 · Polish 50</div>`)+buttons(false)}
pages['one-way']={w:500,html:`<h1>Customer pilot</h1>`+q('Who receives the announcement email?','one','Claude suggests a small group: an email cannot be taken back.',`<div class="gray">Nothing chosen yet: hard to undo, so the pick is yours</div><div class="cards">${[
 {label:'Pilot customers only',icon:'target',summary:'Five people, all expecting it',meters:{risk:1},pick:85},
 {label:'All customers',icon:'megaphone',summary:'Maximum reach, questions from everyone',meters:{risk:5},risky:true}].map((o,i)=>card(o,i,false,false)).join('')}</div>`)+buttons(true)}
for(const [k,p] of Object.entries(pages)) await Bun.write(`${out}/${k}.html`,`<!doctype html><meta charset=utf8><style>${css.replace('WIDTH',String(p.w))}</style><div class="wrap" id="w"><div class="panel">${p.html}</div></div>`)
const og=`<!doctype html><meta charset=utf8><style>${css}body{width:1200px;height:630px;overflow:hidden;display:flex;align-items:center;gap:44px;padding:0 56px;background:#F4F3EF}.t{width:430px}.t h2{font-size:46px;line-height:1.12;letter-spacing:-.02em}.t p{font-size:20px;color:#6b6a65;margin-top:18px;line-height:1.4}.g{display:grid;grid-template-columns:232px 300px;gap:18px;align-items:center}.b{background:#fff;border:1px solid #E3E1DA;border-radius:16px;padding:14px;display:flex;justify-content:center}</style>
<div class="t"><h2>How should an AI agent ask you for a decision?</h2><p>Four things to design, and the agent patterns behind them</p></div><div class="g"><div style="display:grid;gap:14px">${[{label:'Five loyal customers',icon:'heart',pick:78},{label:'One large account',icon:'building',risky:true},{label:'New sign-ups',icon:'person'},{label:'Our own staff',icon:'home'}].map((o:any,i)=>S.head(o,{accent:pal[i%pal.length],isSelected:i===0,isFaded:false,...(o.pick?{pick:o.pick}:{}),isRisky:!!o.risky,isUsual:false},look).source).join('')}</div><div style="display:grid;gap:18px"><div class="b">${S.gauge(2/3,'7').source}</div><div class="b">${S.mapPicture({x:3,y:3},look)}</div></div></div>`
await Bun.write(`${out}/og.html`,og)
const strip=(k:string)=>pages[k].html.replace('<h1>Customer pilot</h1>','').replace(/<div class="btns"><span class="btn [pd]">Choose.*$/s,'')
await Bun.write(`${out}/four.html`,`<!doctype html><meta charset=utf8><style>${css.replace('WIDTH','400')}.g4{display:grid;grid-template-columns:400px 400px;gap:20px;padding:24px;width:868px;align-items:stretch}.g4 .panel{box-shadow:none}</style><div class="g4" id="w">${['switches','slider','dial','map'].map(k=>`<div class="panel">${strip(k)}</div>`).join('')}</div><script>document.title=String(document.getElementById("w").offsetHeight)</script>`)
console.log(Object.keys(pages).join(' '))
