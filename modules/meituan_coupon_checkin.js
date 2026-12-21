// 美团每日领券：首次手动领存请求，每天 8:30 重放
var KEY="meituan_coupon_req";
if (typeof $request!=="undefined" && $request && $request.url) {
  var h={}; var src=$request.headers||{};
  Object.keys(src).forEach(function(k){ if(k[0]!==":") h[k]=src[k]; });
  $persistentStore.write(JSON.stringify({url:$request.url,headers:h,body:$request.body||""}),KEY);
  $notification.post("美团领券","请求已保存","每天 8:30 自动领券");
  $done({});
} else {
  var raw=$persistentStore.read(KEY);
  if(!raw){ $notification.post("美团领券","还没存请求","先手动领一次"); $done(); }
  else { var r=JSON.parse(raw);
    $httpClient.post({url:r.url,headers:r.headers,body:r.body,timeout:15000,node:"DIRECT"},function(e,resp,data){
      $notification.post("美团领券", e?"失败":("完成 "+(resp?resp.status:"")), e?String(e):String(data||"").slice(0,120));
      $done();
    });
  }
}
