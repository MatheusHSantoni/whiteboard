import { useEffect, useRef, useState, type RefObject, type SetStateAction } from "react";
import type { Layer } from "konva/lib/Layer";
import type { Shape, Point } from "../types/shapes";
import type { Frame } from "../utils/classPdf";
import { templates, makeTemplate } from "../utils/classTemplates";
import "./classTools.css";

type Page = Frame & { name: string };
type Props = {
  layer: RefObject<Layer | null>; boardId: string; shapes: Shape[];
  scale: number; onZoom: (factor: number) => void; onClear: () => void;
  setShapes: (update: SetStateAction<Shape[]>) => void;
};
function view(detail: {position?: Point; mode?: string}) {
  window.dispatchEvent(new CustomEvent("board-view",{detail}));
}
function readPages(key:string): Page[] {
  try {
    const pages = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(pages) ? pages.filter(p=>p && typeof p.name==="string" && [p.x,p.y,p.width,p.height].every(Number.isFinite) && p.width>0 && p.height>0) : [];
  } catch { return []; }
}
export default function ClassTools({ layer, boardId, shapes, scale, onZoom, onClear, setShapes }: Props) {
  const key = "lesson-pages:"+boardId;
  const [pages, setPages] = useState(()=>readPages(key));
  const [open,setOpen] = useState(false);
  const [map,setMap] = useState(false);
  const [laser,setLaser] = useState(false);
  const [present,setPresent] = useState(false);
  const [mode,setMode] = useState("free");
  const [seconds,setSeconds] = useState(0);
  const [running,setRunning] = useState(false);
  const [current,setCurrent] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  const mini = useRef<HTMLCanvasElement>(null);
  const region = useRef<Frame | null>(null);
  const screen = () => {
    const l=layer.current!;
    return {x:-l.x()/scale, y:-l.y()/scale, width:l.width()/scale, height:l.height()/scale};
  };
  function center(frame:Frame) {
    return { x:frame.x+frame.width/2, y:frame.y+frame.height/2 };
  }
  function focus(frame:Frame, fit=true) {
    const l=layer.current!;
    const z=fit? Math.max(.01,Math.min(2,Math.floor(100*Math.min((l.width()-36)/frame.width,(l.height()-130)/frame.height))/100)):scale;
    const p=center(frame);
    onZoom(z);
    view({position:{x:l.width()/2-p.x*z,y:l.height()/2-p.y*z+20}});
    setOpen(false);
  }
  function content() {
    const l=layer.current!;
    const b=l.getClientRect({relativeTo:l});
    return b.width && b.height ? {x:b.x-18,y:b.y-18,width:b.width+36,height:b.height+36}: screen();
  }
  function save(next:Page[]) {
    setPages(next);
    setCurrent(0);
    try {localStorage.setItem(key,JSON.stringify(next));}
    catch {window.alert("Não foi possível salvar as áreas neste navegador.");}
  }
  function go(i:number) {
    if(!pages.length)return;
    const index=(i+pages.length)%pages.length;
    setCurrent(index);
    focus(pages[index]);
  }
  function stop() {
    if (present && document.fullscreenElement) void document.exitFullscreen();
    setPresent(false); setLaser(false); setOpen(false);
  }
  useEffect(()=>{
    const close=(e:PointerEvent)=>{if(!panel.current?.contains(e.target as Node)) setOpen(false);};
    function keys(e:KeyboardEvent) {
      if(e.key==="Escape")stop();
      if(present && ["ArrowRight","ArrowLeft"].includes(e.key)){
        e.preventDefault(); e.stopPropagation();
        go(current+(e.key==="ArrowRight"?1:-1));
      }
    }
    function fullscreenChanged(){if(!document.fullscreenElement) {setPresent(false);setLaser(false);}}
    document.addEventListener("fullscreenchange",fullscreenChanged);
    window.addEventListener("keydown",keys,true);
    window.addEventListener("pointerdown",close);
    return ()=>{document.removeEventListener("fullscreenchange",fullscreenChanged);window.removeEventListener("keydown",keys,true);window.removeEventListener("pointerdown",close);};
  });
  useEffect(()=>{
    if(!running)return;
    const end=Date.now()+seconds*1000;
    const interval=setInterval(()=>{
      const value=Math.max(0,Math.ceil((end-Date.now())/1000));
      setSeconds(value);
      if(!value)setRunning(false);
    },250);
    return ()=>clearInterval(interval);
  },[running,seconds]);
  useEffect(()=>{
    if(!map)return;
    function refresh(){
      const canvas=mini.current, l=layer.current;
      if(!canvas || !l)return;
      const ctx=canvas.getContext("2d");
      if(!ctx)return;
      const b=content(), v=screen();
      const x=Math.min(b.x,v.x),y=Math.min(b.y,v.y);
      const k=Math.min(174/(Math.max(b.x+b.width,v.x+v.width)-x),98/(Math.max(b.y+b.height,v.y+v.height)-y));
      region.current={x,y,width:174/k,height:98/k};
      ctx.clearRect(0,0,174,98);
      ctx.fillStyle="#8a78dc";
      for(const item of shapes)ctx.fillRect((item.x-x)*k,(item.y-y)*k,Math.max(3,("width" in item?item.width??48:32)*k),Math.max(3,("height" in item?item.height:20)*k));
      ctx.strokeStyle="#2f86ed";
      ctx.strokeRect((v.x-x)*k,(v.y-y)*k,v.width*k,v.height*k);
    }
    refresh();
    const timer=setInterval(refresh,500);
    return ()=>clearInterval(timer);
  },[map,shapes,scale]);
  async function pdf(all:boolean) {
    onClear(); setOpen(false);
    try {
      const {downloadPdf}=await import("../utils/classPdf");
      await new Promise(resolve=>requestAnimationFrame(resolve));
      const l=layer.current;
      if(l)downloadPdf(l,all?[content()]:pages,document.querySelector<HTMLElement>(".quadro")?.style.backgroundColor || "#fff");
    } catch {window.alert("Falha ao gerar o PDF. Tente uma área menor.");}
  }
  return <>
    {(present || laser) && <div className="lesson-stage" data-present={present} onPointerMove={e=>{
      if(!dot.current)return;
      dot.current.style.transform="translate("+e.clientX+"px,"+e.clientY+"px)";
      dot.current.animate([{opacity:1},{opacity:0}],{duration:900,fill:"forwards"});
    }}>
      {laser && <span ref={dot}/>}
    </div>}
    <div className="lesson" ref={panel} onKeyDown={e=>e.stopPropagation()}>
      {map && !present && <canvas ref={mini} className="lesson-map" width={174} height={98} aria-label="Minimapa" onClick={e=>{
        const r=region.current;
        if(!r)return;
        focus({x:r.x+r.width*e.nativeEvent.offsetX/174,y:r.y+r.height*e.nativeEvent.offsetY/98,width:0,height:0},false);
      }}/>}
      {open && <div className="lesson-panel" role="region" aria-label="Tools">
        <header><strong>Tools</strong><button aria-label="Fechar recursos" onClick={()=>setOpen(false)}>×</button></header>
        <div className="lesson-grid">
          <button onClick={()=>focus(content())}>Enquadrar tudo</button>
          <button onClick={()=>{view({position:{x:0,y:0}});onZoom(1);setOpen(false);}}>Voltar à origem</button>
          <button aria-pressed={map} onClick={()=>{setMap(!map);setOpen(false);}}>Minimapa</button>
          <button onClick={()=>{onClear();setLaser(true);setOpen(false);}}>Ponteiro laser</button>
        </div>
        <label>Alinhamento <select value={mode} onChange={e=>{setMode(e.target.value);view({mode:e.target.value});}}>
          <option value="free">Livre</option><option value="grid">Encaixar na grade</option><option value="guides">Guias inteligentes</option>
        </select></label>
        <details open><summary>Inserir no centro</summary>
          <div className="lesson-grid">{templates.map(t=><button key={t} onClick={()=>{
            const items=makeTemplate(t,center(screen()));
            setShapes(old=>[...old,...items]);setOpen(false);
          }}>{t}</button>)}</div>
        </details>
        <details><summary>Páginas · {pages.length}</summary>
          <small>Salve a área visível neste navegador. Remover a página mantém os desenhos.</small>
          <form onSubmit={e=>{
            e.preventDefault();
            const input=e.currentTarget.elements.namedItem("title") as HTMLInputElement;
            save([...pages,{...screen(),name:input.value.trim()||"Página "+(pages.length+1)}]);input.value="";
          }}><input name="title" aria-label="Nome da página" placeholder="Nome da página" maxLength={60}/><button>Salvar área</button></form>
          {pages.map((p,i)=><div className="lesson-row" key={i}><button onClick={()=>go(i)}>{p.name}</button>
            <button aria-label={"Remover página "+p.name} onClick={()=>save(pages.filter((_,n)=>n!==i))}>×</button></div>)}
        </details>
        <details><summary>Temporizador</summary>
          <form onSubmit={e=>{
            e.preventDefault();setSeconds(Number(new FormData(e.currentTarget).get("minutes"))*60);
            setRunning(true);setOpen(false);
          }}><input type="number" name="minutes" min="1" max="180" required defaultValue="5" aria-label="Minutos"/><button>Iniciar (min)</button></form>
        </details>
        <div className="lesson-grid">
          <button onClick={()=>{onClear();void document.documentElement.requestFullscreen?.().catch(()=>{});setPresent(true);setOpen(false);if(pages.length)go(0);else focus(content());}}>Apresentar</button>
          <button onClick={()=>void pdf(true)}>PDF do quadro</button>
          {!!pages.length && <button onClick={()=>void pdf(false)}>PDF das páginas</button>}
        </div>
      </div>}
      <div className="lesson-controls">
        {seconds>0 && <button onClick={()=>setRunning(!running)} title="Pausar ou continuar">{running?"Ⅱ":"▶"} {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,"0")}</button>}
        {present && pages.length>0 && <><button aria-label="Página anterior" onClick={()=>go(current-1)}>‹</button>{current+1}/{pages.length}<button aria-label="Próxima página" onClick={()=>go(current+1)}>›</button></>}
        {present && <button aria-pressed={laser} onClick={()=>setLaser(!laser)}>Laser</button>}
        {present || laser ? <button onClick={stop}>Sair</button> :
          <button className="lesson-main" aria-expanded={open} onClick={()=>setOpen(!open)}>Tools</button>}
      </div>
    </div>
  </>;
}
