const socket = io(), app = document.getElementById('app');
const ROLE = {merlin:'🛰️ ผู้บงการข่าว',percival:'🛡️ องครักษ์',servant:'🕴️ เจ้าหน้าที่ภาคสนาม',assassin:'🎯 มือสังหาร',morgana:'🎭 สายลับสองหน้า',mordred:'👤 สายลับเงา',oberon:'🐺 หมาป่าเดียวดาย',minion:'🕶️ สายลับศัตรู'};
const POWER = {merlin:'รู้ว่าใครอยู่องค์กรเงา (ยกเว้นสายลับเงา) ต้องชี้นำทีมโดยไม่ให้ถูกจับได้',percival:'เห็นผู้บงการข่าวและสายลับสองหน้า แต่แยกไม่ออกว่าใครเป็นใคร',servant:'ไม่มีข้อมูลลับ ใช้การสังเกตและการโหวต',assassin:'เมื่อหน่วยข่าวกรองสำเร็จ 3 ครั้ง ได้ชี้ตัวผู้บงการข่าว ถ้าถูก องค์กรเงาชนะ',morgana:'ปรากฏต่อองครักษ์เหมือนเป็นผู้บงการข่าว',mordred:'ผู้บงการข่าวมองไม่เห็น',oberon:'ไม่รู้จักพวกพ้อง และพวกพ้องไม่รู้จักเขา แต่ผู้บงการข่าวเห็น',minion:'รู้จักพวกพ้อง และแฝงตัวไปก่อวินาศกรรม'};
let guide = false;
const guideView = () => `<div class="panel doc"><h2>กฎของเกม</h2><ol>
<li>หัวหน้าทีมเลือกคนไปปฏิบัติการ แล้วทุกคนโหวตอนุมัติหรือปฏิเสธ ต้องอนุมัติเกินครึ่ง</li>
<li>ทีมถูกปฏิเสธ 5 ครั้งติดต่อกัน องค์กรเงาชนะ</li>
<li>คนในทีมส่งการ์ดลับ หน่วยข่าวกรองต้องส่งสำเร็จเท่านั้น มีล้มเหลว 1 ใบถือว่าล้ม (ปฏิบัติการที่ 4 เมื่อมี 7 คนขึ้นไป ต้อง 2 ใบ)</li>
<li>ฝ่ายใดได้ 3 ปฏิบัติการก่อนเป็นฝ่ายได้เปรียบ องค์กรเงาชนะทันที ส่วนหน่วยข่าวกรองต้องรอดจากการชี้ตัวของมือสังหาร</li></ol>
<p>ผู้เล่น 5-6 คน มีองค์กรเงา 2 คน / 7-9 คน มี 3 คน / 10 คน มี 4 คน</p>
<h2>ความสามารถของบทบาท</h2>${Object.keys(ROLE).map(k=>`<p class="role ${['merlin','percival','servant'].includes(k)?'good':'evil'}"><b>${ROLE[k]}</b><br>${POWER[k]}</p>`).join('')}</div>`;
let sess = JSON.parse(sessionStorage.getItem('avalon') || 'null');
let S = null, screen = 'home', secret = false, endAt = 0, lastPhase;

const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const btn = (label, act, val='', cls='', off=false) => `<button class="${cls}" data-a="${act}" data-v="${val}" ${off?'disabled':''}>${label}</button>`;
const toast = m => { const t = document.getElementById('toast'); t.textContent = m; setTimeout(()=>t.textContent='',3500); };
const newToken = () => Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');

function enter(kind, data) {
  socket.emit(kind, data, res => {
    if (res.error) { toast(res.error); if (sess) leave(); return; }
    sess = {...data, kind, code:res.code};
    sessionStorage.setItem('avalon', JSON.stringify(sess));
  });
}
function leave() { sessionStorage.removeItem('avalon'); sess = S = null; screen = 'home'; render(); }
socket.on('connect', () => sess ? enter(sess.kind, sess) : render());
socket.on('oops', toast);
socket.on('state', s => {
  if (s.phase !== lastPhase) { secret = false; lastPhase = s.phase; }
  S = s; endAt = Date.now() + s.left*1000; render();
});

