import { useState } from "react";

export type Instrument = "Medir distância" | "Medir ângulo";

export function Measure({kind,scale}:{kind:Instrument;scale:number}) {
  const [points,setPoints]=useState(()=>{
    const x=innerWidth/2,y=innerHeight/2,r=Math.min(110,x*.7);
    return [{x,y},{x:x+r,y},{x:x-r,y:y-r}];
  });
  const [o,a,b]=points;
  const angle=kind==="Medir ângulo";
  const first=Math.atan2(a.y-o.y,a.x-o.x);
  const second=Math.atan2(b.y-o.y,b.x-o.x);
  const degrees=Math.acos(Math.cos(first-second))*180/Math.PI;
  const length=Math.hypot(a.x-o.x,a.y-o.y)/scale;
  const radius=Math.min(56,length*scale,Math.hypot(b.x-o.x,b.y-o.y));
  const arc=(t:number)=>[o.x+radius*Math.cos(t),o.y+radius*Math.sin(t)].join(" ");
  function move(i:number,x:number,y:number) {
    setPoints(prev=>prev.map((p,j)=>j===i?{
      x:Math.min(innerWidth-18,Math.max(18,x)),y:Math.min(innerHeight-18,Math.max(18,y))
    }:p));
  }
  return <>
    <output>{angle?degrees.toFixed(1)+"°":length.toFixed(1)+" unidades"}</output>
    <small>Arraste os pontos ou use as setas.</small>
    <svg className="measure-overlay" aria-hidden="true">
      <g stroke="#5639ce" strokeWidth="3" fill="none">
        <line x1={o.x} y1={o.y} x2={a.x} y2={a.y}/>
        {angle && <>
          <line x1={o.x} y1={o.y} x2={b.x} y2={b.y}/>
          <path d={`M${o.x} ${o.y} L${arc(first)} A${radius} ${radius} 0 0 ${Math.sin(second-first)>0?1:0} ${arc(second)}Z`} fill="#5639ce25"/>
        </>}
      </g>
    </svg>
    {points.slice(0,angle?3:2).map(({x,y},i)=><button key={i} className="measure-handle" aria-label={"Ponto "+(i+1)}
      style={{left:x,top:y}} onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))move(i,e.clientX,e.clientY);}}
      onKeyDown={e=>{
        if(!e.key.startsWith("Arrow"))return;
        e.preventDefault();e.stopPropagation();
        move(i,x+Number(e.key==="ArrowRight")-Number(e.key==="ArrowLeft"),y+Number(e.key==="ArrowDown")-Number(e.key==="ArrowUp"));
      }}>{i+1}</button>)}
  </>;
}

export function Calculator() {
  const [display,setDisplay]=useState("0");
  const [pending,setPending]=useState<{value:number;op:string}>();
  const [reset,setReset]=useState(false);
  function press(key:string) {
    if(key==="C" || display==="Erro"){
      setDisplay("0");setReset(false);setPending(undefined);return;
    }
    if(/^[0-9.]$/.test(key)){
      const value=reset?"0":display;
      if(value.length>14 || (key==="." && value.includes(".")))return;
      setDisplay(value==="0" && key!=="."?key:value+key);
      setReset(false);
      return;
    }
    const b=Number(display);
    let result=b;
    if(pending && !reset){
      const {value:a,op}=pending;
      result=op==="+"?a+b:op==="−"?a-b:op==="×"?a*b:a/b;
    }
    setDisplay(Number.isFinite(result)?String(Number(result.toPrecision(12))):"Erro");
    setPending(key==="=" || !Number.isFinite(result)?undefined:{value:result,op:key});
    setReset(true);
  }
  return <div className="lesson-calculator">
    <output>{display.replace(".",",")} {pending && reset && pending.op}</output>
    {["7","8","9","÷","4","5","6","×","1","2","3","−","C","0",".","+","="].map(k=>
      <button key={k} onClick={()=>press(k)}>{k==="."?",":k}</button>)}
  </div>;
}
