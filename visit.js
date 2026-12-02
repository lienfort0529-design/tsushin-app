// 訪問（au光のマンション訪問）の画面。モック（au光訪問アプリ）から移したもの。
// 物件データと記録は visit-sync.js が Apps Script（visitData・visitPull・visitPush）とやりとりする
// 結果はカウンター（通信インフラ）に合わせる：不在/インターホンNG/フロントNG/トーク後NG/検討/契約(=獲得)/加入済み(=対象外)/空室(数えない)
// ke(即ケコ)・dg(⚠危険)は前の版の記録を表示するためだけに残す。⚠危険は結果ではなく部屋の印（DGR）
const RES={mi:{l:"未訪問",c:"s-mi"},fu:{l:"不在",c:"s-fu"},ih:{l:"インターホンNG",c:"s-ih"},fr:{l:"フロントNG",c:"s-fr"},so:{l:"トーク後NG",c:"s-so"},kn:{l:"検討",c:"s-kn"},ok:{l:"契約",c:"s-ok"},ka:{l:"加入済み",c:"s-ka"},ak:{l:"空室",c:"s-ak"},ke:{l:"即ケコ（旧）",c:"s-ke"},dg:{l:"⚠危険（旧）",c:"s-dg"}};
const PICK=["fu","ih","fr","so","kn","ok","ka","ak"];
let ME=VS.me();
// BLD: [id, 市区町村, 建物名, 住所, 棟数, 棟(・区切り), 種別 n=無い/p=一部だけ/c=現場で確認, 補足]
const B=window.BLD.map(a=>({id:a[0],city:a[1],name:a[2],addr:a[3],nt:a[4],tou:a[5]?a[5].split("・"):[""],kind:a[6],note:a[7],lat:a[8],lng:a[9],no:a[10]||"",est:a[11]||"",web:a[12]||{}}));
// DBX: [id, 市区町村, 建物名, 住所, 緯度, 経度, 物件番号, {間取り等}, 最終更新, フォルダ]
// フォルダに入っていないDropboxの物件は city にファイル名が入るので、住所から市区町村を取り出す
const cityFix=(c,a)=>{if(c&&!/\.txt$/.test(c))return c;const m=String(a||"").replace(/^〒?\s*\d{3}-?\d{4}\s*/,"").replace(/^大阪府/,"").match(/^(大阪市.+?区|堺市.+?区|.+?[市町村])/);return m?m[1]:"市区町村が不明"};
(window.DBX||[]).forEach(a=>B.push({id:a[0],city:cityFix(a[1],a[3]),name:a[2],addr:a[3],nt:1,tou:[""],kind:"d",note:"",lat:a[4],lng:a[5],no:a[6]||"",dm:a[7]||{},up:a[8]||"",dir:a[9]||""}));
const META=window.META||{updated:"2026-11-15"};
const BY={};B.forEach(b=>BY[b.id]=b);
// URの物件（都市機構）は訪問禁止になったので、一覧・地図・近い順に出さない（2026-12-02）
// 見分け方：KDDIのタイプが UR・URG、または名前・種別に「UR」「都市機構」がある。自社メモの「種別」に「UR」と書いても外れる
// 記録はそのまま残すので、マイページの過去の記録からは開ける
const UR_RE=/(?<![A-Z])UR(?![A-Z])|都市機構|都市再生機構/;
const urTxt=s=>UR_RE.test(String(s||"").normalize("NFKC").toUpperCase());
B.forEach(b=>{const w=b.web||{};b._ur=w.aut==="UR"||w.aut==="URG"||urTxt(b.name+" "+((b.dm||{}).shubetsu||""))});
function isUR(b){if(b._ur)return true;const m=MM[b.id];return !!(m&&m.shubetsu&&urTxt(m.shubetsu))}
// 市区町村の並び：大阪市の区 → 堺市の区 → ほかの市町村（あいうえお順）→ 不明。件数つき
const CITY_N={};B.filter(b=>!b._ur).forEach(b=>CITY_N[b.city]=(CITY_N[b.city]||0)+1);
const cityRank=c=>/^大阪市/.test(c)?0:/^堺市/.test(c)?1:c==="市区町村が不明"?3:2;
// 区はいつもの順（区のコード順）
const WARD_ORDER={大阪:["北","都島","福島","此花","中央","西","港","大正","天王寺","浪速","西淀川","淀川","東淀川","東成","生野","旭","城東","鶴見","阿倍野","住之江","住吉","東住吉","平野","西成"],堺:["堺","中","東","西","南","北","美原"]};
const wardIx=c=>{const m=c.match(/^(大阪|堺)市(.+)区$/);const i=m?WARD_ORDER[m[1]].indexOf(m[2]):-1;return i<0?99:i};
const CITIES=Object.keys(CITY_N).sort((a,b)=>cityRank(a)-cityRank(b)||wardIx(a)-wardIx(b)||a.localeCompare(b,"ja"));
const VTAG=b=>"";
const KIND={d:'<span class="tag as">Dropboxにあり</span>',n:"",p:'<span class="tag part">一部の棟だけDropboxに</span>',c:'<span class="tag chk">Dropboxと同じか要確認</span>'};
// 保存：記録(H)と部屋の形(L)。モックなので端末のlocalStorage。
function load(k,d){if(VS.has(k))return VS.get(k);try{return JSON.parse(localStorage.getItem("hkV_"+k))||d}catch(e){return d}}
function save(k,v){if(k==="au_route"&&typeof shareRoute==="function")shareRoute(v);if(VS.has(k))return VS.save(k,v);try{localStorage.setItem("hkV_"+k,JSON.stringify(v))}catch(e){}}
const MEMOF=[["madori","間取り"],["menseki","広さ（㎡）"],["yachin","家賃（万円）"],["kosu","戸数","number"],["kai","階建","number"],["shubetsu","種別"],["jp","JP"],["port","空ポ/全ポ"],["shunko","竣工（年）","year"],["lock","オートロック"],["kanri","管理会社"],["type","住居タイプ分賃"],["biko","備考","wide"]];
const MM=load("au_memo",{});
const H=load("au_hist",{}), LAY=load("au_layout",{}), PUB=load("au_pub",{});
const DGR=load("au_danger",{});
(()=>{let ch=false;Object.keys(H).forEach(k=>H[k].forEach(h=>{if(h.s==="dg"&&!DGR[k]){DGR[k]={w:h.w,d:h.d,t:h.t||0,m:h.m||""};ch=true}}));if(ch)save("au_danger",DGR)})();
let ROLE="own";
const isPub=b=>b.kind==="d"||!!PUB[b.id];
const memOf=b=>{const w=Object.assign({},b.web||{});delete w.src;return Object.assign(w,b.dm||{},MM[b.id]||{})};
const VIS=()=>B.filter(b=>!isUR(b)&&(ROLE!=="agency"||isPub(b)));
const st={view:"map",v:"list",f:"all",q:"",city:"",b:null,t:0,mode:"list",room:null,pick:null,lim:50,near:false,pos:null,auto:true};
Object.assign(st,load("au_view",{}));if(st.f==="part"||st.f==="chk")st.f="all";if(st.mg){st.adv=Object.assign({},st.adv||{},{mgs:st.mg==="fam"?["f2","f3"]:[st.mg]});st.mg=""}st.pos=null;st.near=false;
const keep=()=>save("au_view",{estOn:st.estOn,src:st.src,f:st.f,city:st.city,auto:st.auto,view:st.view,base:st.base,mg:st.mg,lk:st.lk,adv:st.adv});
function km(b){if(!st.pos||b.lat==null)return 1e9;const R=6371,r=Math.PI/180,dl=(b.lat-st.pos[0])*r,dg=(b.lng-st.pos[1])*r;const x=Math.sin(dl/2)**2+Math.cos(st.pos[0]*r)*Math.cos(b.lat*r)*Math.sin(dg/2)**2;return 2*R*Math.asin(Math.sqrt(x))}
function dtxt(d){return d>=1e8?"":d<1?Math.round(d*1000/10)*10+"m":d.toFixed(1)+"km"}
function cityCenter(){const a=VIS().filter(b=>b.city===st.city&&b.lat!=null);if(!a.length)return null;return [a.reduce((s,b)=>s+b.lat,0)/a.length,a.reduce((s,b)=>s+b.lng,0)/a.length]}
function fallbackNear(msg){const c=st.city&&cityCenter();if(c){st.pos=c;st.posCity=true;st.near=true;st.lim=50;render();toast(msg+"。"+st.city+"の中心から近い順に出しています")}else toast(msg+"。市区町村を選ぶと、その中心から近い順に出せます")}
function locate(){if(!navigator.geolocation)return fallbackNear("この画面では現在地が使えません");toast("現在地を取得中…");navigator.geolocation.getCurrentPosition(p=>{st.pos=[p.coords.latitude,p.coords.longitude];st.posCity=false;st.near=true;st.lim=50;render()},e=>fallbackNear(e.code===1?"位置情報が許可されていません":"現在地を取得できませんでした"),{enableHighAccuracy:true,timeout:15000,maximumAge:60000})}
// 2点のあいだの距離（km）
function kmAB(a,b){const R=6371,r=Math.PI/180,dl=(b[0]-a[0])*r,dg=(b[1]-a[1])*r;const x=Math.sin(dl/2)**2+Math.cos(a[0]*r)*Math.cos(b[0]*r)*Math.sin(dg/2)**2;return 2*R*Math.asin(Math.sqrt(x))}
const isToday=t=>t&&new Date(t).toDateString()===new Date().toDateString();
// 話せた＝不在・インターホンNG・フロントNG・空室 以外
const TALK=["so","kn","ok","ka"];
// 物件ごとの成績（全員分）
function bScore(b){const hs=allRooms(b).flatMap(k=>hist(k));const v=hs.length,t=hs.filter(h=>TALK.includes(h.s)).length,ok=hs.filter(h=>h.s==="ok").length;return {v,t,ok}}
// 今日この物件を回った人（自分以外も）
function todayWho(b){const m={};allRooms(b).forEach(k=>hist(k).forEach(h=>{if(isToday(h.t))m[h.w]=(m[h.w]||0)+1}));return m}
// ===== 今日のルート（このスマホに、その日だけ保存）=====
setTimeout(()=>{if(ROUTE)shareRoute(ROUTE)},0);
let ROUTE=(()=>{const r=load("au_route",null);return r&&r.d===new Date().toDateString()?r:null})();
// 会えそうな時間帯：その物件で前に話せた時間帯がいちばん確か。無ければ間取りから（単身＝夜、ファミリー＝昼〜夕方）
function bestBand(b){const c={朝:0,昼:0,夜:0};allRooms(b).forEach(k=>hist(k).forEach(h=>{if(TALK.includes(h.s)&&h.t)c[band3(h.t)]++}));const top=Object.keys(c).sort((x,y)=>c[y]-c[x])[0];if(c[top])return {b:top,why:"前に"+top+"に話せた"};
 const o=trOf(b),ks=Object.keys(o).sort((x,y)=>o[y].n-o[x].n),tk1=ks[0];if(tk1&&TR_TIME[tk1]){const we=[0,6].includes(new Date().getDay());const t=TR_TIME[tk1]==="日中"?"昼":TR_TIME[tk1]==="夜"?"夜":we?"昼":"夜";return {b:t,why:TRL[tk1]+(o[tk1].est?"（推定）":"")}}
 const g=mgOf(memOf(b))||(b.est==="s"?"s":b.est==="f"?"f2":"");if(g==="s")return {b:"夜",why:"単身向け"};if(g==="f2"||g==="f3")return {b:"昼",why:"ファミリー向け"};return {b:"",why:""}}
// ★を時間帯の順（今の時間帯に合うもの→あとの時間帯）に分け、その中は近い順につなぐ
function orderByTime(cand,pos){const BO=["朝","昼","夜"],now=BO.indexOf(band3(Date.now()));const g={};cand.forEach(b=>{const t=bestBand(b);let i=t.b?BO.indexOf(t.b):now;if(i<now)i=9;(g[i]=g[i]||[]).push(b)});
 const out=[];let cur=pos;Object.keys(g).sort().forEach(i=>{const rest=g[i].slice();while(rest.length){let m=0,d=1e9;rest.forEach((b,j)=>{const x=kmAB(cur,[b.lat,b.lng]);if(x<d){d=x;m=j}});const b=rest.splice(m,1)[0];out.push(b.id);cur=[b.lat,b.lng]}});return out}
function makeRoute(pos,fav){if(fav){const cand=myFavIds().map(id=>BY[+id]).filter(b=>b&&b.lat!=null);if(!cand.length){toast("★気になるに物件がありません");return}const ids=orderByTime(cand,pos).slice(0,10);ROUTE={d:new Date().toDateString(),ids,from:pos,fav:true};save("au_route",ROUTE);render();toast("★"+ids.length+"件を、会えそうな時間帯と近さで並べました");return}
 const cand=filtered().filter(b=>b.lat!=null);if(!cand.length){toast("いまの条件に地図に出せる物件がありません");return}
 const out=[],used=new Set();let cur=pos;for(let i=0;i<8;i++){let m=null,d=1e9;cand.forEach(b=>{if(used.has(b.id))return;const x=kmAB(cur,[b.lat,b.lng]);if(x<d){d=x;m=b}});if(!m)break;used.add(m.id);out.push(m.id);cur=[m.lat,m.lng]}
 ROUTE={d:new Date().toDateString(),ids:orderByTime(out.map(id=>BY[id]),pos),from:pos};save("au_route",ROUTE);st.lim=50;render();toast("おまかせで"+out.length+"件、会えそうな時間帯と近さで並べました")}
// 地図や物件ページで「ルートに入れる」を押していくと、そのたびに回る順番を組み直す（会えそうな時間帯→近い順、最大10件）
// 今日のルートは全員で共有（RTS = {名前: {d 日付, ids}}）→ ほかの人のルートと被っていたら知らせる
const RTS=load("au_routes",{});
function shareRoute(r){if(!ME)return;const cur=RTS[ME];const nx=r&&r.ids&&r.ids.length?{d:r.d,ids:r.ids.slice()}:null;if(JSON.stringify(cur||null)===JSON.stringify(nx))return;if(nx)RTS[ME]=nx;else delete RTS[ME];save("au_routes",RTS)}
const today0=()=>new Date().toDateString();
// この物件を今日のルートに入れているほかの人
const routeWho=id=>Object.keys(RTS).filter(n=>n!==ME&&RTS[n]&&RTS[n].d===today0()&&(RTS[n].ids||[]).includes(+id));
// ほかの人が、その物件に何時ごろ着きそうか（目安）
// その人の今日の記録から「いまどの物件にいるか」「1物件にかける時間」を出し、ルートの順に 歩き(時速4km×道の曲がり1.3)＋滞在 を足していく
function etaOf(name,id){const r=RTS[name];if(!r||r.d!==today0())return null;const ids=r.ids||[],ti=ids.indexOf(+id);if(ti<0)return null;
 const recs=allRecs().filter(h=>h.w===name&&isToday(h.t)).sort((a,b)=>a.t-b.t);const done=new Set(recs.map(h=>h.b.id));
 if(done.has(+id))return {done:true};
 // 1部屋あたりの時間：今日の記録で、物件ごとの（最初〜最後）÷部屋数。分からなければ1.5分
 const per={};recs.forEach(h=>{const x=per[h.b.id]||(per[h.b.id]={a:h.t,z:h.t,n:0});x.z=h.t;x.n++});
 const ps=Object.values(per).filter(x=>x.n>1);const room=ps.length?Math.max(.5,Math.min(6,ps.reduce((a,x)=>a+(x.z-x.a)/6e4/(x.n-1),0)/ps.length)):1.5;
 // 物件にかかる時間＝部屋数×1部屋の時間（部屋数が分からなければ20部屋）、10〜120分
 const stayOf=b=>{const n=allRooms(b).length||kosuOf(b)||20;return Math.max(10,Math.min(120,n*room))};
 let t=Date.now(),cur=null,from=0,now=-1;const lastIn=[...recs].reverse().find(h=>ids.includes(h.b.id));
 if(lastIn){now=ids.indexOf(lastIn.b.id);if(now>ti)return null;cur=lastIn.b;const p=per[cur.id];const left=Math.max(0,stayOf(cur)-(Date.now()-p.a)/6e4);t=Date.now()+left*6e4;from=now+1}
 for(let i=from;i<=ti;i++){const b=BY[ids[i]];if(!b||b.lat==null)continue;if(done.has(b.id)&&i<ti)continue;if(cur&&cur.lat!=null)t+=kmAB([cur.lat,cur.lng],[b.lat,b.lng])*1.3/4*36e5;if(i<ti)t+=stayOf(b)*6e4;cur=b}
 return {t,started:!!recs.length,ahead:now>=0?ti-now:ti+1,at:lastIn?lastIn.b.name:""}}
const etaTxt=(n,id)=>{const e=etaOf(n,id);if(!e)return n+"さん";if(e.done)return n+"さん（もう回った）";
 const m=(e.t-Date.now())/6e4,h=new Date(e.t).getHours();const when=m<40?"まもなく":h+"時台の目安";
 return n+"さん（"+(e.started?"あと"+e.ahead+"件先":e.ahead+"件目・まだ回り始めていない")+"・"+when+"）"};
// 被りの一言（ほかの人のルート＋今日すでに回った人）
function clashTxt(b){const r=routeWho(b.id),w=Object.keys(todayWho(b)).filter(n=>n!==ME);const a=[];if(r.length)a.push(r.map(n=>etaTxt(n,b.id)).join("・")+"のルートと被っています");if(w.length)a.push("今日 "+w.join("・")+"さんが回りました");return a.join("／")}
const inRoute=id=>!!(ROUTE&&ROUTE.ids.includes(+id));
function routeToggle(id){id=+id;const b=BY[id];if(!b||b.lat==null)return toast("地図の場所が分からない物件は入れられません");
 let ids=ROUTE?ROUTE.ids.slice():[];if(ids.includes(id))ids=ids.filter(x=>x!==id);else{if(ids.length>=10)return toast("ルートは10件までです");ids.push(id)}
 if(!ids.length){ROUTE=null;save("au_route",null);return toast("ルートを空にしました")}
 const from=ROUTE&&ROUTE.from||st.pos||[BY[ids[0]].lat,BY[ids[0]].lng];
 ROUTE={d:new Date().toDateString(),ids:orderByTime(ids.map(x=>BY[x]).filter(Boolean),from),from,pick:true};save("au_route",ROUTE);
 const c=inRoute(id)&&clashTxt(b);toast(inRoute(id)?(c?"⚠ "+c:"ルートに入れました（"+ROUTE.ids.length+"件・順番を組み直しました）"):"ルートから外しました")}
