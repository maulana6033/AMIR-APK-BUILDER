package com.amir.builder.app;
import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.view.ViewGroup;
public class MainActivity extends Activity {
 @Override public void onCreate(Bundle b){super.onCreate(b);
  WebView w=new WebView(this);w.setLayoutParams(new ViewGroup.LayoutParams(-1,-1));
  WebSettings s=w.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);
  w.setWebViewClient(new WebViewClient());w.setWebChromeClient(new WebChromeClient());
  setContentView(w);w.loadUrl("file:///android_asset/site/index.html");
 }
 @Override public void onBackPressed(){WebView w=(WebView)((ViewGroup)findViewById(android.R.id.content)).getChildAt(0);if(w.canGoBack())w.goBack();else super.onBackPressed();}
}
