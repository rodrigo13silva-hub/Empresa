// El Guardián: el cuerpo de Nexus, dibujado por código con el rostro del logo. Sin librerías.
// dibuja(ctx, p, t): los pies van en (0,0), mide cerca de 200 unidades y hacia arriba es negativo. El computador lo dibuja igual en App/Guardian.cs.
// p = { dir: 1|-1, paso: 0..1, fase, ojo: [x,y], habla: 0..1, apunta: null|[x,y], toca: 0..1, aire: 0..1, gesto: ''|'saluda'|'celebra'|'brazos'|'susto'|'escucha'|'piensa', cabeza: Image }
const R='#e3150f',RO='#8d0a08',RC='#ff4a35',N='#0d0a0c',N2='#1d1518',N3='#33211f';
let c;
const P=(pts,f,s=RC,w=1.3)=>{c.beginPath();pts.forEach((p,i)=>i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]));c.closePath();if(f){c.fillStyle=f;c.fill()}if(s){c.strokeStyle=s;c.lineWidth=w;c.lineJoin='round';c.stroke()}};
const luz=(x,y,r,a,col='255,50,30')=>{const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,`rgba(${col},${a})`);g.addColorStop(1,`rgba(${col},0)`);c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r)};
const grad=(y0,y1,a,b)=>{const g=c.createLinearGradient(0,y0,0,y1);g.addColorStop(0,a);g.addColorStop(1,b);return g};
// articulación de dos huesos: devuelve codo y mano; s dice para qué lado dobla
const ik=(ax,ay,bx,by,l1,l2,s)=>{let dx=bx-ax,dy=by-ay,d=Math.hypot(dx,dy)||.01;const m=l1+l2-.5;if(d>m){bx=ax+dx/d*m;by=ay+dy/d*m;dx=bx-ax;dy=by-ay;d=m}
 const k=Math.acos(Math.max(-1,Math.min(1,(l1*l1+d*d-l2*l2)/(2*l1*d)))),a=Math.atan2(dy,dx)+k*s;return[ax+Math.cos(a)*l1,ay+Math.sin(a)*l1,bx,by]};
const hueso=(ax,ay,bx,by,w1,w2,f,s=RC)=>{const a=Math.atan2(by-ay,bx-ax),x=-Math.sin(a),y=Math.cos(a),mx=ax+(bx-ax)*.3,my=ay+(by-ay)*.3,W=Math.max(w1,w2)*1.12;
 P([[ax+x*w1*.7,ay+y*w1*.7],[mx+x*W,my+y*W],[bx+x*w2,by+y*w2],[bx-x*w2,by-y*w2],[mx-x*W,my-y*W],[ax-x*w1*.7,ay-y*w1*.7]],f,s,1.1)};
const parpadeo=t=>{const k=t%4.3;return k<.13?Math.abs(k-.065)/.065:1};

