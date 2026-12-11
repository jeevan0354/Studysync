// Runs only on a fresh, uniquely named LOCAL MongoDB database; never uses backend/.env URI.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),net=require('node:net'),crypto=require('node:crypto'),{spawn}=require('node:child_process'),{once}=require('node:events');
const root=path.resolve(__dirname,'..'),backend=path.join(root,'backend');
const {io}=require(path.join(root,'frontend/node_modules/socket.io-client'));const mongoose=require(path.join(backend,'node_modules/mongoose'));
const db='studysync_test_'+crypto.randomBytes(8).toString('hex'),uri='mongodb://127.0.0.1:'+Number(process.env.TEST_MONGO_PORT||27017)+'/'+db;
const wait=ms=>new Promise(r=>setTimeout(r,ms));let child,client,browser;const sockets=[];
function check(label){console.log('PASS — '+label)}
async function port(){const s=net.createServer();await new Promise((r,j)=>s.listen(0,'127.0.0.1',r).once('error',j));const p=s.address().port;await new Promise(r=>s.close(r));return p}
function launch(script,env){return spawn(process.execPath,[script],{cwd:backend,env,stdio:'inherit'})}
async function stop(){if(child&&child.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill();await exited}child=null}
function event(s,name,pred=()=>true){return new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{s.off(name,handler);reject(Error('Timed out: '+name))},8000);function handler(v){if(pred(v)){clearTimeout(timeout);s.off(name,handler);resolve(v)}}s.on(name,handler)})}
(async()=>{if(!fs.existsSync(path.join(root,'frontend/dist/index.html')))throw Error('Build first: npm run build');const p=await port(),base='http://127.0.0.1:'+p,env={...process.env,NODE_ENV:'development',MONGODB_URI:uri,PORT:String(p),CLIENT_ORIGIN:base,JWT_SECRET:crypto.randomBytes(48).toString('hex'),INITIAL_ADMIN_EMAIL:'',INITIAL_ADMIN_PASSWORD:'',INITIAL_ADMIN_NAME:''};client=await mongoose.createConnection(uri,{serverSelectionTimeoutMS:5000}).asPromise();check('Connected to isolated MongoDB '+db);const seed=launch('src/seed.js',env);assert.equal((await once(seed,'exit'))[0],0,'Seed failed');
async function start(){child=launch('src/index.js',env);for(let i=0;i<80;i++){if(child.exitCode!==null)throw Error('Backend exited');try{if((await fetch(base+'/api/health')).ok)return}catch{}await wait(250)}throw Error('Backend health timeout')}
async function request(token,url,method='GET',body,status=200){const form=body instanceof FormData;const r=await fetch(base+'/api'+url,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body&&!form?{'Content-Type':'application/json'}:{})},body:body?(form?body:JSON.stringify(body)):undefined});assert.equal(r.status,status,`${method} ${url} expected ${status}: ${r.status===status?'':await r.clone().text()}`);return r}
const json=async(...a)=>(await request(...a)).json();const login=(email,password,role)=>json(null,'/login','POST',{email,password,role});await start();check('Backend health');for(const r of ['/','/student','/faculty','/admin']){const res=await fetch(base+r);assert.equal(res.status,200);assert.match(await res.text(),/id="root"/)}check('Production-built SPA routes');
const a=await login('admin@college.edu','Admin@123','admin'),f=await login('faculty1@college.edu','Faculty@123','faculty'),s=await login('student1@college.edu','Student@123','student'),t=await login('student2@college.edu','Student@123','student');await request(null,'/login','POST',{email:s.user.email,password:'Student@123',role:'admin'},401);await request(null,'/data','GET',undefined,401);check('Four account logins, wrong portal and unauthenticated access rejected');
const d=await json(s.token,'/data');assert(d.timetables.length&&d.deadlines.length&&d.library.length);const group=d.conversations.find(x=>x.kind==='group'&&x.groupType!=='unofficial');const unofficial=d.conversations.find(x=>x.groupType==='unofficial');assert(group&&unofficial);await request(s.token,'/departments','POST',{name:'Forbidden',code:'NO'},403);await request(f.token,'/departments','POST',{name:'Forbidden',code:'NO'},403);check('Academic records and role restrictions');
const adminData=await json(a.token,'/data');
const makeSection=name=>json(a.token,'/sections','POST',{department:adminData.departments[0]._id,year:4,name});
const empty=await makeSection('EMPTY TEST');
await request(s.token,'/sections/'+empty._id,'DELETE',undefined,403);
await request(f.token,'/sections/'+empty._id,'DELETE',undefined,403);
await request(a.token,'/sections/'+d.sections[0]._id,'DELETE',undefined,409);
await request(a.token,'/sections/'+empty._id,'DELETE');
assert.equal(await client.db.collection('conversations').countDocuments({key:'group:'+empty._id}),0);
const scheduleSection=await makeSection('SCHEDULE TEST');
const fixture=Array.from({length:25},(_,i)=>({
  day:i%5+1,start:'09:00',end:'10:00',subject:'Fixture class '+(i+1),room:'Room '+(i+1)
}));
await json(a.token,'/timetables/'+scheduleSection._id,'PUT',{entries:fixture});
await request(a.token,'/sections/'+scheduleSection._id,'DELETE',undefined,409);
const afterDelete=await json(a.token,'/data');
assert.equal(afterDelete.timetables.find(x=>x.section===scheduleSection._id).entries.length,25);
assert(afterDelete.users.some(x=>x._id===s.user._id&&x.section===d.sections[0]._id));
const race=await makeSection('RACE TEST');
const [deletion,addition]=await Promise.all([
  fetch(base+'/api/sections/'+race._id,{method:'DELETE',headers:{Authorization:'Bearer '+a.token}}),
  fetch(base+'/api/timetables/'+race._id,{method:'PUT',headers:{Authorization:'Bearer '+a.token,'Content-Type':'application/json'},body:JSON.stringify({entries:[fixture[0]]})})
]);
assert(deletion.status===200&&addition.status===404||deletion.status===409&&addition.status===200,
  'Concurrent deletion and timetable write must leave a consistent section');
