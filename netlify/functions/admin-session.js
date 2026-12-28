const crypto=require("crypto"),COOKIE="swamiji_admin_session",ADMIN_EMAIL="upsandka@gmail.com";
function sign(v,s){return crypto.createHmac("sha256",s).update(v).digest("base64url");}
exports.handler=async function(event){
 const secret=process.env.SWAMIJI_SESSION_SECRET,headers={"Content-Type":"application/json","Cache-Control":"no-store"};
 if(!secret)return{statusCode:500,headers,body:JSON.stringify({error:"Session service is not configured."})};
 const raw=event.headers.cookie||event.headers.Cookie||"",item=raw.split(";").map(x=>x.trim()).find(x=>x.startsWith(COOKIE+"="));
 if(!item)return{statusCode:200,headers,body:JSON.stringify({authenticated:false})};
 try{const [payload,sig]=item.slice(COOKIE.length+1).split(".");if(!payload||!sig||sign(payload,secret)!==sig)throw Error("Invalid session");const d=JSON.parse(Buffer.from(payload,"base64url").toString("utf8"));if(d.email!==ADMIN_EMAIL||!Number.isFinite(d.exp)||d.exp<Date.now())throw Error("Expired session");return{statusCode:200,headers,body:JSON.stringify({authenticated:true,email:ADMIN_EMAIL,expiresAt:d.exp})};}
 catch(e){return{statusCode:200,headers,body:JSON.stringify({authenticated:false})};}
};