// silueta roja detrás de la cabeza, para que no se pierda en fondos negros
let sil;const borde=im=>{if(sil)return sil;sil=document.createElement('canvas');sil.width=im.naturalWidth;sil.height=im.naturalHeight;const x=sil.getContext('2d');x.drawImage(im,0,0);x.globalCompositeOperation='source-in';x.fillStyle='#ff4a35';x.fillRect(0,0,sil.width,sil.height);return sil};
/* ---------- Guardián: el rostro del logo con cuerpo de armadura ---------- */
function guardian(p,t){
 const w=p.paso,f=p.fase,a=p.aire,res=Math.sin(t*2)*1.2*(1-w),bob=-Math.abs(Math.sin(f))*4*w+res*.5,inc=w*5;
 const cad=-79+bob+(p.gesto=='celebra'?-Math.abs(Math.sin(t*7))*5:0),hom=cad-52;
 const pie=i=>{const q=f+i*Math.PI;return[(i?-13:13)*(1-w*.55)+Math.cos(q)*22*w+(a?(i?-12:10):0),-Math.max(0,Math.sin(q))*13*w-(a?(i?8:20):0)-4]};
 // capa
 const vu=Math.sin(t*2.3)*3+w*Math.sin(f*2)*4,at=-(w*20+a*16);
 P([[-24,hom-2],[24,hom-2],[33+at*.6+vu,-34+bob],[30+at+vu,-13],[21+at+vu*1.2,-24],[13+at-vu,-9],[3+at+vu,-22],[-8+at-vu,-8],[-17+at+vu,-23],[-28+at-vu,-11],[-34+at*.6-vu,-36+bob]],grad(hom,0,'#a30d0a','#2a0405'),'#ff3a26',1.2);
 // piernas
 for(const i of[1,0]){const[fx,fy]=pie(i),hx=(i?-10:10),[kx,ky,ex,ey]=ik(hx,cad,fx,fy-6,36,36,-1);
  hueso(hx,cad,kx,ky,10,7.5,i?N:N2,i?RO:RC);hueso(kx,ky,ex,ey,8.5,6.5,i?RO:R);P([[kx-6,ky-6],[kx+7,ky-7],[kx+8,ky+4],[kx,ky+9],[kx-6,ky+4]],N,RC,1);
  P([[ex-7,ey-3],[ex+6,ey-4],[ex+17,ey+7],[ex+17,ey+10],[ex-9,ey+10]],N2)}
 // brazos: apunta el que queda adelante
 const brazo=(i,del)=>{const hx=i?-29:29,hy=hom+7;let mx=hx+(i?-9:9)-Math.cos(f+i*Math.PI)*18*w,my=hom+56-Math.abs(Math.cos(f))*6*w+res,s=i?1:-1;
  if(p.gesto=='brazos'&&!p.apunta){mx=i?16:-16;my=hom+(i?27:31)}
  if(p.gesto=='saluda'&&!i&&!p.apunta){mx=hx+17+Math.sin(t*9)*7;my=hom-38;s=1}
  if(p.gesto=='celebra'){mx=hx+(i?-13:13);my=hom-42+Math.sin(t*7+i)*5;s=i?-1:1}
  if(p.gesto=='susto'){mx=hx+(i?-22:22)+Math.sin(t*20+i)*3;my=hom-22;s=i?-1:1}
  if(p.gesto=='escucha'&&!i&&!p.apunta){mx=32;my=hom-40+Math.sin(t*3)*1.5;s=1}
  if(p.gesto=='piensa'&&!i&&!p.apunta){mx=10;my=hom-12+Math.sin(t*2)*1.5;s=1}
  if(p.apunta&&!i){const g=Math.atan2(p.apunta[1]-hy,p.apunta[0]-hx),l=44+p.toca*13;mx=hx+Math.cos(g)*l;my=hy+Math.sin(g)*l;s=p.apunta[1]>hy?-1:1}
  const[ex,ey,gx,gy]=ik(hx,hy,mx,my,29,29,s);hueso(hx,hy,ex,ey,7.5,6,N2,del?RC:RO);hueso(ex,ey,gx,gy,8.5,5.5,del?R:RO);
  const g=Math.atan2(gy-ey,gx-ex);c.save();c.translate(gx,gy);c.rotate(g);
  if(p.apunta&&!i){P([[-2,-5.5],[7,-5.5],[8,-2.5],[20,-2],[20,1],[8,1.5],[7,6],[-2,5.5]],N2);luz(21,0,13,.9)}else{P([[-2,-5.5],[8,-5.5],[11,0],[8,5.5],[-2,5.5]],N2);if(p.gesto!='brazos')for(const k of[-4,0,4])P([[8,k-1.4],[15,k*.8],[8,k+1.4]],N3,null)}
  c.restore()};
 if(p.gesto!='brazos')brazo(1,0);
 // torso
 c.save();c.translate(0,cad);c.rotate(inc*Math.PI/180);c.translate(0,-cad);
 P([[-13,cad-12],[13,cad-12],[15,cad+2],[6,cad+13],[-6,cad+13],[-15,cad+2]],N2);P([[-6,cad-6],[6,cad-6],[0,cad+11]],R,null);
 P([[-31,hom],[31,hom],[27,hom+20],[14,hom+42],[-14,hom+42],[-27,hom+20]],grad(hom,hom+42,'#2c1c1e',N));
 P([[-27,hom+3],[-4,hom+5],[-4,hom+22],[-20,hom+24]],grad(hom,hom+24,'#ff2a1b',RO),RC,1);P([[27,hom+3],[4,hom+5],[4,hom+22],[20,hom+24]],grad(hom,hom+24,'#d3140e','#6b0706'),RC,1);
 for(const y of[28,34])P([[-10,hom+y],[10,hom+y],[8,hom+y+4],[-8,hom+y+4]],N3,RO,.8);
 luz(0,hom+14,17,.55+.25*Math.sin(t*2.4)+.3*p.habla);c.fillStyle='#ffb09c';c.beginPath();c.arc(0,hom+14,3.4,0,7);c.fill();
 c.restore();
 for(const i of[-1,1])P([[i*20,hom-7],[i*37,hom-5],[i*46,hom+7],[i*38,hom+17],[i*25,hom+11]],i>0?grad(hom-7,hom+17,'#ff3524',RO):RO);
 if(p.gesto=='brazos')brazo(1,0);brazo(0,1);
 // cabeza: la misma del logo
 const hw=53,hh=83,hy=hom-hh+9+res*.6,ox=p.ojo[0]*2.2;c.save();c.translate(ox+inc*.7,hy+hh);c.rotate(((p.gesto=='saluda'?Math.sin(t*4)*4:p.gesto=='escucha'?7:p.gesto=='piensa'?-5:0)+p.ojo[0]*3)*Math.PI/180);
 P([[-9,-10],[9,-10],[12,6],[-12,6]],N2,RO,1);
 if(p.cabeza&&p.cabeza.complete&&p.cabeza.naturalWidth){const q=borde(p.cabeza);for(const[x,y]of[[-1.2,0],[1.2,0],[0,-1.3],[0,1]])c.drawImage(q,-hw/2+x,-hh+y,hw,hh);c.drawImage(p.cabeza,-hw/2,-hh,hw,hh)}
 const b=parpadeo(t);for(const x of[-13,12]){luz(x,-hh*.543,9,(.35+.4*b+(p.gesto=='susto'||p.gesto=='escucha'?.35:0)))}
 if(p.habla)for(let i=0;i<9;i++){const k=1-Math.abs(i-4)/5,v=1+p.habla*9*k*Math.abs(Math.sin(t*(9+i*1.9)+i*2));c.fillStyle='#ff8c70';c.fillRect(-10.5+i*2.5,-hh*.19-v/2,1.6,v)}
 c.restore()}


