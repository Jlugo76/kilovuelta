// Kilovuelta · Luxray Mini y Kia EV3. La batería ilustrada indica actividad.
;(()=>{
"use strict"
// Hora civil del dispositivo. Perfil solar aproximado de Madrid, sin geolocalización.
function lightAt(date){
  const year=date.getFullYear(),month=date.getMonth()
  const day=(Date.UTC(year,month,date.getDate())-Date.UTC(year,0,0))/86400000
  const rad=Math.PI/180
  const tilt=23.44*rad*Math.sin(2*Math.PI*(day-81)/365.24)
  const lat=40.42*rad
  const halfDay=4*Math.acos((Math.sin(-.833*rad)-Math.sin(lat)*Math.sin(tilt))/(Math.cos(lat)*Math.cos(tilt)))/rad
  const b=2*Math.PI*(day-81)/364
  const equation=9.87*Math.sin(2*b)-7.53*Math.cos(b)-1.5*Math.sin(b)
  const standard=Math.max(new Date(year,0,1).getTimezoneOffset(),new Date(year,6,1).getTimezoneOffset())
  const noon=795+standard-date.getTimezoneOffset()-equation
  const rise=noon-halfDay,set=noon+halfDay
  const mins=date.getHours()*60+date.getMinutes()
  const season=Math.floor(((month+1)%12)/3)
  const phase=mins<rise-35||mins>=set+35?0:mins<rise+45?3:mins>=set-45?1:2
  return {phase,season,day}
}
const names=["Noche","Atardecer","Día","Amanecer"]
const navy="#08142d",ice="#affaff",white="#f8ffff",gold="#ffdb67"
// Noche, atardecer, día y amanecer. Cada estación tiene su propio cielo y vegetación.
const landscapes=[
  [ // Invierno
    ["#0b0e35","#1c2366","#264794","#4b83cb","#62cde6","#2c568d","#112c59","#071f3e","#376398","#1e3763"],
    ["#5361b4","#9578d0","#f58da6","#ffb483","#ffdf98","#b370a3","#613f82","#32265e","#cc789f","#57386f"],
    ["#679ed7","#8bc2e8","#bcdff0","#ffe5bd","#ffda96","#a6bfda","#6689ae","#2f526e","#a7d6ea","#7392ab"],
    ["#7865aa","#a07cc9","#efabc5","#ffc39e","#ffe3b9","#9a8abd","#545882","#343d68","#d09dc3","#696093"]
  ],
  [ // Primavera
    ["#14103d","#282565","#463e89","#806baa","#be9fd8","#534d8b","#303969","#13284c","#715995","#323460"],
    ["#6061ab","#a969b7","#ef8d99","#ffb684","#ffe0a7","#ae7990","#66577d","#243e54","#cf8197","#7a5875"],
    ["#60b1df","#94d4ed","#c7e9ef","#ffeabc","#ffdc89","#90bdac","#549989","#1c6758","#89d0be","#668b90"],
    ["#9272bd","#cd85c7","#ffb3cb","#ffd6b4","#ffefbf","#bb8ab0","#666586","#244956","#daabc8","#77658c"]
  ],
  [ // Verano
    ["#080e31","#10215b","#164782","#296b93","#51a8ad","#185578","#103752","#082e3a","#237591","#163755"],
    ["#644798","#bc5e9d","#ff8266","#ffae55","#ffe490","#b56067","#6d3b5f","#323549","#df8064","#70405a"],
    ["#42a8e4","#71cfed","#ade9ec","#ffeda9","#ffd36e","#91b7aa","#4c9381","#116259","#55d0ce","#55929c"],
    ["#7462b4","#c085ae","#ffa286","#ffcc86","#fff1a0","#ba8388","#635d7e","#17495a","#ffbd87","#7b6983"]
  ],
  [ // Otoño
    ["#18112d","#322047","#593259","#9f5568","#e98d67","#774464","#492a44","#25182d","#974f5a","#422c47"],
    ["#6e4486","#b65071","#ee6b52","#ffae54","#ffdc84","#b45d4d","#753947","#4d2434","#e27750","#743f4e"],
    ["#7eafce","#accee1","#ffe1b7","#ffd08d","#ffc169","#d3a373","#a46350","#643041","#e8a267","#96665c"],
    ["#805895","#c77b95","#f4a67b","#ffca89","#ffe2a5","#cb8462","#874856","#553345","#e6a56a","#936073"]
  ]
]
const seasons=["Invierno","Primavera","Verano","Otoño"]
function scene(canvas){
  const ctx=canvas.getContext("2d")
  if(!ctx)return ()=>{}
  ctx.imageSmoothingEnabled=false
  let light,paused
  function box(x,y,w,h,c){ctx.fillStyle=c;ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h))}
  function line(x,y,X,Y,c,n=1){
    const count=Math.max(1,Math.abs(X-x),Math.abs(Y-y))
    for(let i=0;i<=count;i++)box(x+(X-x)*i/count,y+(Y-y)*i/count,n,n,c)
  }
  function path(c,p,n=1){
    for(let i=2;i<p.length;i+=2)line(p[i-2],p[i-1],p[i],p[i+1],c,n)
  }
  function poly(c,p){
    const ys=p.filter((_,i)=>i%2)
    for(let y=Math.min(...ys);y<=Math.max(...ys);y++){
      const hits=[]
      for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){
        const a=p[i+1],b=p[j+1]
        if((a>y)!==(b>y))hits.push(Math.round(p[i]+(p[j]-p[i])*(y-a)/(b-a)))
      }
      hits.sort((a,b)=>a-b)
      for(let i=0;i<hits.length;i+=2)box(hits[i],y,hits[i+1]-hits[i]+1,1,c)
    }
  }
  function oval(x,y,rx,ry,c){
    for(let i=-ry;i<=ry;i++){
      const dx=Math.round(rx*Math.sqrt(1-i*i/(ry*ry)))
      box(x-dx,y+i,dx*2+1,1,c)
    }
  }
  function spark(x,y,r,c){
    box(x-r,y,r*2+1,1,c);box(x,y-r,1,2*r+1,c)
    if(r>=4)box(x-1,y-1,3,3,c)
  }
  // El paisaje se extiende hasta los bordes. Los dos sprites conservan sus proporciones.
  function scenery(t,bounds){
    const {phase:theme,season}=light
    const p=landscapes[season][theme]
    const {l,r,top,bottom}=bounds
    const w=r-l
    box(l,top,w,80-top,p[0])
    for(let i=1;i<5;i++)box(l,i*16,w,16,p[i])
    if(theme===0){
      for(let i=0;i<w*.55;i++){
        const x=l+(i*137.73)%w,y=top+(i*53.41)%(65-top)
        if((t+i)%29>4)box(x,y,1,1,i%4?p[3]:white)
        if(i%27===2)spark(x,y,1+Number((i+t)%22<6),ice)
      }
    }
    const sun=theme===0?"#effcff":theme===2?"#ffe68a":"#ffedab"
    const sy=theme===0?32:theme===2?20:42
    ctx.globalAlpha=theme===2 ? .32:.13
    oval(124,sy,22,22,sun)
    ctx.globalAlpha=1
    oval(124,sy,14,14,sun)
    if(theme===2)oval(124,sy,11,11,"#fff9c6")
    if(theme===0){box(117,24,5,3,"#c0e8ff");box(130,33,4,4,"#c0e8ff");box(122,40,5,2,"#b5e3fc")}
    for(let i=0;i<w/45;i++){
      const x=l+(i*149+Math.floor(t/5))%(w+80)-65,y=i*11%40+9
      box(x,y,35,2,p[2]);box(x+9,y-2,19,3,p[2]);box(x+15,y-4,9,2,p[2]);box(x+40,y+1,8,1,p[2])
    }
    box(l,79,w,65,p[6])
    const peaks=[[11,32,64],[56,49,66],[88,38,64],[165,26,70],[210,42,66],[299,26,82]]
    for(let i=1;i*59<w/2;i++){
      peaks.unshift([11-59*i,27+i*13%23,73])
      peaks.push([299+59*i,25+i*21%31,74])
    }
    for(const [x,y,size] of peaks){
      const base=84
      poly(p[5],[x-size,base,x-12,y+10,x-9,y+10,x,y,x+size,base])
      poly(p[6],[x,y,x+size,base,x+14,base,x+21,y+25])
      poly(season===0?(theme===0?"#81c3f6":theme===2?white:"#ffd1af"):p[4],[x-26,y+20,x-12,y+10,x-9,y+10,x,y,x+22,y+15,x+8,y+9,x+13,y+17,x,y+7,x-8,y+18,x-7,y+11])
      path(p[4],[x-10,y+13,x-17,y+21,x-35,y+32])
    }
    for(let i=0;i<w/5;i++){
      const x=l+i*5+Math.round(2*Math.sin(i)),y=58+i*37%24,h=92-y
      for(let k=0;k<3;k++){
        const b=y+Math.round(h*(k+1)/4)
        poly(p[7],[x,b-8,x-3-k,b+5,x+4+k,b+5])
      }
      box(x-1,y+12,3,20,p[7])
      if(season===0)poly(p[3],[x,y+Math.round(h/4)-8,x-3,y+Math.round(h/4)-2,x+3,y+Math.round(h/4)-2])
    }
    // Copas y partículas dibujadas al fondo para que el coche quede despejado.
    if(season===0){
      for(let i=0;i<w/8;i++){
        const x=l+(i*67+light.day+Math.floor(t/3))%w
        const y=top+(i*29+Math.floor(t/2))%(90-top)
        box(x,y,i%6===0?2:1,1,white)
      }
    }else{
      const tones=[
        [],
        [["#6b4784","#a164a5","#f9afda"],["#c45381","#fd8199","#ffd6ce"],["#d96094","#ff9fbb","#ffe0da"],["#b45186","#f684b7","#ffd4e3"]],
        [["#0a4051","#156269","#85c681"],["#495246","#8e8842","#ffc958"],["#267d50","#76b743","#bee96b"],["#347069","#7a9a56","#ffdc84"]],
        [["#7e3341","#ba533c","#fc9643"],["#bc362e","#f27726","#ffca4b"],["#bc4329","#ed761d","#ffd14f"],["#a64238","#e37535","#ffce65"]]
      ][season][theme]
      for(let i=0;i<w/23;i++){
        const x=l+8+23*i+Math.round(5*Math.sin(i*1.7)), y=57+i*13%21
        box(x-1,y+1,3,89-y,p[7])
        oval(x,y+3,11,8,tones[0])
        oval(x-5,y,8,6,tones[1])
        oval(x+4,y-2,7,6,tones[1])
        oval(x,y-6,7,4,tones[1])
        for(let j=0;j<7;j++)box(x+(j*7+i)%14-8,y-7+(j*5+i)%10,3,2,tones[2])
      }
      if(season===2){
        if(theme===0||theme===1){
          for(let i=0;i<w/14;i++){
            const x=l+i*71.7%w+4*Math.sin((i+t)/11),y=51+i*13%34+3*Math.sin((i+t)/8)
            if((t+i*7)%29<16)spark(x,y,1,"#fff799")
          }
        }else{
          for(let i=0;i<3;i++){
            const x=l+(t+17*i)%(w+48)-12,y=17+4*i,d=Math.round(2*Math.cos(t*.55+i))
            path(p[7],[x-4,y-d,x,y,x+4,y-d])
          }
        }
      }else{
        for(let i=0;i<w/13;i++){
          const x=l+(i*61+light.day+t*.55+4*Math.sin(t*.12+i)+5)%w
          const y=(i*29+t*.46)%93
          box(x,y,season===1?2:3,2,tones[2])
          box(x+Math.round(Math.cos(i+t*.24)*2),y+1,2,1,tones[1])
        }
      }
    }
    box(l,90,w,15,p[8])
    for(let i=0;i<w*.36;i++)box(l+i*113.1%w,90+i*7%14,1+i%11,1,i%3?p[5]:p[3])
    box(l,103,w,bottom-103,p[9])
    box(l,103,w,2,p[4])
    for(let x=l;x<r;x+=20)line(x,106,x+(x-160)*.6,143,p[6])
    for(const y of [107,114,124,139])box(l,y,w,1,p[6])
    for(let i=0;i<w/12;i++)box(l+i*41.4%w,110+i*11%34,5+i%13,1,p[8])
    if(bottom>150){
      for(let x=-90;x<=410;x+=20){
        line(x+(x-160)*.6,143,x+(x-160)*((bottom-106)*.016),bottom,p[6])
      }
      for(let y=161;y<bottom;y+=31)box(l,y,w,1,p[6])
      for(let i=0;i<4;i++)box(l+(i*101+t*3)%(w+50)-50,147+34*i,29,1,p[8])
    }
    if(w>360){
      for(let i=0;i<8;i++){
        const x=l+(i*147+3*t)%(w+47)-46
        box(x,130+i%3*4,24+i*3,1,i%2?ice:"#a8bfff")
      }
    }
  }
  function wheel(x,y,r){
    oval(x,y,r,14,navy)
    oval(x,y,r-2,12,"#1d334a")
    oval(x,y,r-3,10,"#9cb4cd")
    oval(x,y,r-4,9,navy)
    const a=r-5
    poly(white,[x-a,y-4,x-2,y-9,x-2,y-2,x+a,y-2,x+a,y,x-a,y])
    poly("#92b6d4",[x+a,y+4,x+2,y+9,x+2,y+2,x-a,y+2,x-a,y+1,x+a,y+1])
    box(x-2,y-2,5,5,"#293958");box(x-1,y-1,3,3,"#a4d8ec")
  }
  function car(t,pulse){
    const tint="#bcdff4",base="#8db7d6",shade="#547ea7"
    oval(223,119,84,7,navy)
    box(163,125,124,1,"#5bd5f7")
    oval(167,112,11,12,navy)
    poly(navy,[140,111,140,83,147,75,171,70,200,50,211,47,253,47,277,51,288,56,303,79,303,105,291,114,216,122,149,118])
    poly(base,[142,108,142,85,149,77,174,72,204,51,252,49,279,53,288,59,301,79,301,100,287,107,205,113,158,111])
    path(white,[172,71,204,50,217,48,253,48,279,52,288,58])
    poly("#152c48",[171,72,201,52,215,50,249,50,282,56,293,70,284,68,285,75,224,73])
    poly("#355779",[178,70,205,53,228,52,221,71])
    poly("#698fab",[185,69,205,54,214,54,196,69])
    poly("#416790",[230,71,239,53,249,54,252,72])
    poly("#325574",[256,72,253,54,268,56,276,73])
    poly("#668599",[232,68,239,54,244,54,238,68])
    poly("#477191",[259,56,264,56,270,72,267,72])
    path(navy,[228,51,233,46,246,46,265,49],2)
    poly(tint,[149,78,174,72,226,73,214,78,191,82,151,82])
    path(white,[148,77,172,72,223,72])
    poly(shade,[143,89,198,88,209,94,207,110,142,110])
    poly(shade,[236,100,273,94,284,100,280,109,245,112])
    path("#497697",[257,76,259,92,259,104])
    path(tint,[237,76,279,77,297,80])
    box(253,82,6,1,"#557893");box(253,81,6,1,tint)
    poly(navy,[212,108,216,92,222,84,233,84,241,94,245,103,271,101,275,87,281,84,292,84,301,94,302,105,282,112,215,118,141,115,141,109])
    path("#668ba8",[215,101,219,92,224,87,232,87,239,95,241,101])
    poly(tint,[244,110,247,106,270,104,273,107])
    path(navy,[143,109,147,97,190,97,200,103,200,110],2)
    box(149,100,42,2,"#91aec6")
    box(159,101,21,7,navy)
    // Matrícula EV3 de tres letras en píxeles.
    for(const [offset,glyph] of [[161,"111100111100111"],[167,"101101101101010"],[173,"111001111001111"]]){
      for(let i=0;i<15;i++)if(glyph[i]==="1")box(offset+i%3,102+Math.floor(i/3),1,1,white)
    }
    path(navy,[146,79,151,83,190,83,196,81,217,78],2)
    poly(navy,[205,80,216,79,210,88,210,97,206,97,202,92])
    path("#315372",[164,80,164,78,167,80,170,78,170,80,174,78,174,80])
    box(226,69,12,5,navy);box(228,68,9,4,tint)
    box(299,80,3,8,"#ff6f80")
    wheel(229,110,12);wheel(289,108,10)
    const beam=pulse?white:"#b1f5ff"
    path(beam,[191,83,196,82,214,79,209,84,208,95],2)
    path(beam,[148,80,144,82,142,87])
    if(pulse){
      box(141,84,12,1,white);box(198,86,18,1,white)
      box(130,126,60,1,ice);box(151,129,28,1,"#4bd6ff")
    }
  }
  const ink="#080d20",fur="#1c1c35",mid="#363858",lit="#545a82",blue="#3e8bea",sky="#72cdff",deep="#25448a",amber="#f1a327",red="#ed4054"
  const energy=["#bb9aff","#7540ec"]
  function plate(c,p,border=ink){
    path(border,p.concat(p.slice(0,2)),2)
    poly(c,p)
  }
  function star(x,y,hot){
    ctx.save();ctx.translate(x,y)
    plate(amber,[-7,-1,-2,-2,0,-7,3,-2,8,-2,4,2,5,7,0,4,-5,7,-4,2])
    poly(hot?white:gold,[-6,-1,-1,-1,0,-6,2,-1,7,-1,2,2,3,5,0,3,-4,5,-3,1])
    box(-1,-2,2,2,white);ctx.restore()
  }
  function paw(x,y,c,light){
    oval(x,y,6,3,ink);box(x-5,y-2,10,4,c);box(x-4,y-3,7,2,c)
    box(x+1,y-2,3,2,light);box(x-3,y-1,2,1,light)
  }
  function toy(t,dy,dx,hot,v){
    path(ink,[44,72,28,60,20,59,16,63,17,69,20+v,74],5)
    path(mid,[44,72,28,60,20,59,17,63,18,69,21+v,74],2)
    star(23+v,78+v,hot)
    plate(fur,[36,59,55,59,63,66,61,79,65,88,57,90,51,78,46,78,41,89,34,90,34,72,26,67,32,67,27,62])
    poly(blue,[35,72,43,79,41,88,35,89])
    paw(38,89,blue,sky);paw(60,88,fur,mid)
    plate(fur,[43,65,55,63,60,70,55,79,55,89,45,90,44,79,40,73])
    poly(mid,[44,68,49,70,47,79,49,86,45,86])
    poly(blue,[45,77,53,81,55,89,46,89]);paw(51,90,blue,sky)
    ctx.save();ctx.translate(dx,dy)
    plate(fur,[27,57,15,40,11,35,22,34,18,14,20,10,39,21,48,3,51,3,61,21,78,11,81,13,79,33,89,35,82,48,74,56,68,62,55,64,35,63])
    poly(mid,[22,15,39,24,48,6,52,7,61,24,77,14,73,31,63,42,47,47,29,35])
    poly("#464967",[33,27,41,26,49,10,54,21,62,26,59,34,43,36])
    oval(51,48,23,14,blue);oval(54,53,16,7,sky)
    for(const s of [-1,1]){
      const x=50+s*27
      oval(x,36,10,14,ink);oval(x,36,9,13,blue);oval(x,34,8,11,sky)
      oval(x,36,6,9,deep);oval(x,36,5,8,amber);oval(x+1,36,4,7,gold)
      const ex=53+10*s
      if(t%58===30)box(ex-4,47,8,2,ink)
      else{oval(ex,46,6,6,ink);oval(ex+1,45,3,4,hot?amber:mid);box(ex+2,43,2,2,white)}
    }
    poly(fur,[29,37,53,45,74,37,63,46,53,50,41,45])
    oval(54,51,4,2,red);box(53,50,3,1,"#ff9b9f")
    path(deep,[50,56,54,55,58,56])
    ctx.restore()
    return [86+dx,44+dy]
  }
  function luxray(t){
    const u=t%42,hot=u>=9&&u<=24
    const dx=hot?3:u<8?-2:0
    const dy=hot?-2:u<8?3:Math.round(1.6*Math.sin(t*.36))
    const v=Math.round(3*Math.sin(t*.27))
    const [color,glow]=energy
    ctx.save()
    {
      oval(56,117,43,6,navy)
      oval(56,117,41,4,glow)
      oval(56,117,38,3,navy)
      ctx.translate(5,26)
      ctx.globalAlpha=hot ? .25 : .12
      oval(49,52,43,41,color)
      ctx.globalAlpha=1
    }
    const [x,y]=toy(t,dy,dx,hot,v)
    {
      for(let i=0;i<8;i++){
        const n=(t+11*i)%30
        const a=i*2.4+t*.04, r=49-(u<9?u:0)
        if(n<21)spark(49+Math.cos(a)*r,46+Math.sin(a)*r,1+Number(n<6),i%2?white:color)
      }
      const charge=Math.max(1,Math.min(6,Math.floor(u*.8)))
      if(u<13||hot){
        oval(x+3,y,charge+1,charge+1,glow)
        oval(x+3,y,charge,charge,color)
        spark(x+3,y,charge+2,white)
      }
    }
    ctx.restore()
    return [x+8,y+26]
  }
  function bolt(t,src){
    const [x,y]=src,u=t%42
    if(u<9||u>27)return
    const [color,glow]=energy
    const p=[x,y,x+8,y-5+t%4,109,77+t%6,106,88,123,74+t%6,119,87,135,80+t%3,143,84]
    const z=Math.min(7,(u-8)*1.0)
    const points=p.slice(0,2*z+2)
    ctx.globalAlpha=.4
    path(glow,points.map(v=>v-2),6)
    ctx.globalAlpha=1
    path(color,points.map(v=>v-1),3)
    path(white,points)
    if(u>=14&&u<24)path(color,[109,78,122,61,119,68,132,62])
    if(u>=16&&u<23)path(ice,[119,88,125,94,119,93,131,101])
    spark(p[z*2],p[z*2+1],4,white)
    if(u>=15){
      for(let i=0;i<8;i++){
        const a=i*.7854, r=(u-15)*1.45
        spark(143+Math.cos(a)*r,84+Math.sin(a)*r,Math.max(1,4-Math.floor(r/4)),i%2?ice:color)
      }
    }
  }
  function battery(t){
    const x=213,y=18+Math.round(1.5*Math.sin(t/6))
    box(x-2,y,42,19,navy);box(x+40,y+5,4,9,navy)
    box(x,y+2,38,15,ice);box(x+38,y+7,4,5,ice)
    box(x+2,y+4,34,11,navy)
    const level=Number(canvas.parentElement?.dataset.level)
    const n=Number.isFinite(level)?Math.min(5,level/20):paused?1:1+Math.floor(((t+27)%210)/42)
    for(let k=0;k<5;k++){
      box(x+3+7*k,y+5,5,9,"#284c6d")
      if(k<n)box(x+3+7*k,y+5,Math.min(5,Math.ceil(5*(n-k))),9,"#51ffb6")
    }
    if(t%42<8)spark(x+39,y,3,white)
  }
  return (frame,sky,bounds,off)=>{
    paused=off
    light=sky
    ctx.save()
    ctx.translate(-bounds.l,-bounds.top)
    scenery(frame,bounds)
    const src=luxray(frame)
    car(frame,!paused&&frame%42>=15&&frame%42<=26)
    if(!paused)bolt(frame,src)
    battery(frame)
    ctx.restore()
  }
}

