const {importStudents,usnOf}=require('./import-students');
const express=require('express'),http=require('http'),jwt=require('jsonwebtoken'),bcrypt=require('bcryptjs'),cors=require('cors'),multer=require('multer'),{rateLimit}=require('express-rate-limit'),{Server}=require('socket.io'),path=require('path'),fs=require('fs');const env=require('./config'),M=require('./models'),{id,sections,canSection,canChat,canDirect,canConversation,safeFile}=require('./policy');const {mongoose,User,Department,Section,Timetable,Deadline,Notice,Subject,Library,Conversation,Message,Resource,Notification}=M;
const teachingRoutes=require('./teaching-routes');
const {teachingNotifications,readTeachingNotifications}=teachingRoutes;
const {protectTimetable,clock,localDay,upcoming}=require('./teaching-schedule');
const {detectTransactions,withSectionWrite}=require('./section-writes');
const app=express(),server=http.createServer(app),io=new Server(server,{cors:{origin:env.origin},allowRequest:(req,cb)=>cb(null,!req.headers.origin||req.headers.origin===env.origin),maxHttpBufferSize:1e5});app.disable('x-powered-by');if(env.trustProxy)app.set('trust proxy',1);app.use(cors({origin:env.origin}));app.use(express.json({limit:'256kb'}));app.use('/api',rateLimit({windowMs:60000,limit:600}));app.use((req,res,next)=>{res.set('X-Content-Type-Options','nosniff');res.set('Referrer-Policy','same-origin');next()});const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);const fail=(status,message)=>{throw Object.assign(Error(message),{status})};const check=(condition,message='Forbidden')=>{if(!condition)fail(403,message)};const get=async(Model,x)=>{if(!mongoose.isValidObjectId(x))fail(400,'Invalid identifier');const v=await Model.findById(x);if(!v)fail(404,'Not found');return v};const auth=async token=>{try{const p=jwt.verify(token,env.secret,{algorithms:['HS256']});const u=await User.findById(p.sub);if(!u?.active)throw Error();return u}catch{fail(401,'Sign in again')}};const admin=u=>check(u.role==='admin');const staff=u=>check(u.role!=='student');const section=async(u,s)=>{const v=await get(Section,s);check(canSection(u,v));return v};const sectionFilter=u=>u.role==='admin'?{}:{section:{$in:sections(u)}};const publicUser=u=>({ _id:u._id,name:u.name,email:u.email,usn:u.usn,mustChangePassword:u.mustChangePassword,role:u.role,section:u.section,sections:u.sections,subject:u.subject,active:u.active});const emitUser=(u,event,data)=>io.to('user:'+id(u)).emit(event,data);const notify=async(users,title,body,metadata)=>{for(const u of [...new Set(users.map(id))]){await Notification.create({user:u,title,body,...metadata});emitUser(u,'refresh')}};const groupUsers=async s=>User.find({active:true,$or:[{role:'admin'},{role:'student',section:s},{role:'faculty',sections:s}]}).select('_id');const groupKey=(sectionId,type)=> (type==='unofficial'?'group:unofficial:':'group:')+id(sectionId);
const group=async (sectionId,type='official')=>{
  const key=groupKey(sectionId,type);
  return await Conversation.findOne({key})||withSectionWrite([sectionId],()=>Conversation.findOneAndUpdate(
    {key},{$setOnInsert:{kind:'group',section:sectionId,groupType:type,key}},{upsert:true,new:true}
  ),{missingOk:true});
};
const room=async(user,conversationId)=>{
  check(canChat(user));
  const conversation=await get(Conversation,conversationId);
  if(conversation.kind==='direct')await conversation.populate('members','role section');
  check(canConversation(user,conversation));
  return conversation;
};
const recipients=async conversation=>{
  if(conversation.kind==='direct')return conversation.members.map(member=>member._id);
  const membership=[{role:'student',section:conversation.section}];
  if(conversation.groupType!=='unofficial')membership.push({role:'faculty',sections:conversation.section});
  return (await User.find({active:true,$or:membership}).select('_id')).map(user=>user._id);
};
const broadcast=async(conversation,event,data)=>{
  for(const userId of await recipients(conversation))emitUser(userId,event,data);
};
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:25*1024*1024,files:1,fields:8}}).single('file');const bucket=()=>new mongoose.mongo.GridFSBucket(mongoose.connection.db,{bucketName:'attachments'});async function store(f){if(!f)return undefined;const name=path.basename(f.originalname).replace(/[\r\n\x00-\x1f]/g,'').slice(0,180);const mime=safeFile(name,f.buffer);if(!mime)fail(400,'Unsupported or invalid file.');const stream=bucket().openUploadStream(name,{metadata:{mime}});await new Promise((resolve,reject)=>{stream.on('finish',resolve).on('error',reject).end(f.buffer)});return {id:stream.id,name,size:f.size,mime}}async function removeFile(f){if(f?.id)await bucket().delete(f.id).catch(()=>{})}function download(res,f){if(!f?.id)fail(404,'No file');res.set('Cache-Control','private, no-store');res.attachment(f.name);res.type(f.mime);bucket().openDownloadStream(f.id).on('error',()=>res.destroy()).pipe(res)}
app.get('/api/health',(q,r)=>r.status(mongoose.connection.readyState===1?200:503).json({database:mongoose.connection.readyState===1}));app.post('/api/login',rateLimit({windowMs:60000,limit:12}),wrap(async(q,r)=>{const email=String(q.body.email||'').trim().toLowerCase();const u=await User.findOne({email}).select('+passwordHash');if(!u?.active||!await bcrypt.compare(String(q.body.password||''),u.passwordHash)||u.role!==q.body.role)fail(401,'Invalid credentials or portal');r.json({token:jwt.sign({sub:id(u)},env.secret,{algorithm:'HS256',expiresIn:'12h'}),user:publicUser(u)})}));app.use('/api',wrap(async(q,r,next)=>{q.user=await auth((q.headers.authorization||'').replace(/^Bearer /,''));if(q.user.mustChangePassword&&!['/me','/password'].includes(q.path))fail(403,'Change your temporary password before continuing');next()}));const route=(method,url,fn)=>app[method]('/api'+url,wrap(async(q,r)=>{const data=await fn(q,q.user,r);if(!r.headersSent&&data!==undefined)r.json(data)}));
route('get','/me',async(q,u)=>publicUser(u));route('post','/password',async(q,u)=>{const x=await User.findById(u._id).select('+passwordHash');check(await bcrypt.compare(String(q.body.old||''),x.passwordHash),'Incorrect current password');const p=String(q.body.password||'');if(p.length<10||p.length>72)fail(400,'Password must contain 10–72 characters');x.passwordHash=await bcrypt.hash(p,12);x.mustChangePassword=false;await x.save();return {ok:true}});
function resourceAudience(resource){
  if(resource.audience)return resource.audience;
  // Older uploads did not store an audience. An unknown author stays private to students.
  return ['admin','faculty'].includes(resource.by?.role)?'class':'students';
}
const canViewResource=(user,resource)=>user.role==='student'||resourceAudience(resource)==='class';