// ルートのついでに寄れそうな物件（ルートの物件から400m以内・まだの部屋が多い・ほかの人と被らない・今の時間に合う）
function routeSuggest(base,max){const bi=base||(ROUTE?ROUTE.ids:[]);if(!bi.length||(!base&&bi.length>=10))return [];const rs=bi.map(id=>BY[id]).filter(b=>b&&b.lat!=null);if(!rs.length)return [];
 const BO=["朝","昼","夜"],nb=band3(Date.now()),out=[];
 VIS().forEach(b=>{if(b.lat==null||bi.includes(b.id)||b.kind==="d"&&(st.src||"t")==="t")return;let d=1e9,ni=0;rs.forEach((x,i)=>{const k=kmAB([x.lat,x.lng],[b.lat,b.lng]);if(k<d){d=k;ni=i}});if(d>0.4)return;
  if(routeWho(b.id).length||Object.keys(todayWho(b)).length)return;const L=leftOf(b);if(L.p<.5)return;
  const t=bestBand(b),fit=t.b===nb,past=t.b&&BO.indexOf(t.b)<BO.indexOf(nb);if(past)return;
  const why=[dtxt(d)+"・"+(ni+1)+"番の近く"];if(L.n)why.push("まだ"+(L.est?"約":"")+L.n+(L.est?"戸":"部屋"));if(fit)why.push(t.b+"に会いやすい（"+t.why+"）");
  out.push({b,why:why.join("・"),sc:(fit?3:0)+Math.min(3,(L.n||10)/20)-d*4+(isFav(b.id)?2:0)})});
 return out.sort((a,c)=>c.sc-a.sc).slice(0,max||3)}
// 地図から選ぶとき：選んだ物件（＋今のルート）の近くのおすすめを黄色の輪で出す
let SUGL=null;function drawSug(){if(!MAP||!SEL)return;if(SUGL){SUGL.remove();SUGL=null}const base=[...new Set((ROUTE?ROUTE.ids:[]).concat([...SEL]))];const g=routeSuggest(base,5);SEL._sug=g.length;
 SUGL=L.layerGroup(g.map(x=>L.circleMarker([x.b.lat,x.b.lng],{radius:16,color:"#f59f00",weight:3,dashArray:"4 4",fill:false,interactive:false}))).addTo(MAP);
}
function routeBox(){if(!ROUTE||!ROUTE.ids.length)return "";const bs=ROUTE.ids.map(id=>BY[id]).filter(Boolean);let prev=ROUTE.from;
 const rows=bs.map((b,i)=>{const d=b.lat!=null&&prev?kmAB(prev,[b.lat,b.lng]):null;if(b.lat!=null)prev=[b.lat,b.lng];const done=Object.keys(todayWho(b)).includes(ME);
  return `<div class="rwrap"><button class="rrow ${done?"done":""}" data-b="${b.id}"><span class="rn">${done?"✓":i+1}</span><span class="rb"><b>${esc(b.name)} ${typeTag(b)}</b>${(()=>{const c=clashTxt(b);return c?`<small class="clash">⚠ ${esc(c)}</small>`:""})()}<small>${(()=>{const t=bestBand(b);if(!t.b)return "";const BO=["朝","昼","夜"],past=BO.indexOf(t.b)<BO.indexOf(band3(Date.now()));return `<em class="rt ${past?"past":""}">${past?"今日はもう時間外・"+t.b+"がおすすめ":t.b+"がおすすめ"}（${t.why}）</em> `})()}${esc(b.addr)}</small></span><span class="rd">${d!=null?dtxt(d):""}</span></button><button class="rx" data-rt="${b.id}" aria-label="ルートから外す">×</button></div>`}).join("");
 const wp=bs.filter(b=>b.lat!=null);const url=wp.length?`https://www.google.com/maps/dir/?api=1&origin=${ROUTE.from[0]},${ROUTE.from[1]}&destination=${wp[wp.length-1].lat},${wp[wp.length-1].lng}${wp.length>1?"&waypoints="+wp.slice(0,-1).map(b=>b.lat+","+b.lng).join("|"):""}&travelmode=walking`:"";
 const nx=bs.find(b=>!Object.keys(todayWho(b)).includes(ME));
 return `<details class="route" ${st.rOpen!==false?"open":""} id="rdet"><summary class="rh"><b>🗺 今日のルート（${ROUTE.fav?"★":ROUTE.pick?"選んだ":""}${bs.length}件）</b>${nx?`<span class="rnext">次：${esc(nx.name)}</span>`:`<span class="rnext">全部回りました</span>`}<button id="routeClr">消す</button></summary>${rows}${url?`<a class="rgo" href="${url}" data-gm="${esc(wp.map(b=>b.lat+","+b.lng).join("|"))}" target="_blank" rel="noopener">Googleマップアプリで順番に案内（徒歩）</a>`:""}${(()=>{const g=routeSuggest();return g.length?`<div class="rsug"><div class="rsh">📌 ここも寄れそう</div>${g.map(x=>`<div class="rsr"><button class="rsb" data-b="${x.b.id}"><b>${esc(x.b.name)} ${typeTag(x.b)}</b><small>${esc(x.why)}</small></button><button class="rsa" data-rt="${x.b.id}">＋入れる</button></div>`).join("")}</div>`:""})()}
 <div class="rfoot"><button class="rbtn3" id="selMap">📍 地図から足す</button><button class="rbtn3" id="routeMk">作り直す</button></div></details>`}
// 一覧からまとめて選ぶ（SEL が null でないあいだは、カードを押すと選ぶ）
let SEL=null;
function selBar(){const el=$("#selbar");if(!SEL){if(el)el.remove();return}const n=SEL.size,have=ROUTE?ROUTE.ids.length:0;
 const sg=st.view==="map"&&SEL._sug?`<small class="sgn">黄色の輪＝近くのおすすめ${SEL._sug}件</small>`:"";const h=`<span>${n}件選択中${have?`（ルートに${have}件）`:""}${sg}</span><button id="selCancel">やめる</button><button id="selGo" ${n?"":"disabled"}>${have?"ルートに入れる":"ルートを作る"}</button>`;
 if(el)el.innerHTML=h;else{const d=document.createElement("div");d.id="selbar";d.className="selbar";d.innerHTML=h;document.body.appendChild(d)}}
function routeAsk(){const n=myFavIds().length,m=filtered().filter(b=>b.lat!=null).length;
 $("#layer").innerHTML=`<div class="shade" id="shade"></div><div class="sheet" role="dialog" aria-label="今日のルート"><div class="in"><div class="grab"></div><b style="font-size:17px">🗺 どの物件でルートを作る？</b>
 <button class="save" id="rtFav" ${n?"":"disabled"} style="margin-top:12px">★ 気になる（${n}件）で作る</button><div class="small" style="margin:4px 2px 0">会えそうな時間帯（前に話せた時間・単身は夜／ファミリーは昼）ごとに分けて、近い順につなぎます。</div>
 <button class="more" id="selMap" style="margin-top:12px">📍 地図から選んで作る</button><div class="small" style="margin:4px 2px 0">地図の点を押していきます。近くのおすすめは黄色の輪で出ます。</div>
 <button class="more" id="rtCond" style="margin-top:10px">おまかせで作る</button><div class="small" style="margin:4px 2px 0">いまの条件の物件（${m.toLocaleString()}件）から、現在地に近い8件を会えそうな時間帯の順に並べます。</div></div></div>`}
function startRoute(fav){$("#layer").innerHTML="";if(!navigator.geolocation){const c=st.city&&cityCenter();return c?makeRoute(c,fav):toast("市区町村を選ぶと、その中心からルートを作れます")}toast("現在地を取得中…");navigator.geolocation.getCurrentPosition(p=>makeRoute([p.coords.latitude,p.coords.longitude],fav),()=>{const c=st.city&&cityCenter()||(fav&&(()=>{const b=BY[+myFavIds()[0]];return b&&b.lat!=null?[b.lat,b.lng]:null})());if(c){toast("現在地が使えないので、"+(st.city&&cityCenter()?st.city+"の中心":"★の1件目")+"から作ります");makeRoute(c,fav)}else toast("現在地が使えません。市区町村を選んでからもう一度押してください")},{enableHighAccuracy:true,timeout:15000,maximumAge:60000})}
// ===== 今日の自分の成績（一覧の上）=====
function myToday(){if(!ME)return "";const R=allRecs().filter(h=>h.w===ME&&isToday(h.t));const t=R.filter(h=>TALK.includes(h.s)).length,ok=R.filter(h=>h.s==="ok").length,kn=R.filter(h=>h.s==="kn").length;
 return paceNote()+`<button class="mytoday2" data-gomy="1">今日 <b>${R.length}</b>訪問・<b>${t}</b>話せた・<b>${kn}</b>検討・<b>${ok}</b>獲得<span>›</span></button>`}
// ===== 再訪おすすめ（今の時間なら会えそう）=====
const band3=t=>{const h=new Date(t).getHours();return h<12?"朝":h<17?"昼":"夜"};
const wk=t=>{const d=new Date(t).getDay();return d===0||d===6?"土日":"平日"};
function revisit(){const now=Date.now(),nb=band3(now),nw=wk(now),out=[];
 Object.keys(H).forEach(k=>{const h=hist(k),l=h[h.length-1],b=BY[+k.split("#")[0]];if(!l||!b||!["fu","kn"].includes(l.s)||isToday(l.t))return;
  const met=h.filter(x=>TALK.includes(x.s)&&x.t&&band3(x.t)===nb).length,tried=h.filter(x=>x.s==="fu"&&x.t&&band3(x.t)===nb&&wk(x.t)===nw).length;
  let why="",sc=0;if(l.s==="kn"){why="検討中";sc=3}if(met){why+=(why?"・":"")+"前に"+nb+"に話せた";sc+=2}else if(!tried&&l.s==="fu"){why+=(why?"・":"")+nw+"の"+nb+"はまだ行っていない";sc+=1}
  if(sc)out.push({k,b,l,why,sc,no:k.split("-").pop(),tou:b.tou.length>1?b.tou[+k.split("#")[1].split("-")[0]]:""})});
 return out.sort((a,b)=>b.sc-a.sc||(a.l.t||0)-(b.l.t||0))}
// ===== 近くのまだ回っていない物件（物件ページの下）=====
function nearHot(b){if(b.lat==null)return [];return VIS().filter(x=>x.id!==b.id&&x.lat!=null&&isHot(x)).map(x=>({x,d:kmAB([b.lat,b.lng],[x.lat,x.lng])})).filter(o=>o.d<1.5).sort((a,c)=>a.d-c.d).slice(0,3)}
function hereCity(){let m=null,d=1e9;VIS().forEach(b=>{const x=km(b);if(x<d){d=x;m=b}});return m?m.city:""}
try{st.mode=localStorage.getItem("mode")||"list"}catch(e){}
const $=s=>document.querySelector(s);
const tk=(b,t)=>b.id+"#"+t;
const hist=k=>H[k]||[];
const last=k=>{const h=hist(k);return h.length?h[h.length-1]:null};
const cnt=(lay,f)=>lay.fp&&lay.fp[f]!=null?lay.fp[f]:lay.p;
const gone=(lay,no)=>!!(lay&&lay.x&&lay.x.includes(no));
function rooms(b,t){const lay=LAY[tk(b,t)];if(!lay)return[];const a=[];for(let f=lay.f;f>=1;f--)for(let r=1;r<=cnt(lay,f);r++){const no=f+String(r).padStart(2,"0");if(!gone(lay,no))a.push(tk(b,t)+"-"+no)}return a}
function allRooms(b){return b.tou.flatMap((_,t)=>rooms(b,t))}
function touched(b){return allRooms(b).some(k=>hist(k).length)}
const isHot=b=>b.kind!=="d"&&!touched(b);
function stats(ks){const c={};Object.keys(RES).forEach(s=>c[s]=0);ks.forEach(k=>{const l=last(k);c[l?l.s:"mi"]++});c.dg=ks.filter(k=>DGR[k]).length;return c}
const hm=t=>t>1e12?(d=>String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0"))(new Date(t)):"";
const when=h=>h.d+(hm(h.t)?" "+hm(h.t):"");
function esc(t){return String(t).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))}
function chip(s){return `<span class="st ${RES[s].c}">${RES[s].l}</span>`}
function barHTML(ks){const c=stats(ks),t=ks.length||1;const col={fu:"--r-fu-t",ih:"--r-ih-t",fr:"--r-ke-t",ke:"--r-ke-t",so:"--r-so-t",kn:"--r-kn-t",ok:"--r-ok"};
 return `<div class="bar" aria-hidden="true">${Object.keys(col).map(s=>c[s]?`<span style="width:${c[s]/t*100}%;background:var(${col[s]})"></span>`:"").join("")}</div>`}
