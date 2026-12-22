import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject, type SetStateAction } from "react";
import type { Layer } from "konva/lib/Layer";
import type { Shape } from "../types/shapes";
import type { Alignment } from "./Canvas/alignment";
import type { Frame } from "../utils/classPdf";
import { templates, makeTemplate } from "../utils/classTemplates";
import "./classTools.css";
import { Calculator, Measure, type Instrument } from "./LessonWidgets";

type Page = Frame & { name: string; imageId?: string };
type Props = {
  withFullLayer: <T>(action: () => T) => T;
  layer: RefObject<Layer | null>; boardId: string; shapes: Shape[];
  scale: number; onClear: (select?: boolean) => void;
  onViewChange: (offset: { x: number; y: number }, scale?: number) => void;
  alignment: Alignment; onAlignmentChange: (alignment: Alignment) => void;
  setShapes: (update: SetStateAction<Shape[]>) => void;
};
function readPages(key:string): Page[] {
  try {
    const pages = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(pages) ? pages.filter(p=>p && typeof p.name==="string" && [p.x,p.y,p.width,p.height].every(Number.isFinite) && p.width>0 && p.height>0) : [];
  } catch { return []; }
}
export default function ClassTools({ layer, boardId, shapes, scale, onViewChange, alignment, onAlignmentChange, onClear, setShapes, withFullLayer }: Props) {
  const key = "lesson-pages:"+boardId;
  const [savedPages, setPages] = useState(()=>readPages(key));
  // A imagem pode voltar ao refazer a importação. Preserve sua área na cópia local.
  const pages = useMemo(()=>{
    if (!savedPages.some(page=>page.imageId)) return savedPages;
    const images = new Set(shapes.filter(shape=>shape.type==="image").map(shape=>shape.id));
    return savedPages.filter(page=>!page.imageId || images.has(page.imageId));
  },[savedPages,shapes]);
  const [open,setOpen] = useState(false);
  const [map,setMap] = useState(false);
  const [laser,setLaser] = useState(false);
  const [present,setPresent] = useState(false);
  const [shade,setShade] = useState<"Cortina" | "Holofote">();
  const [widget,setWidget] = useState<Instrument | "Calculadora">();
  const [trail,setTrail] = useState(true);
  const [sound,setSound] = useState(false);
  const [finished,setFinished] = useState(false);
  const clock = useRef(0);
  const audio = useRef<AudioContext | null>(null);
  const modal = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const lastTrail = useRef(0);
  const active = Boolean(present || laser || shade);
  const [seconds,setSeconds] = useState(0);
  const [running,setRunning] = useState(false);
  const [current,setCurrent] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  const mini = useRef<HTMLCanvasElement>(null);
  const region = useRef<Frame | null>(null);
  const [showPages,setShowPages] = useState(false);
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
    onViewChange({x:l.width()/2-p.x*z,y:l.height()/2-p.y*z+20}, z);
    setOpen(false);
  }
  function mountedBounds() {
    const l=layer.current!;
    const b=l.getClientRect({relativeTo:l});
    return b.width && b.height ? {x:b.x-18,y:b.y-18,width:b.width+36,height:b.height+36}: screen();
  }
  function content() {
    return withFullLayer(mountedBounds);
  }
  function save(next:Page[]) {
    setPages(next);
    setCurrent(0);
    try {localStorage.setItem(key,JSON.stringify(next));}
    catch {window.alert("Não foi possível salvar as áreas neste navegador.");}
  }
  useEffect(()=>{
    function imported(event:Event) {
      const detail=(event as CustomEvent<{boardId:string;pages:Page[]}>).detail;
      if(detail?.boardId!==boardId || !detail.pages?.length || !layer.current)return;
      save([...savedPages,...detail.pages]);
      setCurrent(pages.length);
      focus(detail.pages[0]);
    }
    window.addEventListener("whiteboard-pdf-pages",imported);
    return ()=>window.removeEventListener("whiteboard-pdf-pages",imported);
  });
  function go(i:number) {
    if(!pages.length)return;
    const index=(i+pages.length)%pages.length;
    setCurrent(index);
    focus(pages[index]);
  }
  function stop() {
    if (present && document.fullscreenElement === document.documentElement) void document.exitFullscreen().catch(() => {});
    setPresent(false); setLaser(false); setOpen(false); setShade(undefined); setWidget(undefined);
    // Devolve o foco ao botão Tools só se nada o recebeu nesse meio-tempo (ex.: um clique no quadro).
    requestAnimationFrame(()=>{
      const focused=document.activeElement;
      if(!focused || focused===document.body) trigger.current?.focus();
    });
  }
  function point(event: ReactPointerEvent<HTMLDivElement>) {
    if (!event.isPrimary) return;
    if (shade === "Holofote" || (shade === "Cortina" && event.buttons)) {
      event.currentTarget.style.setProperty("--px", event.clientX+"px");
      event.currentTarget.style.setProperty("--py", event.clientY+"px");
    }
    const target = dot.current;
    if (!event.isPrimary || !target) return;
    target.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0)`;
    target.dataset.state = "active";
    if (trail && event.timeStamp-lastTrail.current > 16 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      lastTrail.current = event.timeStamp;
      const spark = document.createElement("i");
      spark.style.transform = target.style.transform;
      target.parentElement?.appendChild(spark);
      spark.animate([{opacity:.8},{opacity:0}],320).onfinish=()=>spark.remove();
    }
  }
  function hidePoint() {
    if (dot.current) delete dot.current.dataset.state;
  }
  useEffect(() => {
    if (!laser) return;
    window.addEventListener("blur", hidePoint);
    return () => window.removeEventListener("blur", hidePoint);
  }, [laser]);
  useLayoutEffect(()=>{
    const dialog=modal.current;
    if (!active || !dialog) return;
    dialog.showModal();
    dialog.querySelector<HTMLButtonElement>(".lesson-exit")?.focus();
    return ()=>dialog.close();
  },[active]);
  useLayoutEffect(()=>{
    if(open) panel.current?.querySelector<HTMLButtonElement>(".lesson-panel button")?.focus();
  },[open]);
  useEffect(()=>{
    const close=(e:PointerEvent)=>{if(!panel.current?.contains(e.target as Node)) setOpen(false);};
    function keys(e:KeyboardEvent) {
      if (active) {
        // Evita acionar os atalhos de edição do quadro sob o ponteiro.
        e.stopPropagation();
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") e.preventDefault();
      }
      if(e.key==="Escape" && (active || open || widget)){e.preventDefault();stop();}
      if(present && ["ArrowRight","ArrowLeft"].includes(e.key)){
        e.preventDefault(); e.stopPropagation();
        go(current+(e.key==="ArrowRight"?1:-1));
      }
    }
    function fullscreenChanged(){if(present && !document.fullscreenElement) stop();}
    document.addEventListener("fullscreenchange",fullscreenChanged);
    window.addEventListener("keydown",keys,true);
    window.addEventListener("pointerdown",close);
    return ()=>{document.removeEventListener("fullscreenchange",fullscreenChanged);window.removeEventListener("keydown",keys,true);window.removeEventListener("pointerdown",close);};
  });
  useEffect(()=>{
    if(!running)return;
    const interval=setInterval(()=>{
      const value=Math.max(0,Math.ceil((clock.current-Date.now())/1000));
      setSeconds(value);
      if(!value){
        clearInterval(interval);
        setRunning(false);
        setFinished(true);
        const ctx=audio.current;
        if(sound && ctx){
          const tone=ctx.createOscillator(), gain=ctx.createGain();
          tone.connect(gain).connect(ctx.destination);
          tone.frequency.value=660;
          gain.gain.setValueAtTime(.1,ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.7);
          tone.start();tone.stop(ctx.currentTime+.7);
        }
      }
    },250);
    return ()=>clearInterval(interval);
  },[running,sound]);
  useEffect(()=>()=>{void audio.current?.close();},[]);
  function preview(l:Layer, frame:Frame, width:number, height:number) {
    const ratio=Math.min(width/frame.width,height/frame.height);
    return l.toCanvas({
      x:frame.x*scale+l.x(), y:frame.y*scale+l.y(),
      width:frame.width*scale,height:frame.height*scale,pixelRatio:ratio/scale,
    });
  }
  const drawThumbnails = useEffectEvent(()=>withFullLayer(()=>{
    const l=layer.current;
    if(!l)return;
    panel.current?.querySelectorAll<HTMLCanvasElement>(".lesson-row canvas").forEach((canvas,i)=>{
      const ctx=canvas.getContext("2d");
      if(!pages[i] || !ctx)return;
      ctx.clearRect(0,0,96,54);
      ctx.drawImage(preview(l,pages[i],96,54),0,0);
    });
  }));
  useEffect(()=>{
    if(!open || !showPages || !pages.length)return;
    const id=requestAnimationFrame(()=>drawThumbnails());
    return ()=>cancelAnimationFrame(id);
  },[open,showPages,pages,shapes,scale]);
  // O minimapa captura o conteúdo quando o quadro muda e redesenha a área visível periodicamente.
  const minimap = useRef<{bounds:Frame; image:HTMLCanvasElement} | null>(null);
  const captureMap = useEffectEvent(()=>withFullLayer(()=>{
    const l=layer.current;
    if(!l)return;
    const bounds=mountedBounds();
    minimap.current={bounds,image:preview(l,bounds,348,196)};
  }));
  const drawMap = useEffectEvent(()=>{
    const ctx=mini.current?.getContext("2d"), captured=minimap.current;
    if(!ctx || !captured || !layer.current)return;
    const b=captured.bounds, v=screen();
    const x=Math.min(b.x,v.x),y=Math.min(b.y,v.y);
    const k=Math.min(174/(Math.max(b.x+b.width,v.x+v.width)-x),98/(Math.max(b.y+b.height,v.y+v.height)-y));
    region.current={x,y,width:174/k,height:98/k};
    ctx.clearRect(0,0,174,98);
    ctx.drawImage(captured.image,(b.x-x)*k,(b.y-y)*k,b.width*k,b.height*k);
    ctx.strokeStyle="#2f86ed";
    ctx.strokeRect((v.x-x)*k,(v.y-y)*k,v.width*k,v.height*k);
  });
  useEffect(()=>{
    if(!map || active)return;
    minimap.current=null;
    const init=requestAnimationFrame(()=>{captureMap();drawMap();});
    const timer=setInterval(()=>drawMap(),500);
    return ()=>{clearInterval(timer);cancelAnimationFrame(init);};
  },[map,shapes,scale,active]);
  async function pdf(all:boolean) {
    onClear(); setOpen(false);
    try {
      const {downloadPdf}=await import("../utils/classPdf");
      await new Promise(resolve=>requestAnimationFrame(resolve));
      const l=layer.current;
      if(l)withFullLayer(()=>downloadPdf(l,all?[mountedBounds()]:pages,document.querySelector<HTMLElement>(".quadro")?.style.backgroundColor || "#fff"));
    } catch {window.alert("Falha ao gerar o PDF. Tente uma área menor.");}
  }
  const controls=<div className="lesson-controls">
    {finished && <button role="status" onClick={()=>setFinished(false)}>Tempo esgotado ×</button>}
    {seconds>0 && <button onClick={()=>{
      if(!running)clock.current=Date.now()+seconds*1000;
      setRunning(!running);
    }} title="Pausar ou continuar">{running?"Ⅱ":"▶"} {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,"0")}</button>}
    {present && pages.length>0 && <><button aria-label="Página anterior" onClick={()=>go(current-1)}>‹</button>{current+1}/{pages.length}<button aria-label="Próxima página" onClick={()=>go(current+1)}>›</button></>}
    {present && <button aria-pressed={laser} onClick={()=>setLaser(!laser)}>Laser</button>}
    {present && (["Cortina","Holofote"] as const).map(name=><button key={name} aria-pressed={shade===name} onClick={()=>setShade(shade===name?undefined:name)}>{name}</button>)}
    {active ? <button className="lesson-exit" aria-keyshortcuts="Escape" onClick={stop}>Sair</button> :
      <button ref={trigger} className="lesson-main" aria-expanded={open} onClick={()=>setOpen(!open)}>Tools</button>}
  </div>;
  if(active)return <dialog className="lesson-modal" aria-label="Apresentação do quadro" ref={modal} onCancel={stop}>
    <div className="lesson-stage" data-present={present} data-shade={shade}
      onPointerEnter={point} onPointerDown={point} onPointerMove={point}
      onPointerUp={event => {
        if (dot.current && event.isPrimary && event.pointerType === "touch") dot.current.dataset.state = "released";
      }}
      onPointerLeave={event => {
        if (event.isPrimary && event.pointerType !== "touch") hidePoint();
      }}
      onPointerCancel={event => { if (event.isPrimary) hidePoint(); }}
      onContextMenu={event => event.preventDefault()}>
      {laser && <span ref={dot} aria-hidden="true" />}
    </div>
    <div className="lesson">{controls}</div>
  </dialog>;
  return <>
    {widget && <div className="lesson-widget lesson">
      <header><strong>{widget}</strong><button aria-label="Fechar ferramenta" onClick={()=>setWidget(undefined)}>×</button></header>
      {widget==="Calculadora" ? <Calculator/> : <Measure kind={widget} scale={scale}/>}
    </div>}
    <div className="lesson" ref={panel} onKeyDown={e=>{
      if (open || active || e.target !== trigger.current) e.stopPropagation();
    }}>
      {map && !present && !laser && <canvas ref={mini} className="lesson-map" width={174} height={98} aria-label="Minimapa" onClick={e=>{
        const r=region.current;
        if(!r)return;
        focus({x:r.x+r.width*e.nativeEvent.offsetX/174,y:r.y+r.height*e.nativeEvent.offsetY/98,width:0,height:0},false);
      }}/>}
      {open && <div className="lesson-panel" role="region" aria-label="Tools">
        <header><strong>Tools</strong><button aria-label="Fechar recursos" onClick={()=>{setOpen(false);trigger.current?.focus();}}>×</button></header>
        <div className="lesson-grid">
          <button onClick={()=>focus(content())}>Enquadrar tudo</button>
          <button onClick={()=>{onViewChange({x:0,y:0},1);setOpen(false);}}>Voltar à origem</button>
          <button aria-pressed={map} onClick={()=>{setMap(!map);setOpen(false);}}>Minimapa</button>
          <button onClick={()=>{onClear();setLaser(true);setOpen(false);}}>Ponteiro laser</button>
          {(["Cortina","Holofote"] as const).map(name=><button key={name} onClick={()=>{onClear();setShade(name);setOpen(false);}}>{name}</button>)}
        </div>
        <label><input type="checkbox" checked={trail} onChange={e=>setTrail(e.target.checked)}/>Rastro do laser</label>
        <label>Alinhamento <select value={alignment} onChange={e=>onAlignmentChange(e.target.value as Alignment)}>
          <option value="free">Livre</option><option value="grid">Encaixar na grade</option><option value="guides">Guias inteligentes</option>
        </select></label>
        <details open><summary>Inserir no centro</summary>
          <div className="lesson-grid">{templates.map(t=><button key={t} onClick={()=>{
            const items=makeTemplate(t,center(screen()));
            onClear(t === "Nota adesiva");
            setShapes(old=>[...old,...items]);setOpen(false);
          }}>{t}</button>)}</div>
        </details>
        <details><summary>Instrumentos</summary><div className="lesson-grid">
          {(["Calculadora","Medir distância","Medir ângulo"] as const).map(name=><button key={name} onClick={()=>{setWidget(name);setOpen(false);}}>{name}</button>)}
        </div></details>
        <details onToggle={e=>setShowPages(e.currentTarget.open)}><summary>Páginas · {pages.length}</summary>
          <small>Salve a área visível neste navegador. Remover a página mantém os desenhos.</small>
          <form onSubmit={e=>{
            e.preventDefault();
            const input=e.currentTarget.elements.namedItem("title") as HTMLInputElement;
            save([...savedPages,{...screen(),name:input.value.trim()||"Página "+(pages.length+1)}]);input.value="";
          }}><input name="title" aria-label="Nome da página" placeholder="Nome da página" maxLength={60}/><button>Salvar área</button></form>
          {pages.map((p,i)=><div className="lesson-row" key={i}><button onClick={()=>go(i)}><canvas aria-hidden width="96" height="54"/>{p.name}</button>
            <button aria-label={"Remover página "+p.name} onClick={()=>save(savedPages.filter(page=>page!==p))}>×</button></div>)}
        </details>
        <details><summary>Temporizador</summary>
          <label><input type="checkbox" checked={sound} onChange={e=>setSound(e.target.checked)}/>Aviso sonoro</label>
          <form onSubmit={e=>{
            e.preventDefault();
            const duration=Number(new FormData(e.currentTarget).get("minutes"))*60;
            if(sound && window.AudioContext){
              audio.current??=new AudioContext();
              void audio.current.resume();
            }
            clock.current=Date.now()+duration*1000;
            setFinished(false);setSeconds(duration);
            setRunning(true);setOpen(false);
          }}><input type="number" name="minutes" min="1" max="180" required defaultValue="5" aria-label="Minutos"/><button>Iniciar (min)</button></form>
        </details>
        <div className="lesson-grid">
          <button onClick={()=>{onClear();void document.documentElement.requestFullscreen?.().catch(()=>{});setPresent(true);setOpen(false);if(pages.length)go(0);else focus(content());}}>Apresentar</button>
          <button onClick={()=>void pdf(true)}>PDF do quadro</button>
          {!!pages.length && <button onClick={()=>void pdf(false)}>PDF das páginas</button>}
        </div>
      </div>}
      {controls}
    </div>
  </>;
}
