import type {Shape} from "../../types/shapes";

// Assess the outline in local coordinates. Keep ambiguous strokes intact.
export function recognizeStroke(stroke: Shape): Shape {
  if (stroke.type !== "pencil" || stroke.points.length < 4) return stroke;
  const pts = stroke.points;
  const dx = pts[pts.length-2], dy = pts[pts.length-1];
  const distance = Math.hypot(dx,dy);
  let left = 0, top = 0, right = 0, bottom = 0, length = 0, deviation = 0;
  for (let i=2; i<pts.length; i+=2) {
    const x=pts[i], y=pts[i+1];
    left=Math.min(x,left); top=Math.min(y,top);
    right=Math.max(x,right); bottom=Math.max(y,bottom);
    length+=Math.hypot(x-pts[i-2],y-pts[i-1]);
    deviation=Math.max(deviation,Math.abs(x*dy-y*dx));
  }
  const { id, color, x, y } = stroke;
  if (distance>=24 && length<1.1*distance && deviation < distance*Math.max(3,distance*.05)) {
    return {id, color, x, y, type:"line", dx, dy};
  }
  const width=right-left, height=bottom-top;
  if (Math.min(width,height)<16 || distance>Math.max(width,height)*.22 ||
      length<1.35*(width+height) || length>2.65*(width+height)) return stroke;
  let rectangleError=0, circleError=0;
  for (let i=0; i<pts.length; i+=2) {
    const nx=Math.abs(2*(pts[i]-left)/width-1);
    const ny=Math.abs(2*(pts[i+1]-top)/height-1);
    rectangleError+=1-Math.max(nx,ny);
    circleError+=Math.abs(1-Math.hypot(nx,ny));
  }
  if (circleError<rectangleError && circleError < pts.length*.06 && Math.abs(width-height)<width*.28) {
    return {id, color, type:"circle", x:x+left+width/2, y:y+top+height/2, radius:(width+height)/4, noFill:true};
  }
  if (rectangleError < pts.length*.05) {
    return {id, color, type:"rectangle", x:x+left, y:y+top, width, height, noFill:true};
  }
  return stroke;
}