class MiniCharge extends HTMLElement {
  static get observedAttributes(){return ["data-light","data-season-index","data-stop","data-freeze","data-layout"]}
  attributeChangedCallback(){this.refresh?.()}
  connectedCallback(){
    if(this.stop)return
    const canvas=document.createElement("canvas")
    this.replaceChildren(canvas)
    const panel=this.closest(".activeCharge, .panorama")
    const focus=panel?.querySelector(".artFocus")
    if(this.hasAttribute("data-wide"))panel?.classList.add("panorama")
    const render=scene(canvas)
    const motion=window.matchMedia("(prefers-reduced-motion: reduce)")
    let frame=18,visible=true,timeout,sky,minute,bounds
    const draw=()=>{
      clearTimeout(timeout)
      if(!visible||document.hidden||!bounds)return
      const now=new Date()
      const current=Math.floor(now.getTime()/60000)
      if(current!==minute){
        minute=current
        sky=lightAt(now)
        if(/^[0-3]$/.test(this.dataset.light))sky.phase=Number(this.dataset.light)
        if(/^[0-3]$/.test(this.dataset.seasonIndex))sky.season=Number(this.dataset.seasonIndex)
        this.dataset.phase=names[sky.phase]
        this.dataset.season=seasons[sky.season]
      }
      const paused=panel?.classList.contains("isPaused")||this.hasAttribute("data-stop")
      const still=paused||motion.matches||this.hasAttribute("data-freeze")
      render(paused?33:motion.matches?18:frame,sky,bounds,paused)
      if(!still)frame=(frame+1)%4200
      timeout=setTimeout(draw,still?60000-now.getTime()%60000:75)
    }
    const measure=()=>{
      const area=this.getBoundingClientRect()
      const target=focus&&panel.classList.contains("panorama")?focus.getBoundingClientRect():area
      if(!area.width||!area.height||!target.width||!target.height)return
      const scale=Math.min(target.width/320,target.height/144)
      const l=Math.round(160-(target.left-area.left+target.width/2)/scale)
      const top=Math.round(72-(target.top-area.top+target.height/2)/scale)
      const width=Math.ceil(area.width/scale),height=Math.ceil(area.height/scale)
      if(canvas.width!==width)canvas.width=width
      if(canvas.height!==height)canvas.height=height
      bounds={l,top,r:l+width,bottom:top+height}
      draw()
    }
    const resume=()=>{minute=undefined;measure()}
    this.refresh=resume
    const observer=window.IntersectionObserver?new IntersectionObserver(entries=>{
      visible=entries[entries.length-1].isIntersecting
      resume()
    }):null
    observer?.observe(this)
    const layout=window.ResizeObserver?new ResizeObserver(measure):null
    layout?.observe(this)
    if(focus)layout?.observe(focus)
    window.addEventListener("resize",measure)
    document.addEventListener("visibilitychange",resume)
    window.addEventListener("pageshow",resume)
    motion.addEventListener?.("change",resume)
    this.stop=()=>{
      clearTimeout(timeout)
      observer?.disconnect()
      layout?.disconnect()
      window.removeEventListener("resize",measure)
      document.removeEventListener("visibilitychange",resume)
      window.removeEventListener("pageshow",resume)
      motion.removeEventListener?.("change",resume)
    }
    measure()
  }
  disconnectedCallback(){
    this.stop?.()
    this.stop=null
    this.refresh=null
  }
}
customElements.define("kv-mini",MiniCharge)
})()
