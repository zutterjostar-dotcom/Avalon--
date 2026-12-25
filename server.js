const express = require('express'), http = require('http'), os = require('os');
const { randomInt } = require('crypto');
const app = express(), server = http.createServer(app), io = require('socket.io')(server);
app.use(express.static(__dirname + '/public'));

const SIZES = {5:[2,3,2,3,3],6:[2,3,4,3,4],7:[2,3,3,4,4],8:[3,4,4,5,5],9:[3,4,4,5,5],10:[3,4,4,5,5]};
const EVIL = {5:2,6:2,7:3,8:3,9:3,10:4};
const EVIL_ROLES = ['assassin','morgana','mordred','oberon','minion'];
const rooms = {};
const isEvil = p => EVIL_ROLES.includes(p.role);
const shuffle = a => { for (let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]];} return a; };

function reset(r) {
  clearTimeout(r.timer);
  Object.assign(r, {phase:'lobby',leader:null,quest:0,results:[],rejects:0,team:[],votes:{},cards:{},lastVote:null,winner:null,reason:'',target:null});
  r.players.forEach(p => Object.assign(p,{ready:false,role:null,seen:false}));
}
function newTeam(r) {
  let i; do i = randomInt(r.players.length); while (i === r.leader);
  Object.assign(r,{leader:i,team:[],votes:{},cards:{},lastVote:null,phase:'team'});
}
function deal(r) {
  const n = r.players.length, evil = ['assassin', ...['morgana','mordred','oberon'].filter(x=>r.opts[x])];
  if (evil.length > EVIL[n]) return `ผู้เล่น ${n} คน มีองค์กรเงาได้ ${EVIL[n]} คน (รวมมือสังหาร) กรุณาปิดบางบทบาท`;
  while (evil.length < EVIL[n]) evil.push('minion');
  const good = ['merlin', ...(r.opts.percival ? ['percival'] : [])];
  while (good.length < n - EVIL[n]) good.push('servant');
  const deck = shuffle([...good,...evil]);
  r.players.forEach((p,i) => { p.role = deck[i]; p.seen = false; });
  r.phase = 'roles';
}
function knows(r, me) {
  const names = f => r.players.filter(p => p !== me && f(p)).map(p => p.name);
  if (me.role === 'merlin') return {label:'องค์กรเงาที่คุณมองเห็น', names:names(p=>isEvil(p)&&p.role!=='mordred')};
  if (me.role === 'percival') return {label:'ผู้บงการข่าว หรือ สายลับสองหน้า', names:names(p=>['merlin','morgana'].includes(p.role))};
  if (isEvil(me) && me.role !== 'oberon') return {label:'พวกพ้ององค์กรเงา', names:names(p=>isEvil(p)&&p.role!=='oberon')};
  return null;
}
// แต่ละคนได้รับเฉพาะข้อมูลที่ตัวเองมีสิทธิ์เห็น
function view(r, me) {
  const n = r.players.length, over = r.phase === 'end';
  const s = {
    code:r.code, phase:r.phase, opts:r.opts, leader:r.leader, quest:r.quest, results:r.results, rejects:r.rejects,
    team:r.team, winner:r.winner, reason:r.reason, target:r.target, lastVote:r.lastVote,
    sizes:SIZES[n] || null, left: r.phase==='countdown' ? Math.ceil((r.until-Date.now())/1000) : 0,
    players: r.players.map((p,i) => ({name:p.name, online:!!p.sid, ready:p.ready, seen:p.seen,
      voted:i in r.votes, played:i in r.cards, role: over ? p.role : null}))
  };
  if (me) {
    const i = r.players.indexOf(me);
    s.me = {i, role:me.role, good:me.role ? !isEvil(me) : null, info:me.role ? knows(r,me) : null};
    if (r.phase === 'assassin' && me.role === 'assassin') {
      const allies = knows(r,me).names;
      s.me.targets = r.players.map((p,j)=>j).filter(j => j!==i && !allies.includes(r.players[j].name));
    }
  }
  return s;
}
function push(r) {
  if (r.host) io.to(r.host).emit('state', view(r));
  r.players.forEach(p => p.sid && io.to(p.sid).emit('state', view(r,p)));
}
function finish(r, winner, reason) { Object.assign(r,{phase:'end',winner,reason}); }
function reveal(r) {
  const fails = Object.values(r.cards).filter(c => !c).length;
  const need = r.players.length >= 7 && r.quest === 3 ? 2 : 1;
  r.results.push({ok: fails < need, fails, success: r.team.length - fails});
  r.phase = 'questResult';
  push(r);
}

