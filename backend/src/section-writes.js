const {mongoose,Section}=require('./models');

mongoose.set('transactionAsyncLocalStorage',true);

let standaloneQueue=Promise.resolve();
let supportsTransactions=false;
const locks=()=>mongoose.connection.collection('academic_write_locks');
const scheduleLock={_id:'teaching-schedule'};

async function detectTransactions(){
  const topology=await mongoose.connection.db.admin().command({hello:1});
  supportsTransactions=Boolean(topology.setName||topology.msg==='isdbgrid');
  if(supportsTransactions)await locks().updateOne(scheduleLock,{$setOnInsert:{version:0}},{upsert:true});
}

async function withSectionWrite(sectionIds,write,{missingOk=false,schedule=false}={}){
  const ids=[...new Set(sectionIds.map(String))].sort();
  if(!ids.length&&!schedule)return write();

  const guarded=async(session)=>{
    if(schedule&&session)await locks().updateOne(scheduleLock,{$inc:{version:1}},{session});
    for(const id of ids){
      if(!mongoose.isValidObjectId(id))throw Object.assign(Error('Invalid identifier'),{status:400});
      // Touch the parent so linked writes and deletion conflict across server instances.
      const result=await Section.updateOne({_id:id},{$inc:{__v:1}},{timestamps:false});
      if(!result.matchedCount){
        if(missingOk)return null;
        throw Object.assign(Error('Section not found'),{status:404});
      }
    }
    return write();
  };

  if(supportsTransactions)return mongoose.connection.transaction(guarded);
  // The standalone development database supports only a single application process.
  const result=standaloneQueue.then(guarded);
  standaloneQueue=result.catch(()=>{});
  return result;
}

module.exports={detectTransactions,withSectionWrite};
