export function uniqueBy(rows,key=x=>String(x?._id??x??'')){const m=new Map();for(const row of rows||[]){const k=key(row);if(k)m.set(k,row)}return [...m.values()]}
export function mergeMessages(...lists){return uniqueBy(lists.flat()).sort((a,b)=>new Date(a.createdAt)-new Date(b.createdAt)||String(a._id).localeCompare(String(b._id)))}
export function conversationKey(c){return c.kind==='group'?'group:'+(c.groupType||'official')+':'+String(c.section?._id??c.section):c.kind==='direct'?'direct:'+uniqueBy(c.members).map(x=>String(x._id??x)).sort().join(':'):String(c._id)}
export function mergeRecent(old,rows){if(!rows.length)return [];const start=rows[0].createdAt;return mergeMessages(old.filter(m=>m.createdAt<start),rows)}
