// Downsampled luminance only. Never retain or transmit camera frames.
export function assessFrame(data:Uint8ClampedArray,w:number,h:number,width:number,height:number,previous?:Uint8Array){
  const pixels=new Uint8Array(w*h);
  let light=0,white=0,motion=0,detail=0;
  const edges=[0,0,0,0];
  for(let i=0;i<pixels.length;i++){
    const y=Math.floor(i/w),x=i%w;
    const v=pixels[i]=(data[i*4]*3+data[i*4+1]*6+data[i*4+2])/10;
    light+=v;
    if(v>248)white++;
    if(previous)motion+=Math.abs(v-previous[i]);
    if(x && y){
      const dx=Math.abs(v-pixels[i-1]),dy=Math.abs(v-pixels[i-w]);
      detail+=dx+dy;
      if(dx>32 && x<w*.23) edges[0]++;
      if(dx>32 && x>w*.77) edges[1]++;
      if(dy>32 && y<h*.23) edges[2]++;
      if(dy>32 && y>h*.77) edges[3]++;
    }
  }
  const n=w*h;
  const hint:keyof typeof frameHints.en= Math.min(width,height)<480 ? 'resolution' : light/n<55 ? 'dark'
    : light/n>225 || white/n>.2 ? 'glare' : !previous || motion/n>9 ? 'motion'
    : detail/n<7 ? 'focus' : edges.some(v=>v<12) ? 'frame' : 'steady';
  return {pixels,hint};
}
export const frameHints={
 en:{resolution:'Use a higher resolution or choose a photo',dark:'Improve the lighting',glare:'Tilt the card to reduce glare',motion:'Hold the card steady',focus:'Move closer and let the camera focus',frame:'Keep all four corners visible',steady:'Hold still and check the text before capture'},
 si:{resolution:'ඉහළ විභේදනයක් සහිත ඡායාරූපයක් තෝරන්න',dark:'ආලෝකය වැඩි කරන්න',glare:'දිලිසීම අඩු කිරීමට කාඩ්පත ඇල කරන්න',motion:'කාඩ්පත නිශ්චලව තබන්න',focus:'තව ටිකක් ළං කරන්න',frame:'කොන් හතරම පෙන්වන්න',steady:'අකුරු පැහැදිලි දැයි බලන්න'},
 ta:{resolution:'அதிக தெளிவுள்ள படத்தைத் தேர்ந்தெடுக்கவும்',dark:'வெளிச்சத்தை அதிகரிக்கவும்',glare:'ஒளிப் பிரதிபலிப்பைக் குறைக்கவும்',motion:'அட்டையை அசைக்காமல் பிடிக்கவும்',focus:'சற்று அருகில் வரவும்',frame:'நான்கு மூலைகளையும் காட்டவும்',steady:'எழுத்துகள் தெளிவாக உள்ளதா எனப் பார்க்கவும்'}
};
