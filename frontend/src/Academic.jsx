import StudentImport from './StudentImport';
import React,{useState} from 'react';import {id,label,date,size,download} from './api';import {Card,Empty,Form,Avatar} from './ui';
const days=['Mon','Tue','Wed','Thu','Fri','Sat'];const field=(name,label,type='text',extra={})=>({name,label,type,...extra});const options=(arr,fn=x=>x.name)=>arr.map(x=>({value:id(x),label:fn(x)}));const choices=arr=>arr.map(x=>({value:x,label:x}));const sectionField=d=>field('section','Class','text',{options:options(d.sections,label)});const edit=(open,title,fields,save,initial)=>open(title,fields,save,initial);
export function Timetable({data,me,open,act}) {
  const [sectionId,setSectionId]=useState('');
  const [day,setDay]=useState(0);
  const selected=data.sections.some(s=>id(s)===sectionId)?sectionId:id(data.sections[0]);
  const rows=data.timetables.find(t=>id(t.section)===selected)?.entries||[];
  const canEdit=me.role==='admin'&&selected;
  const visibleDays=day?[day]:days.map((_,index)=>index+1);
  const visibleRows=rows.filter(entry=>visibleDays.includes(entry.day));
  const slots=[...new Set(visibleRows.map(entry=>entry.start+'–'+entry.end))].sort();
  const periodFields=[
    field('day','Day','number',{min:1,max:6}),field('start','Starts','time'),
    field('end','Ends','time'),field('subject','Subject'),field('room','Classroom'),
    field('faculty','Assigned faculty','text',{
      options:options(data.users.filter(user=>user.role==='faculty'&&user.active&&user.sections.some(section=>id(section)===selected))),
      required:false
    })
  ];
  const save=entries=>act('/timetables/'+selected,'PUT',{entries});
  const sectionPicker=<select className="in compact" aria-label="Timetable section" value={selected} onChange={e=>setSectionId(e.target.value)}>
    {data.sections.map(s=><option key={id(s)} value={id(s)}>{label(s)}</option>)}
  </select>;

  return <Card title="Weekly timetable" extra={sectionPicker}>
    <div className="tools timetable-days" role="group" aria-label="Timetable view">
      {['Full week',...days].map((name,index)=><button key={name} type="button"
        className={'btn '+(day===index?'pri':'')} aria-pressed={day===index}
        onClick={()=>setDay(index)}>{name}</button>)}
    </div>
    {slots.length>0?<div className="scroll">
      <div className={'tt'+(day?' tt-day':'')}>
        <span/>
        {visibleDays.map(value=><div key={value} className="th2">{days[value-1]}</div>)}
        {slots.map(slot=>{
          const [start,end]=slot.split('–');
          return <React.Fragment key={slot}>
            <div className="tm">{start}<span>{end}</span></div>
            {visibleDays.map(value=>{
              const classes=visibleRows.filter(entry=>entry.day===value&&entry.start===start&&entry.end===end);
              return <div key={value} className="timetable-slot">
                {classes.map((entry,index)=><div key={id(entry)||index} className="cell" style={{'--c':'var(--ac)'}}>
                  <b>{entry.subject}</b><span>{entry.room}</span>
                  {canEdit&&<>
                    <span>{data.users.find(user=>id(user)===id(entry.faculty))?.name||'No faculty assigned'}</span>
                    <button className="mini" onClick={()=>edit(open,'Edit timetable class',periodFields,
                      values=>save(rows.map(row=>row===entry?{...row,...values}:row)),{...entry,faculty:id(entry.faculty)})}>Edit</button>
                    <button className="mini" onClick={()=>save(rows.filter(row=>row!==entry)).catch(()=>{})}>Remove</button>
                  </>}
                </div>)}
                {!classes.length&&<div className="cell free"/>}
              </div>;
            })}
          </React.Fragment>;
        })}
      </div>
    </div>:<Empty>{day?'No classes scheduled for this day.':'No schedule configured.'}</Empty>}
    {canEdit&&<button className="btn" onClick={()=>edit(open,'Add timetable class',periodFields,values=>save([...rows,values]),day?{day}:undefined)}>+ Add class</button>}
  </Card>;
}
export function Deadlines({data,me,open,act}){const [month,setMonth]=useState(()=>new Date(new Date().getFullYear(),new Date().getMonth(),1)),[selected,setSelected]=useState('');const y=month.getFullYear(),m=month.getMonth(),count=new Date(y,m+1,0).getDate(),start=(month.getDay()+6)%7;const key=d=>new Date(d).toLocaleDateString('en-CA');const dayRows=selected?data.deadlines.filter(d=>key(d.due)===selected):data.deadlines;return <Card title="Deadlines" extra={me.role!=='student'&&<button className="btn" onClick={()=>edit(open,'New deadline',[sectionField(data),field('subject','Subject'),field('title','Assignment'),field('due','Due date','datetime-local')],v=>act('/deadlines','POST',v))}>+ Add</button>}><div className="calw"><div><div className="tools"><button className="btn" onClick={()=>setMonth(new Date(y,m-1,1))}>‹</button><b className="grow">{month.toLocaleDateString(undefined,{month:'long',year:'numeric'})}</b><button className="btn" onClick={()=>setMonth(new Date(y,m+1,1))}>›</button></div><div className="cg">{[...days,'Sun'].map(d=><div className="dw" key={d}>{d}</div>)}{Array.from({length:start},(_,i)=><span key={'blank'+i}/>)}{Array.from({length:count},(_,i)=>{const k=key(new Date(y,m,i+1)),has=data.deadlines.some(d=>key(d.due)===k);return <button className={'cd '+(selected===k?'sel':key(new Date())===k?'tod':'')} key={i} onClick={()=>setSelected(selected===k?'':k)}>{i+1}<span className="dots">{has&&<i style={{background:'var(--co)'}}/>}</span></button>})}</div></div><div>{selected&&<button className="btn" onClick={()=>setSelected('')}>All deadlines</button>}{dayRows.map(d=>{const done=d.doneBy.some(u=>id(u)===id(me));return <div key={id(d)} className={'row dl '+(done?'done':'')}><div className="grow"><b>{d.title}</b><div className="mut sm">{d.subject} · {date(d.due)}</div></div>{me.role==='student'?<input aria-label="Mark complete" type="checkbox" checked={done} onChange={()=>act('/deadlines/'+id(d)+'/toggle','POST')}/>:<button className="mini" onClick={()=>act('/deadlines/'+id(d),'DELETE')}>Delete</button>}</div>})}{!dayRows.length&&<Empty>No deadlines.</Empty>}</div></div></Card>}
export function Notices({data,me,open,act}){return <Card title="Recent notices" extra={me.role!=='student'&&<button className="btn" onClick={()=>edit(open,'Publish notice',[{...sectionField(data),required:me.role!=='admin'},field('text','Notice','textarea')],v=>act('/notices','POST',v))}>+ Notice</button>}>{data.notices.map(n=><div key={id(n)} className="row"><span className="ic" style={{background:'#e0613f'}}>!</span><div className="grow"><div>{n.text}</div><span className="mut sm">{n.by?.name} · {date(n.createdAt)}</span></div>{(me.role==='admin'||id(n.by)===id(me))&&<button className="mini" onClick={()=>act('/notices/'+id(n),'DELETE')}>Delete</button>}</div>)}{!data.notices.length&&<Empty>No notices.</Empty>}</Card>}
export function Resources({data,me,token,open,act,report}) {
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState('all');
  const isStudent=me.role==='student';
  const rows=data.resources.filter(resource=>
    (isStudent||filter==='all'||resource.by?.role===filter)
    &&[resource.title,resource.subject,resource.by?.name].join(' ').toLowerCase().includes(query.toLowerCase())
  );
  const isStudentShare=resource=>resource.audience==='students';
  const renderFiles=files=><div className="grid">{files.map(resource=><Card key={id(resource)} title={resource.title}>
    <span className="mut sm">{resource.subject} · {resource.by?.name}</span>
    <div className="row">
      <span className="ic" style={{background:'var(--ac)'}}>{resource.file?.name?.split('.').pop().toUpperCase()}</span>
      <div className="grow break">{resource.file?.name}<div className="mut sm">{size(resource.file?.size||0)}</div></div>
    </div>
    <button className="btn" onClick={()=>download(token,'/resources/'+id(resource)+'/file',resource.file.name).catch(report)}>Download</button>
    {(me.role==='admin'||id(resource.by)===id(me))&&<button className="btn" onClick={()=>act('/resources/'+id(resource),'DELETE').catch(()=>{})}>Delete</button>}
  </Card>)}</div>;

  return <>
    <div className="tools">
      <input className="in" placeholder="Search files, subject or uploader" value={query} onChange={e=>setQuery(e.target.value)}/>
      {!isStudent&&<select className="in compact" aria-label="Filter files by uploader role" value={filter} onChange={e=>setFilter(e.target.value)}>
        {['all','faculty','admin'].map(role=><option key={role}>{role}</option>)}
      </select>}
      <button className="btn pri" onClick={()=>edit(open,isStudent?'Share with classmates':'Share class file',[
        sectionField(data),field('title','Title'),field('subject','Subject'),
        field('file','File','file',{accept:'.pdf,.jpg,.jpeg,.png,.webp,.zip,.docx,.xlsx,.pptx'})
      ],values=>{
        const form=new FormData();
        Object.entries(values).forEach(([key,value])=>form.append(key,value));
        return act('/resources','POST',form);
      })}>+ Upload</button>
    </div>
    {isStudent?<>
      <h3>Student resource sharing</h3>
      {renderFiles(rows.filter(isStudentShare))}
      {!rows.some(isStudentShare)&&<Empty>No matching student resources.</Empty>}
      <h3>Faculty and administrator resources</h3>
      {renderFiles(rows.filter(resource=>!isStudentShare(resource)))}
      {rows.every(isStudentShare)&&<Empty>No matching faculty or administrator resources.</Empty>}
    </>:rows.length?renderFiles(rows):<Empty>No matching resources.</Empty>}
  </>;
}
export function LibraryView({data,me,open,act}){const [q,setQ]=useState(''),[sem,setSem]=useState(''),[fav,setFav]=useState(()=>{try{return JSON.parse(localStorage.getItem('ss-favorites')||'[]')}catch{return []}}),[saved,setSaved]=useState(false);const toggle=x=>{const v=fav.includes(x)?fav.filter(y=>y!==x):[...fav,x];setFav(v);localStorage.setItem('ss-favorites',JSON.stringify(v))};const subjectFields=[field('name','Subject name'),field('code','Subject code'),field('semester','Semester','number',{min:1,max:8}),field('department','Department','text',{options:options(data.departments),required:false})];const libFields=[field('title','Resource title'),field('type','Type','text',{options:choices(['Question paper','Book','Video','Lab','Portal','Solved paper'])}),field('url','Resource URL','url'),field('subject','Subject','text',{options:options(data.subjects),required:false})];const match=(x,s)=>[x.title,x.type,s?.name,s?.code].join(' ').toLowerCase().includes(q.toLowerCase())&&(!saved||fav.includes(id(x)));const item=x=><div className="lr" key={id(x)}><span className="ic" style={{background:'var(--ac)'}}>↗</span><div className="grow"><b>{x.title}</b><div className="mut sm">{x.type}</div></div><button className={'x star '+(fav.includes(id(x))?'on':'')} onClick={()=>toggle(id(x))} aria-label="Save resource">★</button><a className="btn" href={x.url} target="_blank" rel="noreferrer">Open</a>{me.role==='admin'&&<><button className="mini" onClick={()=>edit(open,'Edit resource',libFields.filter(f=>f.name!=='subject'),v=>act('/library/'+id(x),'PATCH',v),x)}>Edit</button><button className="mini" onClick={()=>act('/library/'+id(x),'DELETE')}>Delete</button></>}</div>;return <><div className="dlh"><div><span className="pill">Digital library</span><h2>Learn beyond the classroom.</h2><p>Question papers, e-books, videos and trusted academic portals.</p></div><div className="dls"><div><b>{data.subjects.length}</b><span>Subjects</span></div><div><b>{data.library.length}</b><span>Resources</span></div><div><b>{fav.length}</b><span>Saved</span></div></div></div><div className="tools"><input className="in" placeholder="Search subjects, topics or codes" value={q} onChange={e=>setQ(e.target.value)}/><select className="in compact" value={sem} onChange={e=>setSem(e.target.value)}><option value="">All semesters</option>{Array.from({length:8},(_,i)=><option key={i}>{i+1}</option>)}</select><button className="btn" onClick={()=>setSaved(!saved)}>{saved?'All resources':'★ Saved'}</button>{me.role==='admin'&&<><button className="btn" onClick={()=>edit(open,'New subject',subjectFields,v=>act('/subjects','POST',v))}>+ Subject</button><button className="btn pri" onClick={()=>edit(open,'Add resource',libFields,v=>act('/library','POST',v))}>+ Resource</button></>}</div><div className="subs">{data.subjects.filter(s=>!sem||String(s.semester)===sem).map(s=><section className="sub" key={id(s)}><header className="subh"><span className="code" style={{'--c':'var(--ac)'}}>{s.code}</span><div className="grow"><h3>{s.name}</h3><span className="mut sm">Semester {s.semester}</span></div>{me.role==='admin'&&<><button className="mini" onClick={()=>edit(open,'Edit subject',subjectFields.filter(f=>f.name!=='department'),v=>act('/subjects/'+id(s),'PATCH',v),s)}>Edit</button><button className="mini" onClick={()=>act('/subjects/'+id(s),'DELETE')}>Delete</button></>}</header>{data.library.filter(x=>id(x.subject)===id(s)&&match(x,s)).map(item)}</section>)}</div><Card title="Educational portals">{data.library.filter(x=>!x.subject&&match(x)).map(item)}</Card></>}
export function Organization({data,me,open,act}){const df=[field('name','Department name'),field('code','Department code')];return <><div className="tools"><h2 className="grow">Departments · Years · Sections</h2><button className="btn pri" onClick={()=>edit(open,'New department',df,v=>act('/departments','POST',v))}>+ Department</button><button className="btn" onClick={()=>edit(open,'New section',[field('department','Department','text',{options:options(data.departments)}),field('year','Academic year','number',{min:1,max:4}),field('name','Section name')],v=>act('/sections','POST',v))}>+ Section</button></div>{data.departments.map(d=><Card key={id(d)} title={d.name+' · '+d.code} extra={<><button className="mini" onClick={()=>edit(open,'Edit department',df,v=>act('/departments/'+id(d),'PATCH',v),d)}>Edit</button><button className="mini" onClick={()=>act('/departments/'+id(d),'DELETE')}>Delete</button></>}><div className="grid">{[1,2,3,4].map(y=><div className="card" key={y}><h3>Year {y}</h3>{data.sections.filter(s=>id(s.department)===id(d)&&s.year===y).map(s=><div className="row" key={id(s)}><div className="grow"><b>Section {s.name}</b><div className="mut sm">{s.classTeacher?.name||'No class teacher'}</div></div><button className="mini" onClick={()=>edit(open,'Assign class teacher',[field('classTeacher','Faculty','text',{options:options(data.users.filter(u=>u.role==='faculty'&&u.active&&u.sections.some(x=>id(x)===id(s)))),required:false})],v=>act('/sections/'+id(s),'PATCH',v),{classTeacher:id(s.classTeacher)})}>Assign</button>{me.role==='admin'&&<button className="mini" onClick={()=>{
  if(window.confirm('Delete '+label(s)+'? Only sections without linked users or records can be deleted.')) {
    act('/sections/'+id(s),'DELETE').catch(()=>{});
  }
}}>Delete</button>}</div>)}{!data.sections.some(s=>id(s.department)===id(d)&&s.year===y)&&<span className="mut sm">No sections</span>}</div>)}</div></Card>)}<Timetable data={data} me={me} open={open} act={act}/></>}
export function Users({data,open,act,token}){const [q,setQ]=useState(''),[role,setRole]=useState('student');const fields=[field('name','Full name'),field('email','College email','email'),field('password','Initial password','password',{minLength:10}),...(role==='student'?[field('usn','USN (optional)','text',{required:false}),sectionField(data)]:role==='faculty'?[field('sections','Assigned classes','text',{options:options(data.sections,label),multiple:true,required:false}),field('subject','Main subject','text',{required:false})]:[])];return <><StudentImport data={data} token={token} act={act}/><div className="tools"><input className="in" value={q} onChange={e=>setQ(e.target.value)} placeholder="Find users"/><select className="in compact" value={role} onChange={e=>setRole(e.target.value)}>{['student','faculty','admin'].map(x=><option key={x}>{x}</option>)}</select><button className="btn pri" onClick={()=>edit(open,'Create '+role,fields,v=>act('/users','POST',{...v,role}))}>+ Create account</button></div><Card title="User accounts">{data.users.filter(u=>[u.name,u.email,u.usn,u.role].join(' ').toLowerCase().includes(q.toLowerCase())).map(u=><div className="row" key={id(u)}><Avatar name={u.name}/><div className="grow break"><b>{u.name}</b><div className="mut sm">{u.email} {u.usn&&' · '+u.usn} · {u.role} · {u.active?'Active':'Inactive'}</div></div><button className="mini" onClick={()=>edit(open,'Edit '+u.name,[field('name','Name'),...(u.role==='student'?[field('usn','USN (optional)','text',{required:false}),sectionField(data)]:u.role==='faculty'?[field('sections','Assigned classes','text',{options:options(data.sections,label),multiple:true,required:false})]:[]),field('password','New password (optional)','password',{required:false,minLength:10})],v=>act('/users/'+id(u),'PATCH',v),{...u,password:'',section:id(u.section),sections:u.sections.map(id)})}>Edit</button><button className="mini" onClick={()=>act('/users/'+id(u),'PATCH',{active:!u.active})}>{u.active?'Deactivate':'Activate'}</button></div>)}</Card></>}
export function Classes({data,me,go}){return <div className="grid">{data.sections.map(s=><Card key={id(s)} title={label(s)}><span className="mut sm">{s.department?.name} · Year {s.year}</span>{data.users.filter(u=>u.role==='student'&&id(u.section)===id(s)).map(u=><div className="row" key={id(u)}><Avatar name={u.name}/><span>{u.name}</span></div>)}<button className="btn" onClick={()=>go('chat')}>Class conversations</button></Card>)}</div>}
