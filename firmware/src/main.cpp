#include <Arduino.h>
#include <SPI.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <Preferences.h>
#include <time.h>
#include <Adafruit_PN532.h>
#include "device_config.h"
#include "ca_roots.h"

constexpr int PN532_SS=5;
constexpr int SETUP_BUTTON=0;
constexpr uint32_t WIFI_RETRY_MS=12000;
constexpr uint32_t POST_RETRY_MS=2500;
constexpr uint32_t HEARTBEAT_MS=60000;
constexpr uint32_t SETUP_HOLD_MS=4000;
constexpr uint8_t ABSENT_POLLS_TO_REARM=3;
constexpr uint8_t QUEUE_CAPACITY=12;
constexpr uint8_t MAX_NETWORKS=5;

Adafruit_PN532 nfc(PN532_SS,&SPI);
Preferences prefs;
DNSServer dns;
WebServer server(80);

struct ScanEvent{String uid;String key;};
struct KnownNetwork{String ssid;String password;};
ScanEvent queue[QUEUE_CAPACITY];
KnownNetwork networks[MAX_NETWORKS];

uint8_t queueHead=0,queueCount=0,absentPolls=0,wifiFailures=0;
String currentUid;
bool latched=false,readerReady=false,authConfigError=false,ntpStarted=false,portalActive=false;
unsigned long lastWifiAttempt=0,lastPostAttempt=0,lastHeartbeat=0,setupButtonSince=0;