function hostAct(r, type, d) {
  if (type === 'opt' && r.phase === 'lobby' && ['percival','morgana','mordred','oberon'].includes(d)) r.opts[d] = !r.opts[d];
  if (type === 'start' && r.phase === 'lobby') {
    if (r.players.length < 5 || !r.players.every(p=>p.ready&&p.sid)) return 'ต้องมีอย่างน้อย 5 คน และพร้อมครบทุกคน';
    return deal(r);
  }
  if (type === 'next') {
    if (r.phase === 'voteResult') {
      if (r.lastVote.ok) { r.rejects = 0; r.phase = 'quest'; }
      else if (r.rejects >= 5) finish(r,'evil','โหวตทีมล่มครบ 5 ครั้งติดต่อกัน');
      else newTeam(r);
    } else if (r.phase === 'questResult') {
      const wins = r.results.filter(x=>x.ok).length;
      if (wins >= 3) r.phase = 'assassin';
      else if (r.results.length - wins >= 3) finish(r,'evil','ปฏิบัติการล้มเหลวครบ 3 ครั้ง');
      else { r.quest++; newTeam(r); }
    }
  }
  if (type === 'again' && r.phase === 'end') reset(r);
}
function playerAct(r, p, type, d) {
  const i = r.players.indexOf(p), n = r.players.length;
  const leading = r.phase === 'team' && i === r.leader;
  if (type === 'ready' && r.phase === 'lobby') p.ready = !p.ready;
  if (type === 'seen' && r.phase === 'roles') {
    p.seen = true;
    if (r.players.every(x=>x.seen)) newTeam(r);
  }
  if (type === 'pick' && leading && r.players[d]) {
    if (r.team.includes(d)) r.team = r.team.filter(x=>x!==d);
    else if (r.team.length < SIZES[n][r.quest]) r.team.push(d);
  }
  if (type === 'propose' && leading && r.team.length === SIZES[n][r.quest]) r.phase = 'vote';
  if (type === 'vote' && r.phase === 'vote' && !(i in r.votes)) {
    r.votes[i] = !!d;
    if (Object.keys(r.votes).length === n) {
      const yes = Object.values(r.votes).filter(Boolean).length;
      r.lastVote = {ok: yes > n/2, yes, no: n-yes, list:r.players.map((_,j)=>r.votes[j])};
      if (!r.lastVote.ok) r.rejects++;
      r.phase = 'voteResult';
    }
  }
  if (type === 'card' && r.phase === 'quest' && r.team.includes(i) && !(i in r.cards)) {
    r.cards[i] = isEvil(p) ? !!d : true; // ฝ่ายหน่วยข่าวกรองถูกบังคับเป็นสำเร็จเสมอ
    if (Object.keys(r.cards).length === r.team.length) {
      r.phase = 'countdown'; r.until = Date.now() + 10000;
      r.timer = setTimeout(() => reveal(r), 10000);
    }
  }
  if (type === 'kill' && r.phase === 'assassin' && p.role === 'assassin' && r.players[d] && d !== i) {
    r.target = r.players[d].name;
    const hit = r.players[d].role === 'merlin';
    finish(r, hit?'evil':'good', hit ? 'มือสังหารชี้ตัวผู้บงการข่าวถูก' : 'มือสังหารชี้ตัวผู้บงการข่าวผิด');
  }
}

io.on('connection', socket => {
  let room, token;
  const fail = (cb,msg) => cb({error:msg});
  socket.on('host', (d, cb) => {
    if (typeof cb !== 'function') return;
    let r = rooms[d?.code];
    if (d?.code) { if (!r || r.hostToken !== d.token) return fail(cb,'ไม่พบห้องเดิม'); }
    else {
      let code; do code = String(randomInt(10000,100000)); while (rooms[code]);
      r = rooms[code] = {code, hostToken:String(d?.token), players:[], opts:{percival:false,morgana:false,mordred:false,oberon:false}};
      reset(r);
    }
    room = r; token = null; r.host = socket.id; cb({code:r.code}); push(r);
  });
  socket.on('join', (d, cb) => {
    if (typeof cb !== 'function') return;
    const r = rooms[d?.code], name = String(d?.name||'').trim().slice(0,16), t = String(d?.token||'');
    if (!r) return fail(cb,'ไม่พบรหัสห้องนี้');
    let p = r.players.find(x=>x.token===t);
    if (!p) {
      if (r.phase !== 'lobby') return fail(cb,'เกมเริ่มไปแล้ว');
      if (!name || !t) return fail(cb,'กรุณาใส่ชื่อเล่น');
      if (r.players.length >= 10) return fail(cb,'ห้องเต็มแล้ว');
      if (r.players.some(x=>x.name===name)) return fail(cb,'มีคนใช้ชื่อนี้แล้ว');
      r.players.push(p = {name, token:t, ready:false});
    }
    room = r; token = t; p.sid = socket.id; cb({code:r.code}); push(r);
  });
  socket.on('act', (type, data) => {
    if (!room) return;
    let err;
    if (token) {
      const p = room.players.find(x=>x.token===token && x.sid===socket.id);
      if (p) playerAct(room,p,type,data);
    } else if (room.host === socket.id) err = hostAct(room,type,data);
    if (err) socket.emit('oops', err);
    push(room);
  });
  socket.on('disconnect', () => {
    if (!room) return;
    if (room.host === socket.id) room.host = null;
    const p = room.players.find(x=>x.sid===socket.id);
    if (p) {
      p.sid = null;
      if (room.phase === 'lobby') room.players = room.players.filter(x=>x!==p);
    }
    push(room);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`เครื่องนี้:  http://localhost:${PORT}`);
  Object.values(os.networkInterfaces()).flat()
    .filter(a => a.family === 'IPv4' && !a.internal)
    .forEach(a => console.log(`ในวง Wi-Fi: http://${a.address}:${PORT}`));
});
