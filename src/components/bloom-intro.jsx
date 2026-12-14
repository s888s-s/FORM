import React, { useEffect, useRef, useState } from 'react';
import bloomImage from '../assets/forma-bloom.png';

export function BloomIntro() {
  const [visible,setVisible]=useState(()=>typeof window!=='undefined'&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [phase,setPhase]=useState('growing');
  const flower=useRef(null),backdrop=useRef(null);
  useEffect(()=>{
    if(!visible)return;
    const target=document.querySelector('.brand-bloom'),image=flower.current,background=backdrop.current;
    if(!target||!image||!image.animate){setVisible(false);return;}
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
    const previousVisibility=target.style.visibility;
    let cancelled=false,growth,flight,fade,hold;
    const finish=()=>{if(cancelled)return;target.style.visibility=previousVisibility;setVisible(false);};
    target.style.visibility='hidden';
    const fallback=setTimeout(finish,6500);
    const start=()=>{
      if(cancelled)return;
      const rect=target.getBoundingClientRect(),size=Math.min(window.innerWidth,window.innerHeight)*.92;
      const left=(window.innerWidth-size)/2,top=(window.innerHeight-size)/2;
      Object.assign(image.style,{width:`${size}px`,height:`${size}px`,left:`${left}px`,top:`${top}px`});
      growth=image.animate([{clipPath:'inset(100% 0 0 0)'},{clipPath:'inset(0 0 0 0)'}],{duration:1800,easing:'ease-in-out',fill:'forwards'});
      growth.finished.then(()=>{
        if(cancelled)return;
        setPhase('holding');
        hold=setTimeout(()=>{
          if(cancelled)return;
          setPhase('flying');
          flight=image.animate([
            {transform:'translate(0,0) scale(1)'},
            {transform:`translate(${rect.left-left}px,${rect.top-top}px) scale(${rect.width/size})`},
          ],{duration:1200,easing:'cubic-bezier(.22,.75,.22,1)',fill:'forwards'});
          fade=background.animate([{opacity:1,offset:0},{opacity:1,offset:.5},{opacity:0,offset:1}],{duration:1200,fill:'forwards'});
          flight.finished.then(finish,finish);
        },1200);
      },finish);
    };
    if(typeof image.decode==='function')image.decode().then(start,finish);else start();
    window.addEventListener('resize',finish);
    motion.addEventListener('change',finish);
    return ()=>{cancelled=true;clearTimeout(fallback);clearTimeout(hold);growth?.cancel();flight?.cancel();fade?.cancel();target.style.visibility=previousVisibility;window.removeEventListener('resize',finish);motion.removeEventListener('change',finish);};
  },[visible]);
  if(!visible)return null;
  return <div className="bloom-intro" data-phase={phase} aria-hidden="true"><div className="bloom-intro-backdrop" ref={backdrop}/><img className="bloom-intro-flower" ref={flower} src={bloomImage} alt=""/></div>;
}
