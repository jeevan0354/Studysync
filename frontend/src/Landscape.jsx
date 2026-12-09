import React from "react";
export default function Landscape(){return <div className="env" aria-hidden="true"><svg viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
 <defs>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="light-dark(#a9d6dc,#0b2430)" style={{stopColor:"var(--sk1)"}}/><stop offset=".62" stopColor="#ffd9c6" style={{stopColor:"var(--sk2)"}}/><stop offset="1" stopColor="#6fb3b0" style={{stopColor:"var(--sk3)"}}/></linearGradient>
  <radialGradient id="sun" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#fff6e8"/><stop offset="1" stopColor="#fff6e8" stopOpacity="0"/></radialGradient>
  <linearGradient id="lake" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{stopColor:"var(--lk1)"}}/><stop offset="1" style={{stopColor:"var(--lk2)"}}/></linearGradient>
 </defs>
 <rect width="1600" height="1000" fill="url(#sky)"/>
 <circle cx="1150" cy="560" r="260" fill="url(#sun)" opacity=".9"/>
 <path d="M0 640 L180 520 300 590 460 450 640 600 780 520 920 610 1080 470 1240 580 1400 500 1600 610 V1000 H0z" style={{fill:"var(--m1)"}}/>
 <path d="M0 680 L240 590 420 660 600 570 820 670 1000 590 1220 680 1420 600 1600 670 V1000 H0z" style={{fill:"var(--m2)"}}/>
 <rect y="700" width="1600" height="300" fill="url(#lake)"/>
 <g style={{stroke:"var(--rip)"}} strokeWidth="2" opacity=".5"><path d="M300 760h180M900 790h260M560 850h140M1200 880h200M140 900h160"/></g>
</svg></div>}
