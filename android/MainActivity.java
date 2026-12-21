package com.coltelli.writelikeu;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.util.*;

public class MainActivity extends Activity {
    private WebView web;
    private ValueCallback<Uri[]> uploads;
    private final Exports exports = new Exports();
    private static final String HOST="wlu.invalid";
    private static final int OPEN=1,SAVE=2;
    private void message(String msg){
        runOnUiThread(()->Toast.makeText(this,msg,Toast.LENGTH_LONG).show());
    }
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        web=new WebView(this);
        FrameLayout frame=new FrameLayout(this);
        frame.addView(web);
        frame.setOnApplyWindowInsetsListener((view,insets)->{
            view.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets;
        });
        setContentView(frame);
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.addJavascriptInterface(exports,"WluAndroid");
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                Uri u=r.getUrl();
                String path=u.getPath();
                if("https".equals(u.getScheme())&&HOST.equals(u.getHost())&&path!=null&&path.matches("/static/[A-Za-z0-9_-]+\\.[a-z]+")){
                    String ext=path.substring(path.lastIndexOf('.')+1);
                    String mime=MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                    if(ext.equals("js"))mime="application/javascript";
                    if(ext.equals("svg"))mime="image/svg+xml";
                    try{
                        return new WebResourceResponse(mime==null?"application/octet-stream":mime,"UTF-8",
                          getAssets().open(path.substring(1)));
                    }catch(IOException ignored){}
                }
                return new WebResourceResponse("text/plain","utf-8",404,"Missing",null,new ByteArrayInputStream(new byte[0]));
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onJsConfirm(WebView v,String url,String msg,JsResult result){
                new AlertDialog.Builder(MainActivity.this).setTitle("WriteLikeU").setMessage(msg)
                    .setPositiveButton("确定",(dlg,n)->result.confirm())
                    .setNegativeButton("取消",(dlg,n)->result.cancel())
                    .setOnCancelListener(dlg->result.cancel()).show();
                return true;
            }
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams p){
                if(uploads!=null)uploads.onReceiveValue(null);
                uploads=cb;
                Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
                i.setType(Arrays.asList(p.getAcceptTypes()).contains("image/*")?"image/*":"*/*");
                i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,p.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
                startActivityForResult(i,OPEN);
                return true;
            }
        });
        web.loadUrl("https://"+HOST+"/static/index.html");
        if(android.os.Build.VERSION.SDK_INT>=33){
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,this::backInStudio);
        }
    }
    @Override public void onBackPressed(){backInStudio();}
    private void backInStudio(){
        web.evaluateJavascript("typeof window.wluBack==='function' && window.wluBack()",handled->{
            if(!"true".equals(handled))moveTaskToBack(true);
        });
    }
    public class Exports {
        private ByteArrayOutputStream buffer;
        private boolean busy=false;
        private String mime;
        @JavascriptInterface public synchronized boolean begin(){
            if(busy)return false;
            buffer=new ByteArrayOutputStream();
            return true;
        }
        @JavascriptInterface public synchronized boolean add(String encoded){
            if(buffer==null||busy||encoded.length()>262144)return false;
            byte[] data=Base64.decode(encoded,Base64.NO_WRAP);
            if(buffer.size()+data.length>48*1024*1024){buffer=null;return false;}
            buffer.write(data,0,data.length);
            return true;
        }
        @JavascriptInterface public synchronized void save(String name){
            if(buffer==null||busy||!name.matches("[^/\\\\]+\\.(pdf|wlu|png)"))return;
            busy=true;
            mime=name.endsWith(".pdf")?"application/pdf":name.endsWith(".png")?"image/png":"application/octet-stream";
            runOnUiThread(()->{
                Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT).setType(mime)
                    .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,name);
                startActivityForResult(i,SAVE);
            });
        }
        synchronized void finish(Uri uri){
            ByteArrayOutputStream contents=buffer;
            String type=mime;
            busy=false;buffer=null;
            if(contents==null||uri==null)return;
            new Thread(()->{
                try(OutputStream out=getContentResolver().openOutputStream(uri,"wt")){
                    contents.writeTo(out);
                }catch(Exception e){message("保存失败，请换一个目录");return;}
                runOnUiThread(()->{
                    if(isFinishing()||isDestroyed())return;
                    new AlertDialog.Builder(MainActivity.this).setMessage("已保存，是否通过其他应用分享？")
                      .setNegativeButton("完成",null).setPositiveButton("分享",(dlg,which)->{
                        Intent share=new Intent(Intent.ACTION_SEND).setType(type).putExtra(Intent.EXTRA_STREAM,uri)
                           .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        share.setClipData(ClipData.newRawUri("WriteLikeU",uri));
                        startActivity(Intent.createChooser(share,"分享文件"));
                      }).show();
                });
            }).start();
        }
    }
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        if(code==SAVE)exports.finish(result==RESULT_OK&&data!=null?data.getData():null);
        if(code==OPEN&&uploads!=null){
            List<Uri> files=new ArrayList<>();
            if(result==RESULT_OK&&data!=null){
                ClipData clip=data.getClipData();
                if(clip!=null)for(int i=0;i<clip.getItemCount();i++)files.add(clip.getItemAt(i).getUri());
                else if(data.getData()!=null)files.add(data.getData());
            }
            uploads.onReceiveValue(files.isEmpty()?null:files.toArray(new Uri[0]));uploads=null;
        }
    }
    @Override protected void onDestroy(){web.destroy();super.onDestroy();}
}
