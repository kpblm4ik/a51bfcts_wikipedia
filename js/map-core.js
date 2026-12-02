/* Общий код карт: ассеты 16x16, отрисовка, маркеры, пути, двери. Используют map-editor.html и map.html.
   Значение клетки = id ассета + t*1000, где t = поворот (0..3, ×90° по часовой) + 4 если отзеркалено по горизонтали.
   map.draw["x,y"] = {pal,px} — клетка, нарисованная попиксельно (рисуется поверх ассета).
   map.under["x,y"] = значение клетки того же вида, но лежащее ПОД основным ассетом клетки (задний план).
   Статус ассета: asset.st = 'floor' (пол, задний план) | 'wall' (стена, передний план) | нет (без статуса).
   Маркер: x,y — это координаты ЦЕНТРА маркера минус 0.5 клетки. Целые x,y = центр клетки,
   x=3.5,y=3.5 = стык четырёх клеток, дробные .25/.75 = угол внутри клетки.
   Размер маркера: sz — диаметр в клетках (нет = 0.5, то есть половина клетки).
   Путь: map.paths[i] = {n:название, l:ссылка, c:цвет, pts:[[x,y],...]} — вейпоинты в клетках,
   ЦЕЛЫЕ координаты = линии сетки (центр клетки (3,4) это [3.5,4.5]). Рисуется бегущим пунктиром от первой точки к последней.
   Дверь: map.doors[i] = {x,y,o:'h'|'v',i:'имя.svg',sz} — линия в 2 пикселя через центр клетки (h — горизонтальная,
   v — вертикальная), i — необязательный svg из images/covers/, рисуется в центре двери, sz — его диаметр в клетках. */