async function chatData(user,sectionIds){
  if(!canChat(user))return {conversations:[],chatContacts:[]};
  for(const sectionId of sectionIds){
    await group(sectionId);
    if(user.role==='student')await group(sectionId,'unofficial');
  }
  const groups={kind:'group',section:{$in:sectionIds}};
  if(user.role==='faculty')groups.groupType={$ne:'unofficial'};
  const candidates=await Conversation.find({$or:[groups,{kind:'direct',members:user._id}]})
    .sort({lastMessageAt:-1}).populate('members','name role section').populate({path:'section',populate:{path:'department'}});
  const conversations=await Promise.all(candidates.filter(conversation=>canConversation(user,conversation)).map(async conversation=>({
    ...conversation.toObject(),
    last:await Message.findOne({conversation:conversation._id}).sort({createdAt:-1}).select('text file createdAt').lean(),
    unread:await Message.countDocuments({conversation:conversation._id,sender:{$ne:user._id},readBy:{$ne:user._id}})
  })));
  const contacts={role:user.role,active:true,_id:{$ne:user._id}};
  if(user.role==='student')contacts.section={$in:sectionIds};
  const chatContacts=await User.find(contacts).select('name role');
  return {conversations,chatContacts};
}

route('get','/data',async(q,u)=>{
  const filter=sectionFilter(u),ds=await Department.find(),ss=await Section.find(u.role==='admin'?{}:{_id:{$in:sections(u)}}).populate('department classTeacher','name code');
  const own=ss.map(section=>section._id);
  const {conversations,chatContacts}=await chatData(u,own);
  const teachingAlerts=await teachingNotifications(u);
  return {departments:ds,sections:ss,users:u.role==='admin'?await User.find().select('-passwordHash'):await User.find({active:true,$or:[{section:{$in:own}},{sections:{$in:own}}]}).select('name role section sections'),notices:await Notice.find(u.role==='admin'?{}:{$or:[{section:null},{section:{$in:own}}]}).populate('by','name').sort({createdAt:-1}).limit(100),deadlines:await Deadline.find(filter).sort({due:1}),timetables:await Timetable.find(filter),resources:(await Resource.find(filter).populate('by','name role').sort({createdAt:-1}).lean()).filter(resource=>canViewResource(u,resource)).map(resource=>({...resource,audience:resourceAudience(resource)})),subjects:await Subject.find(),library:await Library.find(),conversations,chatContacts,notifications:[...teachingAlerts,...await Notification.find({
  user:u._id,
  // Legacy class file alerts have no audience or resource ID and may announce a student upload.
  $and:[
    {$or:[{title:{$ne:'New message'}},{chatConversation:{$in:conversations.map(conversation=>conversation._id)}}]},
    ...(u.role==='student'?[]:[{$or:[{title:{$ne:'New class file'}},{resourceAudience:'class'}]}])
  ]
}).sort({createdAt:-1}).limit(100).lean()].sort((a,b)=>b.createdAt-a.createdAt).slice(0,100)}});
route('post','/departments',async(q,u)=>{admin(u);return Department.create({name:q.body.name,code:q.body.code})});route('patch','/departments/:id',async(q,u)=>{admin(u);const d=await get(Department,q.params.id);d.name=q.body.name;d.code=q.body.code;return d.save()});route('delete','/departments/:id',async(q,u)=>{admin(u);const d=await get(Department,q.params.id);if(await Section.exists({department:d._id})||await Subject.exists({department:d._id}))fail(409,'Remove linked sections and subjects first');await d.deleteOne();return {ok:true}});
route('post','/sections',async(q,u)=>{admin(u);await get(Department,q.body.department);const s=await Section.create({department:q.body.department,year:q.body.year,name:q.body.name});await group(s._id);return s});route('patch','/sections/:id',async(q,u)=>{admin(u);const s=await get(Section,q.params.id);const teacher=q.body.classTeacher?await get(User,q.body.classTeacher):null;if(teacher)check(teacher.role==='faculty'&&teacher.active&&sections(teacher).includes(id(s)),'Assign faculty to the class first');s.classTeacher=teacher?._id||null;return s.save()});
route('delete','/sections/:id',async(q,u)=>{
  admin(u);
  const sectionId=q.params.id;
  return withSectionWrite([sectionId],async()=>{
    const section=await get(Section,sectionId);
    const blocked=label=>fail(409,'Section has linked '+label+' and cannot be deleted.');
    if(section.classTeacher||await User.exists({$or:[{section:sectionId},{sections:sectionId}]}))blocked('users');
    for(const [Model,label] of [[Timetable,'timetable records'],[M.Coverage,'syllabus records'],[M.Substitution,'substitution records'],[Deadline,'deadlines'],[Notice,'notices'],[Resource,'class files']]){
      if(await Model.exists({section:sectionId}))blocked(label);
    }
    const conversations=await Conversation.find({section:sectionId});
    for(const conversation of conversations){
      const generatedGroup=conversation.kind==='group'&&['official','unofficial'].some(type=>conversation.key===groupKey(section,type));
      if(!generatedGroup||conversation.members.length||await Message.exists({conversation:conversation._id}))blocked('conversation records');
    }
    await Conversation.deleteMany({_id:{$in:conversations.map(c=>c._id)}});
    await Section.deleteOne({_id:sectionId});
    return {ok:true};
  });
});
route('post','/users/import',async(q,u,r)=>{admin(u);const s=await get(Section,q.body.section);r.set('Cache-Control','no-store');return importStudents({rows:q.body.rows,section:s._id,User,hash:p=>bcrypt.hash(p,12),createStudent:values=>withSectionWrite([s._id],()=>User.create(values)),preview:q.body.preview===true})});route('post','/users',async(q,u)=>{admin(u);const b=q.body;const p=String(b.password||'');if(p.length<10||p.length>72)fail(400,'Password must contain 10–72 characters');if(!/^\S+@\S+\.\S+$/.test(b.email||''))fail(400,'Invalid email');const a=Array.isArray(b.sections)?[...new Set(b.sections.map(id))]:[];if(b.role==='student')await get(Section,b.section);if(b.role==='faculty')for(const s of a)await get(Section,s);const passwordHash=await bcrypt.hash(p,12);const linked=b.role==='student'?[b.section]:b.role==='faculty'?a:[];return publicUser(await withSectionWrite(linked,()=>User.create({name:b.name,email:b.email,...(b.role==='student'&&usnOf(b.usn)?{usn:usnOf(b.usn)}:{}),role:b.role,passwordHash,section:b.role==='student'?b.section:undefined,sections:b.role==='faculty'?a:[],subject:b.subject})))});route('patch','/users/:id',async(q,u)=>{admin(u);const a=await get(User,q.params.id),b=q.body;if(id(a)===id(u)&&b.active===false)fail(400,'Cannot deactivate yourself');if(b.name!==undefined)a.name=b.name;if(a.role==='student'&&b.usn!==undefined)a.usn=usnOf(b.usn)||undefined;if(typeof b.active==='boolean')a.active=b.active;if(a.role==='student'&&b.section){await get(Section,b.section);a.section=b.section}if(a.role==='faculty'&&Array.isArray(b.sections)){for(const s of b.sections)await get(Section,s);a.sections=[...new Set(b.sections.map(id))]}if(b.password){if(b.password.length<10||b.password.length>72)fail(400,'Invalid password length');a.passwordHash=await bcrypt.hash(b.password,12)}const linked=a.role==='student'&&b.section?[b.section]:a.role==='faculty'&&Array.isArray(b.sections)?a.sections:[];if(a.role==='faculty'){
  await withSectionWrite(linked,async()=>{
    if(typeof b.active==='boolean'||Array.isArray(b.sections)){
      const fresh=await get(User,id(a));
      const changed=(typeof b.active==='boolean'&&b.active!==fresh.active)||
        (Array.isArray(b.sections)&&JSON.stringify([...sections(a)].sort())!==JSON.stringify([...sections(fresh)].sort()));
      if(changed&&(await M.Substitution.find({status:'accepted',date:{$gte:localDay()},$or:[{substitute:a._id},{requester:a._id}]}).lean()).some(upcoming)){
        fail(409,'Cancel upcoming confirmed substitutions before changing this faculty account’s assignments or status.');
      }
    }
    await a.save();
  },{schedule:true});
}else if(linked.length){const changes=a.getChanges();if(Object.keys(changes).length)await withSectionWrite(linked,()=>User.updateOne({_id:a._id},changes,{runValidators:true}));}else await a.save();if(!a.active)io.in('user:'+id(a)).disconnectSockets(true);return publicUser(a)});
route('put','/timetables/:id',async(q,u)=>{
  admin(u);
  const section=q.params.id,e=q.body.entries;
  const validText=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=max;
  if(!Array.isArray(e)||e.length>100||e.some(v=>!v||!clock.test(v.start)||!clock.test(v.end)||v.start>=v.end||
    !/^[1-6]$/.test(String(v.day))||!validText(v.subject,200)||!validText(v.room,80)))fail(400,'Invalid timetable entry');
  return withSectionWrite([section],async()=>{
    const previous=(await Timetable.findOne({section}).lean())?.entries||[];
    const key=v=>JSON.stringify([Number(v.day),v.start,v.end,v.subject.trim().toLowerCase(),v.room.trim().toLowerCase()]);
    const entries=[];
    const used=new Set();
    for(const v of new Map(e.map(entry=>[key(entry),entry])).values()){
      if(v._id!=null&&(typeof v._id!=='string'||!mongoose.isObjectIdOrHexString(v._id)))fail(400,'Invalid period identifier');
      const old=v._id?previous.find(row=>id(row)===v._id):previous.find(row=>key(row)===key(v));
      if(v._id&&!old)fail(409,'Timetable has changed. Reload and try again.');
      if(old&&used.has(id(old)))fail(400,'Duplicate period identifier');
      if(old)used.add(id(old));
      const faculty=v.faculty===undefined?old?.faculty:v.faculty;
      if(faculty&&id(faculty)!==id(old?.faculty)){
        if(typeof faculty!=='string'||!mongoose.isObjectIdOrHexString(faculty))fail(400,'Invalid faculty identifier');
        if(!await User.exists({_id:faculty,role:'faculty',active:true,sections:section}))fail(400,'Select active faculty assigned to this section');
      }
      entries.push({_id:old?._id||new mongoose.Types.ObjectId(),day:Number(v.day),start:v.start,end:v.end,
        subject:v.subject.trim(),room:v.room.trim(),faculty:faculty||undefined});
    }
    await protectTimetable(section,entries,fail);
    return Timetable.findOneAndUpdate({section},{$set:{entries}},{new:true,upsert:true,runValidators:true});
  },{schedule:true});
});
route('post','/deadlines',async(q,u)=>{staff(u);await section(u,q.body.section);const d=await withSectionWrite([q.body.section],()=>Deadline.create({section:q.body.section,subject:q.body.subject,title:q.body.title,due:q.body.due,by:u._id}));await notify(await groupUsers(d.section),'New deadline',d.title);return d});route('post','/deadlines/:id/toggle',async(q,u)=>{check(u.role==='student');const d=await get(Deadline,q.params.id);await section(u,d.section);const done=d.doneBy.some(x=>id(x)===id(u));return Deadline.findByIdAndUpdate(d._id,done?{$pull:{doneBy:u._id}}:{$addToSet:{doneBy:u._id}},{new:true})});route('delete','/deadlines/:id',async(q,u)=>{staff(u);const d=await get(Deadline,q.params.id);await section(u,d.section);check(u.role==='admin'||id(d.by)===id(u));await d.deleteOne();return {ok:true}});
route('post','/notices',async(q,u)=>{staff(u);if(q.body.section)await section(u,q.body.section);else admin(u);const n=await withSectionWrite(q.body.section?[q.body.section]:[],()=>Notice.create({text:q.body.text,section:q.body.section||null,by:u._id}));await notify(n.section?await groupUsers(n.section):await User.find({active:true}).select('_id'),'New notice',n.text);return n});route('delete','/notices/:id',async(q,u)=>{const n=await get(Notice,q.params.id);check(u.role==='admin'||id(n.by)===id(u));await n.deleteOne();return {ok:true}});
route('post','/subjects',async(q,u)=>{admin(u);return Subject.create({name:q.body.name,code:q.body.code,semester:q.body.semester,department:q.body.department||undefined})});route('patch','/subjects/:id',async(q,u)=>{admin(u);const s=await get(Subject,q.params.id);for(const k of ['name','code','semester'])if(q.body[k]!==undefined)s[k]=q.body[k];return s.save()});route('delete','/subjects/:id',async(q,u)=>{admin(u);const s=await get(Subject,q.params.id);if(await Library.exists({subject:s._id}))fail(409,'Remove subject resources first');await s.deleteOne();return {ok:true}});route('post','/library',async(q,u)=>{admin(u);if(q.body.subject)await get(Subject,q.body.subject);const l=await Library.create({subject:q.body.subject||undefined,title:q.body.title,type:q.body.type,url:q.body.url});await notify(await User.find({active:true}).select('_id'),'Library update',l.title);return l});route('patch','/library/:id',async(q,u)=>{admin(u);const l=await get(Library,q.params.id);for(const k of ['title','type','url'])if(q.body[k]!==undefined)l[k]=q.body[k];return l.save()});route('delete','/library/:id',async(q,u)=>{admin(u);await (await get(Library,q.params.id)).deleteOne();return {ok:true}});
app.post('/api/resources',upload,wrap(async(q,r)=>{
  const user=q.user;
  await section(user,q.body.section);
  if(!q.file)fail(400,'Select a file');
  const audience=user.role==='student'?'students':'class';
  const file=await store(q.file);
  let resource;
  try{
    resource=await withSectionWrite([q.body.section],()=>Resource.create({
      section:q.body.section,title:q.body.title,subject:q.body.subject,by:user._id,audience,file
    }));
  }catch(error){
    await removeFile(file);
    throw error;
  }
  const recipients=audience==='students'
    ?await User.find({role:'student',active:true,section:resource.section}).select('_id')
    :await groupUsers(resource.section);
  await notify(recipients,'New class file',resource.title,{resourceAudience:audience});
  r.json(resource);
}));

