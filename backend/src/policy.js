const id=v=>String(v?._id??v??'');const sections=u=>u.role==='student'?[id(u.section)].filter(Boolean):(u.sections||[]).map(id);const canSection=(u,s)=>u.role==='admin'||sections(u).includes(id(s));const canChat=u=>['student','faculty'].includes(u?.role);
const canDirect=(user,other)=>canChat(user)&&user.role===other?.role&&id(user)!==id(other)
  &&(user.role==='faculty'||sections(user).some(section=>sections(other).includes(section)));
const canConversation=(user,conversation)=>{
  if(!canChat(user))return false;
  if(conversation.kind==='group'){
    return canSection(user,conversation.section)&&(conversation.groupType!=='unofficial'||user.role==='student');
  }
  if(conversation.kind!=='direct'||conversation.members.length!==2)return false;
  const other=conversation.members.find(member=>id(member)!==id(user));
  return conversation.members.some(member=>id(member)===id(user))&&canDirect(user,other);
};
const safeFile=(name,buf)=>{const ext=name.toLowerCase().split('.').pop();const head=buf.subarray(0,12);const zip=head[0]===80&&head[1]===75&&head[2]===3&&head[3]===4;const types={pdf:['application/pdf',head.subarray(0,5).toString()==='%PDF-'],png:['image/png',head.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))],jpg:['image/jpeg',head[0]===255&&head[1]===216&&head[2]===255],jpeg:['image/jpeg',head[0]===255&&head[1]===216&&head[2]===255],webp:['image/webp',head.subarray(0,4).toString()==='RIFF'&&head.subarray(8,12).toString()==='WEBP'],zip:['application/zip',zip],docx:['application/vnd.openxmlformats-officedocument.wordprocessingml.document',zip],xlsx:['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',zip],pptx:['application/vnd.openxmlformats-officedocument.presentationml.presentation',zip]};return types[ext]?.[1]?types[ext][0]:null};module.exports={id,sections,canSection,canChat,canDirect,canConversation,safeFile};