let MAP=null;
function drawMap(){const el=$("#map");if(!el||!window.L)return;if(MAP){MAP.remove();MAP=null}
 MAP=L.map(el,{preferCanvas:true,zoomControl:true});
 const att='<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>';
 const base={map:L.tileLayer("https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png",{maxZoom:18,attribution:att}),
  sat:L.tileLayer("https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg",{maxZoom:18,attribution:att})};
 base[st.base||"sat"].addTo(MAP);
 const Sw=L.Control.extend({options:{position:"bottomleft"},onAdd(){const d=L.DomUtil.create("div","mapsw");d.innerHTML=`<button data-base="map" aria-pressed="${(st.base||"sat")==="map"}">地図</button><button data-base="sat" aria-pressed="${(st.base||"sat")==="sat"}">航空写真</button>`;L.DomEvent.disableClickPropagation(d);
  d.onclick=e=>{const k=e.target.dataset.base;if(!k)return;MAP.removeLayer(base[st.base||"sat"]);st.base=k;base[k].addTo(MAP);d.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",x.dataset.base===k));keep()};return d}});
 new Sw().addTo(MAP);
 const a=filtered().filter(b=>b.lat!=null),pts=[];
 a.forEach(b=>{const col=b.kind==="c"?"#c92a2a":b.kind==="p"?"#c99a00":touched(b)?"#1f4e79":"#e8590c";
  const r0=Math.min(12,5+Math.sqrt(b.nt)),sty=on=>({radius:r0+(on?4:0),color:on?"#2f9e44":"#fff",weight:on?4:1.5});
  const mk=L.circleMarker([b.lat,b.lng],Object.assign({fillColor:col,fillOpacity:.9},sty(SEL&&SEL.has(b.id)))).addTo(MAP);
  // 地図から選ぶモード：押すたびに選ぶ／外す（ふきだしは出さない）
  if(SEL){mk.on("click",()=>{if(SEL.has(b.id))SEL.delete(b.id);else SEL.add(b.id);const x=sty(SEL.has(b.id));mk.setStyle(x);mk.setRadius(x.radius);drawSug();selBar();toast((SEL.has(b.id)?"選びました：":"外しました：")+b.name)});pts.push([b.lat,b.lng]);return}
  mk.bindPopup(`<b>${esc(b.name)}</b>${(()=>{const t=typeOf(b);return t?` <span class="tag ty ty-${t}">${TYPE_SHORT[t]||t}</span>`:""})()}<br>${esc(b.addr)}${b.nt>1?"・"+b.nt+"棟":""}${roomTxt(b)&&(ROLE==="own"||isPub(b))?"<br>🏠 "+esc(roomTxt(b)):""}${st.pos?"<br>現在地から "+dtxt(km(b)):""}<button class="pop" data-b="${b.id}">この物件を開く</button>${(()=>{const c=clashTxt(b);return c?`<div class="clash" style="margin-top:6px">⚠ ${esc(c)}</div>`:""})()}<button class="pop rt ${inRoute(b.id)?"on":""}" data-rt="${b.id}">${inRoute(b.id)?"✓ ルートに入っています（外す）":"＋ 今日のルートに入れる"}</button><a class="gm" href="https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}" target="_blank" rel="noopener">Googleマップで道案内</a>`);pts.push([b.lat,b.lng])});
 a.forEach(b=>{if(Object.keys(todayWho(b)).length)L.circleMarker([b.lat,b.lng],{radius:Math.min(12,5+Math.sqrt(b.nt))+5,color:"#7048e8",weight:3,fill:false,interactive:false}).addTo(MAP)});
 if(ROUTE&&ROUTE.ids.length){const rp=[ROUTE.from].concat(ROUTE.ids.map(id=>BY[id]).filter(b=>b&&b.lat!=null).map(b=>[b.lat,b.lng]));L.polyline(rp,{color:"#e8590c",weight:3,dashArray:"6 6"}).addTo(MAP);
  ROUTE.ids.map(id=>BY[id]).filter(b=>b&&b.lat!=null).forEach((b,i)=>L.marker([b.lat,b.lng],{icon:L.divIcon({className:"rnum",html:String(i+1),iconSize:[22,22]})}).addTo(MAP).on("click",()=>{st.b=b.id;st.t=0;render()}))}
 const mv=st.mapView;st.mapView=null;if(SEL)setTimeout(()=>{drawSug();selBar()},0);
 if(st.pos){L.circleMarker(st.pos,{radius:8,color:"#fff",weight:3,fillColor:"#2f9e44",fillOpacity:1}).addTo(MAP);if(!mv)MAP.setView(st.pos,15)}
 if(mv){MAP.setView(mv.c,mv.z);return}
 else if(pts.length)MAP.fitBounds(pts,{padding:[20,20],maxZoom:16});else MAP.setView([34.69,135.5],10)}
function rowsFor(b){const m=memOf(b),ks=allRooms(b),c=stats(ks);const hs=ks.flatMap(k=>hist(k));const lastD=hs.map(h=>h.d).sort().pop()||"";const g=age(m);
 return {"市区町村":b.city,"物件名":b.name,"住所":b.addr,"棟数":b.nt,"Dropbox":b.kind==="d"?"あり":b.kind==="p"?"一部だけ":b.kind==="c"?"現場で確認":"無い","間取り":m.madori||"","広さ㎡":m.menseki||"","家賃万円":m.yachin||"","竣工":m.shunko||"","築年数":g!=null?g:"","オートロック":m.lock||"","管理会社":m.kanri||"","戸数":m.kosu||"","作成部屋数":ks.length,"訪問済み部屋":ks.filter(k=>hist(k).length).length,"検討":c.kn,"契約":c.ok,"最終訪問":lastD,"メモ":m.free||"","物件番号":b.no}}
function admRows(){let a=B;const A=st.adm||{};if(A.city)a=a.filter(b=>b.city===A.city);if(A.k==="memo")a=a.filter(b=>MM[b.id]);if(A.k==="go")a=a.filter(touched);if(A.k==="pub")a=a.filter(isPub);if(A.k==="p")a=a.filter(b=>b.kind==="p");
 if(A.q){const q=A.q.normalize("NFKC").toLowerCase();a=a.filter(b=>(b.name+b.addr+Object.values(memOf(b)).join(" ")).normalize("NFKC").toLowerCase().includes(q))}return a}
function csvDown(name,objs){if(!objs.length)return toast("出力する行がありません");const hd=Object.keys(objs[0]);const e=v=>{v=String(v??"");return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
 const txt="\ufeff"+[hd.join(","),...objs.map(o=>hd.map(h=>e(o[h])).join(","))].join("\r\n");(async()=>{const dl=window.claude&&window.claude.use?await window.claude.use("downloads"):null;if(dl){try{await dl.save({filename:name,data:new Blob([txt],{type:"text/csv"})});toast(objs.length+"行を書き出しました")}catch(e){toast("保存をやめました")}return}const u=URL.createObjectURL(new Blob([txt],{type:"text/csv"}));const a=document.createElement("a");a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);toast(objs.length+"行を書き出しました")})()}
function askName(after){$("#layer").innerHTML=`<div class="shade" id="shade"></div><div class="sheet" role="dialog" aria-label="名前の登録"><div class="in"><div class="grab"></div><b style="font-size:17px">あなたの名前</b><p class="small">記録に「誰が・いつ」を残すために使います。一度入れれば、この端末では次から聞きません。</p><input class="search" id="mename" placeholder="名前" value="${esc(ME)}" autocomplete="name"><button class="save" id="savename">この名前で記録する</button></div></div>`;window.__afterName=after;setTimeout(()=>{const i=$("#mename");i&&i.focus()},200)}
let skipH=false;const listY={};const STK=[];
// 戻るボタンの文字：一個前の画面の名前
function backLabel(){const pv=STK[STK.length-1];if(!pv)return st.view==="map"?"地図へ戻る":"物件一覧へ戻る";if(pv.b)return "前の物件へ戻る";return pv.v==="news"?"お知らせへ戻る":pv.v==="my"?"マイページへ戻る":pv.v==="admin"?"管理者画面へ戻る":st.view==="map"?"地図へ戻る":"物件一覧へ戻る"}
function curH(){return st.b?"b"+st.b:(st.v==="list"?"list":st.v)}
function pushH(){const h=curH();if(location.hash.slice(1)!==h){skipH=true;location.hash=h}}
function applyH(){const h=location.hash.slice(1);if(st.room)closeRoom();if(!/^b\d+$/.test(h))STK.length=0;
 if(/^b\d+$/.test(h)&&BY[+h.slice(1)]){st.v="list";st.b=+h.slice(1)}else if(h==="news"||h==="admin"||h==="my"){st.v=h;st.b=null}else{st.v="list";st.b=null}
 render();if(st.v==="list"&&!st.b&&listY.y)setTimeout(()=>scrollTo(0,listY.y),0)}
window.addEventListener("hashchange",()=>{if(skipH){skipH=false;return}applyH()});
// 画面を作り直しても、今見ている位置のままにする（棟・リスト・マス目などの切り替え用）
function keepY(f){const y=scrollY;f();scrollTo(0,y)}
function render(){document.body.classList.toggle("wide",st.v==="admin");if((ROLE==="agency"||!VS.admin())&&st.v==="admin")st.v="list";
 document.querySelector('[data-v="admin"]').hidden=ROLE==="agency"||!VS.admin();
 $("#whobar").innerHTML=`記録する人：<b>${ME?esc(ME):"未登録"}</b><a class="chg" href="./">${ME?"変更":"名前を選ぶ"}</a>`;
 $("#role").innerHTML="";$("#role").hidden=true;
 document.querySelectorAll(".tab").forEach(t=>t.setAttribute("aria-selected",t.dataset.v===st.v));
 const nn=ROLE==="agency"?0:allRecs().filter(h=>h.s==="ok"&&h.t&&Date.now()-h.t<7*864e5).length;$("#nb").textContent=nn;$("#nb").hidden=!nn;
 const app=$("#app");
 if(st.v==="news")app.innerHTML=news();else if(st.v==="my")app.innerHTML=my();else if(st.v==="admin")app.innerHTML=admin();else app.innerHTML=st.b?detail():list();
 window.scrollTo(0,0);if(st.v==="list"&&!st.b&&st.view==="map")drawMap();else if(MAP){MAP.remove();MAP=null}}
function emptyMsg(){const L={f:{hot:"🔥まだ誰も行っていない",part:"一部の棟だけDropboxにある",chk:"Dropboxと同じ物件か要確認",go:"🚶訪問した部屋がある"},mg:{s:"1R・1K",d1:"1DK・1LDK",f2:"2K〜2LDK",f3:"3DK以上",fam:"ファミリー"},lk:{yes:"オートロックあり",no:"オートロックなし"}};const on=["f","mg","lk"].filter(k=>st[k]&&st[k]!=="all").map(k=>L[k][st[k]]||st[k]);if(advN())on.push("詳細条件");if(!on.length)return '<p class="lead">該当する物件がありません。</p>';const keep={f:st.f,mg:st.mg,lk:st.lk,adv:st.adv};st.f="";st.mg="";st.lk="";st.adv=null;const n=filtered().length;Object.assign(st,keep);return `<div class="note"><b>該当する物件がありません</b><div class="small" style="margin:4px 0 8px">いま「${on.map(esc).join("・")}」で絞り込んでいます。${n?`この絞り込みを外すと ${n}件 あります。`:""}</div><button class="save" id="clr">絞り込みを外す</button></div>`}
function filtered(){let a=VIS();const src=st.src||"t";if(src==="t")a=a.filter(b=>b.kind!=="d");else if(src==="d")a=a.filter(b=>b.kind==="d");
 if(st.city)a=a.filter(b=>b.city===st.city);
 if(st.f==="hot")a=a.filter(isHot);if(st.f==="part")a=a.filter(b=>b.kind==="p");if(st.f==="chk")a=a.filter(b=>b.kind==="c");if(st.f==="go")a=a.filter(touched);
 const G=b=>{const g=mgOf(memOf(b));return g||(st.estOn!==false?(b.est==="s"?"s~":b.est==="f"?"fam~":""):"")};
 if(st.mg==="fam")a=a.filter(b=>["f2","f3","fam~"].includes(G(b)));else if(st.mg==="s")a=a.filter(b=>["s","s~"].includes(G(b)));else if(st.mg)a=a.filter(b=>G(b)===st.mg);
 if(st.lk)a=a.filter(b=>{const x=lockOf(memOf(b));return x===st.lk||(st.lk==="no"&&x==="est")});
 if(st.q){const qs=st.q.normalize("NFKC").toLowerCase().split(/\s+/).filter(x=>x);a=a.filter(b=>{const m=memOf(b);const hay=(b.name+" "+b.city+" "+b.addr+" "+(b.no||"")+" "+(ROLE==="own"||isPub(b)?Object.values(m).join(" "):"")).normalize("NFKC").toLowerCase();return qs.every(q=>hay.includes(q))})}
 const D=ADV();
 if(D.mgs.length){const M={s:["s","s~"],d1:["d1"],f2:["f2","fam~"],f3:["f3","fam~"]};const ok=D.mgs.flatMap(k=>M[k]||[k]);a=a.filter(b=>ok.includes(G(b)))}
 if(D.trs&&D.trs.length)a=a.filter(b=>D.trs.some(k=>trHas(b,k)));
 if(D.ty){const T=TYF.find(x=>x[0]===D.ty);if(T)a=a.filter(b=>T[2](typeOf(b)))}
 if(D.kosu)a=a.filter(b=>{const n=kosuOf(b);return n==null?D.unk:n>=D.kosu});
 if(D.left){const L=LEFT.find(x=>x[0]===D.left);if(L)a=a.filter(b=>{const r=leftOf(b);return L[2](r)})}
 if(st.near&&st.pos)a=a.slice().sort((x,y)=>km(x)-km(y));
 return a}
// 詳細条件（間取りの複数選択・戸数・まだ回っていない部屋が多い・検討あり）
const ADV=()=>{const D=Object.assign({mgs:[],kosu:0,left:"",unk:true,trs:[],ty:""},st.adv||{});if(D.left===true||D.left===false||/^p/.test(D.left))D.left="";return D};
// まだ回っていない部屋：部屋を作った物件は部屋の数から、まだの物件は戸数から（全部まだ）
function leftOf(b){const ks=allRooms(b);if(ks.length){const n=ks.filter(k=>!hist(k).length).length;return {n,all:ks.length,p:n/ks.length,est:false}}const k=kosuOf(b);return {n:k,all:k,p:1,est:true}}
// auひかりのタイプで絞る
const TYF=[["","指定なし",()=>true],["V","タイプV",t=>t==="V"||t==="VG"],["G","タイプG",t=>t==="G"||t==="VG"],["etc","ギガ・その他",t=>["UR","URG","GIGA","RES","E"].includes(t)],["unk","分からない",t=>!t||t==="NONE"]];
const LEFT=[["","指定なし",()=>true],["n10","10部屋以上",r=>r.n!=null&&r.n>=10],["n30","30部屋以上",r=>r.n!=null&&r.n>=30],["n50","50部屋以上",r=>r.n!=null&&r.n>=50],["n100","100部屋以上",r=>r.n!=null&&r.n>=100]];
const kosuOf=b=>{const m=String(memOf(b).kosu||"").normalize("NFKC").match(/\d+/);return m?+m[0]:null};
const advN=()=>{const D=ADV();return ((st.src||"t")!=="t"?1:0)+(st.f&&st.f!=="all"?1:0)+(D.mgs.length?1:0)+(st.lk?1:0)+(D.kosu?1:0)+(D.left?1:0)+(D.trs&&D.trs.length?1:0)+(D.ty?1:0)};
const FST=[["all","すべて"],["hot","🔥まだ誰も行っていない"],["go","🚶訪問した部屋がある"]];
const FDB=[["part","一部の棟だけDropboxにある"],["chk","Dropboxと同じ物件か要確認"]];
// 入っている条件を短い言葉で（条件を閉じているときに一覧の上に出す）
function advSum(){const D=ADV(),o=[];if((st.src||"t")==="d")o.push("上位店の公開物件");if(st.src==="a")o.push("自社＋上位店");if(st.f&&st.f!=="all")o.push((FST.concat(FDB).find(x=>x[0]===st.f)||[,""])[1]);if(D.mgs.length)o.push(D.mgs.map(k=>(MG.find(x=>x[0]===k)||[,""])[1]).join("・"));if(st.lk)o.push(st.lk==="yes"?"🔒オートロックあり":"オートロックなし");if(D.trs&&D.trs.length){const [nk,,nl]=trNow();o.push(D.trs.join(",")===nk?"🕒"+nl:D.trs.map(k=>TRL[k]).join("・"))}if(D.ty)o.push("auひかり "+TYF.find(x=>x[0]===D.ty)[1]);if(D.kosu)o.push(D.kosu+"戸以上");if(D.left)o.push("まだの部屋 "+LEFT.find(x=>x[0]===D.left)[1]);return o}
function advBox(){const D=ADV(),n=filtered().length;const ck=(on,attr,l)=>`<button class="chip" ${attr} aria-pressed="${on}">${l}</button>`;
 // 1つだけ選ぶものはプルダウン（2列）、いくつでも選ぶものは押すと開く行に
 const sel=(id,lab,opts,v)=>`<label class="asel"><span>${lab}</span><select id="${id}">${opts.map(([k,l])=>`<option value="${k}" ${String(v)===String(k)?"selected":""}>${l}</option>`).join("")}</select></label>`;
 const multi=(id,lab,sum,body)=>`<details class="amul" ${st.advMul===id?"open":""} data-mul="${id}"><summary><span>${lab}</span><b>${sum}</b></summary><div class="chips">${body}</div></details>`;
 return `<div class="adv"><div class="advtop"><div class="advh">条件</div>${advN()?`<button class="advclr" id="advClrTop">条件をクリア</button>`:""}</div>
 <div class="agrid">
 ${sel("a_src","物件の種類",[["t","自社リスト物件"],["d","上位店の公開物件"],["a","すべて"]],st.src||"t")}
 ${sel("a_f","訪問の進み具合",FST.map(([k,l])=>[k,l.replace(/^[🔥🚶]/u,"")]),st.f||"all")}
 ${sel("a_lk","オートロック",[["","指定なし"],["yes","あり"],["no","なし"]],st.lk||"")}
 ${sel("a_k","戸数",[[0,"指定なし"],[20,"20戸以上"],[50,"50戸以上"],[100,"100戸以上"]],D.kosu)}
 ${sel("a_l","まだ回っていない部屋",LEFT.map(([k,l])=>[k,l]),D.left)}
 ${sel("a_ty","auひかりのタイプ",TYF.map(([k,l])=>[k,l]),D.ty)}
 </div>
 ${multi("mg","間取り",D.mgs.length?D.mgs.map(k=>(MG.find(x=>x[0]===k)||[,""])[1]).join("・"):"すべて",MG.slice(1).map(([k,l])=>ck(D.mgs.includes(k),`data-advmg="${k}"`,l)).join(""))}
 ${multi("tr","住んでいる人",D.trs.length?D.trs.map(k=>TRL[k]).join("・"):"指定なし",TR.map(([k,l])=>ck(D.trs.includes(k),`data-advtr="${k}"`,l)).join(""))}
 ${D.kosu?`<label class="auto" style="margin:6px 0 0"><input type="checkbox" id="advUnk" ${D.unk?"checked":""}>戸数が分からない物件も出す</label>`:""}
 ${D.mgs.length||st.lk?`<label class="estck"><input type="checkbox" id="estOn" ${st.estOn!==false?"checked":""}><span><b>間取り・オートロックが分からない物件も、予想して出す</b><small>物件名や掲載から予想したもので、違うこともあります。カードに「推定」と出ます。</small></span></label>`:""}
 <div class="advf"><button class="advclr" id="advClr">条件をクリア</button><button class="save" id="advGo">${n.toLocaleString()}件の物件を見る</button></div></div>`}
function list(){const a=filtered();const hc=st.near&&st.pos?hereCity():"";
 return `${myToday()}
 <div class="prow"><button class="near" id="near" aria-pressed="${st.near}">${st.near?"📍 近い順（解除）":"📍 現在地から近い"}</button><select class="sel" id="city" aria-label="市区町村"><option value="">大阪府すべて（${VIS().length.toLocaleString()}）</option>${CITIES.map(c=>`<option value="${esc(c)}" ${c===st.city?"selected":""}>${esc(c)}（${CITY_N[c].toLocaleString()}）</option>`).join("")}</select></div>
 ${hc?`<div class="here"><span>${st.posCity?"基準":"いまいる場所"}：<b>${st.posCity?st.city+"の中心":hc}</b></span>${st.city!==hc?`<button data-city="${hc}">${hc}だけ見る</button>`:""}</div>`:""}
 <div class="srow"><input class="search" id="q" type="search" enterkeyhint="search" placeholder="物件名・住所で検索" value="${esc(st.q)}">${(()=>{const [k,t,L]=trNow(),on=ADV().trs.join(",")===k;return `<button class="nowbtn" data-trnow="${on?"":k}" aria-pressed="${on}" title="${esc(t)}">🕒${L}</button>`})()}<button class="advbtn" id="advBtn" aria-expanded="${!!st.advOpen}">条件${advN()?`<span class="advn">${advN()}</span>`:""}</button></div>
 ${st.advOpen?advBox():""}
 ${!st.advOpen&&advN()?`<div class="advsum"><span>条件：${advSum().map(esc).join("／")}</span><button id="advClr2">外す</button></div>`:""}
 ${ROUTE&&ROUTE.ids.length?routeBox():`<button class="rbtn2" id="routeMk">🗺 今日のルートを作る</button>`}
 <div class="seg"><button data-view="map" aria-pressed="${st.view==="map"}">地図</button><button data-view="list" aria-pressed="${st.view==="list"}">リスト</button></div>
 <div id="res">${listRes(a)}</div>`}
function listRes(a){return ` ${st.view==="map"?`<div id="map" role="region" aria-label="物件の地図"></div><div class="legend"><span><i style="background:#e8590c"></i>未訪問</span><span><i style="background:#1f4e79"></i>訪問した部屋あり</span><span><i style="background:#c99a00"></i>一部の棟だけDropbox</span><span><i style="background:#c92a2a"></i>Dropboxと同じか要確認</span><span><i style="background:#2f9e44"></i>現在地</span><span><i style="background:none;border:2px solid #7048e8"></i>今日だれかが回った</span></div><div class="small" style="margin-top:4px">${a.filter(b=>b.lat!=null).length.toLocaleString()}件を表示中</div>`:`<div class="small" style="margin-bottom:6px">${a.length.toLocaleString()}件（${st.near&&st.pos?"近い順":"棟数の多い順"}）</div>
 <div class="list">${a.slice(0,st.lim).map(b=>bCard(b)).join("")||emptyMsg()}</div>
 ${a.length>st.lim?`<button class="more" id="more">さらに表示（残り ${(a.length-st.lim).toLocaleString()}件）</button>`:""}`}`}
const age=m=>{const y=m&&String(m.shunko||"").match(/(19|20)\d\d/);return y?new Date().getFullYear()-+y[0]:null};
const lockOf=m=>{const l=m&&m.lock||"";if(/^不明/.test(l))return "est";if(!l||/不確実|棟により/.test(l))return "";if(/^なし|オートロックなし/.test(l))return "no";return "yes"};
function roomTxt(b){const m=memOf(b);if(!Object.keys(m).length)return b.est==="s"?"単身向け（推定）":b.est==="f"?"ファミリー向け（推定）":"";const g=age(m);const a=[m.madori||(b.est==="s"?"単身向け（推定）":b.est==="f"?"ファミリー向け（推定）":""),m.menseki?m.menseki+"㎡":"",m.yachin?String(m.yachin).replace(/万円?$/,"")+"万円":"",g!=null?"築"+g+"年":"",lockOf(m)==="yes"?"🔒オートロック":lockOf(m)==="no"?"オートロックなし":lockOf(m)==="est"?"オートロックなし（推定）":""].filter(x=>x);return a.join("・")}
// 間取りのグループ
const MG=[["","間取り：すべて"],["s","1R・1K"],["d1","1DK・1LDK"],["f2","2K〜2LDK"],["f3","3DK以上"]];
function mgOf(m){const t=(m&&m.madori||"").toUpperCase().normalize("NFKC");if(!t)return "";if(/^1(R|K)\b|^1R|^1K$/.test(t)||t==="1R"||t==="1K")return "s";if(/^1(DK|LDK|SLDK)/.test(t))return "d1";if(/^2/.test(t))return "f2";if(/^[3-9]/.test(t))return "f3";if(/ファミリー/.test(t))return "f2";return ""}
// ===== 住んでいる人の傾向（4グループ）=====
// 推定：間取り・築年・物件名から。現場の声：メンバーがタップで選ぶ（自社メモの tr = {名前: [キー…]} に入れて全員で共有）
// 6つ（重なりをなくした形）。会いやすい時間はこの6つからアプリが決める
const TR=[["student","学生が多い"],["single","社会人の一人暮らし"],["pair","二人暮らし（カップル・夫婦）"],["family","ファミリー（子育て）"],["senior","年配の方が多い"],["foreign","外国の方が多い"]];
const TRL=Object.fromEntries(TR);
// 前の12項目で選ばれていたものは新しい6つに読み替える（生活時間は消す）
const TR_OLD={young:"single",worker:"single",couple:"pair",kids:"family",mid:"family",old:"senior"};
const trKey=k=>TRL[k]?k:TR_OLD[k]||"";
// 会いやすい時間：学生・一人暮らし・二人暮らし＝夜、ファミリー＝土日の日中か夕方以降、年配＝日中
const TR_TIME={student:"夜",single:"夜",pair:"夜",family:"土日・夕方",senior:"日中"};
function trEst(b){const m=memOf(b),g=mgOf(m)||(b.est==="s"?"s":b.est==="f"?"f2":""),y=age(m),n=(b.name||"").normalize("NFKC"),o=new Set();
 const pub=/UR|府営|市営|公社|団地|住宅$|県営|公団/.test(n),stu=/学生|スチューデント|寮|カレッジ|キャンパス|student/i.test(n);
 if(stu)o.add("student");else if(g==="s")o.add("single");
 if(g==="d1")o.add("pair");
 if((g==="f2"||g==="f3")&&!(pub&&y!=null&&y>=35))o.add("family");
 if(pub&&g!=="s"&&(y==null||y>=30)||(y!=null&&y>=40&&g!=="s"))o.add("senior");
 return [...o].slice(0,2)}
// 物件の傾向：{キー: {n: 現場で選んだ人数, est: 推定か}}。現場の声がひとつでもあれば推定は使わない
function trOf(b){const v=(MM[b.id]||{}).tr||{},c={};Object.values(v).forEach(a=>(a||[]).forEach(k0=>{const k=trKey(k0);if(k)c[k]=(c[k]||0)+1}));
 const o={};Object.keys(c).forEach(k=>o[k]={n:c[k]});if(!Object.keys(o).length)trEst(b).forEach(k=>o[k]={n:0,est:true});return o}
const trHas=(b,k)=>!!trOf(b)[k];
function trTags(b,max){const o=trOf(b);const ks=Object.keys(o).sort((x,y)=>(o[y].n-o[x].n)||(TR.findIndex(t=>t[0]===x)-TR.findIndex(t=>t[0]===y)));
 return ks.slice(0,max||9).map(k=>`<span class="trt ${o[k].est?"est":""}">${esc(TRL[k])}${o[k].n?`<small>${o[k].n}人</small>`:""}</span>`).join("")}
function trBox(b){const o=trOf(b),mine=(((MM[b.id]||{}).tr||{})[ME]||[]).map(trKey).filter(Boolean);const tm=[...new Set(Object.keys(o).map(k=>TR_TIME[k]).filter(Boolean))];
 return `<div class="trbox"><div class="trh"><b>住んでいる人の傾向</b>${tm.length?`<span class="small">会いやすい：${tm.join("・")}</span>`:""}</div><div class="trtags">${trTags(b)||'<span class="small">まだ分かりません</span>'}</div>
 <details class="trin" ${st.trOpen?"open":""}><summary>現場で感じたことを選ぶ（2つまで・自分：${mine.length?mine.map(k=>TRL[k]).join("・"):"未選択"}）</summary><div class="chips">${TR.map(([k,l])=>`<button class="chip" data-tr="${k}" aria-pressed="${mine.includes(k)}">${l}</button>`).join("")}</div></details></div>`}
function setTr(bid,k){if(!ME)return askName(()=>{setTr(bid,k);render()});const m=Object.assign({},MM[bid]||{}),tr=Object.assign({},m.tr||{});let a=(tr[ME]||[]).map(trKey).filter(Boolean);
 if(a.includes(k))a=a.filter(x=>x!==k);else{a.push(k);if(a.length>2){a.shift();toast("2つまでです（古い方を外しました）")}}
 if(a.length)tr[ME]=a;else delete tr[ME];if(Object.keys(tr).length)m.tr=tr;else delete m.tr;MM[bid]=m;save("au_memo",MM)}
// 今の時間に合う人たち（夕方〜夜＝学生・一人暮らし・二人暮らし・ファミリー、平日の日中＝年配、土日の日中＝ファミリー・二人暮らし）
function trNow(){const d=new Date(),h=d.getHours(),we=d.getDay()===0||d.getDay()===6;
 return we&&h>=9&&h<17?["family,pair","土日の日中はファミリー・二人暮らしがねらい目","土日向け"]:h>=17||h<5?["student,single,pair,family","夕方〜夜は一人暮らし・学生・二人暮らし・ファミリーがねらい目","夜向け"]:["senior","平日の日中は年配の方が多い物件がねらい目","日中向け"]}
function timeHint(){const h=new Date().getHours();return h>=16||h<5?["s","夕方〜夜は1R・1Kがねらい目"]:["fam","日中はファミリー向け（2K以上）がねらい目"]}
// ネットの値（自社メモと同じキー）。オートロック「不明」は入れない
const WK=["madori","menseki","yachin","shunko","kai","kosu","lock"];
function webVals(b){const w=b.web&&b.web.src?b.web:{},o={};WK.forEach(k=>{if(w[k]&&!(k==="lock"&&/^不明|不確実|棟により/.test(w[k])))o[k]=String(w[k])});if(o.lock)o.lock=/^なし|オートロックなし/.test(o.lock)?"オートロックなし":"オートロックあり";return o}
function memoBox(b){const mm=MM[b.id]||{},wv=webVals(b);const m=st.editMemo?Object.assign({},wv,mm):mm;const can=ROLE==="own";
 if(!can&&!isPub(b))return "";
 if(st.editMemo&&can)return `<div class="setup"><b>物件の情報を編集</b><div class="small" style="margin-bottom:8px">ネットの情報を入れてあります。現場と違うところだけ直してください（直したところは「現場」になります）。</div>
  <div class="memo-f">${MEMOF.map(([k,l,t])=>`<label class="${t==="wide"?"w":""}">${l}${k==="madori"?`<input id="m_${k}" list="madoriList" placeholder="例：1K・1LDK" value="${esc(m[k]||"")}">`:k==="menseki"?`<input id="m_${k}" inputmode="decimal" placeholder="例：22〜25" value="${esc(m[k]||"")}">`:k==="yachin"?`<input id="m_${k}" inputmode="decimal" placeholder="例：6.5〜7.2" value="${esc(m[k]||"")}">`:k==="lock"?`<select id="m_${k}"><option></option>${["オートロックあり","カメラありオート","カメラなしオート","オートロックなし"].map(o=>`<option ${m[k]===o?"selected":""}>${o}</option>`).join("")}</select>`:k==="shubetsu"?`<select id="m_${k}"><option></option>${["ａｕひかり　タイプＶ","ａｕひかり　タイプＧ","ａｕひかり　タイプＥ","ａｕひかり"].map(o=>`<option ${m[k]===o?"selected":""}>${o}</option>`).join("")}</select>`:`<input id="m_${k}" ${t==="number"||t==="year"?'type="number" inputmode="numeric"':""} ${t==="year"?'placeholder="例：2002" min="1950" max="2030"':""} value="${esc(m[k]||"")}">`}</label>`).join("")}
  <datalist id="madoriList">${["1R","1K","1DK","1LDK","2K","2DK","2LDK","3DK","3LDK","4LDK","ファミリー混在"].map(o=>`<option value="${o}">`).join("")}</datalist>
  <label class="w">メモ（自由に）<textarea id="m_free" placeholder="例：管理人は平日9-17時。裏口から入れる。">${esc(m.free||"")}</textarea></label></div>
  <button class="save" id="savememo">メモを保存</button><button class="more" id="cancelmemo" style="margin-top:6px">やめる</button></div>`;
 const TOP=["madori","menseki","yachin","shunko","lock","kosu","kai"];
 const rows=MEMOF.filter(([k])=>!TOP.includes(k)&&(mm[k]||wv[k])).map(([k,l])=>{const own=!!mm[k];return `<dt>${l}</dt><dd class="${own?"":"est"}">${esc(own?mm[k]:wv[k])}</dd>`});
if(!rows.length&&!mm.free)return "";
 return `<div class="note"><b>そのほかの情報・メモ</b>${rows.length||mm.free?`<dl class="mv">${rows.join("")}</dl>${mm.free?`<div style="margin-top:6px;white-space:pre-wrap">${esc(mm.free)}</div>`:""}`:'<span style="color:var(--sub)">まだありません。オートロック・管理会社・戸数など分かったことを書けます。</span>'}
 ${rows.some(r=>r.includes('class="est"'))?`<div class="small" style="margin-top:6px">グレーはネット掲載からの推定です。違っていたら直してください${b.web&&b.web.src?`（<a href="${esc(b.web.src)}" target="_blank" rel="noopener">出典</a>）`:""}。</div>`:""}</div>`}
function sizeOf(b){const m=memOf(b);const n=v=>{const x=parseInt(String(v||"").normalize("NFKC"),10);return isNaN(x)?0:x};const kai=n(m.kai),kosu=n(m.kosu);const per=kai&&kosu?Math.max(1,Math.round(kosu/Math.max(1,b.nt)/Math.max(1,kai-((kai>3)?1:0)))):0;return {kai,kosu,per}}
function edBar(b,lay){return `<div class="edbar"><button class="edbtn" id="edt" aria-pressed="${!!st.ed}">${st.ed?"部屋数の変更を終わる":"部屋数を直す"}</button>${st.ed?`<span class="small">階ごとに ＋／− で直せます。無い部屋は「存在しない」を押すと一覧から消えます（「戻す」で元に戻せます）。記録がある部屋は消せません。</span><div class="edrow"><span>階数 ${lay.f}階</span><button data-ef="-1">−階</button><button data-ef="1">＋階</button></div>`:""}</div>`}
function edFl(f,n){return `<span class="edfl"><span>${n}部屋</span><button data-er="${f}" data-d="-1" aria-label="${f}階の部屋を1つ減らす">−</button><button data-er="${f}" data-d="1" aria-label="${f}階の部屋を1つ増やす">＋</button></span>`}
function setupForm(b){const lab=b.tou[st.t]||"";const z=sizeOf(b);
 return `<div class="setup"><b>${lab?esc(lab)+"の":""}部屋を作成</b><div class="small">${z.kai?`ネット等の情報：${z.kai}階建${z.kosu?"・"+z.kosu+"戸":""}${z.per?`（1フロア約${z.per}戸の目安）`:""}。数字を入れておいたので、現地で見て直してください。`:"部屋数のデータはまだありません。現地で見て、階数と1フロアの戸数を入れてください。"}</div>
 <div class="row"><label>階数<input id="lf" type="number" inputmode="numeric" min="1" max="60" value="${z.kai||5}"></label><label>1フロアの戸数<input id="lp" type="number" inputmode="numeric" min="1" max="40" value="${z.per||4}"></label></div>
 <button class="save" id="mk">部屋を作る</button></div>`}
function bHist(b){const out=[];b.tou.forEach((t,ti)=>{Object.keys(H).forEach(k=>{if(!k.startsWith(b.id+"#"+ti+"-"))return;H[k].forEach(h=>out.push({...h,room:k.split("-").pop(),tou:b.tou.length>1?t:""}))})});return out.sort((x,y)=>(y.t||0)-(x.t||0))}
function detail(){const b=BY[st.b];if(RECENT[0]!==b.id){const i=RECENT.indexOf(b.id);if(i>=0)RECENT.splice(i,1);RECENT.unshift(b.id);if(RECENT.length>5)RECENT.length=5;save("au_recent",RECENT)}if(st.t>=b.tou.length)st.t=0;
 const ks=rooms(b,st.t),lay=LAY[tk(b,st.t)],c=stats(allRooms(b));
 let body="";
 if(!lay)body=setupForm(b);
 else if(st.mode==="list"){body+=edBar(b,lay);for(let f=lay.f;f>=1;f--){body+=`<div class="fl">${f}F${st.ed?edFl(f,cnt(lay,f)):""}</div>`;for(let r=1;r<=cnt(lay,f);r++){const no=f+String(r).padStart(2,"0"),k=tk(b,st.t)+"-"+no,l=last(k);const n=hist(k).filter(h=>h.s==="fu").length;
  if(gone(lay,no)){if(st.ed)body+=`<div class="room gone"><span class="no">${no}</span><span class="small">存在しない部屋</span><button class="rmb" data-back="${no}">戻す</button></div>`;continue}
  if(st.ed){body+=`<div class="room"><span class="no">${no}</span>${chip(l?l.s:"mi")}${hist(k).length?`<span class="small">記録あり</span>`:`<button class="rmb" data-gone="${no}">存在しない</button>`}</div>`;continue}
  body+=`<button class="room" data-k="${k}"><span class="no">${no}</span>${chip(l?l.s:"mi")}<span class="memo ${DGR[k]?"dg":""}">${DGR[k]?"⚠危険 ":""}${l?`${when(l)}${n>1&&l.s==="fu"?` 不在×${n}`:""}${l.m?"「"+esc(l.m)+"」":""}`:""}</span></button>`}}}
 else{const mx=Math.max(1,...Array.from({length:lay.f},(_,i)=>cnt(lay,i+1)));body=edBar(b,lay)+(st.ed?`<div class="small" style="margin:4px 0">部屋数は「リスト」表示で直せます。</div>`:"")+`<div class="grid" style="grid-template-columns:32px repeat(${mx},1fr)">`;for(let f=lay.f;f>=1;f--){body+=`<div class="gfl">${f}F</div>`;for(let r=1;r<=mx;r++){const no=f+String(r).padStart(2,"0");if(r>cnt(lay,f)||gone(lay,no)){body+=`<div></div>`;continue}const k=tk(b,st.t)+"-"+no,l=last(k),s=l?l.s:"mi";body+=`<button class="cell ${RES[s].c}" data-k="${k}">${no}<small>${DGR[k]?"⚠":""}${s==="mi"?"":RES[s].l}</small></button>`}}body+="</div>"}
 const touHTML=b.tou.length>3?(()=>{const lab=i=>{const ks=rooms(b,i),v=ks.filter(k=>hist(k).length).length;return b.tou[i]+(!LAY[tk(b,i)]?"　部屋未作成":!v?`　未訪問（${ks.length}部屋）`:v>=ks.length?"　✓全部回った":`　${v}/${ks.length}部屋 回った`)};
  return `<div class="small" style="margin-top:10px">棟を選ぶ（${b.tou.length}棟）</div><div class="tsel"><button class="tnav" data-t="${Math.max(0,st.t-1)}" ${st.t?"":"disabled"} aria-label="前の棟">‹</button><select id="tsel" aria-label="棟を選ぶ">${b.tou.map((t,i)=>`<option value="${i}" ${i===st.t?"selected":""}>${esc(lab(i))}</option>`).join("")}</select><button class="tnav" data-t="${Math.min(b.tou.length-1,st.t+1)}" ${st.t<b.tou.length-1?"":"disabled"} aria-label="次の棟">›</button></div>`})()
 :b.tou.length>1?`<div class="small" style="margin-top:10px">棟を選ぶ（${b.tou.length}棟）</div><div class="tous">${b.tou.map((t,i)=>`<button data-t="${i}" aria-pressed="${i===st.t}" class="${LAY[tk(b,i)]?"done":""}">${esc(t)}</button>`).join("")}</div>`:"";
 return `<button class="back" id="back"><span class="ar">‹</span><span>${backLabel()}</span><span class="bn">${esc(b.name)}</span></button><div class="dt">
 <div class="top" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:4px">${isHot(b)?'<span class="tag hot">🔥未訪問</span>':""}${KIND[b.kind]}${VTAG(b)}</div>
 <div class="h2row"><h2>${esc(b.name)}</h2><button class="fav rtb ${inRoute(b.id)?"on":""}" data-rt="${b.id}">${inRoute(b.id)?"✓ ルート":"＋ ルート"}</button><button class="fav" id="favb" aria-pressed="${isFav(b.id)}">${isFav(b.id)?"★ 気になる":"☆ 気になる"}${favN(b.id)?`<small>${favN(b.id)}人</small>`:""}</button></div><div class="tyrow">${(()=>{const t=typeOf(b);return t?`auひかり <b class="ty ty-${t}">${TYPE_TXT[t]}</b>${(()=>{const d=autDetail(b);return d?`<span class="tyd">${esc(d)}</span>`:""})()}${(()=>{const tt=(b.web||{}).autt;if(!tt||b.tou.length!==tt.length)return "";return `<div class="tyt">この棟（${esc(b.tou[st.t]||"")}）：<b>${esc(tt[st.t]||"")}</b>　※棟によって違います</div>`})()}`:`auひかり タイプ：<b>現場で確認</b>`})()}</div><div class="addr">${esc(b.addr)}${b.nt>1?`・${b.nt}棟`:""}${(()=>{const z=sizeOf(b);return z.kai?`・${z.kai}階建${z.kosu?"・"+z.kosu+"戸":""}${z.per?`（1フロア約${z.per}戸）`:""}`:""})()}</div>${roomTxt(b)&&(ROLE==="own"||isPub(b))?`<div class="hrow"><span>🏠 ${esc(roomTxt(b))}</span>${ROLE==="own"?`<button class="edit2" id="editmemo">編集</button>`:""}</div>`:ROLE==="own"?`<div class="hrow"><span class="small">間取りなどはまだ分かりません</span><button class="edit2" id="editmemo">編集</button></div>`:""}
 ${allRooms(b).length?barHTML(allRooms(b))+`<div class="nums" style="margin-top:4px">${["mi",...PICK,"ke"].filter(s=>s==="mi"||c[s]).map(s=>RES[s].l+" "+c[s]).join("／")}${c.dg?`／<span style="color:var(--r-ke-t);font-weight:700">⚠危険 ${c.dg}</span>`:""}</div>`:""}${scoreTxt(b)}
 ${(()=>{const w=todayWho(b),ns=Object.keys(w).filter(n=>n!==ME);return ns.length?`<div class="note tdyn"><b>今日すでに回っている人</b>${ns.map(n=>esc(n)+"さん（"+w[n]+"部屋）").join("・")}</div>`:""})()}
 ${(()=>{const r=routeWho(b.id);return r.length?`<div class="note tdyn"><b>今日のルートに入れている人</b>${r.map(n=>esc(etaTxt(n,b.id))).join("・")}<div class="small" style="margin-top:4px">「何件先」はルートの順番から。時刻はその人の今日の記録（1部屋あたりの時間×部屋数＋歩き）から出した目安です。</div></div>`:""})()}
 <a class="simbtn" href="calc.html?ty=${encodeURIComponent(typeOf(b))}&n=${encodeURIComponent(b.name)}"><b>💴 料金シミュレーション</b><small>お客様の今の光回線とauひかりの料金を比べる（解約金・工事費の残りも）</small></a>
 ${trBox(b)}
 <details id="bdet" class="det" ${st.detOpen||st.editMemo?"open":""}><summary>物件の詳細（ネット情報・メモ・地図）</summary>
 ${b.no?`<div class="kno">KDDI物件番号：<b>${esc(b.no)}</b><button class="edit2" data-copy="${esc(b.no)}">コピー</button></div>`:""}
 <div class="nums" style="margin-top:4px"><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.addr+" "+b.name)}" target="_blank" rel="noopener">Googleマップで見る</a>　<a href="https://www.google.com/search?q=${encodeURIComponent(b.name+" "+b.city+" site:suumo.jp")}" target="_blank" rel="noopener">SUUMOで探す</a>　<a href="https://www.google.com/search?q=${encodeURIComponent(b.name+" "+b.city+" site:homes.co.jp")}" target="_blank" rel="noopener">HOME'Sで探す</a>　<a href="https://www.google.com/search?q=${encodeURIComponent(b.name+" "+b.addr+" 間取り")}" target="_blank" rel="noopener">Googleで探す</a>${b.lat!=null?`　<a href="https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}" target="_blank" rel="noopener">道案内</a>`:""}</div>
 ${b.note?`<div class="note"><b>確認メモ</b>${esc(b.note)}</div>`:""}
 ${b.kind==="d"?`<div class="note"><b>Dropboxの情報${b.up?"（"+b.up+" 更新）":""}</b><dl class="mv">${[["戸数","kosu"],["種別","shubetsu"],["竣工","shunko"],["オートロック","lock"],["備考","biko"],["管理会社","kanri"],["住居タイプ","type"],["加入","ka"]].filter(([,k])=>b.dm[k]).map(([l,k])=>`<dt>${l}</dt><dd>${esc(b.dm[k])}</dd>`).join("")}</dl><div class="small" style="margin-top:6px">Dropbox：大阪/${esc(b.dir)}</div></div>`:""}
 ${b.web&&b.web.src?"":b.web&&b.web.genba?`<div class="note"><b>ネットで情報が見つかりませんでした</b><div class="small" style="margin-top:4px">間取り・階数・オートロックなどは現場で確認してください。</div></div>`:""}
 ${memoBox(b)}
 </details>
 ${touHTML}
 ${lay?`<div class="seg"><button data-m="list" aria-pressed="${st.mode==="list"}">リスト</button><button data-m="grid" aria-pressed="${st.mode==="grid"}">マス目</button></div>`:""}
 ${body}
 ${(()=>{const hs=bHist(b);return hs.length?`<details id="hdet" class="det" ${st.hOpen?"open":""}><summary>この物件の訪問記録（${hs.length}件）</summary><ul class="hist2">${hs.slice(0,30).map(h=>`<li><span class="who">${when(h)}</span><b>${esc(h.w)}</b><span>${h.tou?esc(h.tou)+" ":""}${h.room}</span><span>${chip(h.s)} ${esc(h.m||"")}</span></li>`).join("")}</ul></details>`:""})()}
 ${(()=>{const n=nearHot(b);return n.length?`<h3 class="myh" style="margin-top:18px">📍 この近くでまだ回っていない物件</h3><div class="list">${n.map(o=>`<button class="bcard" data-b="${o.x.id}"><div class="top"><b>${esc(o.x.name)}</b>${typeTag(o.x)}<span class="dist">${dtxt(o.d)}</span></div><div class="addr">${esc(o.x.addr)}${o.x.nt>1?"・"+o.x.nt+"棟":""}</div>${roomTxt(o.x)?`<div class="nums" style="color:var(--fg)">🏠 ${esc(roomTxt(o.x))}</div>`:""}</button>`).join("")}</div>`:""})()}</div>`}
function allRecs(){const out=[];Object.keys(H).forEach(k=>{const b=BY[k.split("#")[0]];if(!b)return;const ti=+k.split("#")[1].split("-")[0];H[k].forEach(h=>out.push({...h,b,room:k.split("-").pop(),tou:b.tou.length>1?b.tou[ti]:""}))});return out.sort((x,y)=>(y.t||0)-(x.t||0))}
// auひかりのタイプ：Dropboxの「種別」か、自社メモの「種別」から読む（KDDIのデータには入っていない）
// V＝最大100M、G＝速い（1G）。両方書いてあるものは「V・G」
function typeOf(b){const s=((MM[b.id]||{}).shubetsu||"")+" "+((b.dm||{}).shubetsu||"")+" "+(b.kind==="d"?b.name:"");const u=s.normalize("NFKC").toUpperCase().replace(/\s/g,"");
 const v=/タイプV|TYPE-?V|VG|V\d|V個別|V型/.test(u),g=/タイプG|TYPE-?V?G|VG|G\d|G個別|G型/.test(u);if(v||g)return v&&g?"VG":v?"V":"G";if(/ギガ|GIGA/.test(u))return "GIGA";if(/タイプE|TYPE-?E/.test(u))return "E";
 // 自社リスト物件：KDDIで調べたタイプ（物件データの web.aut）
 return (b.web&&b.web.aut)||""}
const TYPE_TXT={V:"タイプV（最大100M）",G:"タイプG（1G・速い）",VG:"タイプV・G",E:"タイプE",UR:"都市機構（UR）",URG:"都市機構G（UR）",GIGA:"ギガ",RES:"レジデンス",NONE:"KDDIのサイトに表示なし（現場で確認）"};
// 調べたときの詳しい表記（契約の型など）。タイプ名の部分は省いて「個別型(16契約以上)」「西日本」などだけ出す
function autDetail(b){
 // Dropbox・自社メモの「種別」に書いてある契約の型（例：個別型2(16戸)）
 const sh=(((MM[b.id]||{}).shubetsu||"")+" "+((b.dm||{}).shubetsu||"")).normalize("NFKC").replace(/\s+/g,"");const m=sh.match(/個別型?\d?\(\d+戸\)/);if(m)return m[0];
 const d=(b.web||{}).autd||"";if(!d||/表示なし|照会エラー/.test(d))return "";return d.replace(/^(タイプ[VGE]|都市機構G?|auひかり|ギガ)\s*/,"").trim()}
const TYPE_SHORT={V:"タイプV",G:"タイプG",E:"タイプE",VG:"タイプV・G",UR:"UR",URG:"UR-G",GIGA:"ギガ",RES:"レジデンス",NONE:"タイプ不明"};
const typeTag=b=>{const t=typeOf(b);return t?`<span class="tag ty ty-${t}">${TYPE_SHORT[t]||t}</span>`:""};
// 物件のカード（一覧・マイページで使う）
function bCard(b){const ks=allRooms(b),c=stats(ks),fn=favN(b.id);const sel=SEL&&SEL.has(b.id);return `<div class="bwrap ${SEL?"selm":""} ${sel?"on":""}">${SEL?`<button class="sck" data-sel="${b.id}" aria-pressed="${sel}" aria-label="選ぶ">${sel?"✓":""}</button>`:""}<button class="fstar" data-fav="${b.id}" aria-pressed="${isFav(b.id)}" aria-label="気になる">${isFav(b.id)?"★":"☆"}${fn?`<small>${fn}人</small>`:""}</button><button class="bcard" data-b="${b.id}">
  <div class="top"><b>${esc(b.name)}</b>${st.near&&st.pos?`<span class="dist">${dtxt(km(b))}</span>`:""}</div>
  ${(()=>{const g=(isHot(b)?'<span class="tag hot">🔥未訪問</span>':"")+typeTag(b)+(()=>{const w=Object.keys(todayWho(b));return w.length?`<span class="tag tdy">今日 ${esc(w.join("・"))}</span>`:""})();return g?`<div class="tg">${g}</div>`:""})()}
  <div class="addr">${esc(b.addr)}${b.nt>1?`・${b.nt}棟`:""}</div>${roomTxt(b)&&(ROLE==="own"||isPub(b))?`<div class="nums" style="color:var(--fg)">🏠 ${esc(roomTxt(b))}</div>`:""}
  ${(()=>{const m=KIND[b.kind]+VTAG(b)+(MM[b.id]&&(MEMOF.some(([k])=>MM[b.id][k])||MM[b.id].free)&&ROLE==="own"?'<span class="tag as">📝メモ</span>':"")+trTags(b,2);return m?`<div class="meta">${m}</div>`:""})()}
  ${ks.length?(()=>{const L=leftOf(b),S=bScore(b);return barHTML(ks)+`<div class="nums">まだ <b class="lft">${L.n}</b>/${L.all}部屋（${Math.floor(L.p*100)}%）${c.fu?"・不在 "+c.fu:""}${c.kn?"・検討 "+c.kn:""}${S.ok?"・獲得 "+S.ok:""}${c.dg?`・<span style="color:var(--r-ke-t);font-weight:700">⚠${c.dg}</span>`:""}</div>`})():""}</button></div>`}
function leftTxt(b){const r=leftOf(b);if(r.n==null)return "";return `<div class="nums left">まだ回っていない部屋 <b>${r.est?"約":""}${r.n}</b>${r.est?"戸（全部まだ）":`部屋（${Math.round(r.p*100)}%）`}</div>`}
function scoreTxt(b){const s=bScore(b);return s.v?`<div class="nums score">訪問 ${s.v}・話せた ${s.t}・獲得 ${s.ok}（獲得率 ${(s.ok/s.v*100).toFixed(0)}%）</div>`:""}
// ===== マイページ（自分の記録・気になる・最近見た物件）=====
// ★気になる（au_fav）と最近見た物件（au_recent）は、このスマホにだけ保存する
const RECENT=load("au_recent",[]);
const MYOPEN=new Set(load("au_myopen",[]));
document.addEventListener("toggle",e=>{if(e.target.dataset&&e.target.dataset.mul){if(e.target.open)st.advMul=e.target.dataset.mul;else if(st.advMul===e.target.dataset.mul)st.advMul=null}const d=e.target;if(!d.matches||!d.matches(".mysec"))return;const k=d.dataset.sec;if(d.open)MYOPEN.add(k);else MYOPEN.delete(k);save("au_myopen",[...MYOPEN])},true);
// ★気になる：全員分を共有（FAVS = {物件ID: {名前: 時刻}}）。自分の★は FAVS[id][自分]
const FAVS=load("au_favs",{});
const isFav=id=>!!(ME&&FAVS[id]&&FAVS[id][ME]);
const favN=id=>FAVS[id]?Object.keys(FAVS[id]).length:0;
const myFavIds=()=>ME?Object.keys(FAVS).filter(id=>FAVS[id][ME]).sort((a,b)=>FAVS[b][ME]-FAVS[a][ME]):[];
function toggleFav(id){if(!ME)return askName(()=>{toggleFav(id);render()});const x=Object.assign({},FAVS[id]||{});if(x[ME])delete x[ME];else x[ME]=Date.now();if(Object.keys(x).length)FAVS[id]=x;else delete FAVS[id];save("au_favs",FAVS)}
// 前はスマホの中だけに★を持っていた（au_fav）→ 一度だけ共有の方へ移す
(()=>{const old=load("au_fav",null);if(!old||!ME)return;let ch=false;Object.keys(old).forEach(id=>{if(!(FAVS[id]&&FAVS[id][ME])){FAVS[id]=Object.assign({},FAVS[id]||{},{[ME]:old[id]});ch=true}});if(ch)save("au_favs",FAVS);try{localStorage.removeItem("hkV_au_fav")}catch(e){}})();
function my(){if(!ME)return `<div class="note"><b>名前が選ばれていません</b>通信インフラの画面で名前を選ぶと、自分の記録が出ます。<div style="margin-top:8px"><a class="chg" href="./">名前を選ぶ</a></div></div>`;
 const R=allRecs().filter(h=>h.w===ME),now=new Date(),m0=new Date(now.getFullYear(),now.getMonth(),1).getTime(),td=now.toDateString();
 const sum=a=>({v:a.length,t:a.filter(h=>TALK.includes(h.s)).length,kn:a.filter(h=>h.s==="kn").length,ok:a.filter(h=>h.s==="ok").length});
 const T=sum(R.filter(h=>h.t&&new Date(h.t).toDateString()===td)),M=sum(R.filter(h=>(h.t||0)>=m0));
 // 自分の検討：その部屋のいちばん新しい記録が、自分の「検討」
 const kn=[];Object.keys(H).forEach(k=>{const l=last(k),b=BY[+k.split("#")[0]];if(l&&l.s==="kn"&&l.w===ME&&b)kn.push({k,b,l,no:k.split("-").pop(),tou:b.tou.length>1?b.tou[+k.split("#")[1].split("-")[0]]:""})});kn.sort((a,b)=>(a.l.t||0)-(b.l.t||0));
 // 自分が回った物件（新しい順）
 const byB={};R.forEach(h=>{const x=byB[h.b.id]||(byB[h.b.id]={b:h.b,t:0,rooms:new Set(),ok:0,kn:0});x.t=Math.max(x.t,h.t||0);x.rooms.add(h.tou+"-"+h.room);if(h.s==="ok")x.ok++;if(h.s==="kn")x.kn++});
 const went=Object.values(byB).sort((a,b)=>b.t-a.t);
 const favs=myFavIds().map(id=>BY[+id]).filter(Boolean),rec=RECENT.slice(0,5).map(id=>BY[id]).filter(Boolean);
 // 見たいときに開く（開いた状態はこの画面のあいだ覚えておく）
 const sec=(title,n,body,empty)=>{const id=title.replace(/[^\p{L}\p{N}]/gu,"").slice(0,12);return `<details class="mysec" data-sec="${esc(id)}" ${MYOPEN.has(id)?"open":""}><summary><span class="myh">${title}${n?` <span class="myn">${n}</span>`:""}</span></summary>${n?body:`<p class="lead">${empty}</p>`}</details>`};
 const ago=t=>{const d=Math.floor((Date.now()-t)/864e5);return d<=0?"今日":d+"日前"};
 return `<div class="mytop"><b>${esc(ME)} さん</b><div class="mystat"><div><span>今日</span><b>${T.v}</b>訪問<small>話せた ${T.t}・検討 ${T.kn}・獲得 ${T.ok}</small></div><div><span>今月</span><b>${M.v}</b>訪問<small>話せた ${M.t}・検討 ${M.kn}・獲得 ${M.ok}</small></div></div></div>`
 +(()=>{// もう一度行く部屋：「今の時間なら会えそう」（全員の不在・検討から）＋自分の検討。会えそうなものを上に
  const r=revisit(),seen=new Set(r.map(x=>x.k));const all=r.map(x=>Object.assign({now:true},x)).concat(kn.filter(x=>!seen.has(x.k)).map(x=>Object.assign({now:false,why:"自分の検討"},x)));
  return sec("🔁 もう一度行く部屋",all.length,`<div class="small" style="margin:-2px 0 8px">⏰＝今（${wk(Date.now())}の${band3(Date.now())}）なら会えそうな部屋。上から順に回るのがおすすめです。</div><div class="list">${all.slice(0,30).map(x=>`<button class="bcard" data-b="${x.b.id}"><div class="top"><b>${x.now?"⏰ ":""}${esc(x.b.name)}</b>${typeTag(x.b)}<span class="tag">${esc(x.tou?x.tou+" ":"")}${esc(x.no)}号室</span>${chip(x.l.s)}</div><div class="nums">${esc(x.why)}／最後 ${when(x.l)} ${esc(x.l.w)}${x.l.m?"「"+esc(x.l.m)+"」":""}</div></button>`).join("")}</div>`,"もう一度行く部屋はありません（不在・検討の部屋がここに出てきます）。")})()
 +sec("★ 気になる",favs.length,`<div class="list">${favs.map(bCard).join("")}</div>`,"物件ページの「☆ 気になる」を押すと、ここに集まります。")
 +sec("🚶 自分が回った物件",went.length,`<div class="list">${went.slice(0,30).map(x=>`<button class="bcard" data-b="${x.b.id}"><div class="top"><b>${esc(x.b.name)}</b>${typeTag(x.b)}${isFav(x.b.id)?'<span class="tag favt">★</span>':""}</div><div class="addr">${esc(x.b.addr)}</div><div class="nums">最後に行った日 ${x.t?md(x.t):"-"}（${x.t?ago(x.t):"-"}）／${x.rooms.size}部屋${x.kn?"・検討 "+x.kn:""}${x.ok?"・契約 "+x.ok:""}</div></button>`).join("")}</div>`,"まだ記録がありません。")
 +sec("🕘 最近見た物件",rec.length,`<div class="list">${rec.map(bCard).join("")}</div>`,"まだありません。")}
const md=t=>{const d=new Date(t);return (d.getMonth()+1)+"/"+d.getDate()};
// ===== 今日の動き（人ごと）：訪問数・動いている時間・1時間あたり・最後の記録 =====
// 動いている時間＝最初の記録から今まで（記録が止まってからは2時間まで数える＝休んでいる時間もペースに入る）。30分未満は30分として数える
function teamToday(){const m={},now=Date.now();allRecs().forEach(h=>{if(!isToday(h.t))return;const x=m[h.w]||(m[h.w]={w:h.w,n:0,t:0,ok:0,a:h.t,z:h.t});x.n++;if(TALK.includes(h.s))x.t++;if(h.s==="ok")x.ok++;x.a=Math.min(x.a,h.t);x.z=Math.max(x.z,h.t)});
 const a=Object.values(m).map(x=>{const end=Math.min(now,x.z+120*6e4),hr=Math.max(.5,(end-x.a)/36e5);return Object.assign(x,{hr,rate:x.n/hr,idle:(now-x.z)/6e4})}).sort((p,q)=>q.n-p.n);
 const act=a.filter(x=>x.hr>=1),avg=act.length?act.reduce((s,x)=>s+x.rate,0)/act.length:0;return {a,avg}}
// 自分への声かけ（自分の画面だけに出す。ほかの人には見えない）
function paceNote(){if(!ME)return "";const {a,avg}=teamToday(),me=a.find(x=>x.w===ME),h=new Date().getHours();if(!me||h<9||h>=21)return "";
 if(me.idle>=60)return `<div class="pace warn">⏱ 前の記録から${Math.floor(me.idle)}分たっています。次の部屋へ行きましょう！</div>`;
 if(me.hr>=1&&avg&&me.rate<avg*.7){const need=Math.ceil(avg*me.hr-me.n);return `<div class="pace">💪 今日のペースは1時間あたり${me.rate.toFixed(1)}件。みんなの平均は${avg.toFixed(1)}件です。${need>0?"あと"+need+"件で平均に届きます！":""}</div>`}
 if(a.length>1&&a[0].w===ME&&me.n>=10)return `<div class="pace good">👑 今日の訪問数は今あなたが一番です（${me.n}件）！</div>`;return ""}
function news(){if(ROLE==="agency")return `<p class="lead">公開された物件は「物件」タブに出ます（いま ${VIS().length}件）。</p>`;
 const R=allRecs(),now=Date.now(),D=864e5;const ok=R.filter(h=>h.s==="ok");const ok30=ok.filter(h=>h.t&&now-h.t<30*D);
 const byB={};ok30.forEach(h=>{(byB[h.b.id]=byB[h.b.id]||{b:h.b,n:0,who:new Set()}).n++;byB[h.b.id].who.add(h.w)});const hotB=Object.values(byB).sort((a,b)=>b.n-a.n).slice(0,10);
 const byW={};ok30.forEach(h=>byW[h.w]=(byW[h.w]||0)+1);const rank=Object.entries(byW).sort((a,b)=>b[1]-a[1]);
 const p=B.filter(b=>b.kind==="p").length,c=B.filter(b=>b.kind==="c").length;
 const TT=teamToday();return `<h3 style="font-size:15px">🚶 今日の訪問 上位3人</h3>${TT.a.length?`<div class="small" style="margin:-4px 0 6px">みんなの平均：1時間あたり ${TT.avg?TT.avg.toFixed(1):"-"}件</div><div class="list">${TT.a.slice(0,3).map((x,i)=>`<div class="tdrow ${x.w===ME?"me":""}"><span class="tdn">${["🥇","🥈","🥉"][i]}</span><b>${esc(x.w)}</b><span class="tdv"><b>${x.n}</b>訪問・話せた${x.t}${x.ok?"・獲得"+x.ok:""}<small>1時間あたり${x.rate.toFixed(1)}件（${Math.floor(x.hr)}時間${Math.round((x.hr%1)*60)}分）</small></span></div>`).join("")}</div>${(()=>{const i=TT.a.findIndex(x=>x.w===ME);return i>=3?`<div class="small" style="margin-top:6px">あなたは今日 ${i+1}位（${TT.a[i].n}訪問）です。</div>`:""})()}`:'<p class="small">今日の訪問はまだありません。</p>'}
 <h3 style="font-size:15px">🎉 最近の成約</h3>${ok.length?`<div class="list">${ok.slice(0,15).map(h=>`<button class="ntc" data-b="${h.b.id}"><div class="when">${h.d}　${esc(h.w)}さんが獲得</div><b>${esc(h.b.name)}</b> ${h.tou?esc(h.tou)+" ":""}${h.room}号室<div class="addr">${esc(h.b.city)}${h.m?"・「"+esc(h.m)+"」":""}</div></button>`).join("")}</div>`:'<p class="small">まだ成約の記録はありません。記録で「契約」を選ぶとここに出ます。</p>'}
 <h3 style="font-size:15px">🔥 成約が上がっている物件（30日）</h3>${hotB.length?`<div class="list">${hotB.map(x=>`<button class="ntc" data-b="${x.b.id}"><b>${esc(x.b.name)}</b>　獲得 ${x.n}件<div class="addr">${esc(x.b.city)}・獲得：${[...x.who].map(esc).join("・")}</div></button>`).join("")}</div>`:'<p class="small">30日以内の成約はまだありません。</p>'}
 <h3 style="font-size:15px">データのお知らせ</h3><p class="small">11/15 取り込み：Dropboxに無い物件 ${B.filter(b=>b.kind==="n").length.toLocaleString()}件。一部の棟だけDropboxにある物件 ${p}件、Dropboxと同じか要確認の物件 ${c}件（カードに印が出ます）。</p>`}
// 部屋の形を保存し、全部の棟の部屋ができていれば自社メモの戸数・階建を合わせる（手で入れた値は上書きしない）
function saveLay(){save("au_layout",LAY);const b=BY[st.b];if(!b||!b.tou.every((_,t)=>LAY[tk(b,t)]))return;const m=Object.assign({},MM[b.id]||{}),kosu=String(allRooms(b).length),kai=String(Math.max(...b.tou.map((_,t)=>LAY[tk(b,t)].f)));let ch=false;if(!m.kosu||m.kosuAuto){if(m.kosu!==kosu){m.kosu=kosu;ch=true}m.kosuAuto=1}if(!m.kai||m.kaiAuto){if(m.kai!==kai){m.kai=kai;ch=true}m.kaiAuto=1}if(!ch)return;const d=new Date();m.at=(d.getMonth()+1)+"/"+d.getDate();m.by=ME;MM[b.id]=m;save("au_memo",MM)}
function roomRecs(){const out=[];Object.keys(H).forEach(k=>{const b=BY[k.split("#")[0]];if(!b||!H[k].length)return;const ti=+k.split("#")[1].split("-")[0],no=k.split("-").pop();if(gone(LAY[tk(b,ti)],no))return;out.push({k,b,no,tou:b.tou.length>1?b.tou[ti]:"",h:H[k],l:H[k][H[k].length-1]})});return out}
function band(t){if(!(t>1e12))return "";const d=new Date(t),h=d.getHours();return "日月火水木金土"[d.getDay()]+(h<12?"朝":h<16?"昼":h<19?"夕":"夜")}
function admin(){const all=[];Object.keys(H).forEach(k=>H[k].forEach(h=>all.push({k,...h})));
 const by={};all.forEach(h=>{const x=by[h.w]||(by[h.w]={n:0,ok:0,kn:0,dg:0});x.n++;if(h.s==="ok")x.ok++;if(h.s==="kn")x.kn++;});Object.values(DGR).forEach(g=>{const x=by[g.w]||(by[g.w]={n:0,ok:0,kn:0,dg:0});x.dg++});
 const cityN={};VIS().forEach(b=>{const x=cityN[b.city]||(cityN[b.city]={n:0,t:0,go:0});x.n++;x.t+=b.nt;if(touched(b))x.go++});
 const bn=k=>{const b=BY[k.split("#")[0]];return b?b.name:k};
 const TT=teamToday();return `<div class="adm"><p class="lead">PCで開く管理者画面のイメージです（スマホでも見られます）。</p>
 <h3>今日の動き</h3>${TT.a.length?`<table><tr><th>名前</th><th>訪問</th><th>話せた</th><th>獲得</th><th>1時間あたり</th><th>最初</th><th>最後の記録</th></tr>${TT.a.map(x=>`<tr class="${x.idle>=60&&x.idle<600?"idle":""}"><td>${esc(x.w)}</td><td>${x.n}</td><td>${x.t}</td><td>${x.ok}</td><td>${x.rate.toFixed(1)}${TT.avg&&x.hr>=1&&x.rate<TT.avg*.7?" ↓":""}</td><td>${hm(x.a)}</td><td>${hm(x.z)}（${Math.floor(x.idle)}分前）</td></tr>`).join("")}</table><div class="small">平均 1時間あたり ${TT.avg?TT.avg.toFixed(1):"-"}件。↓＝平均の7割より下。赤＝最後の記録から60分以上。</div>`:'<p class="small">今日の記録はまだありません。</p>'}
 <div class="kpis"><div class="kpi"><div class="v">${VIS().length.toLocaleString()}</div><div class="l">対象物件</div></div><div class="kpi"><div class="v">${VIS().reduce((s,b)=>s+b.nt,0).toLocaleString()}</div><div class="l">対象棟数</div></div><div class="kpi"><div class="v">${B.filter(touched).length}</div><div class="l">訪問を始めた物件</div></div><div class="kpi"><div class="v">${all.filter(h=>h.s==="ok").length}</div><div class="l">契約</div></div></div>
 <h3>物件一覧（PC向け）</h3>${(()=>{const A=st.adm||{},a=admRows(),pg=A.n||100;const cols=["市区町村","物件名","棟数","Dropbox","間取り","家賃万円","築年数","オートロック","訪問済み部屋","契約","最終訪問"];
 return `<div class="tbar"><select id="a_city"><option value="">市区町村：すべて</option>${CITIES.map(c=>`<option ${c===A.city?"selected":""}>${c}</option>`).join("")}</select>
 <select id="a_k">${[["","すべての物件"],["memo","メモあり"],["go","訪問中"],["p","一部だけDropbox"]].map(([k,l])=>`<option value="${k}" ${k===(A.k||"")?"selected":""}>${l}</option>`).join("")}</select>
 <input id="a_q" type="search" placeholder="名前・住所・メモで検索" value="${esc(A.q||"")}">
 <button class="dl" id="csvB">スプレッドシート用に書き出す（${a.length.toLocaleString()}件）</button><button class="dl" id="csvH" style="background:var(--accent)">訪問記録を書き出す</button></div>
 <div class="tw big"><table><thead><tr>${cols.map(c=>`<th>${c}</th>`).join("")}</tr></thead><tbody>${a.slice(0,pg).map(b=>{const r=rowsFor(b);return `<tr>${cols.map(c=>`<td>${c==="物件名"?`<a href="#" data-ob="${b.id}">${esc(r[c])}</a>`:esc(r[c])}</td>`).join("")}</tr>`}).join("")}</tbody></table></div>
 ${a.length>pg?`<button class="more" id="a_more">さらに表示（残り ${(a.length-pg).toLocaleString()}件）</button>`:""}
 <p class="small">書き出したファイル（CSV）は、Googleスプレッドシートの「ファイル→インポート」やExcelでそのまま開けます。</p>`})()}
 <h3>データ更新とDropbox連携</h3>${(()=>{const S=load("au_set",{iv:"month",app:true});const dd=new Date(META.updated),nx=new Date(dd);if(S.iv==="week")nx.setDate(nx.getDate()+7);else if(S.iv==="2week")nx.setDate(nx.getDate()+14);else nx.setMonth(nx.getMonth()+1);
 const q=pendingApp();const fmt=d=>d.getFullYear()+"/"+(d.getMonth()+1)+"/"+d.getDate();
 return `<div class="setup"><div class="tbar"><label class="small">更新の間隔 <select id="iv">${[["month","毎月"],["2week","隔週"],["week","毎週"]].map(([k,l])=>`<option value="${k}" ${S.iv===k?"selected":""}>${l}</option>`).join("")}</select></label><span class="small">前回の更新：${fmt(dd)}　次回の予定：<b>${fmt(nx)}</b>（ジャービスでお知らせ）</span></div>
 <div class="small">更新する内容：KDDIの対応物件CSV（ダウンロードし直し）と、Dropboxの物件ファイルの読み直し。</div>
 <label class="auto"><input type="checkbox" id="app" ${S.app?"checked":""}>Dropboxにある物件の訪問記録を、毎晩まとめてDropboxに追記する</label>
 <div class="tbar"><span class="small">今夜の追記待ち：<b>${q.length}物件</b></span>${q.length?'<button class="dl" id="showapp" style="background:var(--accent)">追記する内容を見る</button>':""}</div></div>`})()}
 <h3>区域別の成果</h3>${(()=>{const per=st.per||"all",mo=String(new Date().getMonth()+1).padStart(2,"0");const C={};
 VIS().forEach(b=>{const x=C[b.city]||(C[b.city]={n:0,t:0,go:0,v:0,kn:0,ok:0,ka:0});x.n++;x.t+=b.nt;if(touched(b))x.go++;
  allRooms(b).forEach(k=>{const h=hist(k).filter(e=>per==="all"||e.d.startsWith(mo+"/"));if(!h.length)return;x.v++;const s=h[h.length-1].s;if(s==="kn")x.kn++;if(s==="ok")x.ok++;if(s==="ka")x.ka++})});
 const L2=Object.entries(C).sort((a,b)=>b[1].ok-a[1].ok||b[1].v-a[1].v||b[1].t-a[1].t),mx=Math.max(1,...L2.map(([,x])=>x.ok));
 const tot=L2.reduce((s,[,x])=>({v:s.v+x.v,ok:s.ok+x.ok}),{v:0,ok:0});
 return `<div class="tbar"><select id="per"><option value="all" ${per==="all"?"selected":""}>全期間</option><option value="mo" ${per==="mo"?"selected":""}>今月</option></select><span class="small">訪問 ${tot.v}部屋・契約 ${tot.ok}件${tot.v?"・契約率 "+(tot.ok/tot.v*100).toFixed(1)+"%":""}</span></div>
 <div class="tw big"><table><thead><tr><th>市区町村</th><th>契約</th><th></th><th>契約率</th><th>検討</th><th>訪問部屋</th><th>訪問中の物件</th><th>対象物件</th><th>対象棟数</th></tr></thead><tbody>${L2.map(([c,x])=>`<tr><td><a href="#" data-gocity="${c}">${c}</a></td><td><b>${x.ok}</b></td><td style="min-width:90px"><div style="height:8px;border-radius:4px;background:var(--r-ok);width:${x.ok/mx*100}%"></div></td><td>${x.v?(x.ok/x.v*100).toFixed(1)+"%":"—"}</td><td>${x.kn}</td><td>${x.v}</td><td>${x.go}</td><td>${x.n}</td><td>${x.t}</td></tr>`).join("")}</tbody></table></div>
 <p class="small">契約は各部屋の最新の結果で数えています。市区町村名を押すと、その区域の物件一覧に移ります。</p>`})()}
 <h3>再訪リスト（検討のままの部屋）</h3>${(()=>{const a=roomRecs().filter(x=>x.l.s==="kn").sort((p,q)=>(p.l.t||0)-(q.l.t||0));return a.length?`<p class="small">古い順です。追いかけ漏れがないか確認できます。</p><div class="tw big"><table><thead><tr><th>最後の訪問</th><th>経過</th><th>物件・部屋</th><th>担当</th><th>備考</th></tr></thead><tbody>${a.slice(0,100).map(x=>`<tr><td>${when(x.l)}</td><td>${x.l.t>1e12?Math.floor((Date.now()-x.l.t)/864e5)+"日":""}</td><td><a href="#" data-ob="${x.b.id}">${esc(x.b.name)}</a> ${x.tou?esc(x.tou)+" ":""}${x.no}</td><td>${esc(x.l.w)}</td><td>${esc(x.l.m||"")}</td></tr>`).join("")}</tbody></table></div>`:'<p class="small">検討のままの部屋はありません。</p>'})()}
 <h3>不在が続く部屋（3回以上つづけて不在）</h3>${(()=>{const a=roomRecs().map(x=>{let n=0;for(let i=x.h.length-1;i>=0&&x.h[i].s==="fu";i--)n++;return Object.assign(x,{n,fu:x.h.slice(-n)})}).filter(x=>x.n>=3).sort((p,q)=>q.n-p.n);
 return a.length?`<p class="small">居留守の場合もあります。行った曜日・時間帯がかたよっていないか見て、次は変えて訪問してください。</p><div class="tw big"><table><thead><tr><th>物件・部屋</th><th>不在</th><th>行った曜日・時間帯</th><th></th></tr></thead><tbody>${a.slice(0,100).map(x=>{const bs=x.fu.map(h=>band(h.t));const same=bs.length&&bs.every(v=>v&&v.slice(-1)===bs[0].slice(-1));return `<tr><td><a href="#" data-ob="${x.b.id}">${esc(x.b.name)}</a> ${x.tou?esc(x.tou)+" ":""}${x.no}</td><td>${x.n}回</td><td>${bs.map(v=>v||"時刻なし").join("・")}</td><td>${same?'<span class="tag part">時間帯が同じ</span>':""}</td></tr>`}).join("")}</tbody></table></div>`:'<p class="small">3回以上つづけて不在の部屋はありません。</p>'})()}
 <h3>物件ごとの担当状況（直近7日）</h3>${(()=>{const now=Date.now(),by={};roomRecs().forEach(x=>x.h.forEach(h=>{if(!(h.t>1e12&&now-h.t<7*864e5))return;const y=by[x.b.id]||(by[x.b.id]={b:x.b,w:{},n:0,t:0,l:null});y.n++;y.w[h.w]=(y.w[h.w]||0)+1;if(h.t>y.t){y.t=h.t;y.l=h}}));const a=Object.values(by).sort((p,q)=>q.t-p.t);
 return a.length?`<p class="small">同じ物件に何人も入っていないか確認できます。2人以上は「重なり」と出ます。</p><div class="tw big"><table><thead><tr><th>物件</th><th>市区町村</th><th>入った人（記録数）</th><th>最後</th><th></th></tr></thead><tbody>${a.map(y=>{const ws=Object.entries(y.w);return `<tr><td><a href="#" data-ob="${y.b.id}">${esc(y.b.name)}</a></td><td>${esc(y.b.city)}</td><td>${ws.map(([w,n])=>esc(w)+"（"+n+"）").join("・")}</td><td>${when(y.l)}</td><td>${ws.length>1?'<span class="tag chk">重なり</span>':""}</td></tr>`}).join("")}</tbody></table></div>`:'<p class="small">直近7日の記録はありません。</p>'})()}</div>`}
const WD="日月火水木金土";
function dbxText(b){const ks=allRooms(b),c=stats(ks),today=new Date(),ymd=today.getFullYear()+"/"+String(today.getMonth()+1).padStart(2,"0")+"/"+String(today.getDate()).padStart(2,"0");
 const ka=ks.filter(k=>{const l=last(k);return l&&l.s==="ka"}).map(k=>k.split("-").pop());
 const m=memOf(b);const lines=[b.name,"大阪府"+b.addr,"【戸数】"+(m.kosu||ks.length||""),"【種別】"+(m.shubetsu||"ａｕひかり"),"【JP】"+(m.jp||"")," 【空ポ/全ポ】"+(m.port||""),"【竣工】"+(m.shunko||""),"【オートロック】"+(m.lock||""),"【備考】"+[m.madori,m.menseki?m.menseki+"㎡":"",m.yachin?m.yachin+"万":"",m.biko].filter(x=>x).join(" "),"【管理会社】"+(m.kanri||"/"),"【住居タイプ分賃】"+(m.type||""),"",b.no,...(m.free?["",m.free]:[]),"","🔸加入　"+(ka.length?ka.join("・")+"・":""),"",ymd+" "+WD[today.getDay()]+"曜日 アプリから記載",""];
 const M={fu:"留守",ih:"❌インターホンNG",fr:"❌フロントNG",ke:"❌即ケコ",so:"❌トーク後NG",kn:"△検討",ok:"⭕契約",dg:"⚠注意",ka:"🔸加入",ak:"■空室"},N="❶❷❸❹❺❻❼❽❾";
 b.tou.forEach((t,ti)=>{const rs=rooms(b,ti);if(!rs.length)return;if(b.tou.length>1)lines.push("【"+t+"】");
  rs.forEach(k=>{const h=hist(k);if(!h.length)return;let n=0;lines.push(k.split("-").pop()+" "+h.filter(x=>x.s!=="dg").map(x=>(x.s==="fu"?M.fu+N[Math.min(8,n++)]:x.s==="ak"?"→"+M.ak:M[x.s])+(x.m?" "+x.m:"")).join(" ")+(DGR[k]?" ⚠注意"+(DGR[k].m?" "+DGR[k].m:""):""))});lines.push("")});
 return lines.join("\n")}
function pendingApp(){const out=[];B.forEach(b=>{if(b.kind!=="d")return;const ks=allRooms(b).filter(k=>hist(k).length);if(ks.length)out.push([b,ks])});return out}
function appText(b,ks){const d=new Date(),M={fu:"留守",ih:"❌インターホンNG",fr:"❌フロントNG",ke:"❌即ケコ",so:"❌トーク後NG",kn:"△検討",ok:"⭕契約",dg:"⚠注意",ka:"🔸加入",ak:"■空室"},N="❶❷❸❹❺❻❼❽❾";
 const ws=[...new Set(ks.flatMap(k=>hist(k).map(h=>h.w)))].join("・");
 return [d.getFullYear()+"/"+String(d.getMonth()+1).padStart(2,"0")+"/"+String(d.getDate()).padStart(2,"0")+" "+"日月火水木金土"[d.getDay()]+"曜日 "+ws+"（アプリから）",...ks.map(k=>{let n=0;return k.split("-").pop()+" "+hist(k).filter(x=>x.s!=="dg").map(x=>(x.s==="fu"?M.fu+N[Math.min(8,n++)]:x.s==="ak"?"→"+M.ak:M[x.s])+(x.m?" "+x.m:"")).join(" ")+(DGR[k]?" ⚠注意"+(DGR[k].m?" "+DGR[k].m:""):"")})].join("\n")}
function openApp(){const q=pendingApp();
 $("#layer").innerHTML=`<div class="shade" id="shade"></div><div class="sheet" role="dialog" aria-label="Dropboxへの追記"><div class="in"><div class="grab"></div><b style="font-size:17px">今夜Dropboxに追記する内容（${q.length}物件）</b>
 <p class="small">各物件のファイルの末尾に、下の内容を追記します（モックでは実際には書き込みません）。</p>${q.map(([b,ks])=>`<div class="small" style="margin-top:8px">大阪/${esc(b.dir)}/${esc(b.name)}.txt</div><pre class="txt">${esc(appText(b,ks))}</pre>`).join("")}</div></div>`}
function openPub(id){const b=BY[id];
 $("#layer").innerHTML=`<div class="shade" id="shade"></div><div class="sheet" role="dialog" aria-label="Dropboxに記載"><div class="in"><div class="grab"></div>
 <b style="font-size:17px">${esc(b.name)} を代理店にも公開</b>
 <p class="small">公開すると、系列の代理店にもこの物件が見えるようになります。あわせて、Dropboxの「大阪/${esc(b.city)}」に下の内容で「${esc(b.name)}.txt」を記載します（モックでは実際には記載しません）。</p>
 <pre class="txt">${esc(dbxText(b))}</pre>
 <button class="save" id="dopub" data-id="${b.id}">公開してDropboxに記載する</button></div></div>`}
function openRoom(k){if(!ME)return askName(()=>openRoom(k));st.room=k;st.pick=null;st.dgAsk=null;st.delAsk=null;st.goneAsk=null;const b=BY[k.split("#")[0]],no=k.split("-").pop(),h=hist(k);
 $("#layer").innerHTML=`<div class="shade" id="shade"></div><div class="sheet" role="dialog" aria-label="${no}号室"><div class="in"><div class="grab"></div>
 <b style="font-size:18px">${no}号室</b> <span class="addr">${esc(b.name)}${b.tou.length>1?" "+esc(b.tou[st.t]):""}</span>
 <div class="btns">${PICK.map(s=>`<button class="${RES[s].c}" data-s="${s}" aria-pressed="false">${RES[s].l}</button>`).join("")}</div>
 <div id="custBox" class="cust" hidden><b>契約（カウンターの「獲得」と同じ）</b><label>申込日<input type="date" id="vdate" value="${new Date().toLocaleDateString("sv-SE")}"></label><label>商材<select id="vprod"><option value="">選んでください</option>${VS.products().map(p=>`<option ${p==="au光"?"selected":""}>${esc(p)}</option>`).join("")}</select></label><label>お客様名<input id="vcust" autocomplete="off"></label><div class="two"><label>セイ（カナ）<input id="vsei" autocomplete="off"></label><label>メイ（カナ）<input id="vmei" autocomplete="off"></label></div><div class="err" id="custErr"></div></div>
 <button class="save" id="save" disabled>結果を選んでください</button>
 <button class="dgbtn" id="dgflag" aria-pressed="${!!DGR[k]}">${DGR[k]?`⚠危険 ${esc(DGR[k].d)} ${esc(DGR[k].w)}（タップで外す）`:"⚠危険の印を付ける（次の人への注意）"}</button>
 <details class="rmore"><summary>その他（備考・次の部屋）</summary>
 <label for="memo" class="addr">備考（任意）</label><textarea id="memo" placeholder="例：夜なら在宅、妻と相談"></textarea>
 <label class="auto"><input type="checkbox" id="auto" ${st.auto?"checked":""}>記録したら次の部屋をすぐ開く</label></details>
 ${(()=>{const li=([x,i])=>`<li>${chip(x.s)}<span class="who">${when(x)} ${esc(x.w)}</span><span>${esc(x.m||"")}${x.w===ME?` <button class="undo" data-del="${i}">取り消す</button>`:""}</span></li>`;const r=h.map((x,i)=>[x,i]).reverse();if(!r.length)return `<div class="addr" style="margin-top:14px">これまでの記録</div><ul class="hist"><li style="display:block;color:var(--sub)">まだ記録がありません</li></ul>`;return `<div class="addr" style="margin-top:14px">前回の記録</div><ul class="hist">${li(r[0])}</ul>${r.length>1?`<details class="rmore"><summary>これまでの記録（全${r.length}件）</summary><ul class="hist">${r.slice(1).map(li).join("")}</ul></details>`:""}`})()}${h.length?"":`<button class="gonebtn" id="gonek">この部屋は存在しない（一覧から消す）</button>`}</div></div>`}
// ===== マス目・リストの部屋を長押し → 結果を1タップで記録（契約は入力が要るので通常の画面で）=====
const LP={tm:0,done:false};
function quickMenu(k){if(!ME)return askName(()=>quickMenu(k));st.qk=k;const no=k.split("-").pop(),b=BY[k.split("#")[0]];
 $("#layer").innerHTML=`<div class="shade" id="shade"></div><div class="sheet" role="dialog" aria-label="${no}号室をすぐ記録"><div class="in"><div class="grab"></div><b style="font-size:17px">${no}号室をすぐ記録</b> <span class="addr">${esc(b.name)}</span>
 <div class="btns">${PICK.filter(s=>s!=="ok").map(s=>`<button class="${RES[s].c}" data-qs="${s}">${RES[s].l}</button>`).join("")}</div><div class="small" style="margin-top:8px">契約・備考・⚠危険は、部屋を普通にタップして記録してください。</div></div></div>`}
function quickRec(k,s){const d=new Date();(H[k]=H[k]||[]).push({id:VS.id(),s:s,d:String(d.getMonth()+1).padStart(2,"0")+"/"+String(d.getDate()).padStart(2,"0"),w:ME,t:Date.now(),m:""});save("au_hist",H);st.qk=null;$("#layer").innerHTML="";const y=scrollY;render();scrollTo(0,y);undoToast(k.split("-").pop()+"号室を「"+RES[s].l+"」で記録しました"+(VS.counted(s)?"（カウンターにも）":""),k,H[k].length-1)}
document.addEventListener("pointerdown",e=>{const c=e.target.closest(".cell[data-k],.room[data-k]");if(!c)return;LP.done=false;clearTimeout(LP.tm);LP.tm=setTimeout(()=>{LP.done=true;if(navigator.vibrate)navigator.vibrate(15);quickMenu(c.dataset.k)},550)});
["pointerup","pointercancel","pointerleave"].forEach(ev=>document.addEventListener(ev,()=>clearTimeout(LP.tm)));
document.addEventListener("scroll",()=>clearTimeout(LP.tm),{passive:true});
document.addEventListener("contextmenu",e=>{if(e.target.closest(".cell[data-k],.room[data-k]"))e.preventDefault()});
function closeRoom(){$("#layer").innerHTML="";st.room=null}
function undoToast(msg,k,i){document.querySelectorAll(".toast.u").forEach(e=>e.remove());const e=document.createElement("div");e.className="toast u";e.innerHTML=esc(msg)+` <button class="undo" data-undo="${esc(k)}" data-i="${i}">取り消す</button>`;document.body.appendChild(e);setTimeout(()=>e.remove(),6000)}
function delRec(k,i){document.querySelectorAll(".toast.u").forEach(e=>e.remove());const h=H[k];if(!h||!h[i]||h[i].w!==ME)return toast("自分の記録だけ取り消せます");h.splice(i,1);if(!h.length)delete H[k];save("au_hist",H);const y=scrollY;render();scrollTo(0,y);toast("記録を取り消しました")}
function toast(t){const e=document.createElement("div");e.className="toast";e.textContent=t;document.body.appendChild(e);setTimeout(()=>e.remove(),1600)}
// ルートをGoogleマップのアプリで開く。iPhoneはアプリ用のリンク（「開きますか？」が出る）、アプリが無ければ数秒後にWeb版へ。Androidは普通のリンクでアプリが開く
document.addEventListener("click",e=>{const g=e.target.closest("a.rgo[data-gm]");if(!g||!/iPhone|iPad|iPod/.test(navigator.userAgent))return;e.preventDefault();e.stopPropagation();
 const p=g.dataset.gm.split("|"),f=ROUTE&&ROUTE.from?ROUTE.from.join(","):"";const app="comgooglemaps://?"+(f?"saddr="+f+"&":"")+"daddr="+p.join("+to:")+"&directionsmode=walking";
 let gone=false;const vis=()=>{if(document.hidden)gone=true};document.addEventListener("visibilitychange",vis);location.href=app;
 setTimeout(()=>{document.removeEventListener("visibilitychange",vis);if(!gone&&!document.hidden)location.href=g.href},2500)},true);
// 左上のロゴ（訪問 au光）を押すと、一覧のいちばん上へ（条件・ルートはそのまま）
document.addEventListener("click",e=>{if(!e.target.closest(".hd .mk,.hd .vt"))return;if(SEL){SEL=null;selBar()}STK.length=0;st.v="list";st.b=null;closeRoom();render();scrollTo(0,0)});
document.addEventListener("click",e=>{const gc=e.target.closest("[data-gocity]");if(gc){e.preventDefault();st.v="list";st.b=null;st.city=gc.dataset.gocity;st.lim=50;keep();return render()}
 const ob=e.target.closest("[data-ob]");if(ob){e.preventDefault();st.v="list";st.b=+ob.dataset.ob;st.t=0;return render()}
 const t=e.target.closest("button,#shade");if(!t)return;
 if(t.id==="shade")return closeRoom();
 if(t.dataset.undo){t.closest(".toast").remove();const k=t.dataset.undo;if(st.room&&st.room!==k)closeRoom();delRec(k,+t.dataset.i);if(st.room===k)openRoom(k);return}
 if(t.dataset.del!=null&&st.room){const k=st.room,i=+t.dataset.del;if(st.delAsk!==k+"/"+i){st.delAsk=k+"/"+i;t.textContent="もう一度で取り消し";return}st.delAsk=null;delRec(k,i);return openRoom(k)}
 if(t.classList.contains("tab")&&t.dataset.v){if(SEL){SEL=null;selBar()}STK.length=0;const fromB=st.b&&t.dataset.v==="list";st.editMemo=false;st.ed=false;st.v=t.dataset.v;st.b=null;render();pushH();if(fromB&&listY.y)setTimeout(()=>scrollTo(0,listY.y),0);return}
 if(t.dataset.src){st.src=t.dataset.src;st.lim=50;keep();const y=scrollY;render();scrollTo(0,y);return}
 if(t.dataset.mg!==undefined){const k=t.dataset.mg;st.mg="";st.adv=Object.assign(ADV(),{mgs:k==="fam"?["f2","f3"]:k?[k]:[]});st.lim=50;keep();return render()}
 if(t.dataset.lk!==undefined){st.lk=t.dataset.lk;st.lim=50;keep();const y=scrollY;render();scrollTo(0,y);return}
 if(t.dataset.f){st.f=t.dataset.f;st.lim=50;keep();const y=scrollY;render();scrollTo(0,y);return}
 if(t.id==="editmemo"){st.editMemo=true;render();const f=document.querySelector("#bdet .setup");if(f)f.scrollIntoView({block:"start",behavior:"smooth"});return}
 if(t.id==="cancelmemo"){st.editMemo=false;const y=scrollY;render();scrollTo(0,y);return}
 if(t.dataset.webmemo){const b=BY[+t.dataset.webmemo],w=b.web||{},m=Object.assign({},MM[b.id]||{});let n=0;const put=(k,v)=>{if(v&&!m[k]){m[k]=String(v);n++}};["madori","menseki","yachin","kosu","kai","shunko"].forEach(k=>put(k,w[k]));const l=String(w.lock||"");put("lock",/^あり/.test(l)?"オートロックあり":/^なし/.test(l)?"オートロックなし":"");if(!n)return toast("入れる項目がありません（すでに自社メモにあります）");const d=new Date();m.at=(d.getMonth()+1)+"/"+d.getDate();m.by=ME;MM[b.id]=m;save("au_memo",MM);const y=scrollY;render();scrollTo(0,y);return toast(n+"項目を自社メモに入れました"+(/^あり|^なし/.test(l)?"":"（オートロックは現地で確認してください）"))}
 if(t.id==="savememo"){const m={},b0=BY[st.b],wv=webVals(b0),old0=MM[st.b]||{};MEMOF.forEach(([k])=>{const v=$("#m_"+k).value.trim();if(v&&(v!==wv[k]||old0[k]))m[k]=v});const f=$("#m_free").value.trim();if(f)m.free=f;const d=new Date();m.at=(d.getMonth()+1)+"/"+d.getDate();m.by=ME;const old=MM[st.b]||{};["tr","kosuAuto","kaiAuto"].forEach(k=>{if(old[k]!=null)m[k]=old[k]});MM[st.b]=m;save("au_memo",MM);st.editMemo=false;const y=scrollY;render();scrollTo(0,y);return toast("メモを保存しました")}
 if(t.id==="csvB"){const d=new Date();return csvDown("訪問物件_"+(d.getMonth()+1)+(""+d.getDate()).padStart(2,"0")+".csv",admRows().map(rowsFor))}
 if(t.id==="csvH"){const out=[];Object.keys(H).forEach(k=>{const b=BY[k.split("#")[0]];if(!b)return;const ti=+k.split("#")[1].split("-")[0];H[k].forEach(h=>out.push({"日付":h.d,"時刻":hm(h.t),"メンバー":h.w,"市区町村":b.city,"物件名":b.name,"棟":b.tou[ti]||"","部屋":k.split("-").pop(),"結果":RES[h.s].l,"備考":h.m||""}))});return csvDown("訪問記録.csv",out)}
 if(t.id==="a_more"){st.adm=Object.assign(st.adm||{},{n:((st.adm||{}).n||100)+200});const y=scrollY;render();scrollTo(0,y);return}
 if(t.id==="showapp")return openApp();
 if(t.id==="chgname")return askName(null);
 if(t.id==="savename"){const v=$("#mename").value.trim();if(!v)return toast("名前を入れてください");ME=v;try{localStorage.setItem("au_me",v)}catch(e){}closeRoom();render();const f=window.__afterName;window.__afterName=null;if(f)f();return}
 if(t.dataset.role){ROLE=t.dataset.role;save("au_role",ROLE);st.b=null;return render()}
 if(t.dataset.pub)return openPub(+t.dataset.pub);
 if(t.id==="dopub"){const d=new Date();PUB[t.dataset.id]=(d.getMonth()+1)+"/"+d.getDate();save("au_pub",PUB);closeRoom();render();return toast("公開しました（Dropboxに記載）")}
 if(t.dataset.unpub){delete PUB[t.dataset.unpub];save("au_pub",PUB);render();return toast("自社のみに戻しました")}
 if(t.dataset.view){st.view=t.dataset.view;keep();return render()}
 if(t.dataset.gomy){if(SEL){SEL=null;selBar()}st.v="my";st.b=null;render();pushH&&pushH();return}
 if(t.dataset.copy){const v=t.dataset.copy;const ok=()=>toast("コピーしました："+v);try{navigator.clipboard.writeText(v).then(ok,()=>toast(v))}catch(x){toast(v)}return}
 if(t.dataset.trnow!==undefined){const k=t.dataset.trnow;st.adv=Object.assign(ADV(),{trs:k?k.split(","):[]});st.lim=50;keep();render();return toast(k?trNow()[1]:"🕒の条件を外しました")}
 if(t.dataset.tr&&st.b){st.trOpen=true;setTr(st.b,t.dataset.tr);const y=scrollY;render();scrollTo(0,y);return}
 if(t.dataset.fav){toggleFav(t.dataset.fav);const y=scrollY;render();scrollTo(0,y);return toast(isFav(t.dataset.fav)?"★ 気になるに入れました":"気になるから外しました")}
 if(t.id==="selMode"||t.id==="selMap"){$("#layer").innerHTML="";SEL=new Set();st.v="list";st.b=null;if(t.id==="selMap")st.view="map";render();selBar();return toast(st.view==="map"?"地図の点を押して選んでください":"物件を押して選んでください")}
 if(t.id==="selCancel"){SEL=null;selBar();if(MAP)st.mapView={c:MAP.getCenter(),z:MAP.getZoom()};const y=scrollY;render();scrollTo(0,y);return}
 if(t.id==="selGo"&&SEL){let ids=ROUTE?ROUTE.ids.slice():[];const add=[...SEL].filter(id=>!ids.includes(id)&&BY[id]&&BY[id].lat!=null);ids=ids.concat(add);let cut=0;if(ids.length>10){cut=ids.length-10;ids=ids.slice(0,10)}
  const from=ROUTE&&ROUTE.from||st.pos||[BY[ids[0]].lat,BY[ids[0]].lng];ROUTE={d:new Date().toDateString(),ids:orderByTime(ids.map(x=>BY[x]),from),from,pick:true};save("au_route",ROUTE);SEL=null;selBar();st.rOpen=true;render();scrollTo(0,0);
  const cl=ROUTE.ids.map(x=>BY[x]).filter(b=>routeWho(b.id).length).map(b=>b.name);return toast(add.length+"件入れて順番を組み直しました"+(cut?"（10件までなので"+cut+"件は入りませんでした）":"")+(cl.length?"。⚠ 被り："+cl.join("・"):""))}
 if(SEL&&(t.dataset.sel||(t.dataset.b&&t.closest(".bwrap")))){const id=+(t.dataset.sel||t.dataset.b);if(SEL.has(id))SEL.delete(id);else SEL.add(id);const y=scrollY;render();scrollTo(0,y);selBar();return}
 if(t.dataset.rt){routeToggle(t.dataset.rt);if(MAP)st.mapView={c:MAP.getCenter(),z:MAP.getZoom()};const y=scrollY;render();scrollTo(0,y);return}
 if(t.id==="routeMk"){return routeAsk()}
 if(t.id==="rtFav"){return startRoute(true)}
 if(t.id==="rtCond"){return startRoute(false)}
 if(t.id==="routeClr"){ROUTE=null;save("au_route",null);return render()}
 if(t.dataset.qs&&st.qk){return quickRec(st.qk,t.dataset.qs)}
 if(t.id==="advBtn"){st.advOpen=!st.advOpen;const y=scrollY;render();scrollTo(0,y);return}
 if(t.dataset.advmg||t.dataset.advtr||t.dataset.advl!==undefined||t.dataset.advk!==undefined||t.dataset.advb||t.id==="advClr"||t.id==="advClrTop"){const D=ADV();
  if(t.dataset.advl!==undefined)D.left=t.dataset.advl;
  if(t.dataset.advtr){const k=t.dataset.advtr;D.trs=D.trs.includes(k)?D.trs.filter(x=>x!==k):D.trs.concat(k)}
  if(t.dataset.advmg){const k=t.dataset.advmg;D.mgs=D.mgs.includes(k)?D.mgs.filter(x=>x!==k):D.mgs.concat(k);if(D.mgs.length)st.mg=""}
  if(t.dataset.advk!==undefined)D.kosu=+t.dataset.advk;
  if(t.dataset.advb)D[t.dataset.advb]=!D[t.dataset.advb];
  if(t.id==="advClr"||t.id==="advClrTop"){Object.assign(D,{mgs:[],kosu:0,left:"",unk:true,trs:[],ty:""});st.src="t";st.f="all";st.lk=""}
  st.adv=D;st.lim=50;keep();const y=scrollY;render();scrollTo(0,y);return}
 if(t.id==="advClr2"){st.adv=null;st.src="t";st.f="all";st.lk="";st.mg="";st.lim=50;keep();return render()}
 if(t.id==="advGo"){st.advOpen=false;keep();render();const r=document.getElementById("res");if(r)r.scrollIntoView();return}
 if(t.id==="near"){if(st.near){st.near=false;return render()}return locate()}
 if(t.dataset.city){st.city=t.dataset.city;st.lim=50;keep();return render()}
 if(t.id==="more"){st.lim+=100;const y=scrollY;render();scrollTo(0,y);return}
 if(t.dataset.b){if(+t.dataset.b===st.b)return;if(st.v==="list"&&!st.b)listY.y=scrollY;STK.push({v:st.v,b:st.b,t:st.t,y:scrollY});if(STK.length>20)STK.shift();st.v="list";st.b=+t.dataset.b;st.t=0;render();return pushH()}
 if(t.dataset.t){st.t=+t.dataset.t;return keepY(render)}
 if(t.id==="favb"&&st.b){toggleFav(st.b);const y=scrollY;render();scrollTo(0,y);return toast(isFav(st.b)?"★ 気になるに入れました（マイページで見られます）":"気になるから外しました")}
 if(t.id==="back"){st.editMemo=false;st.ed=false;const pv=STK.pop();if(pv){st.v=pv.v;st.b=pv.b;st.t=pv.t||0}else{st.v="list";st.b=null}render();pushH();const y=pv?pv.y:listY.y;if(y)setTimeout(()=>scrollTo(0,y),0);return}
 if(t.id==="clr"){st.f="";st.mg="";st.lk="";st.adv=null;keep();return render()}
 if(t.id==="edt"){st.ed=!st.ed;st.mode="list";return keepY(render)}
 if(t.id==="gonek"&&st.room){const k=st.room;if(hist(k).length)return toast("記録がある部屋は消せません");if(st.goneAsk!==k){st.goneAsk=k;t.textContent="もう一度タップすると一覧から消します";return}st.goneAsk=null;const key=k.slice(0,k.lastIndexOf("-")),no=k.split("-").pop(),lay=LAY[key];if(!lay)return;(lay.x=lay.x||[]).push(no);saveLay();closeRoom();const y=scrollY;render();scrollTo(0,y);return toast(no+"号室を一覧から消しました（「部屋数を直す」で戻せます）")}
 if(t.dataset.gone||t.dataset.back){const key=tk(BY[st.b],st.t),lay=LAY[key];if(!lay)return;lay.x=lay.x||[];if(t.dataset.gone){const no=t.dataset.gone;if(hist(key+"-"+no).length)return toast(no+"号室は記録があるので消せません");lay.x.push(no);toast(no+"号室を「存在しない」にしました")}else{lay.x=lay.x.filter(x=>x!==t.dataset.back);toast(t.dataset.back+"号室を戻しました")}if(!lay.x.length)delete lay.x;saveLay();const y=scrollY;render();scrollTo(0,y);return}
 if(t.dataset.er||t.dataset.ef){const b=BY[st.b],key=tk(b,st.t),lay=LAY[key];if(!lay)return;lay.fp=lay.fp||{};const used=no=>hist(key+"-"+no).length>0;
  if(t.dataset.er){const f=+t.dataset.er,d=+t.dataset.d,n=cnt(lay,f);if(d>0){if(n>=40)return toast("1フロア40部屋までです");lay.fp[f]=n+1}else{if(n<=0)return;const no=f+String(n).padStart(2,"0");if(used(no))return toast(no+"号室は訪問記録があるので消せません");lay.fp[f]=n-1}}
  else{const d=+t.dataset.ef;if(d>0){if(lay.f>=60)return;lay.f++;lay.fp[lay.f]=lay.p}else{if(lay.f<=1)return toast("1階は消せません");const f=lay.f,n=cnt(lay,f);for(let r=1;r<=n;r++){const no=f+String(r).padStart(2,"0");if(used(no))return toast(f+"階に訪問記録がある部屋があるので消せません")}if(n>0&&st.flAsk!==key+"/"+f){st.flAsk=key+"/"+f;return toast("もう一度「−階」を押すと "+f+"階（"+n+"部屋）を消します")}st.flAsk=null;delete lay.fp[f];lay.f--}}
  saveLay();return keepY(render)}
 if(t.id==="mk"){const f=Math.max(1,Math.min(60,+$("#lf").value||0)),p=Math.max(1,Math.min(40,+$("#lp").value||0));LAY[tk(BY[st.b],st.t)]={f,p};saveLay();keepY(render);return toast(f*p+"部屋を作りました")}
 if(t.dataset.m){st.mode=t.dataset.m;try{localStorage.setItem("mode",st.mode)}catch(e){}return keepY(render)}
 if(t.dataset.k){if(LP.done){LP.done=false;return}return openRoom(t.dataset.k)}
 if(t.id==="dgflag"&&st.room){const k=st.room;if(DGR[k]){if(st.dgAsk!==k){st.dgAsk=k;t.textContent="もう一度タップすると⚠の印を外します";return}st.dgAsk=null;delete DGR[k];toast("⚠の印を外しました")}else{const d=new Date();DGR[k]={w:ME,d:String(d.getMonth()+1).padStart(2,"0")+"/"+String(d.getDate()).padStart(2,"0"),t:Date.now(),m:""};toast("⚠危険の印を付けました")}save("au_danger",DGR);const y=scrollY;render();scrollTo(0,y);openRoom(k);return}
 if(t.dataset.s){st.pick=t.dataset.s;$("#custBox").hidden=st.pick!=="ok";document.querySelectorAll(".btns button").forEach(x=>x.setAttribute("aria-pressed",x===t));const s=$("#save");s.disabled=false;s.textContent=RES[st.pick].l+" で記録する"+(VS.counted(st.pick)?"（カウンターにも入ります）":"");return}
 if(t.id==="save"&&st.pick){let cust=null;if(st.pick==="ok"){const kana=v=>v.replace(/[\s　]/g,"").replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+0x60));const c={appDate:$("#vdate").value,product:$("#vprod").value,customer:$("#vcust").value.trim(),sei:kana($("#vsei").value),mei:kana($("#vmei").value)};$("#vsei").value=c.sei;$("#vmei").value=c.mei;const err=!c.appDate?"申込日を入れてください":!c.product?"商材を選んでください":!c.customer?"お客様名を入れてください":!c.sei||!c.mei?"セイ・メイ（カナ）を入れてください":!/^[ァ-ヶー]+$/.test(c.sei+c.mei)?"セイ・メイはカタカナで入れてください":"";if(err){$("#custErr").textContent=err;return}cust=c}
 const d=new Date(),k0=st.room;(H[st.room]=H[st.room]||[]).push({id:VS.id(),cust:cust,s:st.pick,d:String(d.getMonth()+1).padStart(2,"0")+"/"+String(d.getDate()).padStart(2,"0"),w:ME,t:Date.now(),m:$("#memo").value.trim()});save("au_hist",H);const no=st.room.split("-").pop();const ks=rooms(BY[st.room.split("#")[0]],st.t),nx=ks[ks.indexOf(st.room)+1];closeRoom();const y=scrollY;render();scrollTo(0,y);undoToast(no+"号室を記録しました"+(VS.counted(st.pick)?"（カウンターにも）":""),k0,H[k0].length-1);if(st.auto&&nx)setTimeout(()=>openRoom(nx),250)}
});
document.addEventListener("focusin",e=>{const t=e.target;if(t.matches('input:not([type=checkbox]),textarea')){document.body.classList.add("typing");setTimeout(()=>{try{t.scrollIntoView({block:"center"})}catch(x){}},300)}});
document.addEventListener("focusout",e=>{setTimeout(()=>{const a=document.activeElement;if(!a||!a.matches('input:not([type=checkbox]),textarea'))document.body.classList.remove("typing")},100)});
document.addEventListener("change",e=>{{const id=e.target.id,v=e.target.value,D=ADV();let hit=true;if(id==="a_src")st.src=v;else if(id==="a_f")st.f=v;else if(id==="a_lk")st.lk=v;else if(id==="a_k"){D.kosu=+v;st.adv=D}else if(id==="a_l"){D.left=v;st.adv=D}else if(id==="a_ty"){D.ty=v;st.adv=D}else hit=false;if(hit){st.lim=50;keep();const y=scrollY;render();scrollTo(0,y);return}}if(e.target.id==="tsel"){st.t=+e.target.value;const y=scrollY;render();scrollTo(0,y);return}if(e.target.id==="estOn"){st.estOn=e.target.checked;keep();const y=scrollY;render();scrollTo(0,y);return}if(e.target.id==="advUnk"){st.adv=Object.assign(ADV(),{unk:e.target.checked});keep();const y=scrollY;render();scrollTo(0,y);return}if(e.target.id==="iv"||e.target.id==="app"){const S=load("au_set",{iv:"month",app:true});if(e.target.id==="iv")S.iv=e.target.value;else S.app=e.target.checked;save("au_set",S);return render()}if(e.target.id==="per"){st.per=e.target.value==="mo"?"mo":"all";return render()}if(e.target.id==="a_city"||e.target.id==="a_k"){st.adm=Object.assign(st.adm||{},{[e.target.id==="a_city"?"city":"k"]:e.target.value,n:100});return render()}if(e.target.id==="city"){st.city=e.target.value;st.lim=50;keep();render()}if(e.target.id==="auto"){st.auto=e.target.checked;keep()}});
document.addEventListener("toggle",e=>{if(e.target.id==="rdet")st.rOpen=e.target.open;if(e.target.id==="bdet")st.detOpen=e.target.open;if(e.target.id==="hdet")st.hOpen=e.target.open},true);
let qT=null;
function qUpdate(v){st.q=v;st.lim=50;clearTimeout(qT);qT=setTimeout(()=>{const a=filtered();const r=$("#res");if(!r)return render();r.innerHTML=listRes(a);if(st.view==="map")drawMap()},250)}
document.addEventListener("compositionend",e=>{if(e.target.id==="q")return qUpdate(e.target.value);if(e.target.id==="a_q"||e.target.id==="pq")e.target.dispatchEvent(new Event("input",{bubbles:true}))});
document.addEventListener("keydown",e=>{if(e.target.id==="q"&&e.key==="Enter"){e.target.blur()}});
document.addEventListener("input",e=>{if(e.target.id==="a_q"){if(e.isComposing)return;st.adm=Object.assign(st.adm||{},{q:e.target.value,n:100});const p=e.target.selectionStart;render();const q=$("#a_q");q.focus();q.setSelectionRange(p,p);return}if(e.target.id==="pq"){if(e.isComposing)return;st.pq=e.target.value;const p=e.target.selectionStart;render();const q=$("#pq");q.focus();q.setSelectionRange(p,p);return}if(e.target.id==="q"){if(e.isComposing)return;qUpdate(e.target.value)}});
if(location.hash.length>1)applyH();else render();
// 名前の登録は通信インフラで（訪問の画面では聞かない）
askName=()=>{location.href="./"};
VS.start(()=>{const a=document.activeElement;if(st.room||(a&&/INPUT|TEXTAREA|SELECT/.test(a.tagName)))return false;const y=scrollY;render();scrollTo(0,y);return true});