const chatSection=await makeSection('CHAT TEST');
const facultyId=new mongoose.Types.ObjectId(f.user._id);
const chatSectionId=new mongoose.Types.ObjectId(chatSection._id);
await client.db.collection('users').updateOne({_id:facultyId},{$addToSet:{sections:chatSectionId}});
const chat=(await json(f.token,'/data')).conversations.find(c=>c.section?._id===chatSection._id);
await json(f.token,'/messages/'+chat._id,'POST',{text:'Keep this section message'});
await client.db.collection('users').updateOne({_id:facultyId},{$pull:{sections:chatSectionId}});
await request(a.token,'/sections/'+chatSection._id,'DELETE',undefined,409);
check('Section deletion role checks, empty section cleanup, linked data preservation and concurrent writes');

const roster={section:d.sections[0]._id,rows:[{name:'Imported Student',email:'import@college.edu',usn:'1AT24CS999'},{name:'Duplicate',email:'IMPORT@college.edu',usn:'1AT24CS998'},{name:'Existing',email:s.user.email,usn:'1AT24CS997'}]};await request(s.token,'/users/import','POST',roster,403);const preview=await json(a.token,'/users/import','POST',{...roster,preview:true});assert.equal(preview.ready,1);assert.equal(preview.skipped,2);const imported=await json(a.token,'/users/import','POST',roster);assert.equal(imported.created,1);assert.equal((await json(a.token,'/users/import','POST',roster)).created,0);const importedLogin=await login('import@college.edu',imported.rows[0].password,'student');assert.equal(importedLogin.user.mustChangePassword,true);await request(importedLogin.token,'/data','GET',undefined,403);await json(importedLogin.token,'/password','POST',{old:imported.rows[0].password,password:'NewPassword@123'});assert((await json(importedLogin.token,'/data')).sections.some(x=>x._id===roster.section));check('Admin roster preview, duplicate rejection, section assignment and forced password change');

