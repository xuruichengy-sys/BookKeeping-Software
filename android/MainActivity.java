package app.yiyezhang.prototype;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.*;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.*;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    static final String APP="https://appassets.androidplatform.net/index.html";
    private WebView web;
    private DeviceVault vault;
    private BookFile book;
    private String exporting;
    private ValueCallback<Uri[]> picker;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private volatile String active="";
    private volatile HttpsURLConnection current;
    private JSONObject profile;
    private String session="";
    private volatile boolean foreground;
    @Override protected void onCreate(Bundle state){
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        vault=new DeviceVault(this);
        book=new BookFile(getNoBackupFilesDir(),raw->{
            JSONObject envelope=new JSONObject(raw);
            if(!"yiyezhang".equals(envelope.getJSONObject("book").getString("format")))throw new IOException();
            Object rev=envelope.get("rev");
            if(!(rev instanceof Integer||rev instanceof Long))throw new IOException();
            return ((Number)rev).longValue();
        },(stage,live)->android.system.Os.rename(stage.getAbsolutePath(),live.getAbsolutePath()));
        web=new WebView(this);
        web.setImportantForAutofill(WebView.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest req){
                if(req.isForMainFrame()&&APP.equals(req.getUrl().toString())){
                    try{
                        WebResourceResponse resp=new WebResourceResponse("text/html","UTF-8",getAssets().open("index.html"));
                        resp.setResponseHeaders(java.util.Collections.singletonMap("Content-Security-Policy",
                          "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src blob: data:; frame-src 'none'; form-action 'none'; base-uri 'none'"));
                        return resp;
                    }catch(IOException ignored){}
                }
                return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> callback,FileChooserParams params){
                if(picker!=null)return false;
                picker=callback;
                try{
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType(java.util.Arrays.asList(params.getAcceptTypes()).contains("application/json")?"application/json":"image/*").addCategory(Intent.CATEGORY_OPENABLE),42);
                }catch(Exception ex){picker=null;callback.onReceiveValue(null);}
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(),"LedgerDevice");
        setContentView(web);
        web.loadUrl(APP);
    }
    @Override protected void onActivityResult(int code,int result,Intent intent){
        super.onActivityResult(code,result,intent);
        if(code==43&&exporting!=null){
            String snapshot=exporting;
            exporting=null;
            Uri uri=result==RESULT_OK&&intent!=null?intent.getData():null;
            if(uri!=null&&"content".equals(uri.getScheme()))worker.execute(()->{
                boolean ok=false;
                try(OutputStream out=getContentResolver().openOutputStream(uri,"wt")){
                    out.write(snapshot.getBytes(StandardCharsets.UTF_8));
                    out.flush();
                    ok=true;
                }catch(Exception failure){ok=false;}
                boolean done=ok;
                runOnUiThread(()->{
                    if(!isDestroyed())web.evaluateJavascript(done?"window.bookNotice('已导出完整账本')":"window.bookNotice('导出失败，请勿使用残留文件')",null);
                });
            });
        }
        if(code==42&&picker!=null){
            Uri uri=result==RESULT_OK&&intent!=null?intent.getData():null;
            picker.onReceiveValue(uri!=null&&"content".equals(uri.getScheme())?new Uri[]{uri}:null);
            picker=null;
        }
    }
    @Override protected void onResume(){super.onResume();foreground=true;}
    @Override protected void onPause(){
        foreground=false;
        if(picker==null){
            new Bridge().abort(active);
            web.evaluateJavascript("document.querySelector('#assistant[open]')?.close()",null);
        }
        super.onPause();
    }
    @Override public void onBackPressed(){
        web.evaluateJavascript("(function(){const e=document.querySelector('dialog[open]');if(e){if(e.id==='assistant'){e.querySelector('#exit').click()}else{e.close()}return true}const b=document.querySelector('[data-act=back]');if(b){b.click();return true}return false})()",
          value->{if(!"true".equals(value))moveTaskToBack(true);});
    }
    @Override protected void onDestroy(){
        worker.shutdownNow();
        web.removeJavascriptInterface("LedgerDevice");
        web.destroy();
        super.onDestroy();
    }
    private void respond(String id,int status,JSONObject payload){
        final String script="window.ledgerResult("+JSONObject.quote(id)+","+status+",JSON.parse("+JSONObject.quote(payload.toString())+"))";
        runOnUiThread(()->{if(!isDestroyed()&&!isFinishing())web.evaluateJavascript(script,null);});
    }
    private void end(){session="";profile=null;}
    private String endpoint(String name) throws Exception{
        if("openai".equals(name))return "https://api.openai.com/v1/chat/completions";
        if("deepseek".equals(name))return "https://api.deepseek.com/chat/completions";
        throw new Exception();
    }
    private void handle(String id,String route,JSONObject input) throws Exception {
        JSONObject result=new JSONObject();
        if(route.equals("forget")){
            end();vault.forget();
        }else if(route.equals("session")||route.equals("restore")){
            end();
            JSONObject config=route.equals("restore")?vault.load():input;
            if(config!=null){
                String provider=config.getString("provider"),model=config.getString("model"),key=config.getString("key");
                endpoint(provider);
                if(!key.matches("[!-~]{8,512}")||!model.matches("[a-zA-Z0-9._-]{1,80}"))throw new Exception();
                if(route.equals("session")){
                    if(input.optBoolean("remember"))vault.save(config);
                    else vault.forget();
                }
                profile=config;
                session=UUID.randomUUID().toString();
                result.put("id",session).put("provider",provider).put("model",model);
            }
        }else if(profile==null||!session.equals(input.getString("id"))){
            respond(id,410,result);return;
        }else if(route.equals("close"))end();
        else if(route.equals("chat")&&foreground){
            String provider=profile.getString("provider");
            JSONObject body=new JSONObject().put("model",profile.getString("model"))
                .put("messages",input.getJSONArray("messages")).put("tools",input.getJSONArray("tools"));
            if(provider.equals("deepseek"))body.put("max_tokens",1500).put("thinking",new JSONObject().put("type","disabled"));
            else body.put("max_completion_tokens",2400);
            HttpsURLConnection conn=(HttpsURLConnection)new URL(endpoint(provider)).openConnection();
            active=id;current=conn;
            try{
                conn.setInstanceFollowRedirects(false);
                conn.setUseCaches(false);
                conn.setConnectTimeout(10000);conn.setReadTimeout(45000);
                conn.setRequestMethod("POST");conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type","application/json");
                conn.setRequestProperty("Authorization","Bearer "+profile.getString("key"));
                try(OutputStream out=conn.getOutputStream()){out.write(body.toString().getBytes(StandardCharsets.UTF_8));}
                int status=conn.getResponseCode();
                if(status!=200){respond(id,status==410?502:status,result);return;}
                ByteArrayOutputStream bytes=new ByteArrayOutputStream();
                try(InputStream in=conn.getInputStream()){
                    byte[] block=new byte[8192];
                    for(int n;(n=in.read(block))!=-1;){
                        if(bytes.size()+n>1048576)throw new IOException();
                        bytes.write(block,0,n);
                    }
                }
                JSONObject choice=new JSONObject(bytes.toString("UTF-8")).getJSONArray("choices").getJSONObject(0);
                if(!foreground||!active.equals(id)||"length".equals(choice.optString("finish_reason")))throw new IOException();
                result.put("message",choice.getJSONObject("message"));
            }finally{current=null;active="";conn.disconnect();}
        }else throw new Exception();
        respond(id,200,result);
    }
    public final class Bridge {
        @JavascriptInterface public String readBook(){return book.read();}
        @JavascriptInterface public int writeBook(long expected,String raw){return foreground?book.save(expected,raw):3;}
        @JavascriptInterface public void exportBook(String name,String json){
            if(!foreground||!name.matches("yiyezhang-[0-9-]+[.]json"))return;
            runOnUiThread(()->{
                if(exporting!=null||!foreground)return;
                exporting=json;
                try{
                    startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .setType("application/json").addCategory(Intent.CATEGORY_OPENABLE)
                        .putExtra(Intent.EXTRA_TITLE,name),43);
                }catch(Exception error){exporting=null;web.evaluateJavascript("window.bookNotice('无法启动系统文件管理器')",null);}
            });
        }
        @JavascriptInterface public void abort(String id){
            HttpsURLConnection conn=current;
            if(id.equals(active)&&conn!=null){active="";new Thread(conn::disconnect).start();}
        }
        @JavascriptInterface public void post(String id,String route,String json){
            if(!id.matches("[a-f0-9-]{36}")||json.length()>4500000)return;
            worker.execute(()->{
                try{handle(id,route,new JSONObject(json));}
                catch(Exception ignored){respond(id,502,new JSONObject());}
            });
        }
    }
}
