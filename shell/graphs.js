// Actual measurements only. No drawing-area or Cairo dependency.
export const WINDOW_SECONDS = 60;
export const PLOT_WIDTH = 340;
export const PLOT_HEIGHT = 104;
export function appendSample(samples,value,time) {
    if (!Number.isFinite(time)) return;
    if (samples.length && time < samples[samples.length-1].time) samples.length=0;
    samples.push({time,value:Number.isFinite(value)?Math.max(0,Math.min(100,value)):null});
    while(samples.length && (samples[0].time < time-WINDOW_SECONDS || samples.length>121)) samples.shift();
}
// Returns ordinary line rectangles, with a pivot on the starting endpoint.
export function traceGeometry(samples,w=PLOT_WIDTH,h=PLOT_HEIGHT) {
    const segments=[];
    if(!samples.length) return {segments,dot:null};
    const now=samples[samples.length-1].time;
    const x=t=>4+(w-8)*(1-(now-t)/WINDOW_SECONDS);
    const y=v=>4+(h-8)*(1-v/100);
    let last=null;
    for(const s of samples) {
        if(s.value===null){last=null;continue;}
        if(last && s.time-last.time<=3 && s.time>last.time){
            // Straight sample-to-sample segments preserve measured values.
            const dx=x(s.time)-x(last.time),dy=y(s.value)-y(last.value);
            segments.push({x:x(last.time),y:y(last.value),length:Math.hypot(dx,dy),angle:Math.atan2(dy,dx)*180/Math.PI});
        }
        last=s;
    }
    const v=samples[samples.length-1].value;
    return {segments,dot:v===null?null:{x:x(now),y:y(v)}};
}
