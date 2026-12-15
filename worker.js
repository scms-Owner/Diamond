const BASE="https://vertexbazaar.com";
const cors=(origin)=>({
 "Access-Control-Allow-Origin": origin==="https://scms-owner.github.io" ? origin : "null",
 "Vary":"Origin","Access-Control-Allow-Methods":"GET,POST,OPTIONS",
 "Access-Control-Allow-Headers":"Content-Type, X-Admin-Password",
 "Access-Control-Max-Age":"86400"
});
const out=(data,status=200,origin="")=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...cors(origin)}});
const fail=(e,origin)=>out({ok:false,error:{code:e.code||"ERROR",message:e.message||"Request failed"}},e.status||500,origin);
async function vb(env,path,method="GET",body){
 if(!env.VERTEXBAZAAR_API_KEY)throw Object.assign(new Error("Worker secret VERTEXBAZAAR_API_KEY is missing"),{code:"NOT_CONFIGURED",status:503});
 const r=await fetch(BASE+"/api/v1/reseller"+path,{method,headers:{"X-Api-Key":env.VERTEXBAZAAR_API_KEY,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const j=await r.json();if(!r.ok||j.ok===false)throw Object.assign(new Error(j.error?.message||"Supplier API error"),{code:j.error?.code||"SUPPLIER_ERROR",status:r.status});return j.data;
}
function isAdmin(req,env){return !!env.ADMIN_PASSWORD&&req.headers.get("X-Admin-Password")===env.ADMIN_PASSWORD}
export default {async fetch(req,env){
 const origin=req.headers.get("Origin")||"";
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors(origin)});
 if(origin!=="https://scms-owner.github.io")return out({ok:false,error:{code:"ORIGIN_NOT_ALLOWED"}},403,origin);
 const u=new URL(req.url),p=u.pathname;
 try{
  if(p==="/api/products"&&req.method==="GET"){const group=u.searchParams.get("group")||"top_up";if(!["top_up","digital_gift_card"].includes(group))return out({ok:false,error:{code:"INVALID_GROUP"}},400,origin);return out({ok:true,data:await vb(env,"/products?group="+group+"&page=1&per_page=50")},200,origin)}
  if(p==="/api/product"&&req.method==="GET"){const id=u.searchParams.get("id")||"";if(!/^\\d+$/.test(id))return out({ok:false,error:{code:"INVALID_ID"}},400,origin);const x=(await vb(env,"/products/"+id)).product,rate=Number(x.usdt_rate)||0,markup=Number(env.CUSTOMER_MARKUP_BDT||0);return out({ok:true,data:{product:{id:x.id,name:x.name,slug:x.slug,player_id_check:x.player_id_check,checkout_fields:x.checkout_fields,variations:(x.variations||[]).map(v=>({id:v.id,label:v.label,in_stock:!!v.in_stock,customer_price_bdt:Math.ceil(Number(v.price_usdt??v.price)*rate+markup)}))}}},200,origin)}
  if(p==="/api/player-id-check"&&req.method==="POST"){const b=await req.json();return out({ok:true,data:await vb(env,"/player-id-check","POST",b)},200,origin)}
  if(p==="/api/wallet"&&req.method==="GET"){if(!isAdmin(req,env))return out({ok:false,error:{code:"ADMIN_AUTH_REQUIRED"}},401,origin);return out({ok:true,data:await vb(env,"/wallet?transactions=1&per_page=5")},200,origin)}
  if(p==="/api/admin-product"&&req.method==="GET"){if(!isAdmin(req,env))return out({ok:false,error:{code:"ADMIN_AUTH_REQUIRED"}},401,origin);const x=(await vb(env,"/products/"+u.searchParams.get("id"))).product,rate=Number(x.usdt_rate)||0,markup=Number(env.CUSTOMER_MARKUP_BDT||0);return out({ok:true,data:{product:{name:x.name,usdt_rate:rate},variations:(x.variations||[]).map(v=>{const cost=Number(v.reseller_price_usdt??v.reseller_price)||0,price=Number(v.price_usdt??v.price)||0;return{label:v.label,reseller_cost_bdt:Math.ceil(cost*rate),customer_price_bdt:Math.ceil(price*rate+markup),margin_bdt:Math.ceil((price-cost)*rate+markup)}})}},200,origin)}
  if(p==="/api/place-order"&&req.method==="POST"){if(!isAdmin(req,env))return out({ok:false,error:{code:"ADMIN_AUTH_REQUIRED"}},401,origin);const b=await req.json();return out({ok:true,data:await vb(env,"/orders","POST",{...b,client_ref:b.client_ref||"SCMS-"+crypto.randomUUID()})},200,origin)}
  return out({ok:false,error:{code:"NOT_FOUND"}},404,origin);
 }catch(e){return fail(e,origin)}
}};