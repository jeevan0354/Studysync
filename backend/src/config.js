require('dotenv').config({path:require('path').resolve(__dirname,'../.env')});
const prod=process.env.NODE_ENV==='production';
const origin=process.env.CLIENT_ORIGIN||process.env.RENDER_EXTERNAL_URL||(!prod?'http://localhost:5175':null);
const env={port:Number(process.env.PORT||5004),uri:process.env.MONGODB_URI,secret:process.env.JWT_SECRET,origin,prod,trustProxy:process.env.TRUST_PROXY==='1'||process.env.RENDER==='true'};
if(!env.uri||!env.secret||env.secret.length<32||env.secret.includes('REPLACE_'))throw Error('Configure MONGODB_URI and a strong JWT_SECRET. For local use run npm run env:setup.');
if(prod&&!origin)throw Error('Set CLIENT_ORIGIN to your public HTTPS website origin.');
if(prod&&new URL(origin).protocol!=='https:')throw Error('Production CLIENT_ORIGIN must use HTTPS.');
module.exports=env;
