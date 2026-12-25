package com.dani.catatandani;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.ValueCallback;
import android.content.Intent;
import android.net.Uri;

public class MainActivity extends Activity {
  private WebView web;
  private ValueCallback<Uri[]> uploadCallback;
  private static final int FILE_PICKER = 41;
  @Override public void onCreate(Bundle state) {
    super.onCreate(state);
    getWindow().setStatusBarColor(android.graphics.Color.rgb(9,35,55));
    getWindow().setNavigationBarColor(android.graphics.Color.rgb(9,35,55));
    web = new WebView(this);
    web.setBackgroundColor(android.graphics.Color.rgb(239,247,250));
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
    s.setAllowFileAccess(true); s.setDatabaseEnabled(true);
    s.setLoadWithOverviewMode(true); s.setUseWideViewPort(true);
    web.setWebViewClient(new WebViewClient());
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
        if (uploadCallback != null) uploadCallback.onReceiveValue(null);
        uploadCallback = cb;
        Intent i = params.createIntent();
        try { startActivityForResult(i, FILE_PICKER); } catch (Exception e) { uploadCallback=null; return false; }
        return true;
      }
    });
    setContentView(web);
    if (state == null) web.loadUrl("file:///android_asset/index.html"); else web.restoreState(state);
  }
  @Override protected void onActivityResult(int requestCode,int resultCode,Intent data) {
    super.onActivityResult(requestCode,resultCode,data);
    if (requestCode == FILE_PICKER && uploadCallback != null) {
      Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode,data);
      uploadCallback.onReceiveValue(results); uploadCallback=null;
    }
  }
  @Override public void onBackPressed() { if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed(); }
  @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); if(web!=null) web.saveState(out); }
}