const names = ids => ids.map(i => esc(S.players[i].name)).join(', ') || 'ยังไม่ได้เลือก';
const track = () => `<div class="track">${[0,1,2,3,4].map(i => {
  const r = S.results[i];
  return `<span class="${r ? (r.ok?'good':'evil') : ''}">${r ? (r.ok?'✓':'✗') : (S.sizes?.[i] ?? '-')}${i===3 && S.players.length>=7 ? '<small>ล้ม 2</small>':''}</span>`;
}).join('')}</div><p>โหวตล่มติดต่อกัน ${S.rejects}/5</p>`;

function headline() {
  const q = S.quest+1, king = S.players[S.leader]?.name;
  switch (S.phase) {
    case 'roles': return `<h2>สุ่มบทบาทผู้เล่น</h2><p>ยืนยันแล้ว ${S.players.filter(p=>p.seen).length}/${S.players.length}</p>`;
    case 'team': return `<h2>ปฏิบัติการที่ ${q}</h2><p>หัวหน้าทีม <b>${esc(king)}</b> กำลังเลือก ${S.sizes[S.quest]} คน</p><p>${names(S.team)}</p>`;
    case 'vote': return `<h2>กำลังโหวต...</h2><p>ทีมของหัวหน้าทีม ${esc(king)}: ${names(S.team)}</p><p>${S.players.filter(p=>p.voted).length}/${S.players.length}</p>`;
    case 'voteResult': { const v = S.lastVote; return `<h2>${v.ok?'เริ่มปฏิบัติการได้':'ทำการเลือกใหม่'}</h2><p>เห็นด้วย ${v.yes} / ไม่เห็นด้วย ${v.no}</p><p>${S.players.map((p,i)=>`${esc(p.name)} ${v.list[i]?'✅':'⛔'}`).join(' &nbsp; ')}</p>`; }
    case 'quest': return `<h2>กำลังทำปฏิบัติการที่ ${q}</h2><p>${names(S.team)}</p>`;
    case 'countdown': return `<h2>เปิดผลปฏิบัติการใน</h2><div class="code" id="count">${Math.max(0,Math.ceil((endAt-Date.now())/1000))}</div>`;
    case 'questResult': { const r = S.results.at(-1); return `<div class="panel ${r.ok?'good':'evil'}"><h2>ปฏิบัติการ${r.ok?'สำเร็จ':'ล้มเหลว'}</h2><p>สำเร็จ ${r.success} ใบ / ล้มเหลว ${r.fails} ใบ</p></div>`; }
    case 'assassin': return `<h2>หน่วยข่าวกรองสำเร็จครบ 3 ปฏิบัติการ</h2><p>มือสังหาร จงชี้ตัวผู้บงการข่าวบนมือถือ</p>`;
    case 'end': return `<div class="panel ${S.winner}"><h2>ฝ่าย${S.winner==='good'?'หน่วยข่าวกรอง':'องค์กรเงา'}ชนะ</h2><p>${S.reason}${S.target?` (เลือก ${esc(S.target)})`:''}</p></div>`;
    default: return '';
  }
}
function hostView() {
  const top = btn(guide?'✖ ปิดคู่มือ':'📁 กฎและบทบาท','guide','','main');
  return top + (guide ? guideView() : hostBody());
}
function hostBody() {
  const lobby = S.phase === 'lobby';
  const list = `<ul>${S.players.map((p,i) => `<li class="${S.team.includes(i)&&!lobby?'on':''}">${i===S.leader?'📡 ':''}${esc(p.name)}
    <small>${p.online?'':'(หลุด)'} ${lobby?(p.ready?'✅ พร้อม':'รอ'):''} ${p.role?ROLE[p.role]:''}</small></li>`).join('')}</ul>`;
  if (lobby) return `<p>รหัสห้อง</p><div class="code">${S.code}</div><p>เข้าที่ ${location.host}</p>${list}
    <div class="panel"><p>บทบาทพิเศษ (มีผู้บงการข่าวและมือสังหารเสมอ)</p>${Object.keys(S.opts).map(k=>btn(ROLE[k]+(S.opts[k]?' ✓':''),'opt',k,S.opts[k]?'on':'')).join('')}</div>
    ${btn(`เริ่มเกม (${S.players.filter(p=>p.ready).length}/${S.players.length} พร้อม ขั้นต่ำ 5)`,'start','','main',S.players.length<5||!S.players.every(p=>p.ready))}`;
  return `<p>ห้อง ${S.code}</p>${track()}${headline()}${list}
    ${['voteResult','questResult'].includes(S.phase)?btn('ต่อไป','next','','main'):''}
    ${S.phase==='end'?btn('เล่นอีกครั้ง','again','','main'):''}`;
}
function playerView() {
  const me = S.me, i = me.i, p = S.players[i];
  let h = `<p>${esc(p.name)} ในห้อง ${S.code} ${i===S.leader?'📡 คุณคือหัวหน้าทีม':''}</p>`;
  if (S.phase === 'lobby') return h + btn(p.ready?'พร้อมแล้ว (กดเพื่อยกเลิก)':'พร้อม','ready','',p.ready?'on':'main');
  const card = `<div class="panel ${me.good?'good':'evil'}"><h2>${ROLE[me.role]}</h2><p>ฝ่าย${me.good?'หน่วยข่าวกรอง':'องค์กรเงา'}</p>${me.info?`<p>${me.info.label}: <b>${me.info.names.map(esc).join(', ')||'ไม่เห็นใคร'}</b></p>`:''}</div>`;
  if (S.phase === 'roles') {
    if (p.seen) return h + card + '<p>รอผู้เล่นคนอื่นยืนยัน</p>';
    return h + (secret ? card + btn('ยืนยันว่าจำได้แล้ว','seen','','main') : btn('สุ่มรับบทบาท','secret','','main'));
  }
  h += headline();
  if (S.phase === 'team' && i === S.leader) h += S.players.map((x,j)=>btn(esc(x.name),'pick',j,S.team.includes(j)?'on':'')).join('') + btn('เสนอทีมนี้','propose','','main',S.team.length!==S.sizes[S.quest]);
  if (S.phase === 'vote') h += p.voted ? '<p>ส่งโหวตแล้ว</p>' : btn('✅ อนุมัติ (Approve)','vote',1,'good') + btn('⛔ ปฏิเสธ (Reject)','vote',0,'evil');
  if (S.phase === 'quest' && S.team.includes(i)) h += p.played ? '<p>ส่งการ์ดแล้ว</p>' : btn('📦 สำเร็จ (Success)','card',1,'good') + btn('💣 ก่อวินาศกรรม (Fail)','card',0,'evil',me.good);
  if (me.targets) h += me.targets.map(j=>btn('🎯 กำจัด '+esc(S.players[j].name),'kill',j,'evil')).join('');
  return h + btn(secret?'ซ่อนบทบาท':'🔒 เปิดแฟ้มลับของฉัน','secret') + (secret?card:'');
}
function render() {
  app.className = sess?.kind === 'host' ? 'host' : '';
  if (S && sess) { app.innerHTML = sess.kind === 'host' ? hostView() : playerView(); return; }
  app.innerHTML = '<h1>🕵️ Operation Avalon</h1>' + (screen === 'home'
    ? btn('🖥️ ศูนย์บัญชาการ (Host)','host','','main') + btn('🕶️ สายลับ (Player)','player')
    : `<input id="code" inputmode="numeric" maxlength="5" placeholder="รหัสห้อง 5 หลัก"><input id="name" maxlength="16" placeholder="ชื่อเล่น">${btn('เข้าร่วมห้อง','join','','main')}${btn('กลับ','home')}`);
}
app.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const {a, v} = b.dataset;
  if (a === 'host') enter('host', {token:newToken()});
  else if (a === 'player' || a === 'home') { screen = a; render(); }
  else if (a === 'join') enter('join', {code:document.getElementById('code').value.trim(), name:document.getElementById('name').value, token:newToken()});
  else if (a === 'guide') { guide = !guide; render(); window.scrollTo(0,0); }
  else if (a === 'secret') { secret = !secret; render(); }
  else {
    if (a === 'kill' && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'กดอีกครั้งเพื่อยืนยัน'; return; }
    socket.emit('act', a, a === 'opt' ? v : v === '' ? null : Number(v));
  }
});
setInterval(() => { const c = document.getElementById('count'); if (c) c.textContent = Math.max(0, Math.ceil((endAt-Date.now())/1000)); }, 250);
