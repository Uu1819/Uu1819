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
    $notification.post("夸克扫描王签到","请求已保存","每天 8:50 自动签到");
  }
  $done({});
} else {
  var raw=$persistentStore.read(KEY);
  if(!raw){ $notification.post("夸克扫描王签到","还没存请求","先手动签到一次"); $done(); }
  else { var r=JSON.parse(raw);
    $httpClient.post({url:r.url,headers:r.headers,body:r.body,timeout:15000,node:"DIRECT"},function(e,resp,data){
      $notification.post("夸克扫描王签到", e?"失败":("完成 "+(resp?resp.status:"")), e?String(e):String(data||"").slice(0,120));
      $done();
    });
  }
}
