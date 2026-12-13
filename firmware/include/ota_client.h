#pragma once
#include <Arduino.h>
#include <memory>
#include <new>
#include <esp_ota_ops.h>
#include <esp_http_client.h>
#include <esp_flash_encrypt.h>
#include <esp_secure_boot.h>
#include <esp_partition.h>
#include <sdkconfig.h>
// Arduino otherwise confirms a pending image inside initArduino(), before our self-test.
#if defined(CONFIG_APP_ROLLBACK_ENABLE) && CONFIG_APP_ROLLBACK_ENABLE
extern "C" bool verifyRollbackLater(void){return true;}
#endif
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
  // Retrieve bounded blocks; retry a failed transfer before writing it to flash.
  // Only the signed full-image SHA-256 can authorize selection of the new slot.
  constexpr size_t BLOCK=32768;
  std::unique_ptr<uint8_t[]> buf(new(std::nothrow) uint8_t[BLOCK]);
  if(!buf){Serial.println("OTA: memoria insuficiente");return false;}
  tls.stop();
  esp_ota_handle_t handle;
  if(esp_ota_begin(partition,bytes,&handle)!=ESP_OK)return false;
  mbedtls_md_context_t hash;mbedtls_md_init(&hash);
  bool ok=mbedtls_md_setup(&hash,md,0)==0&&mbedtls_md_starts(&hash)==0;
  size_t received=0;uint32_t started=millis();
  while(ok&&received<bytes&&!setupRequested.load()&&millis()-started<300000){
    size_t length=min(BLOCK,(size_t)bytes-received);
    bool blockOk=false;
    for(int attempt=0;attempt<3&&!blockOk&&!setupRequested.load()&&millis()-started<300000;attempt++){
      String chunk=endpoint+"?artifact=chunk&sequence="+String(seq)+"&offset="+String(received)+"&length="+String(length);
      // Arduino NetworkClient::readBytes stops on a transient TLS read error.
      // Use the ESP-IDF HTTP/TLS client directly, with verified CA and no redirects.
      esp_http_client_config_t cfg={};
      cfg.url=chunk.c_str();cfg.cert_pem=NFC_CA_ROOTS;
      cfg.timeout_ms=12000;cfg.disable_auto_redirect=true;
      cfg.buffer_size=4096;cfg.buffer_size_tx=2048;
      esp_http_client_handle_t client=esp_http_client_init(&cfg);
      int code=-1;int64_t declared=-1;size_t got=0;
      if(client){
        String bearer=String("Bearer ")+NFC_READER_TOKEN;
        esp_http_client_set_header(client,"Authorization",bearer.c_str());
        esp_http_client_set_header(client,"x-reader-id",NFC_READER_ID);
        if(esp_http_client_open(client,0)==ESP_OK){
          declared=esp_http_client_fetch_headers(client);
          code=esp_http_client_get_status_code(client);
          if(code==200&&declared==(int64_t)length){
            while(got<length&&!setupRequested.load()&&millis()-started<300000){
              int n=esp_http_client_read(client,(char*)buf.get()+got,(int)min((size_t)4096,length-got));
              if(n<=0)break;
              got+=(size_t)n;
            }
          }
          esp_http_client_close(client);
        }
        esp_http_client_cleanup(client);
      }
      blockOk=got==length&&code==200;
      if(!blockOk){
        Serial.printf("OTA: bloco %u tentativa %d HTTP %d length=%ld %u/%u\n",(unsigned)received,attempt+1,code,(long)declared,(unsigned)got,(unsigned)length);
        if(code==401||code==403||code==409||code==429)break;
        delay(350);
      }
    }
    if(!blockOk){ok=false;break;}
    esp_err_t err=esp_ota_write(handle,buf.get(),length);
    if(err!=ESP_OK||mbedtls_md_update(&hash,buf.get(),length)!=0){ok=false;break;}
    received+=length;
    if(received%65536==0||received==bytes)Serial.printf("OTA: recebido %u/%lu\n",(unsigned)received,bytes);
    delay(1);
  }
  uint8_t actual[32]={};
  ok=ok&&!setupRequested.load()&&received==bytes&&mbedtls_md_finish(&hash,actual)==0&&memcmp(expected,actual,32)==0;
  mbedtls_md_free(&hash);
  if(!ok){
    esp_ota_abort(handle);
    Serial.printf("OTA: imagem rejeitada ou incompleta (%u/%lu)\n",(unsigned)received,bytes);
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