async function visibleResource(user,resourceId){
  const resource=await get(Resource,resourceId);
  await resource.populate('by','role');
  if(!canViewResource(user,resource))fail(404,'Not found');
  await section(user,resource.section);
  return resource;
}

route('get','/resources/:id/file',async(q,u,r)=>{
  const resource=await visibleResource(u,q.params.id);
  download(r,resource.file);
});
route('delete','/resources/:id',async(q,u)=>{
  const resource=await visibleResource(u,q.params.id);
  check(u.role==='admin'||id(resource.by)===id(u));
  await resource.deleteOne();
  await removeFile(resource.file);
  return {ok:true};
});
route('post','/direct/:id',async(q,u)=>{check(canChat(u));const other=await get(User,q.params.id);check(other.active&&canDirect(u,other),'Only permitted chat contacts');const members=[id(u),id(other)].sort();return Conversation.findOneAndUpdate({key:'dm:'+members.join(':')},{$setOnInsert:{kind:'direct',key:'dm:'+members.join(':'),members}},{new:true,upsert:true})});route('get','/messages/:cid',async(q,u)=>{const c=await room(u,q.params.cid);const filter={conversation:c._id};if(q.query.before){const d=new Date(q.query.before);if(isNaN(d))fail(400,'Invalid cursor');filter.createdAt={$lt:d}}return (await Message.find(filter).sort({createdAt:-1}).limit(100).populate('sender','name role').populate('replyTo','text').lean()).reverse()});
app.post('/api/messages/:cid',upload,wrap(async(q,r)=>{const u=q.user,c=await room(u,q.params.cid),text=String(q.body.text||'').trim();if(!text&&!q.file)fail(400,'Empty message');if(text.length>4000)fail(400,'Message too long');if(q.body.replyTo){const reply=await get(Message,q.body.replyTo);check(id(reply.conversation)===id(c))}const clientId=q.body.clientId;if(clientId!==undefined&&(typeof clientId!=='string'||!/^[a-zA-Z0-9-]{16,80}$/.test(clientId)))fail(400,'Invalid message identifier');const key=clientId?{conversation:c._id,sender:u._id,clientId}:null;if(key){const existing=await Message.findOne(key);if(existing)return r.json(existing)}const f=await store(q.file);let m;try{m=await withSectionWrite(c.kind==='group'?[c.section]:[],()=>Message.create({conversation:c._id,sender:u._id,text,file:f,replyTo:q.body.replyTo||undefined,readBy:[u._id],...(clientId?{clientId}:{})}))}catch(e){await removeFile(f);if(e.code===11000&&key){const existing=await Message.findOne(key);if(existing)return r.json(existing)}throw e}await Conversation.updateOne({_id:c._id},{lastMessageAt:m.createdAt});await broadcast(c,'message',{cid:id(c)});await notify((await recipients(c)).filter(x=>id(x)!==id(u)),'New message',u.name,{chatConversation:c._id});r.json(m)}));route('get','/messages/:id/file',async(q,u,r)=>{const m=await get(Message,q.params.id);await room(u,m.conversation);download(r,m.file)});route('patch','/messages/:id',async(q,u)=>{const m=await get(Message,q.params.id),c=await room(u,m.conversation);check(id(m.sender)===id(u));const text=String(q.body.text||'').trim();if(!text&&!m.file?.id)fail(400,'Empty message');m.text=text;m.editedAt=new Date();await m.save();await broadcast(c,'message',{cid:id(c)});return m});route('delete','/messages/:id',async(q,u)=>{const m=await get(Message,q.params.id),c=await room(u,m.conversation);check(id(m.sender)===id(u));await m.deleteOne();await removeFile(m.file);await broadcast(c,'message',{cid:id(c)});return {ok:true}});route('post','/messages/:id/reaction',async(q,u)=>{const m=await get(Message,q.params.id),c=await room(u,m.conversation),emoji=q.body.emoji;check(['👍','❤️','😂','🙏','🔥'].includes(emoji));let x=m.reactions.find(x=>x.emoji===emoji);if(!x)m.reactions.push({emoji,users:[u._id]});else if(x.users.some(a=>id(a)===id(u)))x.users.pull(u._id);else x.users.addToSet(u._id);await m.save();await broadcast(c,'message',{cid:id(c)});return m});route('get','/conversations/:cid/presence',async(q,u)=>{const c=await room(u,q.params.cid);check(c.kind==='direct');const other=await User.findById(id(c.members.find(x=>id(x)!==id(u)))).select('active lastSeenAt');return {online:!!other?.active&&!!io.sockets.adapter.rooms.get('user:'+id(other))?.size,lastSeenAt:other?.active?other.lastSeenAt||null:null}});route('post','/conversations/:cid/read',async(q,u)=>{const c=await room(u,q.params.cid);const result=await Message.updateMany({conversation:c._id,sender:{$ne:u._id},readBy:{$ne:u._id}},{$addToSet:{readBy:u._id}});if(result.modifiedCount)await broadcast(c,'message',{cid:id(c)});return {ok:true}});route('post','/notifications/read',async(q,u)=>{await Promise.all([Notification.updateMany({user:u._id},{read:true}),readTeachingNotifications(u)]);return {ok:true}});
io.use(async(s,next)=>{try{s.user=await auth(s.handshake.auth?.token);if(s.user.mustChangePassword)throw Error('Change password first');next()}catch{next(Error('Unauthorized'))}});io.on('connection',s=>{s.join('user:'+id(s.user));s.on('disconnect',()=>{if(!io.sockets.adapter.rooms.get('user:'+id(s.user))?.size)User.updateOne({_id:s.user._id},{$set:{lastSeenAt:new Date()}}).catch(e=>console.error('Presence update failed:',e.message))});let last=0;s.on('typing',async(payload)=>{try{if(Date.now()-last<350)return;last=Date.now();const u=await User.findById(s.user._id);if(!u?.active||u.mustChangePassword)return;const c=await room(u,payload?.cid);for(const target of await recipients(c))if(id(target)!==id(u))emitUser(target,'typing',{cid:id(c),user:id(u),name:u.name,active:!!payload.active})}catch{}})});
app.use('/api/teaching',teachingRoutes({wrap,fail,check,emitUser}));
app.use('/api/study',require('./study-routes')({wrap,fail,check,upload,store,removeFile,download}));
app.use('/api',(q,r)=>r.status(404).json({error:'API route not found'}));const dist=path.resolve(__dirname,'../../frontend/dist');if(fs.existsSync(dist)){app.use(express.static(dist));app.get('*',(q,r)=>r.sendFile(path.join(dist,'index.html')))}app.use((e,q,r,next)=>{if(r.headersSent)return next(e);const status=e.status||(e.code===11000||e.name==='VersionError'?409:e.code==='LIMIT_FILE_SIZE'?413:e.name==='ValidationError'||e.name==='CastError'?400:500);if(status===500)console.error(e);r.status(status).json({error:status===500?'Server error':e.code===11000?'Already exists':e.code==='LIMIT_FILE_SIZE'?'Maximum upload is 25 MB':e.message})});mongoose.connect(env.uri,{serverSelectionTimeoutMS:10000}).then(async()=>{await detectTransactions();await Promise.all(Object.values(M).filter(x=>typeof x.init==='function').map(x=>x.init()));await require('./bootstrap')();}).then(()=>server.listen(env.port,'0.0.0.0',()=>console.log('StudySync API listening on '+env.port))).catch(e=>{console.error('MongoDB connection failed:',e.message);process.exit(1)});
