/* Game Boy / Game Boy Color emulator core with a sound-register recorder. */
class GB{
  constructor(rom,opts={}){
    this.rom=rom;this.gbs=opts.gbs||null;this.cgb=!this.gbs&&!!(rom[0x143]&0x80);
    const t=this.gbs?0x19:rom[0x147];
    this.mbc=this.gbs?6:t===0?0:t<4?1:t<7?2:t>=0xF&&t<0x14?3:t>=0x19&&t<0x1F?5:t===0xFF?7:t<0xA?0:5;
    this.banks=Math.max(2,Math.ceil(rom.length/0x4000));
    this.ram=new Uint8Array(0x20000);this.wram=new Uint8Array(0x8000);this.vram=new Uint8Array(0x4000);this.oam=new Uint8Array(160);this.hram=new Uint8Array(127);this.io=new Uint8Array(128);
    this.romB=1;this.ramB=0;this.ramOn=this.gbs?1:0;this.mode1=0;this.hi=0;this.wb=1;this.vb=0;this.dbl=0;
    this.a=this.cgb?0x11:1;this.fz=1;this.fn=0;this.fh=1;this.fc=1;this.b=0;this.c=0x13;this.d=0;this.e=0xD8;this.h=1;this.l=0x4D;this.sp=0xFFFE;this.pc=0x100;
    this.ime=0;this.eiD=0;this.halt=0;this.ie=0;this.ifr=1;this.div=0xAB00;this.tim=0;this.cyc=0;
    this.dot=0;this.ly=0;this.mode=2;this.wl=0;this.lcdOff=0;this.statL=0;this.joy=0;this.frame=0;this.vbl=false;
    this.fb=new Uint32Array(160*144).fill(0xFFFFFFFF);this.prio=new Uint8Array(160);this.bgp=new Uint8Array(64).fill(255);this.obp=new Uint8Array(64);
    this.hdma={src:0,dst:0,len:0,on:0};this.apu=new APU(this,opts.rate||0);this.log=[];this.rec=false;this.draw=opts.draw!==false;
    this.io[0x40]=0x91;this.io[0x47]=0xFC;this.io[0x48]=this.io[0x49]=0xFF;
    for(const[k,v]of[[0x26,0x80],[0x25,0xF3],[0x24,0x77]])this.apu.write(k,v);
    this.apu.on=1;
  }
  rd(a){
    if(a<0x4000){if(this.mbc===1&&this.mode1)return this.rom[((this.hi<<5)%this.banks)*0x4000+a]??255;return this.rom[a]??255}
    if(a<0x8000)return this.rom[this.romB%this.banks*0x4000+a-0x4000]??255;
    if(a<0xA000)return this.vram[this.vb*0x2000+a-0x8000];
    if(a<0xC000){if(!this.ramOn)return 255;if(this.mbc===2)return this.ram[a&511]|0xF0;if(this.mbc===3&&this.ramB>7)return 0;return this.ram[this.rb()*0x2000+a-0xA000]}
    if(a<0xD000)return this.wram[a-0xC000];
    if(a<0xE000)return this.wram[this.wb*0x1000+a-0xD000];
    if(a<0xFE00)return this.rd(a-0x2000);
    if(a<0xFEA0)return this.oam[a-0xFE00];
    if(a<0xFF00)return 0;
    if(a>=0xFF80)return a===0xFFFF?this.ie:this.hram[a-0xFF80];
    a&=127;
    switch(a){
      case 0:{const p=this.io[0]&0x30;let v=15;if(!(p&16))v&=~(this.joy&15);if(!(p&32))v&=~(this.joy>>4);return 0xC0|p|v&15}
      case 1:return 0;case 2:return 0x7E;
      case 4:return this.div>>8;case 0xF:return this.ifr|0xE0;
      case 0x41:return this.io[0x41]&0x78|0x80|(this.ly===this.io[0x45]?4:0)|(this.io[0x40]&0x80?this.mode:0);
      case 0x44:return this.ly;
      case 0x4D:return this.cgb?this.dbl<<7|this.io[0x4D]&1|0x7E:255;case 0x4F:return this.cgb?this.vb|0xFE:255;
      case 0x55:return this.cgb?(this.hdma.on?this.hdma.len:0xFF):255;
      case 0x69:return this.bgp[this.io[0x68]&63];case 0x6B:return this.obp[this.io[0x6A]&63];
      case 0x70:return this.cgb?this.wb|0xF8:255}
    if(a>=0x10&&a<0x40)return this.apu.read(a);
    return a>=0x4C?255:this.io[a]}
  rb(){return this.mbc===1?(this.mode1?this.hi:0):this.mbc===3?this.ramB&7:this.ramB&15}
  wr(a,v){
    if(a<0x8000){const m=this.mbc;
      if(m===1){if(a<0x2000)this.ramOn=(v&15)===10;else if(a<0x4000)this.lo=v&31||1;else if(a<0x6000)this.hi=v&3;else this.mode1=v&1;this.romB=(this.lo||1)|this.hi<<5}
      else if(m===2){if(a<0x4000){if(a&0x100)this.romB=v&15||1;else this.ramOn=(v&15)===10}}
      else if(m===3){if(a<0x2000)this.ramOn=(v&15)===10;else if(a<0x4000)this.romB=v&(this.banks>128?255:127)||1;else if(a<0x6000)this.ramB=v}
      else if(m===5){if(a<0x2000)this.ramOn=(v&15)===10;else if(a<0x3000)this.romB=this.romB&256|v;else if(a<0x4000)this.romB=this.romB&255|(v&1)<<8;else if(a<0x6000)this.ramB=v&15}
      else if(m===6){if(a>=0x2000&&a<0x4000)this.romB=v||1}
      else if(m===7){if(a<0x2000)this.ramOn=1;else if(a<0x4000)this.romB=v&63||1;else if(a<0x6000)this.ramB=v&15}
      return}
    if(a<0xA000){this.vram[this.vb*0x2000+a-0x8000]=v;return}
    if(a<0xC000){if(this.ramOn&&!(this.mbc===3&&this.ramB>7)){if(this.mbc===2)this.ram[a&511]=v&15;else this.ram[this.rb()*0x2000+a-0xA000]=v}return}
    if(a<0xD000){this.wram[a-0xC000]=v;return}
    if(a<0xE000){this.wram[this.wb*0x1000+a-0xD000]=v;return}
    if(a<0xFE00){this.wr(a-0x2000,v);return}
    if(a<0xFEA0){this.oam[a-0xFE00]=v;return}
    if(a<0xFF00)return;
    if(a>=0xFF80){if(a===0xFFFF)this.ie=v;else this.hram[a-0xFF80]=v;return}
    a&=127;
    if(a>=0x10&&a<0x40){this.apu.write(a,v);return}
    switch(a){
      case 2:this.io[2]=v;if((v&0x81)===0x81)this.ser=8192;return;
      case 1:this.sb=v;return;
      case 4:this.div=0;return;case 0xF:this.ifr=v&31;return;
      case 0x40:{const was=this.io[0x40];this.io[0x40]=v;if(was&0x80&&!(v&0x80)){this.ly=0;this.dot=0;this.mode=0}else if(!(was&0x80)&&v&0x80){this.dot=0;this.ly=0;this.mode=2;this.wl=0;this.stat()}return}
      case 0x41:this.io[0x41]=v&0x78;this.stat();return;
      case 0x45:this.io[0x45]=v;this.stat();return;
      case 0x44:return;
      case 0x46:for(let i=0;i<160;i++)this.oam[i]=this.rd((v<<8)+i);this.io[0x46]=v;return;
      case 0x4F:if(this.cgb)this.vb=v&1;return;
      case 0x55:if(this.cgb)this.dma(v);return;
      case 0x69:this.bgp[this.io[0x68]&63]=v;if(this.io[0x68]&128)this.io[0x68]=128|(this.io[0x68]+1&63);return;
      case 0x6B:this.obp[this.io[0x6A]&63]=v;if(this.io[0x6A]&128)this.io[0x6A]=128|(this.io[0x6A]+1&63);return;
      case 0x70:if(this.cgb)this.wb=v&7||1;return}
    this.io[a]=v}
  dma(v){const h=this.hdma,io=this.io;
    if(h.on&&!(v&128)){h.on=0;h.len|=128;return}
    h.src=(io[0x51]<<8|io[0x52])&0xFFF0;h.dst=(io[0x53]<<8|io[0x54])&0x1FF0;h.len=v&127;
    if(v&128)h.on=1;else{while(1){this.dma16();if(h.len===0)break;h.len--}h.len=0xFF;h.on=0}}
  dma16(){const h=this.hdma;for(let i=0;i<16;i++){this.vram[this.vb*0x2000+(h.dst&0x1FFF)]=this.rd(h.src);h.src=h.src+1&65535;h.dst++}}
  stat(){const s=this.io[0x41],on=this.io[0x40]&0x80;const l=on&&((s&64&&this.ly===this.io[0x45])||(s&32&&this.mode===2)||(s&16&&this.mode===1)||(s&8&&this.mode===0))?1:0;if(l&&!this.statL)this.ifr|=2;this.statL=l}
  tick(c){ // c = CPU clocks
    this.div=this.div+c&0xFFFF;const tac=this.io[7];
    if(tac&4){const p=[1024,16,64,256][tac&3];this.tim+=c;while(this.tim>=p){this.tim-=p;if(this.io[5]===255){this.io[5]=this.io[6];this.ifr|=4}else this.io[5]++}}
    if(this.ser>0){this.ser-=c;if(this.ser<=0){this.serOut=(this.serOut||'')+String.fromCharCode(this.sb);this.io[2]&=127;this.ifr|=8}}
    const n=this.dbl?c>>1:c;this.cyc+=n;this.apu.run(n);
    this.dot+=n;
    if(!(this.io[0x40]&0x80)){if(this.dot>=70224){this.dot-=70224;this.endFrame()}return}
    if(this.ly<144){
      if(this.mode===2&&this.dot>=80){this.mode=3;this.stat()}
      if(this.mode===3&&this.dot>=252){this.mode=0;if(this.draw)this.line();if(this.hdma.on){this.dma16();if(this.hdma.len--===0)this.hdma.on=0}this.stat()}
    }
    if(this.dot>=456){this.dot-=456;this.ly++;
      if(this.ly===144){this.mode=1;this.ifr|=1;this.wl=0;this.endFrame()}
      else if(this.ly>153){this.ly=0;this.mode=2}
      else if(this.ly<144)this.mode=2;
      this.stat()}
  }
  endFrame(){this.vbl=true;this.frame++;if(this.rec)this.log.push(this.apu.snap())}
  line(){
    const io=this.io,lc=io[0x40],y=this.ly,fb=this.fb,o=y*160,V=this.vram,cg=this.cgb,pr=this.prio;
    const G=[0xFFD0F8E0,0xFF70C088,0xFF566834,0xFF201808];
    const col=(P,i)=>{const v=P[i]|P[i+1]<<8,r=v&31,g=v>>5&31,b=v>>10&31;return 0xFF000000|(b<<3|b>>2)<<16|(g<<3|g>>2)<<8|(r<<3|r>>2)};
    const bg=(x0,x1,map,py,sx)=>{const row=(py>>3&31)*32;for(let x=x0;x<x1;x++){const px=x+sx&255,m=map+row+(px>>3),t=V[m],at=cg?V[m+0x2000]:0;let ty=py&7;if(at&64)ty=7-ty;
        const ad=(lc&16?t*16:0x1000+(t<<24>>24)*16)+ty*2+(at&8?0x2000:0),bit=at&32?px&7:7-(px&7),c=V[ad]>>bit&1|(V[ad+1]>>bit&1)<<1;
        pr[x]=c?(at&128?2:1):0;fb[o+x]=cg?col(this.bgp,(at&7)*8+c*2):G[io[0x47]>>c*2&3]}};
    if(lc&1||cg){bg(0,160,lc&8?0x1C00:0x1800,y+io[0x42]&255,io[0x43]);
      if(lc&32&&y>=io[0x4A]&&io[0x4B]<167){const wx=io[0x4B]-7;bg(Math.max(0,wx),160,lc&64?0x1C00:0x1800,this.wl++,-wx)}}
    else{pr.fill(0);fb.fill(G[0],o,o+160)}
    if(lc&2){const H=lc&4?16:8,S=[];for(let i=0;i<160&&S.length<10;i+=4){const sy=this.oam[i]-16;if(y>=sy&&y<sy+H)S.push(i)}
      if(!cg)S.sort((a,b)=>this.oam[a+1]-this.oam[b+1]||a-b);
      for(let k=S.length-1;k>=0;k--){const i=S[k],sx=this.oam[i+1]-8,f=this.oam[i+3];let t=this.oam[i+2],ty=y-this.oam[i]+16;if(H===16)t&=254;if(f&64)ty=H-1-ty;
        const ad=t*16+ty*2+(cg&&f&8?0x2000:0);
        for(let x=0;x<8;x++){const X=sx+x;if(X<0||X>159)continue;const bit=f&32?x:7-x,c=V[ad]>>bit&1|(V[ad+1]>>bit&1)<<1;if(!c)continue;
          if(cg?lc&1&&pr[X]&&(pr[X]===2||f&128):f&128&&pr[X])continue;
          fb[o+X]=cg?col(this.obp,(f&7)*8+c*2):G[io[f&16?0x49:0x48]>>c*2&3]}}}
  }
  // ---- CPU
  im(){const v=this.rd(this.pc);this.pc=this.pc+1&65535;return v}
  im16(){const l=this.im();return l|this.im()<<8}
  push(v){this.sp=this.sp-1&65535;this.wr(this.sp,v>>8);this.sp=this.sp-1&65535;this.wr(this.sp,v&255)}
  pop(){const l=this.rd(this.sp);this.sp=this.sp+1&65535;const h=this.rd(this.sp);this.sp=this.sp+1&65535;return h<<8|l}
  g(i){switch(i){case 0:return this.b;case 1:return this.c;case 2:return this.d;case 3:return this.e;case 4:return this.h;case 5:return this.l;case 6:return this.rd(this.h<<8|this.l);default:return this.a}}
  s(i,v){switch(i){case 0:this.b=v;break;case 1:this.c=v;break;case 2:this.d=v;break;case 3:this.e=v;break;case 4:this.h=v;break;case 5:this.l=v;break;case 6:this.wr(this.h<<8|this.l,v);break;default:this.a=v}}
  rp(i){return i===0?this.b<<8|this.c:i===1?this.d<<8|this.e:i===2?this.h<<8|this.l:this.sp}
  srp(i,v){v&=65535;if(i===0){this.b=v>>8;this.c=v&255}else if(i===1){this.d=v>>8;this.e=v&255}else if(i===2){this.h=v>>8;this.l=v&255}else this.sp=v}
  f(){return this.fz<<7|this.fn<<6|this.fh<<5|this.fc<<4}
  alu(op,v){const a=this.a;let r;switch(op){
    case 0:case 1:{const c=op&&this.fc;r=a+v+c;this.fh=(a&15)+(v&15)+c>15?1:0;this.fc=r>255?1:0;this.fn=0;this.a=r&=255;this.fz=r?0:1;break}
    case 2:case 3:case 7:{const c=op===3?this.fc:0;r=a-v-c;this.fh=(a&15)-(v&15)-c<0?1:0;this.fc=r<0?1:0;this.fn=1;r&=255;this.fz=r?0:1;if(op<4)this.a=r;break}
    case 4:this.a=r=a&v;this.fz=r?0:1;this.fn=0;this.fh=1;this.fc=0;break;
    case 5:this.a=r=a^v;this.fz=r?0:1;this.fn=this.fh=this.fc=0;break;
    case 6:this.a=r=a|v;this.fz=r?0:1;this.fn=this.fh=this.fc=0}}
  cc(i){return i===0?!this.fz:i===1?this.fz:i===2?!this.fc:this.fc}
  step(){
    const q=this.ie&this.ifr&31;
    if(q){if(this.halt)this.halt=0;if(this.ime){this.ime=0;for(let i=0;i<5;i++)if(q>>i&1){this.ifr&=~(1<<i);this.push(this.pc);this.pc=0x40+i*8;break}return 20}}
    if(this.halt)return 4;
    if(this.eiD){this.eiD=0;this.ime=1}
    const o=this.im(),x=o>>6,y=o>>3&7,z=o&7;
    if(x===1){if(o===0x76){this.halt=1;return 4}this.s(y,this.g(z));return y===6||z===6?8:4}
    if(x===2){this.alu(y,this.g(z));return z===6?8:4}
    if(x===0)switch(z){
      case 0:if(y===0)return 4;
        if(y===1){const a=this.im16();this.wr(a,this.sp&255);this.wr(a+1&65535,this.sp>>8);return 20}
        if(y===2){this.im();if(this.cgb&&this.io[0x4D]&1){this.dbl^=1;this.io[0x4D]=0}this.div=0;return 4}
        {const d=this.im()<<24>>24;if(y===3||this.cc(y-4)){this.pc=this.pc+d&65535;return 12}return 8}
      case 1:if(y&1){const v=this.rp(y>>1),h=this.rp(2),r=h+v;this.fn=0;this.fh=(h&4095)+(v&4095)>4095?1:0;this.fc=r>65535?1:0;this.srp(2,r);return 8}this.srp(y>>1,this.im16());return 12;
      case 2:{const p=y>>1,a=p<2?this.rp(p):this.rp(2);if(p===2)this.srp(2,a+1);if(p===3)this.srp(2,a-1);if(y&1)this.a=this.rd(a);else this.wr(a,this.a);return 8}
      case 3:this.srp(y>>1,this.rp(y>>1)+(y&1?-1:1));return 8;
      case 4:{const v=this.g(y)+1&255;this.s(y,v);this.fz=v?0:1;this.fn=0;this.fh=v&15?0:1;return y===6?12:4}
      case 5:{const v=this.g(y)-1&255;this.s(y,v);this.fz=v?0:1;this.fn=1;this.fh=(v&15)===15?1:0;return y===6?12:4}
      case 6:this.s(y,this.im());return y===6?12:8;
      default:switch(y){
        case 4:{let a=this.a,c=this.fc;if(!this.fn){if(this.fh||(a&15)>9){if(c||a>0x99){a+=0x60;c=1}a+=6}else if(c||a>0x99){a+=0x60;c=1}}else{if(c)a-=0x60;if(this.fh)a-=6}a&=255;this.a=a;this.fz=a?0:1;this.fh=0;this.fc=c;return 4}
        case 5:this.a^=255;this.fn=this.fh=1;return 4;case 6:this.fc=1;this.fn=this.fh=0;return 4;case 7:this.fc^=1;this.fn=this.fh=0;return 4;
        default:this.a=this.rot(y,this.a);this.fz=0;return 4}}
    switch(z){
      case 0:if(y<4){if(this.cc(y)){this.pc=this.pop();return 20}return 8}
        if(y===4){this.wr(0xFF00+this.im(),this.a);return 12}if(y===6){this.a=this.rd(0xFF00+this.im());return 12}
        {const d=this.im(),s=this.sp;this.fz=this.fn=0;this.fh=(s&15)+(d&15)>15?1:0;this.fc=(s&255)+d>255?1:0;const r=s+(d<<24>>24)&65535;if(y===5){this.sp=r;return 16}this.srp(2,r);return 12}
      case 1:if(!(y&1)){const v=this.pop();if(y===6){this.a=v>>8;this.fz=v>>7&1;this.fn=v>>6&1;this.fh=v>>5&1;this.fc=v>>4&1}else this.srp(y>>1,v);return 12}
        if(y===1){this.pc=this.pop();return 16}if(y===3){this.pc=this.pop();this.ime=1;return 16}if(y===5){this.pc=this.rp(2);return 4}this.sp=this.rp(2);return 8;
      case 2:if(y<4){const a=this.im16();if(this.cc(y)){this.pc=a;return 16}return 12}
        if(y===4){this.wr(0xFF00+this.c,this.a);return 8}if(y===6){this.a=this.rd(0xFF00+this.c);return 8}
        {const a=this.im16();if(y===5)this.wr(a,this.a);else this.a=this.rd(a);return 16}
      case 3:if(y===0){this.pc=this.im16();return 16}
        if(y===1){const c=this.im(),r=c&7,n=c>>3&7,k=c>>6;let v=this.g(r);
          if(k===0)v=this.rot(n,v),this.s(r,v);else if(k===1){this.fz=v>>n&1?0:1;this.fn=0;this.fh=1;return r===6?12:8}else this.s(r,k===2?v&~(1<<n):v|1<<n);return r===6?16:8}
        if(y===6){this.ime=0;this.eiD=0}else if(y===7)this.eiD=1;return 4;
      case 4:if(y<4){const a=this.im16();if(this.cc(y)){this.push(this.pc);this.pc=a;return 24}return 12}return 4;
      case 5:if(!(y&1)){this.push(y===6?this.a<<8|this.f():this.rp(y>>1));return 16}if(y===1){const a=this.im16();this.push(this.pc);this.pc=a;return 24}return 4;
      case 6:this.alu(y,this.im());return 8;
      default:this.push(this.pc);this.pc=y*8;return 16}
  }
  rot(n,v){let c,r;switch(n){case 0:c=v>>7;r=v<<1|c;break;case 1:c=v&1;r=v>>1|c<<7;break;case 2:c=v>>7;r=v<<1|this.fc;break;case 3:c=v&1;r=v>>1|this.fc<<7;break;case 4:c=v>>7;r=v<<1;break;case 5:c=v&1;r=v>>1|v&128;break;case 6:c=0;r=v>>4|v<<4;break;default:c=v&1;r=v>>1}r&=255;this.fc=c;this.fz=r?0:1;this.fn=this.fh=0;return r}
  runFrame(){this.vbl=false;let g=0;while(!this.vbl&&g++<200000)this.tick(this.step())}
}
/* ---- APU: enough state for sound output and for reading notes back ---- */
const DUTY=[[0,0,0,0,0,0,0,1],[1,0,0,0,0,0,0,1],[1,0,0,0,0,1,1,1],[0,1,1,1,1,1,1,0]];
const RMASK=[0x80,0x3F,0,0xFF,0xBF,0xFF,0x3F,0,0xFF,0xBF,0x7F,0xFF,0x9F,0xFF,0xBF,0xFF,0xFF,0,0,0xBF,0,0,0x70];
class APU{
  constructor(gb,rate){this.gb=gb;this.r=new Uint8Array(0x30);this.on=0;this.rate=rate;this.acc=0;this.buf=[];this.fs=0;this.fsc=0;
    this.ch=[0,1,2,3].map(()=>({on:0,dac:0,len:0,f:0,vol:0,et:0,trig:0,ph:0,pt:0,sf:0,st:0,se:0}));this.lfsr=0x7FFF;this.nt=0;this.hp=0;this.hpr=0}
  read(a){a-=0x10;if(a===0x16){let v=this.on<<7|0x70;this.ch.forEach((c,i)=>v|=c.on<<i);return v}if(a>=0x20)return this.r[a];return a<RMASK.length?this.r[a]|RMASK[a]:255}
  write(a,v){a-=0x10;const r=this.r,C=this.ch;
    if(a===0x16){const n=v>>7;if(this.on&&!n){for(let i=0;i<0x16;i++)r[i]=0;C.forEach(c=>{c.on=0;c.dac=0})}this.on=n;return}
    if(a>=0x20){r[a]=v;return}if(!this.on)return;r[a]=v;
    const i=a/5|0,k=a%5;if(i>3)return;const c=C[i],o=i*5;
    if(k===1)c.len=i===2?256-v:64-(v&63);
    if(i===2?k===0:k===2){c.dac=i===2?v>>7:v&0xF8?1:0;if(!c.dac)c.on=0}
    if(k===3||k===4)c.f=r[o+3]|(r[o+4]&7)<<8;
    if(k===4&&v&128){c.on=c.dac;c.trig=1;if(!c.len)c.len=i===2?256:64;
      if(i!==2){c.vol=r[o+2]>>4;c.et=r[o+2]&7||8}else c.ph=0;
      if(i===3)this.lfsr=0x7FFF;
      if(i===0){c.sf=c.f;c.st=r[0]>>4&7||8;c.se=(r[0]&0x77)?1:0;if(r[0]&7)this.sweep(c,0)}}}
  sweep(c,w){const s=this.r[0]&7,d=c.sf>>s,n=this.r[0]&8?c.sf-d:c.sf+d;if(n>2047){c.on=0;return}if(w&&s){c.sf=n;c.f=n;this.r[3]=n&255;this.r[4]=this.r[4]&0xF8|n>>8;const m=this.r[0]&8?n-(n>>s):n+(n>>s);if(m>2047)c.on=0}}
  frameSeq(){const s=this.fs=this.fs+1&7,C=this.ch,r=this.r;
    if(!(s&1))for(let i=0;i<4;i++)if(r[i*5+4]&64&&C[i].len>0&&--C[i].len===0)C[i].on=0;
    if((s&3)===2){const c=C[0];if(c.se&&--c.st<=0){const p=r[0]>>4&7;c.st=p||8;if(p)this.sweep(c,1)}}
    if(s===7)for(const i of[0,1,3]){const c=C[i],e=r[i*5+2],p=e&7;if(p&&--c.et<=0){c.et=p;if(e&8){if(c.vol<15)c.vol++}else if(c.vol>0)c.vol--}}}
  run(n){this.fsc+=n;while(this.fsc>=8192){this.fsc-=8192;this.frameSeq()}
    if(this.rate){this.acc+=n*this.rate;while(this.acc>=4194304){this.acc-=4194304;this.sample(4194304/this.rate)}}}
  sample(dt){const C=this.ch,r=this.r,pan=r[0x15];let L=0,R=0;
    if(this.on)for(let i=0;i<4;i++){const c=C[i];if(!c.on)continue;let v;
      if(i<2){c.ph=(c.ph+dt/((2048-c.f)*32))%1;v=DUTY[r[i*5+1]>>6][c.ph*8|0]*c.vol}
      else if(i===2){c.ph=(c.ph+dt/((2048-c.f)*64))%1;const p=c.ph*32|0,b=r[0x20+(p>>1)],l=r[12]>>5&3;v=l?(p&1?b&15:b>>4)>>l-1:0}
      else{const p=r[0x12],d=((p&7)?(p&7)*16:8)<<(p>>4);this.nt+=dt;let g=0;while(this.nt>=d&&g++<64){this.nt-=d;const x=(this.lfsr^this.lfsr>>1)&1;this.lfsr=this.lfsr>>1|x<<14;if(p&8)this.lfsr=this.lfsr&~64|x<<6}if(g>63)this.nt=0;v=this.lfsr&1?0:c.vol}
      v=v/7.5-1;if(pan>>i&1)R+=v;if(pan>>i+4&1)L+=v}
    const m=r[0x14],l=L*((m>>4&7)+1)/40,q=R*((m&7)+1)/40;this.hp+=(l-this.hp)*.004;this.hpr+=(q-this.hpr)*.004;this.buf.push(l-this.hp,q-this.hpr)}
  snap(){const C=this.ch,r=this.r,o=new Array(4),pan=r[0x15];
    for(let i=0;i<4;i++){const c=C[i],a=this.on&&c.on&&(pan>>i|pan>>i+4)&1&&(r[0x14]&0x77);let vol=i===2?[0,15,8,4][r[12]>>5&3]:c.vol;
      o[i]=a?{f:i===3?r[0x12]:c.f,vol,trig:c.trig,env:i===2?0:r[i*5+2],duty:i<2?r[i*5+1]>>6:0}:null;c.trig=0}
    return o}
}
/* ---- GBS player on top of the same core ---- */
function gbsOpen(file){const h=o=>file[o]|file[o+1]<<8,load=h(6),g={init:h(8),play:h(10),sp:h(12),tma:file[14],tac:file[15],load};
  const rom=new Uint8Array(Math.ceil((load+file.length-0x70)/0x4000)*0x4000+0x4000);rom.set(file.subarray(0x70),load);
  for(let i=0;i<8;i++){rom[i*8]=0xC3;rom[i*8+1]=(load+i*8)&255;rom[i*8+2]=load+i*8>>8}
  return{rom,g}}
function gbsRecord(file,song,maxFrames,onFrame){
  const{rom,g}=gbsOpen(file),gb=new GB(rom,{gbs:g,draw:false});gb.a=song;gb.sp=g.sp;gb.io[0x40]=0;
  const RET=0xFEA0; // sentinel return address
  const call=(pc,max)=>{gb.push(RET);gb.pc=pc;let n=0;while(gb.pc!==RET&&n<max){const c=gb.halt?4:gb.step();gb.halt=0;gb.tick(c);n+=c}return n};
  gb.io[6]=g.tma;gb.io[7]=0;call(g.init,4e6);
  let per=70224;if(g.tac&4){per=[1024,16,64,256][g.tac&3]*(256-g.tma);if(g.tac&128)per/=2}
  gb.log=[];let owed=0;const fps=4194304/per;
  for(let i=0;i<maxFrames;i++){gb.apu.ch.forEach(c=>c.trig=0);const used=call(g.play,per*4);const left=per-used;if(left>0){gb.apu.run(left)}gb.log.push(gb.apu.snap());if(onFrame&&onFrame(gb.log,i))break}
  return{log:gb.log,fps}}