async function connect(token){const x=io(base,{auth:{token},transports:['websocket'],reconnection:false,autoConnect:false,extraHeaders:{Origin:base}});sockets.push(x);const connected=event(x,'connect');x.connect();await connected;return x}
const sx=await connect(s.token),tx=await connect(t.token);check('Authenticated WebSocket connections');const typing=event(tx,'typing',v=>v.cid===group._id&&v.active&&v.user===s.user._id);sx.emit('typing',{cid:group._id,active:true});await typing;check('Live typing delivered to another account');const gm=event(tx,'message',v=>v.cid===group._id);const sendBody={text:'Group runtime test',clientId:crypto.randomUUID()};const g=await json(s.token,'/messages/'+group._id,'POST',sendBody);await gm;const repeat=await json(s.token,'/messages/'+group._id,'POST',sendBody);assert.equal(repeat._id,g._id);assert.equal((await json(t.token,'/messages/'+group._id)).filter(x=>x._id===g._id).length,1);assert((await json(t.token,'/messages/'+group._id)).some(x=>x._id===g._id));check('Live group messaging');
const faculty2=await json(a.token,'/users','POST',{
  name:'Faculty Two',email:'faculty2@college.edu',role:'faculty',password:'Faculty@456',sections:[]
});
const colleague=await login(faculty2.email,'Faculty@456','faculty');
const officialData=await json(f.token,'/data');
assert(officialData.conversations.some(c=>c._id===group._id));
assert(!officialData.conversations.some(c=>c._id===unofficial._id));
assert.deepEqual(officialData.chatContacts.map(u=>u.role),['faculty']);
assert.deepEqual((await json(a.token,'/data')).conversations,[]);
assert.deepEqual((await json(a.token,'/data')).chatContacts,[]);
assert(d.chatContacts.every(u=>u.role==='student'));
await request(a.token,'/messages/'+group._id,'GET',undefined,403);
await request(a.token,'/messages/'+group._id,'POST',{text:'Admin cannot post'},403);
await request(f.token,'/messages/'+unofficial._id,'GET',undefined,403);
await request(f.token,'/messages/'+unofficial._id,'POST',{text:'Faculty cannot post'},403);
await request(s.token,'/direct/'+f.user._id,'POST',undefined,403);
await request(f.token,'/direct/'+s.user._id,'POST',undefined,403);
await request(a.token,'/direct/'+s.user._id,'POST',undefined,403);

const facultySocket=await connect(f.token),adminSocket=await connect(a.token);
const officialMessage=event(tx,'message',message=>message.cid===group._id);
await json(f.token,'/messages/'+group._id,'POST',{text:'Official faculty announcement'});
await officialMessage;
let leaked=false;
for(const socket of [facultySocket,adminSocket]){
  socket.on('message',message=>{if(message.cid===unofficial._id)leaked=true});
  socket.on('typing',message=>{if(message.cid===unofficial._id)leaked=true});
}
const studentTyping=event(tx,'typing',message=>message.cid===unofficial._id);
sx.emit('typing',{cid:unofficial._id,active:true});
await studentTyping;
const studentPost=event(tx,'message',message=>message.cid===unofficial._id);
const unofficialFile=new FormData();
unofficialFile.append('file',new Blob(['%PDF-1.4\n']), 'student-group.pdf');
const privateMessage=await json(s.token,'/messages/'+unofficial._id,'POST',unofficialFile);
await studentPost;
for(const staff of [a,f]){
  await request(staff.token,'/messages/'+privateMessage._id+'/file','GET',undefined,403);
  await request(staff.token,'/messages/'+privateMessage._id+'/reaction','POST',{emoji:'👍'},403);
  await request(staff.token,'/conversations/'+unofficial._id+'/read','POST',undefined,403);
  const data=await json(staff.token,'/data');
  assert(!data.notifications.some(n=>n.chatConversation===unofficial._id));
}
assert.equal(leaked,false);