// Ondas de voz a los lados de la cabeza: entran cuando escucha y salen cuando habla.
function ondas(p, t) {
  const hears = p.gesto === 'escucha';
  const k = hears ? 1 : p.habla;
  if (k < 0.05) return;
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
    const u = ((t * (hears ? -0.9 : 1.1) + i / 3) % 1 + 1) % 1;
    c.beginPath();
    c.arc(side * 20, -168, 20 + u * 26, side > 0 ? -0.6 : Math.PI - 0.6, side > 0 ? 0.6 : Math.PI + 0.6);
    c.strokeStyle = `rgba(255,110,85,${(Math.sin(u * Math.PI) * 0.85 * k).toFixed(3)})`;
    c.lineWidth = 3;
    c.stroke();
  }
}
export const ANCHO = 104;
export const ALTO = 212;
export function dibuja(x, p, t) {
  c = x;
  c.save();
  if (p.dir < 0) { c.scale(-1, 1); p = { ...p, ojo: [-p.ojo[0], p.ojo[1]], apunta: p.apunta && [-p.apunta[0], p.apunta[1]] }; }
  guardian({ dir: 1, paso: 0, fase: 0, ojo: [0, 0], habla: 0, toca: 0, aire: 0, gesto: '', apunta: null, ...p }, t);
  ondas(p, t);
  c.restore();
}