(function(){
const MT={coil:['⚡','Катушка'],wand:['🪄','Палочка'],item:['📦','Предмет'],mob:['👾','Моб'],place:['📍','Место'],exit:['🚪','Выход']};
/* запасной список svg предметов (images/covers/), редактор берёт актуальный через GitHub API */
const COVERS=['Raindowcoil.svg','Windowcoil.svg','bigfusioncoil.svg','bluekey.svg','coil.svg','fissiocoil.svg','flexcoil.svg','guardiancoil.svg','horrificwand.svg','moonhail.svg','novaticwand.svg','plasmaticblock.svg','reallybigspeedcoil.svg','sandcoil.svg','summoncoil.svg','tutorialcoil.svg','versefullblock.svg','voidcoil.svg','wand.svg','zowkycoil.svg'];
const h=(x,y)=>{let n=(x*374761393+y*668265263)|0;n=(n^(n>>>13))*1274126177|0;return((n^(n>>>16))>>>0)%100};
function gen(name,id,pal,f){let px='';for(let y=0;y<16;y++)for(let x=0;x<16;x++){const v=f(x,y);px+=typeof v==='number'?v.toString(36):v}return{id,name,pal,px}}
function defaults(){return[
 Object.assign(gen('Пол',1,['#3b3b42','#26262c','#4c4c55'],(x,y)=>(y%8==0||(x+(y>>3&1)*4)%8==0)?1:(h(x,y)<12?2:0)),{st:'floor'}),
 Object.assign(gen('Стена',2,['#6e685a','#4a453b','#8c8575','#25221d'],(x,y)=>y>=14?3:(y%7==6||(x+((y/7|0)%2)*5)%10==9)?1:y%7==0?2:(h(x,y)<10?1:0)),{st:'wall'}),
 gen('Дверь',3,['#3b3b42','#7a4a22','#a06b36','#3d2410','#e0b84c'],(x,y)=>(x<2||x>13)?0:(y<1||x==2||x==13||x==7||x==8)?3:(x==11&&y==8)?4:(h(x,y)<20?2:1)),
 gen('Вода',4,['#1b3556','#285584','#5f95c4'],(x,y)=>((x+y*2)%8==0||(x*2+y)%11==0)&&h(x,y)<70?2:(h(x,y)<25?1:0)),
 gen('Трава',5,['#2c4527','#44763a','#6aa84f'],(x,y)=>h(x,y)<18?2:h(x,y)<45?1:0),
 gen('Тьма',6,['#000000'],()=>0)]}
function newMap(w,h2){return{w,h:h2,assets:defaults(),cells:new Array(w*h2).fill(1),markers:[],draw:{},under:{},paths:[],doors:[]}}
function decode(a){const c=document.createElement('canvas');c.width=c.height=16;const g=c.getContext('2d');
 for(let i=0;i<256;i++){const k=a.px[i];if(k==='.')continue;g.fillStyle=a.pal[parseInt(k,36)]||'#f0f';g.fillRect(i%16,i>>4,1,1)}return c}
function cache(m){m._c={};m.assets.forEach(a=>m._c[a.id]=decode(a));m._d={};for(const k in (m.draw||{}))m._d[k]=decode(m.draw[k])}
function strip(m){return{w:m.w,h:m.h,assets:m.assets,cells:m.cells,markers:m.markers,draw:m.draw||{},under:m.under||{},paths:m.paths||[],doors:m.doors||[]}}
/* svg предметов: грузим текстом и дописываем width/height (без них часть браузеров не рисует svg на canvas);
   пока картинка не готова, icon() даёт null, а после загрузки вызывается MC.onimg — страница перерисуется */
const IM={};
function icon(n){let e=IM[n];if(e)return e.ok?e.i:null;e=IM[n]={ok:false};
 fetch('images/covers/'+encodeURIComponent(n)).then(r=>{if(!r.ok)throw 0;return r.text()}).then(t=>{
  t=t.replace(/<svg\b([^>]*)>/,(m,a)=>/\swidth="/.test(a)?m:'<svg width="256" height="256"'+a+'>');
  const i=new Image();i.onload=()=>{e.i=i;e.ok=true;if(MC.onimg)MC.onimg()};i.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(t)}).catch(()=>{});
 return null}
/* расстояние от точки до отрезка и поиск пути под касанием (координаты в клетках), -1 если нет */
function segD(px,py,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy;let t=l?((px-a[0])*dx+(py-a[1])*dy)/l:0;t=Math.max(0,Math.min(1,t));return Math.hypot(px-a[0]-t*dx,py-a[1]-t*dy)}
function hitPath(m,gx,gy,tol){const ps=m.paths||[];for(let i=ps.length-1;i>=0;i--){const q=ps[i].pts||[];for(let j=1;j<q.length;j++)if(segD(gx,gy,q[j-1],q[j])<=tol)return i}return -1}
/* один ассет в клетке с поворотом/зеркалом */
function one(g,c,v,x0,y0,w,hh){const t=(v/1000)|0;
 if(!t)g.drawImage(c,x0,y0,w,hh);
 else{g.save();g.translate(x0+w/2,y0+hh/2);if(t>>2)g.scale(-1,1);g.rotate((t&3)*Math.PI/2);g.drawImage(c,-w/2,-hh/2,w,hh);g.restore()}}
/* двери: светло-серая линия толщиной 2 пикселя карты через центр клетки, в центре — svg предмета в кружке */
function doors(g,m,o,s){const th=Math.max(2,Math.round(2*o.z));
 (m.doors||[]).forEach(d=>{const cx=o.ox+(d.x+.5)*s,cy=o.oy+(d.y+.5)*s;g.fillStyle='#d4d4dc';
  if(d.o==='v')g.fillRect(Math.round(cx-th/2),Math.round(cy-s/2),th,Math.round(s));else g.fillRect(Math.round(cx-s/2),Math.round(cy-th/2),Math.round(s),th);
  if(d.i){const r=Math.max(7,s*(d.sz||.55)/2),im=icon(d.i);g.beginPath();g.arc(cx,cy,r,0,7);g.fillStyle='#0b0813';g.fill();
   if(im){g.save();g.beginPath();g.arc(cx,cy,Math.max(1,r-1),0,7);g.clip();g.imageSmoothingEnabled=true;g.drawImage(im,cx-r,cy-r,r*2,r*2);g.restore();g.imageSmoothingEnabled=false}
   g.lineWidth=Math.max(1.5,o.z*.8);g.strokeStyle='#d4d4dc';g.beginPath();g.arc(cx,cy,r,0,7);g.stroke()}})}
/* пути: бегущий пунктир от первой точки к последней и стрелка на конце; в редакторе у активного пути видны точки */
function routes(g,m,o,s){const t=o.t||0;
 (m.paths||[]).forEach((p,pi)=>{const q=p.pts||[],act=o.edit&&o.ap===pi;if(q.length<(act?1:2))return;
  const A=q.map(a=>[o.ox+a[0]*s,o.oy+a[1]*s]),lw=Math.max(2,s*.1),col=p.c||'#ffd24a';
  if(A.length>1){g.save();g.lineCap='round';g.lineJoin='round';g.beginPath();A.forEach((a,i)=>i?g.lineTo(a[0],a[1]):g.moveTo(a[0],a[1]));
   g.strokeStyle='rgba(0,0,0,.6)';g.lineWidth=lw+3;g.stroke();
   g.setLineDash([lw*2,lw*2]);g.lineDashOffset=-((t*lw*5)%(lw*4));g.strokeStyle=col;g.lineWidth=lw;g.stroke();g.restore();
   const a=A[A.length-2],b=A[A.length-1],ah=lw*2.2;g.save();g.translate(b[0],b[1]);g.rotate(Math.atan2(b[1]-a[1],b[0]-a[0]));
   g.beginPath();g.moveTo(ah,0);g.lineTo(-ah*.6,-ah*.8);g.lineTo(-ah*.6,ah*.8);g.closePath();g.fillStyle=col;g.strokeStyle='rgba(0,0,0,.6)';g.lineWidth=1.5;g.fill();g.stroke();g.restore()}
  if(act)A.forEach((a,i)=>{g.beginPath();g.arc(a[0],a[1],Math.max(4,s*.09),0,7);g.fillStyle=i===0?'#5f5':'#fff';g.fill();g.lineWidth=2;g.strokeStyle=col;g.stroke()})})}
/* o: {z, ox, oy, grid, hide:Set типов ('path' и 'door' тоже), marks, t:секунды для анимации, edit, ap:номер активного пути} */
function draw(g,m,o){
 const cv=g.canvas,z=o.z,s=16*z;g.imageSmoothingEnabled=false;g.fillStyle='#07050c';g.fillRect(0,0,cv.width,cv.height);
 const X=x=>Math.round(o.ox+x*s),Y=y=>Math.round(o.oy+y*s);
 for(let y=0;y<m.h;y++){if(Y(y+1)<0||Y(y)>cv.height)continue;for(let x=0;x<m.w;x++){
  if(X(x+1)<0||X(x)>cv.width)continue;const k=x+','+y,v=m.cells[y*m.w+x],c=m._c[v%1000],u=m.under&&m.under[k],cu=u?m._c[u%1000]:null,d=m._d&&m._d[k];if(!c&&!cu&&!d)continue;
  const w=X(x+1)-X(x),hh=Y(y+1)-Y(y);
  if(cu)one(g,cu,u,X(x),Y(y),w,hh);
  if(c)one(g,c,v,X(x),Y(y),w,hh);
  if(d)g.drawImage(d,X(x),Y(y),w,hh)}}
 if(o.grid){g.strokeStyle='rgba(255,255,255,.15)';g.lineWidth=1;g.beginPath();
  for(let x=0;x<=m.w;x++){g.moveTo(X(x)+.5,Y(0));g.lineTo(X(x)+.5,Y(m.h))}
  for(let y=0;y<=m.h;y++){g.moveTo(X(0),Y(y)+.5);g.lineTo(X(m.w),Y(y)+.5)}g.stroke()}
 if(!(o.hide&&o.hide.has('door')))doors(g,m,o,s);
 if(!(o.hide&&o.hide.has('path')))routes(g,m,o,s);
 if(o.marks!==false){g.textAlign='center';g.textBaseline='middle';
  m.markers.forEach(k=>{if(o.hide&&o.hide.has(k.t))return;const r=Math.max(7,s*(k.sz||.5)/2),cx=o.ox+(k.x+.5)*s,cy=o.oy+(k.y+.5)*s;
   g.font=Math.round(r*1.15)+'px system-ui,sans-serif';
   g.beginPath();g.arc(cx,cy,r,0,7);g.fillStyle='rgba(20,12,35,.88)';g.fill();g.lineWidth=Math.max(1.5,r*.12);g.strokeStyle='#9b5cff';g.stroke();
   g.fillStyle='#fff';g.fillText((MT[k.t]||MT.place)[0],cx,cy+1)})}
}
window.MC={MT,COVERS,newMap,cache,strip,draw,decode,defaults,icon,hitPath,onimg:null};
})();