const legacy=(await client.db.collection('conversations').insertOne({
  kind:'direct',key:'legacy-cross-role',members:[new mongoose.Types.ObjectId(s.user._id),facultyId]
})).insertedId;
for(const account of [s,f]){
  await request(account.token,'/messages/'+legacy,'GET',undefined,403);
  assert(!(await json(account.token,'/data')).conversations.some(room=>room._id===String(legacy)));
}
const staffDm=await json(f.token,'/direct/'+colleague.user._id,'POST');
await json(f.token,'/messages/'+staffDm._id,'POST',{text:'Faculty-to-faculty DM'});
assert.equal((await json(colleague.token,'/messages/'+staffDm._id)).length,1);
await request(s.token,'/messages/'+staffDm._id,'GET',undefined,403);
await request(a.token,'/messages/'+staffDm._id,'GET',undefined,403);
check('Admin chat blocked; official and unofficial groups, student and faculty DMs, file access and socket permissions verified');
const dm=await json(s.token,'/direct/'+t.user._id,'POST');assert.equal((await json(s.token,'/conversations/'+dm._id+'/presence')).online,true);await request(a.token,'/conversations/'+dm._id+'/presence','GET',undefined,403);check('DM presence and private presence authorization');const incoming=event(tx,'message',v=>v.cid===dm._id);const m=await json(s.token,'/messages/'+dm._id,'POST',{text:'Private runtime test'});await incoming;await request(a.token,'/messages/'+dm._id,'GET',undefined,403);await request(f.token,'/messages/'+dm._id,'GET',undefined,403);check('Live DM and unrelated user denial');
await json(t.token,'/messages/'+m._id+'/reaction','POST',{emoji:'👍'});await json(s.token,'/messages/'+m._id,'PATCH',{text:'Edited private message'});await request(t.token,'/messages/'+m._id,'PATCH',{text:'Forbidden edit'},403);await json(t.token,'/messages/'+dm._id,'POST',{text:'Reply',replyTo:m._id});const receipt=event(sx,'message',v=>v.cid===dm._id);await json(t.token,'/conversations/'+dm._id+'/read','POST');await receipt;const read=await json(s.token,'/messages/'+dm._id);const edited=read.find(x=>x._id===m._id);assert.equal(edited.text,'Edited private message');assert(edited.reactions.some(x=>x.emoji==='👍'&&x.users.includes(t.user._id)));assert(edited.readBy.includes(t.user._id));assert(read.some(x=>x.replyTo?._id===m._id));check('Reactions, replies, editing, unauthorized edit denial and persisted read tracking');
const bytes=Buffer.from('%PDF-1.4\nStudySync attachment runtime test\n%%EOF\n');const form=new FormData();form.append('file',new Blob([bytes],{type:'application/pdf'}),'test.pdf');const fileEvent=event(tx,'message',v=>v.cid===dm._id);const attachment=await json(s.token,'/messages/'+dm._id,'POST',form);await fileEvent;const dl=await request(t.token,'/messages/'+attachment._id+'/file');assert.deepEqual(Buffer.from(await dl.arrayBuffer()),bytes);await request(a.token,'/messages/'+attachment._id+'/file','GET',undefined,403);await request(null,'/messages/'+attachment._id+'/file','GET',undefined,401);check('Live private attachment, byte-for-byte download, outsider denial');
const bad=new FormData();bad.append('file',new Blob(['not a PDF']),'fake.pdf');await request(s.token,'/messages/'+dm._id,'POST',bad,400);const huge=new FormData();huge.append('file',new Blob([Buffer.alloc(25*1024*1024+1)]),'large.pdf');await request(s.token,'/messages/'+dm._id,'POST',huge,413);check('Invalid and oversized attachments rejected');
async function shareFile(account,title,audience){
  const file=new FormData();
  file.append('section',d.sections[0]._id);
  file.append('title',title);
  file.append('subject','Runtime test');
  file.append('file',new Blob([bytes]),'class-resource.pdf');
  file.append('audience',audience);
  return json(account.token,'/resources','POST',file);
}

