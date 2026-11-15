// Suitsutest (jsdom + fake-indexeddb): migratsioon, päevalimiit, ajaloovaade, kõik vaated, varukoopia, salvestus.
// Käivita: npm install && npm test
const fs=require('fs');const {JSDOM}=require('jsdom');const fdb=require('fake-indexeddb');
const html=fs.readFileSync(require('path').join(__dirname,'..','index.html'),'utf8').replace(/<link[^>]+>/g,'');
const pad=n=>String(n).padStart(2,'0'),now=new Date();
const mkOf=o=>{const d=new Date(now.getFullYear(),now.getMonth()+o,1);return `${d.getFullYear()}-${pad(d.getMonth()+1)}`};
let fails=0;const ok=(c,m)=>{if(!c){fails++;console.log('FAIL:',m)}else console.log('ok  :',m)};const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const old={schema:1,income:1000,fixedPlan:40,returnRate:8,allocations:[{id:'invest',name:'Inv',pct:15,invest:true}],
 categories:[{id:'food',name:'Toit',color:'#2f855a',daily:true},{id:'fun',name:'Muu',color:'#b7791f',daily:true},{id:'fixed',name:'Püsi',color:'#6b46c1',daily:false}],
 tx:[{id:'a1',date:`${mkOf(-5)}-03`,amount:20,cat:'food'},{id:'a2',date:`${mkOf(-5)}-10`,amount:30,cat:'fun'},{id:'a3',date:`${mkOf(-5)}-12`,amount:50,cat:'fixed'},{id:'z',date:`${mkOf(0)}-01`,amount:5,cat:'food'}],
 rules:[],transfers:{[mkOf(-1)]:true},history:{},ui:{theme:'dark'}};
(async()=>{
 const dom=new JSDOM(html,{url:'http://localhost/',runScripts:'dangerously',pretendToBeVisual:true,beforeParse(w){w.indexedDB=fdb.indexedDB;w.IDBKeyRange=fdb.IDBKeyRange;w.Blob=Blob;w.localStorage.setItem('qba-state-v1',JSON.stringify(old));w.scrollTo=()=>{};}});
 const w=dom.window,E=s=>w.eval(s);w.addEventListener('error',e=>{fails++;console.log('PAGE ERROR',e.message)});
 await sleep(500);
 const txt=()=>w.document.getElementById('app').textContent;
 ok(E('Store.backend')==='IndexedDB','IndexedDB aktiivne');
 ok(E('state.transfers["'+mkOf(-1)+'"].done')===true,'vana transfers migreeriti');
 const c=JSON.parse(E(`JSON.stringify(calc("${mkOf(-5)}"))`));
 ok(c.spentDaily===50&&c.spentFixed===50&&c.txCount===3,'vana kuu arvutus tehingutest');
 E(`state.ui.viewMonth="${mkOf(-5)}";render()`);
 ok(txt().includes('Kuu kokkuvõte')&&/Kogu andmestik: .* tehingud \(3\)/.test(txt())&&!txt().includes('kõigist kuudest')&&txt().includes('Kuude võrdlus'),'ajalooline vaade: kokkuvõte + kogu andmestik + võrdlus');
 ok(!txt().includes('Tihenda')&&!txt().includes('Taasta üksikud'),'tihendamise jäljed puuduvad');
 E('state.ui.view="settings";state.ui.viewMonth=monthKey();render()');await sleep(100);
 ok(txt().includes('Salvestusruum')&&!txt().includes('Tihenda'),'seaded: salvestusruum ilma tihendamiseta');
 for(const v of ['dashboard','quick','strategy','settings']){E(`state.ui.view="${v}";render()`);ok(w.document.getElementById('app').children.length>0,'vaade '+v)}
 // taasta vana (v2.3.0) varukoopia arhiiviväljaga
 w.__b={...JSON.parse(JSON.stringify(E('state'))),archives:{'ARH-2026-01':'AAAA'}};
 await E('restoreBackup(window.__b)');
 ok(!('archives' in E('state')),'vana archives-väli ei satu state sisse');
 // tehingud tihendatud kujuga history kirjega (v2.2/2.3.0) ei tohi kukutada
 E(`state.history["${mkOf(-5)}"]={income:1000,fixedPlan:40,allocations:[],compact:true,byCat:{food:1}}`);
 E('state=migrate(state);render()');
 ok(true,'migrate ei kuku tihendatud kirje peal');
 E('state.income=777;Store.save(state)');await sleep(700);
 ok((await E('kvGet("qba-state-v1")')).income===777,'salvestus IndexedDB-sse');
 console.log(fails?`${fails} VIGA`:'Kõik testid läbitud');process.exit(fails?1:0);
})();
