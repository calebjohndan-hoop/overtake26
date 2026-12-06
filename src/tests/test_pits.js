const __SRCDIR = require('fs').existsSync(require('path').join(__dirname, 'p1_core.js')) ? __dirname : require('path').join(__dirname, '..');   // sources live one folder up
const fs=require('fs'),path=require('path');
eval(['simhz0.js','p1_core.js','p2_track.js'].map(f=>fs.readFileSync(path.join(__SRCDIR,f),'utf8')).join('\n'));
const cal=JSON.parse(fs.readFileSync(process.env.CAL||'calendar.json','utf8'));
for (const def of cal) {
  const T=compileTrack(def), P=T.pit, N=T.N; let worst=1e9, where=0, garageHit=1e9;
  for (let s=0; s<P.len; s+=4) {
    const i=trackIdx(T,(P.sEntry+s)%T.L);
    for (const off of [P.laneOff, P.laneOff+7.5+7]) {            // lane centre and garage centre
      const x=T.x[i]+T.nx[i]*P.sign*off, y=T.y[i]+T.ny[i]*P.sign*off;
      for (let j=0;j<N;j+=2){ const along=Math.min(Math.abs(i-j),N-Math.abs(i-j))*T.ds; if (along<250) continue;
        const d=Math.hypot(x-T.x[j],y-T.y[j]) - Math.max(T.wl[j],T.wr[j]);
        if (off===P.laneOff) { if (d<worst){worst=d;where=s;} } else if (d<garageHit) garageHit=d; }
    }
  }
  console.log(def.id.padEnd(11), 'side', P.side, 'len', P.len.toFixed(0), 'lane clearance to other track', worst.toFixed(1)+'m', 'garages', garageHit.toFixed(1)+'m', worst<4||garageHit<2?'  <<< CHECK':'');
}
