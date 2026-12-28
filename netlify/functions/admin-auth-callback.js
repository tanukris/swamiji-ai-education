const crypto=require("crypto");
const STATE_COOKIE="swamiji_admin_oauth_state",SESSION_COOKIE="swamiji_admin_session",ADMIN_EMAIL="upsandka@gmail.com";
const REDIRECT_URI="https://rad-basbousa-ce74aa.netlify.app/.netlify/functions/admin-auth-callback";
function sign(v,s){return crypto.createHmac("sha256",s).update(v).digest("base64url");}
function cookies(h){return Object.fromEntries((h||"").split(";").map(x=>x.trim()).filter(Boolean).map(x=>{const i=x.indexOf("=");return i<0?[x,""]:[x.slice(0,i),x.slice(i+1)];}));}
function go(path,cs=[]){return{statusCode:302,headers:{Location:path,"Set-Cookie":cs},body:""};}
exports.handler=async function(event){
 const q=event.queryStringParameters||{},secret=process.env.SWAMIJI_SESSION_SECRET,cid=process.env.GOOGLE_CLIENT_ID,csec=process.env.GOOGLE_CLIENT_SECRET;
 if(q.error)return go("/admin/?error=google_signin_cancelled");
 if(!secret||!cid||!csec)return{statusCode:500,body:"Admin sign-in is not configured."};
 const saved=cookies(event.headers.cookie||event.headers.Cookie)[STATE_COOKIE]||"",[st,sig]=saved.split(".");
 if(!q.state||q.state!==st||!sig||sign(st,secret)!==sig)return go("/admin/?error=invalid_oauth_state",[STATE_COOKIE+"=; Path=/.netlify/functions/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"]);
 try{
 const tr=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code:q.code,client_id:cid,client_secret:csec,redirect_uri:REDIRECT_URI,grant_type:"authorization_code"})});
 const t=await tr.json();if(!tr.ok||!t.access_token)throw Error("Token exchange failed");
 const pr=await fetch("https://openidconnect.googleapis.com/v1/userinfo",{headers:{Authorization:"Bearer "+t.access_token}}),p=await pr.json();
 if(!pr.ok||!p.email||p.email_verified!==true)throw Error("Google identity not verified");
 if(p.email.toLowerCase()!==ADMIN_EMAIL)return go("/admin/?error=not_authorized",[STATE_COOKIE+"=; Path=/.netlify/functions/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"]);
 const payload=Buffer.from(JSON.stringify({email:ADMIN_EMAIL,exp:Date.now()+14400000})).toString("base64url"),session=payload+"."+sign(payload,secret);
 return go("/admin/",[STATE_COOKIE+"=; Path=/.netlify/functions/; HttpOnly; Secure; SameSite=Lax; Max-Age=0",SESSION_COOKIE+"="+session+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=14400"]);
 }catch(e){return go("/admin/?error=google_auth_failed",[STATE_COOKIE+"=; Path=/.netlify/functions/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"]);}
};