// 夸克扫描王签到：首次点签到存请求，每天 8:50 重放
// 只存 product=welfare_create 的 POST，避免同接口的 OPTIONS 预检和 product=filter 查询覆盖签到请求
var KEY="quark_scan_sign_req";
if (typeof $request!=="undefined" && $request && $request.url) {
  var body=$request.body||"";
  var isSign=false;
  try { isSign = JSON.parse(body).product==="welfare_create"; } catch(e) {}
  if (($request.method||"POST").toUpperCase()==="POST" && isSign) {
    var h={}; var src=$request.headers||{};
    Object.keys(src).forEach(function(k){ if(k[0]!==":") h[k]=src[k]; });
    $persistentStore.write(JSON.stringify({url:$request.url,method:"POST",headers:h,body:body}),KEY);
    var ks=""; try{ks=Object.keys(JSON.parse(body)).join(",");}catch(e){}
    $notification.post("夸克扫描王签到","请求已保存",ks);
  }
  $done({});
} else {
  var raw=$persistentStore.read(KEY);
  if(!raw){ $notification.post("夸克扫描王签到","还没存请求","先手动签到一次"); $done(); }
  else { var r=JSON.parse(raw);
    try{var b=JSON.parse(r.body);var now=new Date();var pad=function(n){return (n<10?"0":"")+n;};
    var ds=now.getFullYear()+"-"+pad(now.getMonth()+1)+"-"+pad(now.getDate());
    Object.keys(b).forEach(function(k){var lk=k.toLowerCase();
      if(/date|day/.test(lk)&&typeof b[k]==="string"&&/^\d{4}-\d{2}-\d{2}/.test(b[k]))b[k]=ds+b[k].slice(10);
      if(/time|ts|timestamp/.test(lk)&&typeof b[k]==="number")b[k]=b[k]>1e12?Date.now():Math.floor(Date.now()/1000);
      if(/time|ts|timestamp/.test(lk)&&typeof b[k]==="string"&&/^\d{10,13}$/.test(b[k]))b[k]=String(b[k].length>10?Date.now():Math.floor(Date.now()/1000));});
    r.body=JSON.stringify(b);}catch(e){}
    $httpClient.post({url:r.url,headers:r.headers,body:r.body,timeout:15000,node:"DIRECT"},function(e,resp,data){
      $notification.post("夸克扫描王签到", e?"失败":("完成 "+(resp?resp.status:"")), e?String(e):String(data||"").slice(0,120));
      $done();
    });
  }
}