const resource=await shareFile(s,'Classmates’ resource','class');
const facultyResource=await shareFile(f,'Faculty resource','students');
const adminResource=await shareFile(a,'Administrator resource','students');
assert.equal(resource.audience,'students');
for(const file of [facultyResource,adminResource])assert.equal(file.audience,'class');
const resourcePath=file=>'/resources/'+file._id;
const verifyStudentFiles=async()=>{
  const studentData=await json(t.token,'/data');
  assert(studentData.notifications.some(n=>n.body===resource.title));
  for(const file of [resource,facultyResource,adminResource]){
    assert(studentData.resources.some(r=>r._id===file._id));
    const download=await request(t.token,resourcePath(file)+'/file');
    assert.deepEqual(Buffer.from(await download.arrayBuffer()),bytes);
  }
};
const verifyStaffAccess=async()=>{
  for(const staff of [a,f]){
    const staffData=await json(staff.token,'/data');
    assert(!staffData.resources.some(r=>r._id===resource._id));
    assert(!staffData.notifications.some(n=>n.body===resource.title));
    assert(staffData.resources.some(r=>r._id===facultyResource._id));
    await request(staff.token,resourcePath(resource)+'/file','GET',undefined,404);
    await request(staff.token,resourcePath(resource),'DELETE',undefined,404);
  }
};
await verifyStudentFiles();
await verifyStaffAccess();
await request(t.token,resourcePath(resource),'DELETE',undefined,403);
const resourceIds=[resource,facultyResource,adminResource].map(file=>new mongoose.Types.ObjectId(file._id));
await client.db.collection('resources').updateMany({_id:{$in:resourceIds}},{$unset:{audience:1}});
await client.db.collection('notifications').insertOne({
  user:new mongoose.Types.ObjectId(a.user._id),title:'New class file',body:resource.title
});
await verifyStudentFiles();
await verifyStaffAccess();
const deletable=await shareFile(s,'Student-owned test upload','students');
await request(s.token,resourcePath(deletable),'DELETE');
check('Student uploads and alerts are private from staff; students can download both staff roles’ files, including legacy uploads');
const verifyStudyRestart = await require('./study-test.cjs')({
  json, request, a, f, s, t, outsider: importedLogin, subject: d.subjects[0]._id, bytes
});
check('Six study features, duplicate protection and student, owner and member permissions');
tx.disconnect();let seen;for(let i=0;i<20;i++){seen=await json(s.token,'/conversations/'+dm._id+'/presence');if(!seen.online&&seen.lastSeenAt)break;await wait(250)}assert(!seen.online&&seen.lastSeenAt);check('Last seen recorded after disconnect');
for(const socket of sockets)socket.disconnect();
// Reset the in-memory login limiter before bringing up the separate teaching accounts.
await stop();
await start();
const teachingFixture = await require('./teaching-test.cjs')({ json, a, makeSection });
check('Teaching tools enforce role, section, availability, overlapping acceptance, and coverage revisions');
if(process.argv.includes('--browser')){await stop();await start();let playwright;try{playwright=require('playwright')}catch{throw Error('Install browser test dependency: npm install --no-save --package-lock=false playwright && npx playwright install chromium')};browser=await playwright.chromium.launch({headless:true,channel:process.env.TEST_CHROMIUM_CHANNEL||undefined});await require('./teaching-browser-test.cjs')({browser,base,...teachingFixture});check('Teaching workflows in faculty and student browsers');for(const [role,email,password] of [['admin',a.user.email,'Admin@123'],['faculty',f.user.email,'Faculty@123'],['student',s.user.email,'Student@123']]){const context=await browser.newContext({viewport:{width:1280,height:800}});const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/'+role);await page.locator('input[name=email]').fill(email);await page.locator('input[name=password]').fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.getByRole('navigation',{name:'Main navigation'}).waitFor();await page.getByText(/Hello,/).waitFor();if(role==='student'){
  await page.getByRole('button',{name:'Study workspace',exact:true}).click();
  await page.getByText('Runtime doubt',{exact:true}).waitFor();
  for(const [tab,content] of [
    ['Study groups','Private group'],['Project boards','Runtime board'],['Peer learning','React'],
    ['Question paper bank','Runtime question paper'],['Personal tasks','Updated test task']
  ]){
    await page.getByRole('button',{name:tab,exact:true}).click();
    if(tab==='Peer learning') await page.getByRole('heading',{name:'Learning requests'}).waitFor();
    else await page.getByText(content,{exact:true}).waitFor();
  }
  await page.getByRole('button',{name:'Add task',exact:true}).click();
  await page.getByLabel('Title',{exact:true}).fill('Browser personal task');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await page.getByText('Browser personal task',{exact:true}).waitFor();
}else{
  assert.equal(await page.getByRole('button',{name:'Study workspace',exact:true}).count(),0);
}
if(role==='admin'){
  assert.equal(await page.locator('aside.side').getByText('Connected',{exact:false}).count(),0);
  await page.getByRole('button',{name:'Departments & sections',exact:true}).click();
  await page.getByRole('combobox',{name:'Timetable section'}).selectOption(scheduleSection._id);
  assert.equal(await page.getByText(/^Fixture class /).count(),25);
  await page.getByRole('button',{name:'Mon',exact:true}).click();
  assert.equal(await page.getByText(/^Fixture class /).count(),5);
  await page.getByRole('button',{name:'+ Add class',exact:true}).click();
  assert.equal(await page.getByRole('spinbutton',{name:'Day'}).inputValue(),'1');
  await page.getByRole('button',{name:'Close',exact:true}).click();
  await page.getByRole('button',{name:'Sat',exact:true}).click();
  await page.getByText('No classes scheduled for this day.').waitFor();
  await page.getByRole('button',{name:'Full week',exact:true}).click();
  assert.equal(await page.getByText(/^Fixture class /).count(),25);
  const row=page.locator('.row').filter({hasText:'Section SCHEDULE TEST'});
  page.once('dialog',dialog=>dialog.dismiss());
  await row.getByRole('button',{name:'Delete',exact:true}).click();
  await row.waitFor();
}
if(role==='faculty'){
  assert.equal(await page.locator('aside.side').getByText('Faculty One',{exact:true}).count(),0);
  await page.locator('aside.side').getByRole('heading',{name:'Today',exact:true}).waitFor();
  await page.locator('header.top').getByText('Faculty One',{exact:true}).waitFor();
}
if(role==='student'){
  await page.getByRole('button',{name:'Class files',exact:true}).click();
  await page.getByRole('heading',{name:'Student resource sharing',exact:true}).waitFor();
  await page.getByRole('heading',{name:'Classmates’ resource',exact:true}).waitFor();
  await page.getByRole('heading',{name:'Faculty resource',exact:true}).waitFor();
  await page.getByRole('heading',{name:'Administrator resource',exact:true}).waitFor();
}
if(role==='admin'){
  assert.equal(await page.getByRole('button',{name:'Messages',exact:true}).count(),0);
  assert.equal(await page.getByRole('button',{name:'Open messages',exact:true}).count(),0);
}else{
  await page.getByRole('button',{name:'Messages',exact:true}).click();
  await page.getByPlaceholder('Search chats or contacts').waitFor();
  await page.getByRole('button',{name:/ · Official/}).waitFor();
  assert.equal(await page.getByRole('button',{name:/ · Unofficial/}).count(),role==='student'?1:0);
}
assert.deepEqual(errors,[]);await context.close();check('Browser '+role+' login and chat navigation')}}
for(const x of sockets)x.disconnect();await stop();await start();const persisted=await json(t.token,'/messages/'+dm._id);assert(persisted.some(x=>x._id===attachment._id));assert.deepEqual(Buffer.from(await (await request(t.token,'/messages/'+attachment._id+'/file')).arrayBuffer()),bytes);check('Messages and GridFS files survive backend restart');await verifyStudyRestart();check('All six study features survive backend restart');await teachingFixture.verify();check('Substitutions, notification read state, and syllabus coverage survive backend restart');console.log('All requested runtime tests passed.');
})().catch(e=>{console.error('FAIL — '+e.message);process.exitCode=1}).finally(async()=>{for(const x of sockets)x.disconnect();if(browser)await browser.close().catch(()=>{});await stop();if(client){await client.dropDatabase().catch(e=>{console.error('Could not remove isolated test database '+db+': '+e.message);process.exitCode=1});await client.close()}});
