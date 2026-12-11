import React,{useEffect,useRef,useState} from 'react';
const paths={teaching:"M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2zM8 7h8m-8 4h5",coverage:"M4 3h16v18H4zM8 8l1 1 2-2m2 1h3m-8 6 1 1 2-2m2 1h3",study:'M12 5C9 3 6 3 3 4v14c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1v14',home:'M3 11l9-7 9 7v9H15v-6H9v6H3z',res:'M4 4h6l2 2h8v13H4z',chat:'M4 5h16v11H9l-5 4z',org:'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4',users:'M2 21c0-5 3-7 7-7s7 2 7 7M9 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M17 4a4 4 0 0 1 0 8M22 21c0-4-2-6-4-6',cls:'M3 4h18v12H3zM8 20h8M12 16v4',lib:'M4 4h4v16H4zM10 4h4v16h-4zM16 5l3.5-1 3 15-3.5 1z',bell:'M6 16v-5a6 6 0 0112 0v5l2 2H4zM10 21h4',out:'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11',calendar:'M4 6h16v15H4zM8 3v6M16 3v6M4 11h16',settings:'M4 6h16M4 12h16M4 18h16M8 3v6M16 9v6M10 15v6'};
export function Icon({name}){return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]||paths.home}/></svg>}
export function Avatar({name='?',large=false}){const palette=['#0e8f8a','#e0613f','#3f7cd6','#c2892b','#7a9a3a','#c0507a'];const color=palette[[...name].reduce((a,c)=>a+c.charCodeAt(0),0)%palette.length];return <span className="av" style={{background:color,width:large?48:36,height:large?48:36}}>{name.split(/\s+/).map(x=>x[0]).join('').slice(0,2).toUpperCase()}</span>}
export function Card({title,children,extra}){return <section className="card"><div className="tools"><h3 className="grow">{title}</h3>{extra}</div>{children}</section>}
export function Empty({children='Nothing here yet.'}){return <div className="empty">{children}</div>}
export function Form({fields,onSubmit,submit='Save',initial={}}){const [busy,setBusy]=useState(false),[error,setError]=useState('');return <form className="form" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget),data={};for(const field of fields){const k=field.name;data[k]=field.multiple?f.getAll(k):f.get(k);if(field.type==='number')data[k]=Number(data[k]);if(field.type==='checkbox')data[k]=f.has(k)}setBusy(true);setError('');try{await onSubmit(data,e.currentTarget)}catch(err){setError(err.message)}finally{setBusy(false)}}}>{fields.map(f=><label className="f" key={f.name}>{f.label}{f.options?<select className="in" name={f.name} multiple={f.multiple} defaultValue={initial[f.name]??(f.multiple?[]:'')} required={f.required!==false}>{!f.multiple&&<option value="">{f.required===false?'None':'Select…'}</option>}{f.options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>:f.type==='textarea'?<textarea className="in" name={f.name} defaultValue={initial[f.name]} maxLength={f.maxLength} required={f.required!==false}/>:<input className="in" name={f.name} type={f.type||'text'} defaultValue={f.type==='file'?undefined:initial[f.name]} required={f.required!==false} min={f.min} max={f.max} minLength={f.minLength} maxLength={f.maxLength} accept={f.accept}/>}</label>)}{error&&<p role="alert" className="error">{error}</p>}<button className="btn pri" disabled={busy}>{busy?'Saving…':submit}</button></form>}
export function Modal({title,children,onClose}) {
  const dialog=useRef(null);
  useEffect(()=>{
    const previous=document.activeElement;
    (dialog.current.querySelector('input, select, textarea')||dialog.current.querySelector('button')).focus();
    return ()=>{if(previous?.isConnected)previous.focus()};
  },[]);
  return <div className="modal-shade" onClick={onClose}>
    <section ref={dialog} className="glass modal" role="dialog" aria-modal="true" aria-label={title}
      onClick={e=>e.stopPropagation()} onKeyDown={e=>{
        if(e.key==='Escape')onClose();
        if(e.key!=='Tab')return;
        const buttons=[...dialog.current.querySelectorAll('input, select, textarea, button, a[href]')]
          .filter(item=>!item.disabled&&item.tabIndex>=0);
        const edge=e.shiftKey?buttons[0]:buttons.at(-1);
        if(document.activeElement===edge){
          e.preventDefault();
          (e.shiftKey?buttons.at(-1):buttons[0]).focus();
        }
      }}>
      <div className="tools"><h2 className="grow">{title}</h2><button className="x" aria-label="Close" onClick={onClose}>✕</button></div>
      {children}
    </section>
  </div>;
}
