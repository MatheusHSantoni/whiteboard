import type { Point, Shape } from "../types/shapes";
export const templates = ["Nota adesiva", "Mapa mental", "Fluxograma", "Plano de aula", "Régua", "Triângulo", "Transferidor"] as const;
export function makeTemplate(kind: typeof templates[number], center: Point) {
  const items: Shape[] = [];
  const id = () => crypto.randomUUID();
  const groupId = id();
  const point = (x: number,y: number) => ({ x: center.x+x, y: center.y+y });
  const line = (x: number,y: number,dx: number,dy: number) =>
    items.push({id:id(), groupId,type:"line",...point(x,y),dx,dy,color:"#7883ac"});
  function label(x:number,y:number,text:string,width:number,fontSize=18, group=groupId) {
    items.push({id:id(),groupId:group,type:"text",...point(x,y),width,text,fontSize,color:"#283557"});
  }
  function box(x:number,y:number,text:string,fillColor:string,width=162,height=76,sticky?: "placeholder") {
    const key = id();
    items.push({id:key,groupId:key,type:"rectangle",...point(x,y),width,height,fillColor,color:fillColor,sticky});
    label(x+14,y+16,text,width-28,18,key);
    return key;
  }
  switch(kind) {
    case "Nota adesiva": box(-96,-85,"Minha nota","#ffeb95",192,170,"placeholder"); break;
    case "Plano de aula":
      ["Objetivos","Atividade","Revisão"].forEach((t,i)=>box(-290+200*i,-125,t,["#d5f6ec","#fff0be","#e5dfff"][i],180,250));
      break;
    case "Fluxograma": {
      const ids = ["Início","Processo","Resultado"].map((t,i)=>box(-310+i*229,-38,t,"#ddd7ff"));
      for (let i=0;i<2;i++) items.push({type:"arrow",id:id(),...point(-148+i*229,0),dx:67,dy:0,startTarget:ids[i],endTarget:ids[i+1]});
      break;
    }
    case "Mapa mental": {
      const main = box(-81,-38,"Tema","#d8ceff");
      for (const side of [-1,1]) for (const row of [-1,1]) {
        const branch = box(252*side-81,120*row-38,"Ideia","#c7eee9");
        items.push({id:id(), type:"line", ...point(81*side,0), dx:90*side, dy:120*row, startTarget:main,endTarget:branch});
      }
      break;
    }
    case "Régua":
      line(-200,0,400,0);
      for(let i=0;i<=40;i++){
        line(-200+i*10,0,0,i%5?8:18);
        if(i%5===0) label(-202+i*10,22,String(i*10),50,12);
      }
      break;
    case "Triângulo": line(-120,80,240,0); line(-120,80,0,-160); line(-120,-80,240,160); break;
    case "Transferidor":
      line(-150,60,300,0);
      for(let i=0;i<=180;i+=5){
        const a=i*Math.PI/180;
        const x=Math.cos(a),y=-Math.sin(a);
        line(150*x,60+150*y,-x*(i%30?8:18),-y*(i%30?8:18));
        if(i%30===0) label(116*x-10,52+116*y,i+"°",50,12);
      }
  }
  return items;
}
