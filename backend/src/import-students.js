const crypto=require('node:crypto');
const emailOf=v=>String(v??'').trim().toLowerCase();
const usnOf=v=>String(v??'').trim().toUpperCase();
function validateRows(rows){
 if(!Array.isArray(rows)||!rows.length||rows.length>100)throw Object.assign(Error('Import 1–100 students per batch.'),{status:400});
 const emails=new Set(),usns=new Set();
 return rows.map((r,i)=>{
  const row=i+2,name=typeof r?.name==='string'?r.name.trim().replace(/\s+/g,' '):'',email=emailOf(r?.email),usn=usnOf(r?.usn);
  let reason='';
  if(!name||name.length>200)reason='Enter a valid full name';
  else if(email.length>254||!/^\S+@\S+\.\S+$/.test(email))reason='Enter a valid college email';
  else if(usn&&!/^[A-Z0-9-]{3,40}$/.test(usn))reason='Invalid USN';
  else if(emails.has(email)||(usn&&usns.has(usn)))return {row,name,email,usn,status:'skipped',reason:'Duplicate email or USN in sheet'};
  if(reason)return {row,name,email,usn,status:'invalid',reason};
  emails.add(email);if(usn)usns.add(usn);return {row,name,email,usn,status:'ready'};
 });
}
async function importStudents({rows,section,User,hash,createStudent=values=>User.create(values),preview=false}){
 const results=validateRows(rows);
 for(const r of results){
  if(r.status!=='ready')continue;
  const conditions=[{email:r.email}];if(r.usn)conditions.push({usn:r.usn});
  if(await User.exists({$or:conditions})){r.status='skipped';r.reason='Email or USN already exists; account unchanged';continue}
  if(preview)continue;
  const password=crypto.randomBytes(15).toString('base64url');
  try{await createStudent({name:r.name,email:r.email,...(r.usn?{usn:r.usn}:{}),role:'student',section,passwordHash:await hash(password),mustChangePassword:true});r.status='created';r.password=password}
  catch(e){if(e.code===11000){r.status='skipped';r.reason='Account already exists; account unchanged'}else{r.status='failed';r.reason='Account could not be created';}}
 }
 return {rows:results,created:results.filter(r=>r.status==='created').length,skipped:results.filter(r=>r.status==='skipped').length,invalid:results.filter(r=>['invalid','failed'].includes(r.status)).length,ready:results.filter(r=>r.status==='ready').length};
}
module.exports={validateRows,importStudents,usnOf};
