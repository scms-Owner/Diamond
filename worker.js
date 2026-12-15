import { neon } from "@neondatabase/serverless";

const BASE="https://vertexbazaar.com";
const cors=(origin)=>({
 "Access-Control-Allow-Origin":origin==="https://scms-owner.github.io"?origin:"null",
 "Vary":"Origin","Access-Control-Allow-Methods":"GET,POST,PATCH,OPTIONS",
 "Access-Control-Allow-Headers":"Content-Type, X-Admin-Password",
 "Access-Control-Max-Age":"86400"
});
const out=(data,status=200,origin="")=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...cors(origin)}});
const fail=(e,origin)=>out({ok:false,error:{code:e.code||"ERROR",message:e.message||"Request failed"}},e.status||500,origin);
const db=(env)=>{if(!env.DATABASE_URL)throw Object.assign(new Error("DATABASE_URL secret is missing"),{code:"DB_NOT_CONFIGURED",status:503});return neon(env.DATABASE_URL)};
async function vb(env,path,method="GET",body){
 if(!env.VERTEXBAZAAR_API_KEY)throw Object.assign(new Error("Supplier API is not configured"),{code:"NOT_CONFIGURED",status:503});
 const r=await fetch(BASE+"/api/v1/reseller"+path,{method,headers:{"X-Api-Key":env.VERTEXBAZAAR_API_KEY,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const j=await r.json();if(!r.ok||j.ok===false)throw Object.assign(new Error(j.error?.message||"Supplier API error"),{code:j.error?.code||"SUPPLIER_ERROR",status:r.status});return j.data;
}
function isAdmin(req,env){return !!env.ADMIN_PASSWORD&&req.headers.get("X-Admin-Password")===env.ADMIN_PASSWORD}
const adminOnly=(req,env,origin)=>isAdmin(req,env)?null:out({ok:false,error:{code:"ADMIN_AUTH_REQUIRED"}},401,origin);
export default {async fetch(req,env){
 const origin=req.headers.get("Origin")||"";
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors(origin)});
 if(origin!=="https://scms-owner.github.io")return out({ok:false,error:{code:"ORIGIN_NOT_ALLOWED"}},403,origin);
 const u=new URL(req.url),p=u.pathname;
 try{
  if(p==="/api/products"&&req.method==="GET"){const group=u.searchParams.get("group")||"top_up";if(!["top_up","digital_gift_card"].includes(group))return out({ok:false,error:{code:"INVALID_GROUP"}},400,origin);return out({ok:true,data:await vb(env,"/products?group="+group+"&page=1&per_page=50")},200,origin)}
  if(p==="/api/product"&&req.method==="GET"){const id=u.searchParams.get("id")||"";if(!/^\d+$/.test(id))return out({ok:false,error:{code:"INVALID_ID"}},400,origin);const x=(await vb(env,"/products/"+id)).product,rate=Number(x.usdt_rate)||0,markup=Number(env.CUSTOMER_MARKUP_BDT||0);return out({ok:true,data:{product:{id:x.id,name:x.name,slug:x.slug,player_id_check:x.player_id_check,checkout_fields:x.checkout_fields,variations:(x.variations||[]).map(v=>({id:v.id,label:v.label,in_stock:!!v.in_stock,customer_price_bdt:Math.ceil(Number(v.price_usdt??v.price)*rate+markup)}))}}},200,origin)}
  if(p==="/api/player-id-check"&&req.method==="POST"){const b=await req.json();return out({ok:true,data:await vb(env,"/player-id-check","POST",b)},200,origin)}
  if(p==="/api/payment-methods"&&req.method==="GET"){const rows=await db(env)`SELECT method_key,display_name,account_number,logo_url,enabled FROM payment_methods WHERE enabled=true ORDER BY id`;return out({ok:true,data:rows},200,origin)}
  if(p==="/api/create-order"&&req.method==="POST"){
   const b=await req.json();const method=String(b.payment_method||"").toLowerCase(),phone=String(b.customer_phone||"").trim(),sender=String(b.sender_number||"").trim(),trx=String(b.transaction_id||"").trim(),player=String(b.player_id||"").trim(),label=String(b.package_label||"").trim(),price=Number(b.customer_price_bdt),productId=String(b.product_id||""),variationId=String(b.variation_id||"");
   if(!["bkash","nagad","rocket"].includes(method)||!phone||!sender||!trx||!player||!label||!Number.isFinite(price)||price<=0)return out({ok:false,error:{code:"INVALID_ORDER",message:"সব অর্ডার তথ্য সঠিকভাবে পূরণ করুন।"}},400,origin);
   const sql=db(env),pay=await sql`SELECT account_number FROM payment_methods WHERE method_key=${method} AND enabled=true LIMIT 1`;if(!pay.length)return out({ok:false,error:{code:"PAYMENT_METHOD_DISABLED"}},400,origin);
   const code="SCMS"+Date.now().toString(36).toUpperCase()+crypto.randomUUID().slice(0,4).toUpperCase();
   const rows=await sql`INSERT INTO orders(order_code,customer_phone,player_id,package_label,product_id,variation_id,customer_price_bdt,payment_method,payment_number,sender_number,transaction_id,status) VALUES(${code},${phone},${player},${label},${productId},${variationId},${price},${method},${pay[0].account_number},${sender},${trx},'pending') RETURNING order_code,status,created_at`;
   return out({ok:true,data:rows[0]},201,origin);
  }
  if(p==="/api/admin/orders"&&req.method==="GET"){const a=adminOnly(req,env,origin);if(a)return a;const status=u.searchParams.get("status");const rows=status?await db(env)`SELECT * FROM orders WHERE status=${status} ORDER BY created_at DESC LIMIT 200`:await db(env)`SELECT * FROM orders ORDER BY created_at DESC LIMIT 200`;return out({ok:true,data:rows},200,origin)}
  if(p.startsWith("/api/admin/orders/")&&req.method==="PATCH"){const a=adminOnly(req,env,origin);if(a)return a;const code=decodeURIComponent(p.slice("/api/admin/orders/".length)),b=await req.json(),status=String(b.status||""),note=String(b.admin_note||"").slice(0,1000);if(!["payment_verified","rejected","processing","completed","failed"].includes(status))return out({ok:false,error:{code:"INVALID_STATUS"}},400,origin);const rows=await db(env)`UPDATE orders SET status=${status},admin_note=${note},updated_at=now(),fulfilled_at=CASE WHEN ${status}='completed' THEN now() ELSE fulfilled_at END WHERE order_code=${code} RETURNING order_code,status,admin_note,updated_at`;if(!rows.length)return out({ok:false,error:{code:"ORDER_NOT_FOUND"}},404,origin);return out({ok:true,data:rows[0]},200,origin)}
  if(p==="/api/admin/payment-methods"&&req.method==="GET"){const a=adminOnly(req,env,origin);if(a)return a;return out({ok:true,data:await db(env)`SELECT * FROM payment_methods ORDER BY id`},200,origin)}
  if(p==="/api/admin/payment-methods"&&req.method==="PATCH"){const a=adminOnly(req,env,origin);if(a)return a;const b=await req.json(),key=String(b.method_key||"").toLowerCase(),number=String(b.account_number||"").trim(),logo=String(b.logo_url||"").trim(),enabled=!!b.enabled;if(!["bkash","nagad","rocket"].includes(key)||!number)return out({ok:false,error:{code:"INVALID_PAYMENT_METHOD"}},400,origin);const rows=await db(env)`UPDATE payment_methods SET account_number=${number},logo_url=${logo},enabled=${enabled},updated_at=now() WHERE method_key=${key} RETURNING *`;return out({ok:true,data:rows[0]},200,origin)}
  if(p==="/api/admin/store-settings"&&req.method==="GET"){const a=adminOnly(req,env,origin);if(a)return a;return out({ok:true,data:await db(env)`SELECT setting_key,setting_value FROM store_settings ORDER BY setting_key`},200,origin)}
  if(p==="/api/admin/store-settings"&&req.method==="PATCH"){const a=adminOnly(req,env,origin);if(a)return a;const b=await req.json(),key=String(b.setting_key||""),value=String(b.setting_value??"");if(!["store_name","logo_url","primary_color","secondary_color","banner_url"].includes(key))return out({ok:false,error:{code:"INVALID_SETTING"}},400,origin);const rows=await db(env)`INSERT INTO store_settings(setting_key,setting_value) VALUES(${key},${value}) ON CONFLICT(setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value,updated_at=now() RETURNING setting_key,setting_value`;return out({ok:true,data:rows[0]},200,origin)}
  if(p==="/api/wallet"&&req.method==="GET"){const a=adminOnly(req,env,origin);if(a)return a;return out({ok:true,data:await vb(env,"/wallet?transactions=1&per_page=5")},200,origin)}
  if(p==="/api/admin-product"&&req.method==="GET"){const a=adminOnly(req,env,origin);if(a)return a;const x=(await vb(env,"/products/"+u.searchParams.get("id"))).product,rate=Number(x.usdt_rate)||0,markup=Number(env.CUSTOMER_MARKUP_BDT||0);return out({ok:true,data:{product:{name:x.name,usdt_rate:rate},variations:(x.variations||[]).map(v=>{const cost=Number(v.reseller_price_usdt??v.reseller_price)||0,price=Number(v.price_usdt??v.price)||0;return{label:v.label,reseller_cost_bdt:Math.ceil(cost*rate),customer_price_bdt:Math.ceil(price*rate+markup),margin_bdt:Math.ceil((price-cost)*rate+markup)}})}},200,origin)}
  if(p==="/api/place-order"&&req.method==="POST"){const a=adminOnly(req,env,origin);if(a)return a;const b=await req.json();return out({ok:true,data:await vb(env,"/orders","POST",{...b,client_ref:b.client_ref||"SCMS-"+crypto.randomUUID()})},200,origin)}
  return out({ok:false,error:{code:"NOT_FOUND"}},404,origin);
 }catch(e){return fail(e,origin)}
}};