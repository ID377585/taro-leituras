#pragma once
#include <Arduino.h>
#include <esp_ota_ops.h>
#include <esp_flash_encrypt.h>
#include <esp_secure_boot.h>
#include <esp_partition.h>
#include <sdkconfig.h>
#ifdef TARO_OTA_ENABLED
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <mbedtls/pk.h>
#include <mbedtls/md.h>
#include "ota_public_key.h"
#ifndef TARO_RELEASE_SEQUENCE
#error TARO_RELEASE_SEQUENCE required
#endif
#ifndef TARO_OTA_ENDPOINT
#error TARO_OTA_ENDPOINT required
#endif
static bool otaHex(const String &s,uint8_t *out,size_t len){
  if(s.length()!=len*2)return false;
  for(size_t i=0;i<len;i++){
    char a=s[i*2],b=s[i*2+1];
    if(!isxdigit((unsigned char)a)||!isxdigit((unsigned char)b))return false;
    char pair[3]={a,b,0};out[i]=(uint8_t)strtoul(pair,nullptr,16);
  }
  return true;
}
static bool otaOpen(HTTPClient &http,WiFiClientSecure &tls,const String& url){
  // Same fixed trusted origin as the device ingest; never follow redirects.
  String ingest=NFC_INGEST_URL;int pos=ingest.indexOf('/',8);
  if(!ingest.startsWith("https://")||pos<0||!url.startsWith(ingest.substring(0,pos)+"/functions/v1/nfc-firmware?"))return false;
  tls.setCACert(NFC_CA_ROOTS);tls.setHandshakeTimeout(8);
  http.setFollowRedirects(HTTPC_DISABLE_FOLLOW_REDIRECTS);http.setTimeout(5000);http.setConnectTimeout(5000);
  if(!http.begin(tls,url))return false;
  http.addHeader("Authorization",String("Bearer ")+NFC_READER_TOKEN);
  http.addHeader("x-reader-id",NFC_READER_ID);
  return true;
}
static bool otaCheckAndInstall(){
#if !defined(CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE) || !CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE
  return false;
#else
  // Never enable commercial remote updates on a unit without encrypted flash/NVS.
#ifndef TARO_OTA_BENCH_ONLY
#if !defined(CONFIG_NVS_ENCRYPTION) || !CONFIG_NVS_ENCRYPTION
  return false;
#endif
  if(!esp_flash_encryption_enabled()||!esp_secure_boot_enabled())return false;
  const esp_partition_t* keys=esp_partition_find_first(ESP_PARTITION_TYPE_DATA,ESP_PARTITION_SUBTYPE_DATA_NVS_KEYS,nullptr);
  if(!keys||!keys->encrypted)return false;
#endif
  WiFiClientSecure tls;HTTPClient http;
  String endpoint=TARO_OTA_ENDPOINT;
  if(!otaOpen(http,tls,endpoint+"?artifact=manifest"))return false;
  int status=http.GET();int size=http.getSize();
  if(status!=200||size<1||size>512){http.end();return false;}
  String manifest=http.getString();http.end();
  if(manifest.length()!=size)return false;
  String fields[6];int start=0;
  for(int i=0;i<6;i++){int end=manifest.indexOf('\n',start);if(end<0)return false;fields[i]=manifest.substring(start,end);start=end+1;}
  if(start!=(int)manifest.length()||fields[0]!="TARO-OTA-1"||fields[1]!=NFC_READER_ID)return false;
  char *end=nullptr;unsigned long seq=strtoul(fields[2].c_str(),&end,10);
  if(*end||seq<=TARO_RELEASE_SEQUENCE||seq>=2147483648UL||String(seq)!=fields[2])return false;
  // Refuse a second automatic attempt at a sequence that was already selected.
  // If rollback returns to the older image, this prevents an update/rollback loop.
  Preferences otaPrefs;
  if(!otaPrefs.begin("taro-ota",false))return false;
  const uint32_t lastAttempt=otaPrefs.getUInt("last-attempt",0);
  otaPrefs.end();
  if(seq<=lastAttempt)return false;
  unsigned long bytes=strtoul(fields[3].c_str(),&end,10);
  if(*end||!bytes||String(bytes)!=fields[3])return false;
  const esp_partition_t *partition=esp_ota_get_next_update_partition(nullptr);
  if(!partition||bytes>partition->size)return false;
  uint8_t expected[32],signature[80],manifestHash[32];
  size_t sigLen=fields[5].length()/2;
  if(!otaHex(fields[4],expected,32)||sigLen<8||sigLen>sizeof(signature)||!otaHex(fields[5],signature,sigLen))return false;
  String body=fields[0]+"\n"+fields[1]+"\n"+fields[2]+"\n"+fields[3]+"\n"+fields[4]+"\n";
  const mbedtls_md_info_t *md=mbedtls_md_info_from_type(MBEDTLS_MD_SHA256);
  if(!md||mbedtls_md(md,(const unsigned char*)body.c_str(),body.length(),manifestHash)!=0)return false;
  mbedtls_pk_context pk;mbedtls_pk_init(&pk);
  bool verified=mbedtls_pk_parse_public_key(&pk,(const unsigned char*)TARO_OTA_PUBLIC_KEY,strlen(TARO_OTA_PUBLIC_KEY)+1)==0
    &&mbedtls_pk_verify(&pk,MBEDTLS_MD_SHA256,manifestHash,32,signature,sigLen)==0;
  mbedtls_pk_free(&pk);if(!verified){Serial.println("OTA: assinatura rejeitada");return false;}
  WiFiClientSecure imageTls;HTTPClient image;
  if(!otaOpen(image,imageTls,endpoint+"?artifact=image&sequence="+String(seq)))return false;
  if(image.GET()!=200||image.getSize()!=(int)bytes){image.end();return false;}
  esp_ota_handle_t handle;
  if(esp_ota_begin(partition,bytes,&handle)!=ESP_OK){image.end();return false;}
  mbedtls_md_context_t hash;mbedtls_md_init(&hash);
  bool ok=mbedtls_md_setup(&hash,md,0)==0&&mbedtls_md_starts(&hash)==0;
  // Use the framework HTTP stream reader rather than polling TLS available().
  // The sink bounds writes to the signed length and never selects a partial image.
  class OtaSink final:public Stream{
    esp_ota_handle_t handle;mbedtls_md_context_t&hash;size_t total,received=0;
    uint32_t started=millis();bool failed=false;
  public:
    OtaSink(esp_ota_handle_t h,mbedtls_md_context_t&ctx,size_t n):handle(h),hash(ctx),total(n){}
    size_t write(uint8_t v) override{return write(&v,1);}
    size_t write(const uint8_t* data,size_t n) override{
      if(failed||setupRequested.load()||millis()-started>=180000||n>total-received){failed=true;return 0;}
      esp_err_t err=esp_ota_write(handle,data,n);
      if(err!=ESP_OK||mbedtls_md_update(&hash,data,n)!=0){
        failed=true;Serial.printf("OTA: falha de escrita/hash no byte %u, esp=%d\n",(unsigned)received,(int)err);return 0;
      }
      size_t previous=received;received+=n;
      if(previous/65536!=received/65536||received==total)
        Serial.printf("OTA: recebido %u/%u\n",(unsigned)received,(unsigned)total);
      return n;
    }
    int available() override{return 0;}
    int read() override{return -1;}
    int peek() override{return -1;}
    void flush() override{}
    bool complete() const{return !failed&&received==total;}
    size_t count() const{return received;}
  };
  OtaSink sink(handle,hash,bytes);
  uint8_t actual[32]={};
  int transferred=ok?image.writeToStream(&sink):-1;
  bool hashOk=ok&&sink.complete()&&mbedtls_md_finish(&hash,actual)==0&&memcmp(expected,actual,32)==0;
  ok=hashOk&&transferred==(int)bytes;
  mbedtls_md_free(&hash);image.end();
  if(!ok){
    esp_ota_abort(handle);
    Serial.printf("OTA: imagem rejeitada ou incompleta (%u/%lu, HTTP stream=%d, hash=%d)\n",(unsigned)sink.count(),bytes,transferred,hashOk);
    return false;
  }
  esp_err_t finish=esp_ota_end(handle);if(finish!=ESP_OK){Serial.printf("OTA: validacao da imagem ESP falhou %d\n",(int)finish);return false;}
  if(!otaPrefs.begin("taro-ota",false))return false;
  bool attemptSaved=otaPrefs.putUInt("last-attempt",(uint32_t)seq)==sizeof(uint32_t);
  otaPrefs.end();
  if(!attemptSaved||esp_ota_set_boot_partition(partition)!=ESP_OK)return false;
  Serial.println("OTA: imagem assinada verificada; reiniciando");ESP.restart();return true;
#endif
}
#endif
// Only confirm an OTA boot after a successful authenticated server heartbeat.
// Missing hardware is a hard failure on OTA-enabled commercial builds.
static void otaBootHealth(bool serverOk,bool sensorOk,bool storageOk){
  static bool pending=[](){
    esp_ota_img_states_t state;
    const esp_partition_t* p=esp_ota_get_running_partition();
    return p&&esp_ota_get_state_partition(p,&state)==ESP_OK&&state==ESP_OTA_IMG_PENDING_VERIFY;
  }();
  if(!pending)return;
  if(serverOk&&sensorOk&&storageOk){
    if(esp_ota_mark_app_valid_cancel_rollback()==ESP_OK){pending=false;Serial.println("OTA: novo firmware confirmado");}
  }else if(millis()>180000){
    Serial.println("OTA: autoteste falhou; revertendo");
    esp_ota_mark_app_invalid_rollback_and_reboot();
  }
}