String uidHex(const uint8_t*data,uint8_t len){
  String out;
  for(uint8_t i=0;i<len;++i){if(data[i]<16)out+='0';out+=String(data[i],HEX);}
  out.toUpperCase();return out;
}
String randomEventKey(){
  char out[33];
  for(int i=0;i<4;++i)snprintf(out+i*8,9,"%08lx",(unsigned long)esp_random());
  out[32]='\0';return String(out);
}
String htmlEscape(String value){
  value.replace("&","&amp;");value.replace("<","&lt;");value.replace(">","&gt;");value.replace("\"","&quot;");
  return value;
}
String jsonEscape(String value){
  value.replace("\\","\\\\");value.replace("\"","\\\"");value.replace("\n","\\n");value.replace("\r","");
  return value;
}
void loadNetworks(){
  prefs.begin("taro-wifi",true);
  for(uint8_t i=0;i<MAX_NETWORKS;++i){
    networks[i].ssid=prefs.getString(("s"+String(i)).c_str(),"");
    networks[i].password=prefs.getString(("p"+String(i)).c_str(),"");
  }
  prefs.end();
}
void saveNetwork(const String&ssid,const String&password){
  KnownNetwork updated[MAX_NETWORKS];
  uint8_t pos=0;
  updated[pos++]={ssid,password};
  for(uint8_t i=0;i<MAX_NETWORKS&&pos<MAX_NETWORKS;++i){
    if(networks[i].ssid.length()&&networks[i].ssid!=ssid)updated[pos++]=networks[i];
  }
  prefs.begin("taro-wifi",false);
  for(uint8_t i=0;i<MAX_NETWORKS;++i){
    prefs.putString(("s"+String(i)).c_str(),updated[i].ssid);
    prefs.putString(("p"+String(i)).c_str(),updated[i].password);
    networks[i]=updated[i];
  }
  prefs.end();
}
bool connectNetwork(const KnownNetwork&net,uint32_t timeoutMs=9000){
  if(!net.ssid.length())return false;
  Serial.printf("WIFI: tentando %s\n",net.ssid.c_str());
  WiFi.begin(net.ssid.c_str(),net.password.c_str());
  const unsigned long start=millis();
  while(WiFi.status()!=WL_CONNECTED&&millis()-start<timeoutMs){delay(180);}
  if(WiFi.status()==WL_CONNECTED){
    Serial.printf("WIFI OK: %s | RSSI %d\n",WiFi.SSID().c_str(),WiFi.RSSI());
    wifiFailures=0;authConfigError=false;
    if(!ntpStarted){configTime(0,0,"pool.ntp.org","time.google.com");ntpStarted=true;}
    return true;
  }
  WiFi.disconnect();return false;
}
bool tryKnownNetworks(){
  WiFi.mode(portalActive?WIFI_AP_STA:WIFI_STA);
  const int visible=WiFi.scanNetworks(false,true);
  if(visible>0){
    for(int v=0;v<visible;++v){
      const String seen=WiFi.SSID(v);
      for(uint8_t i=0;i<MAX_NETWORKS;++i){
        if(networks[i].ssid.length()&&networks[i].ssid==seen){
          if(connectNetwork(networks[i])){WiFi.scanDelete();return true;}
        }
      }
    }
    WiFi.scanDelete();
  }
  for(uint8_t i=0;i<MAX_NETWORKS;++i)if(connectNetwork(networks[i],5000))return true;
  return false;
}
String portalPage(){
  String options;
  const int n=WiFi.scanNetworks(false,true);
  for(int i=0;i<n;++i){
    const String ssid=htmlEscape(WiFi.SSID(i));
    options+="<option value=\""+ssid+"\">"+ssid+" ("+String(WiFi.RSSI(i))+" dBm)</option>";
  }
  WiFi.scanDelete();
  return String("<!doctype html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>")
    +"<title>Tarô Leituras · Wi-Fi</title><style>body{font-family:system-ui;background:#f5f2eb;color:#24332c;margin:0;padding:24px}main{max-width:520px;margin:auto;background:white;padding:24px;border-radius:18px;box-shadow:0 15px 50px #0001}h1{font-size:24px}label{display:block;margin:16px 0 6px;font-weight:700}select,input,button{width:100%;box-sizing:border-box;padding:13px;border-radius:10px;border:1px solid #ccd7ce;font-size:16px}button{margin-top:18px;background:#3f7652;color:white;border:0;font-weight:800}small{display:block;margin-top:14px;color:#66756d;line-height:1.5}</style></head><body><main><h1>Configurar Wi-Fi do kit</h1><p>Kit <strong>"+String(KIT_CODE)+"</strong>. Escolha a rede deste local. O aparelho memoriza até 5 redes.</p><form method='POST' action='/save'><label>Rede encontrada</label><select name='ssid'>"+options+"</select><label>Ou digite o nome da rede</label><input name='manual' placeholder='Nome do Wi-Fi'><label>Senha</label><input type='password' name='password' placeholder='Deixe vazio se a rede for aberta'><button>Salvar e conectar</button></form><small>Para trocar de rede depois, segure o botão BOOT por 4 segundos e conecte novamente à rede "+String(DEVICE_AP_SSID)+". Redes que exigem login em uma página externa podem não funcionar; nesses casos use um hotspot do celular.</small></main></body></html>";
}
void configurePortalRoutes(){
  server.on("/",HTTP_GET,[](){server.send(200,"text/html; charset=utf-8",portalPage());});
  server.on("/save",HTTP_POST,[](){
    String ssid=server.arg("manual");ssid.trim();
    if(!ssid.length())ssid=server.arg("ssid");
    String password=server.arg("password");
    if(!ssid.length()){server.send(400,"text/plain; charset=utf-8","Selecione uma rede.");return;}
    saveNetwork(ssid,password);
    server.send(200,"text/html; charset=utf-8","<meta name='viewport' content='width=device-width'><h2>Rede salva.</h2><p>O kit será reiniciado e tentará se conectar.</p>");
    delay(1300);ESP.restart();
  });
  server.onNotFound([](){server.sendHeader("Location","http://192.168.4.1/",true);server.send(302,"text/plain","");});
}
void startPortal(){
  if(portalActive)return;
  portalActive=true;WiFi.mode(WIFI_AP_STA);WiFi.softAP(DEVICE_AP_SSID,DEVICE_SETUP_PIN);delay(120);
  dns.start(53,"*",WiFi.softAPIP());server.begin();
  Serial.printf("MODO WIFI: conecte em %s | portal http://192.168.4.1\n",DEVICE_AP_SSID);
}
void maintainPortal(){if(portalActive){dns.processNextRequest();server.handleClient();}}
void maintainSetupButton(){
  if(digitalRead(SETUP_BUTTON)==LOW){
    if(!setupButtonSince)setupButtonSince=millis();
    if(!portalActive&&millis()-setupButtonSince>=SETUP_HOLD_MS)startPortal();
  }else setupButtonSince=0;
}
void maintainWifi(){
  if(WiFi.status()==WL_CONNECTED){
    if(!ntpStarted){configTime(0,0,"pool.ntp.org","time.google.com");ntpStarted=true;}
    return;
  }
  if(portalActive)return;
  const unsigned long now=millis();
  if(lastWifiAttempt&&now-lastWifiAttempt<WIFI_RETRY_MS)return;
  lastWifiAttempt=now;
  if(tryKnownNetworks())return;
  if(++wifiFailures>=2)startPortal();
}
void enqueue(const String&uid){
  if(queueCount==QUEUE_CAPACITY){Serial.println("FILA NFC CHEIA");return;}
  queue[(queueHead+queueCount)%QUEUE_CAPACITY]={uid,randomEventKey()};++queueCount;
}
int securePost(const String&body,String&answer){
  WiFiClientSecure tls;tls.setCACert(NFC_CA_ROOTS);tls.setTimeout(8);
  HTTPClient http;http.setTimeout(8000);
  if(!http.begin(tls,NFC_INGEST_URL))return -1;
  http.addHeader("Content-Type","application/json");
  http.addHeader("Authorization",String("Bearer ")+NFC_READER_TOKEN);
  http.addHeader("x-reader-id",NFC_READER_ID);
  const int status=http.POST(body);answer=http.getString();http.end();return status;
}
void sendHeartbeat(){
  if(WiFi.status()!=WL_CONNECTED)return;
  const unsigned long now=millis();
  if(lastHeartbeat&&now-lastHeartbeat<HEARTBEAT_MS)return;
  lastHeartbeat=now;
  String answer;
  const String body=String("{\"action\":\"heartbeat\",\"firmware_version\":\"")+FIRMWARE_VERSION+"\",\"wifi_ssid\":\""+jsonEscape(WiFi.SSID())+"\",\"wifi_rssi\":"+String(WiFi.RSSI())+",\"setup_mode\":"+(portalActive?"true":"false")+"}";
  const int status=securePost(body,answer);
  if(status>=200&&status<300)Serial.println("STATUS ONLINE ENVIADO");
  else Serial.printf("HEARTBEAT HTTP %d\n",status);
}
void sendOldest(){
  if(!queueCount||WiFi.status()!=WL_CONNECTED||authConfigError||time(nullptr)<1700000000)return;
  const unsigned long now=millis();
  if(lastPostAttempt&&now-lastPostAttempt<POST_RETRY_MS)return;
  lastPostAttempt=now;
  const ScanEvent&scan=queue[queueHead];
  String answer;
  const String body=String("{\"uid_hex\":\"")+scan.uid+"\",\"event_key\":\""+scan.key+"\"}";
  const int status=securePost(body,answer);
  if(status>=200&&status<300){Serial.printf("NFC ENVIADO: %s\n",scan.uid.c_str());queueHead=(queueHead+1)%QUEUE_CAPACITY;--queueCount;}
  else if(status==400||status==401||status==403){Serial.printf("ERRO NFC %d: %s\n",status,answer.c_str());authConfigError=true;}
  else Serial.printf("NFC REENVIO PENDENTE: HTTP %d\n",status);
}
void scanNfc(){
  if(!readerReady)return;
  uint8_t uid[10]={0},len=0;
  const bool seen=nfc.readPassiveTargetID(PN532_MIFARE_ISO14443A,uid,&len,160);
  if(seen&&(len==4||len==7||len==10)){
    const String value=uidHex(uid,len);absentPolls=0;
    if(!latched||currentUid!=value){Serial.printf("NFC UID: %s\n",value.c_str());enqueue(value);latched=true;currentUid=value;}
  }else{
    if(absentPolls<ABSENT_POLLS_TO_REARM)++absentPolls;
    if(absentPolls>=ABSENT_POLLS_TO_REARM){latched=false;currentUid="";}
  }
}
void setup(){
  Serial.begin(115200);delay(600);
  Serial.printf("TARO LEITURAS | %s | FW %s\n",KIT_CODE,FIRMWARE_VERSION);
  pinMode(SETUP_BUTTON,INPUT_PULLUP);configurePortalRoutes();loadNetworks();
  SPI.begin(18,19,23,PN532_SS);nfc.begin();
  const uint32_t version=nfc.getFirmwareVersion();
  if(!version)Serial.println("PN532 NAO ENCONTRADO");
  else{Serial.printf("PN532 OK: fw %02x.%02x\n",(unsigned)((version>>16)&0xff),(unsigned)((version>>8)&0xff));readerReady=nfc.SAMConfig();}
  if(digitalRead(SETUP_BUTTON)==LOW){delay(1200);if(digitalRead(SETUP_BUTTON)==LOW)startPortal();}
  if(!portalActive&&!tryKnownNetworks())startPortal();
}
void loop(){maintainSetupButton();maintainPortal();maintainWifi();sendHeartbeat();scanNfc();sendOldest();delay(80);}
