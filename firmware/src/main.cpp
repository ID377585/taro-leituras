#include <Arduino.h>
#include <atomic>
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
#ifndef STATUS_LED_PIN
#define STATUS_LED_PIN 2
#endif
#ifndef STATUS_LED_ACTIVE_HIGH
#define STATUS_LED_ACTIVE_HIGH 1
#endif
constexpr uint32_t WIFI_RETRY_MS=12000;
constexpr uint32_t POST_RETRY_MS=2500;
constexpr uint32_t HEARTBEAT_MS=60000;
constexpr uint32_t SETUP_HOLD_MS=4000;
constexpr uint8_t ABSENT_POLLS_TO_REARM=3;
constexpr uint8_t QUEUE_CAPACITY=12;
constexpr uint8_t MAX_NETWORKS=5;

Adafruit_PN532 nfc(PN532_SS,&SPI);
Preferences prefs;
bool pendingNetwork=false;
DNSServer dns;
WebServer server(80);

struct ScanEvent{String uid;String key;String scope;};
struct KnownNetwork{String ssid;String password;};
ScanEvent queue[QUEUE_CAPACITY];
KnownNetwork networks[MAX_NETWORKS];

uint8_t queueHead=0,queueCount=0,absentPolls=0,wifiFailures=0;
String currentUid,scanScope;
bool queueStorageFault=false,queueScopeBlocked=false;
bool latched=false,readerReady=false,authConfigError=false,ntpStarted=false,portalActive=false;
unsigned long lastWifiAttempt=0,lastPostAttempt=0,lastHeartbeat=0;
std::atomic<bool> setupRequested{false};
#include "ota_client.h"
bool buttonTaskReady=false;
std::atomic<int> disconnectReason{0};
String previousSSID,lastWorkingSSID,portalNonce,portalMessage,scanOptions;
KnownNetwork candidate;
enum class PortalState {Idle,Queued,Joining,Checking,Success,Failed,Cancel};
PortalState portalState=PortalState::Idle;
uint32_t portalAt=0,portalProbeAt=0,lastSensorProbe=0,joinAttemptAt=0;
bool scanRunning=false,serverOnline=false,recovering=false;
uint8_t recoveryOrder[MAX_NETWORKS],recoveryCount=0,recoveryIndex=0;
int securePost(const String&,String&,String* scope=nullptr);
String diagnosticJson(){
#if defined(CONFIG_NVS_ENCRYPTION) && CONFIG_NVS_ENCRYPTION
  const bool nvsEncrypted=true;
#else
  const bool nvsEncrypted=false;
#endif
  return String(",\"diagnostics\":{\"pn532_ready\":")+(readerReady?"true":"false")+
    ",\"queue_count\":"+String(queueCount)+",\"queue_fault\":"+(queueStorageFault?"true":"false")+
    ",\"queue_blocked\":"+(queueScopeBlocked?"true":"false")+",\"uptime_s\":"+String(millis()/1000)+",\"flash_encrypted\":"+(esp_flash_encryption_enabled()?"true":"false")+",\"nvs_encryption_configured\":"+(nvsEncrypted?"true":"false")+",\"secure_boot_enabled\":"+(esp_secure_boot_enabled()?"true":"false")+"}";
}
void closePortal();
void maintainLed(){
  if(STATUS_LED_PIN<0)return;
  uint32_t t=millis();
  bool lit=portalActive?(portalState==PortalState::Joining||portalState==PortalState::Checking?t%250<125:t%1000<500):
    (WiFi.status()!=WL_CONNECTED?t%300<150:(!serverOnline||!readerReady?t%2000<150:true));
  digitalWrite(STATUS_LED_PIN,lit==bool(STATUS_LED_ACTIVE_HIGH)?HIGH:LOW);
}
void startPortal();
void watchSetupButton(void*){
  uint32_t pressedAt=0;
  bool tracking=false,fired=false;
  for(;;){
    if(digitalRead(SETUP_BUTTON)==LOW){
      if(!tracking){pressedAt=millis();tracking=true;}
      if(!fired&&millis()-pressedAt>=SETUP_HOLD_MS){
        setupRequested.store(true);fired=true;
        Serial.println("BOOT: configuracao solicitada");
      }
    }else{tracking=false;fired=false;}
    vTaskDelay(pdMS_TO_TICKS(25));
  }
}
bool handleSetupRequest(){
  if(!setupRequested.exchange(false))return false;
  Serial.println("BOOT: abrindo portal com prioridade");
  startPortal();
  if(!portalActive)setupRequested.store(true);
  return true;
}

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
  value.replace("\\","\\\\");value.replace("\"","\\\"");value.replace("\n","\\n");value.replace("\r","\\r");value.replace("\t","\\t");
  return value;
}
struct StoredNetwork {char ssid[33];char password[65];};
void loadNetworks(){
  if(!prefs.begin("taro-wifi",true))return;
  StoredNetwork stored[MAX_NETWORKS]={};
  if(prefs.getBytesLength("networks-v2")==sizeof(stored)&&prefs.getBytes("networks-v2",stored,sizeof(stored))==sizeof(stored)){
    for(uint8_t i=0;i<MAX_NETWORKS;++i){
      stored[i].ssid[32]=0;stored[i].password[64]=0;
      networks[i]={stored[i].ssid,stored[i].password};
    }
    pendingNetwork=false;
  }else{
    pendingNetwork=prefs.getBool("pending",false);
    for(uint8_t i=0;i<MAX_NETWORKS;++i){
      networks[i].ssid=prefs.getString(("s"+String(i)).c_str(),"");
      networks[i].password=prefs.getString(("p"+String(i)).c_str(),"");
    }
  }
  prefs.end();
}
bool saveNetwork(const String&ssid,const String&password){
  KnownNetwork updated[MAX_NETWORKS];
  uint8_t pos=0;
  updated[pos++]={ssid,password};
  for(uint8_t i=0;i<MAX_NETWORKS&&pos<MAX_NETWORKS;++i)
    if(networks[i].ssid.length()&&networks[i].ssid!=ssid)updated[pos++]=networks[i];
  StoredNetwork stored[MAX_NETWORKS]={};
  for(uint8_t i=0;i<MAX_NETWORKS;++i){
    updated[i].ssid.toCharArray(stored[i].ssid,sizeof(stored[i].ssid));
    updated[i].password.toCharArray(stored[i].password,sizeof(stored[i].password));
  }
  if(!prefs.begin("taro-wifi",false))return false;
  const bool ok=prefs.putBytes("networks-v2",stored,sizeof(stored))==sizeof(stored);
  prefs.end();
  if(!ok)return false;
  for(uint8_t i=0;i<MAX_NETWORKS;++i)networks[i]=updated[i];
  pendingNetwork=false;
  return true;
}
bool connectNetwork(const KnownNetwork&net,uint32_t timeoutMs=9000){
  if(setupRequested.load()||!net.ssid.length())return false;
  Serial.printf("WIFI: tentando %s\n",net.ssid.c_str());
  WiFi.setAutoReconnect(false);
  WiFi.disconnect(false,false);delay(150);
  WiFi.begin(net.ssid.c_str(),net.password.c_str());
  const unsigned long start=millis();
  while(WiFi.status()!=WL_CONNECTED&&millis()-start<timeoutMs&&!setupRequested.load()){maintainLed();delay(40);}
  if(setupRequested.load()){
    WiFi.disconnect(false,false);
    Serial.println("WIFI: tentativa interrompida pelo BOOT");
    return false;
  }
  if(WiFi.status()==WL_CONNECTED&&WiFi.SSID()==net.ssid){
    Serial.printf("WIFI OK: %s | RSSI %d\n",WiFi.SSID().c_str(),WiFi.RSSI());
    wifiFailures=0;authConfigError=false;lastWorkingSSID=WiFi.SSID();lastHeartbeat=0;
    if(!ntpStarted){configTime(0,0,"pool.ntp.org","time.google.com");ntpStarted=true;}
    return true;
  }
  Serial.printf("WIFI: falhou %s, status %d, motivo %d\n",net.ssid.c_str(),(int)WiFi.status(),disconnectReason.load());
  WiFi.disconnect();return false;
}
bool tryKnownNetworks(){
  if(setupRequested.load())return false;
  WiFi.mode(WIFI_STA);
  if(pendingNetwork){
    if(!connectNetwork(networks[0],30000)){
      if(!setupRequested.load())Serial.println("WIFI: nova rede falhou; sem retorno automatico a rede antiga");
      return false;
    }
    prefs.begin("taro-wifi",false);
    prefs.putBool("pending",false);prefs.end();pendingNetwork=false;
    return true;
  }
  for(uint8_t i=0;i<MAX_NETWORKS&&!setupRequested.load();++i)
    if(connectNetwork(networks[i],i==0?20000:9000))return true;
  return false;
}
bool portalClient(){
  if(portalActive&&server.client().localIP()==WiFi.softAPIP())return true;
  server.send(403,"text/plain","Portal local apenas");return false;
}
bool portalPost(){
  if(!portalClient())return false;
  if(server.arg("nonce")!=portalNonce){server.send(403,"text/plain","Sessao invalida");return false;}
  return true;
}
bool testingNetwork(){return portalState==PortalState::Queued||portalState==PortalState::Joining||portalState==PortalState::Checking||portalState==PortalState::Cancel;}
void beginScan(){
  if(scanRunning||testingNetwork())return;
  WiFi.scanDelete();
  const int n=WiFi.scanNetworks(true,true);
  scanRunning=(n==WIFI_SCAN_RUNNING||n>=0);
  if(!scanRunning)scanOptions="";
}
void pollScan(){
  if(!scanRunning)return;
  const int n=WiFi.scanComplete();
  if(n==WIFI_SCAN_RUNNING)return;
  scanOptions="";
  for(int i=0;i<n&&i<35;++i){
    if(!WiFi.SSID(i).length())continue;
    if(scanOptions.length())scanOptions+=",";
    scanOptions+="\""+jsonEscape(WiFi.SSID(i))+"\"";
  }
  WiFi.scanDelete();scanRunning=false;
}
String portalPage(){
  return String(R"HTML(<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tarô Leituras | Wi-Fi</title><style>body{font:16px system-ui;background:#f5f2eb;color:#24332c;margin:0;padding:20px}main{max-width:480px;margin:auto;background:white;padding:24px;border-radius:16px}label{display:block;margin-top:16px;font-weight:700}select,input,button{width:100%;box-sizing:border-box;margin-top:8px;padding:12px;border:1px solid #bcc9c1;border-radius:8px;font:inherit}button{background:#356349;color:white;cursor:pointer}button.secondary{background:white;color:#24332c}button:disabled{opacity:.5}#state{padding:12px;background:#eef3ef;border-radius:8px;white-space:pre-wrap}small{display:block;margin-top:12px;line-height:1.5}</style></head><body><main><h1>Configurar Wi-Fi</h1><p>Escolha ou digite a rede. No iPhone, mantenha Acesso Pessoal aberto e Maximizar Compatibilidade ativado. Use outro aparelho para acessar este portal.</p><p id="state" role="status" aria-live="polite">Procurando redes...</p><form id="form"><label for="ssid">Redes disponíveis</label><select id="ssid"><option value="">Selecione uma rede</option></select><button type="button" class="secondary" id="refresh">Atualizar redes</button><label for="manual">Ou nome exato da rede</label><input id="manual" maxlength="32" autocapitalize="none" autocomplete="off"><label for="password">Senha Wi-Fi</label><input id="password" type="password" maxlength="64" autocomplete="off"><button id="save">Testar e conectar</button></form><button class="secondary" id="cancel">Cancelar e voltar à rede anterior</button><small>O kit só salva a nova rede depois de confirmar o acesso à plataforma. A rede de configuração pode mudar de canal; reconecte a ela se necessário. Após sucesso, ela fecha automaticamente.</small></main><script>
const nonce=")HTML")+portalNonce+R"HTML(";
const el=id=>document.getElementById(id);
async function post(path,params={}){const r=await fetch(path,{method:"POST",body:new URLSearchParams({...params,nonce}),cache:"no-store"});if(!r.ok)throw Error(await r.text());}
el("form").onsubmit=async e=>{e.preventDefault();const ssid=el("manual").value||el("ssid").value;if(!ssid){el("state").textContent="Informe o nome da rede.";return;}try{await post("/save",{ssid,password:el("password").value});el("password").value="";el("state").textContent="Iniciando teste...";}catch(e){el("state").textContent=e.message;}};
el("refresh").onclick=async()=>{try{await post("/scan");}catch(e){el("state").textContent=e.message;}};
el("cancel").onclick=async()=>{try{await post("/cancel");el("state").textContent="Buscando uma rede salva. Mantenha esta página aberta até a confirmação.";}catch(e){el("state").textContent=e.message;}};
let lastList="";
async function poll(){try{const r=await fetch("/status",{cache:"no-store"});if(!r.ok)throw Error();const s=await r.json();el("state").textContent=s.message;const list=JSON.stringify(s.networks);if(list!==lastList){const selected=el("ssid").value;el("ssid").replaceChildren(new Option("Selecione uma rede",""));for(const n of s.networks)el("ssid").add(new Option(n,n));el("ssid").value=selected;lastList=list;}el("save").disabled=s.busy||s.done;el("refresh").disabled=s.busy||s.scanning||s.done;el("cancel").disabled=s.done;if(!s.done)setTimeout(poll,1000);}catch(e){el("state").textContent="Portal temporariamente indisponível. Reconecte ao Wi-Fi do kit se necessário.";setTimeout(poll,2000);}}poll();
</script></body></html>)HTML";
}
void configurePortalRoutes(){
  server.on("/",HTTP_GET,[](){if(portalClient()){server.sendHeader("Cache-Control","no-store");server.send(200,"text/html; charset=utf-8",portalPage());}});
  server.on("/status",HTTP_GET,[](){
    if(!portalClient())return;
    server.sendHeader("Cache-Control","no-store");
    String body=String("{\"message\":\"")+jsonEscape(portalMessage)+"\",\"busy\":"+(testingNetwork()?"true":"false")+
      ",\"scanning\":"+(scanRunning?"true":"false")+",\"done\":"+(portalState==PortalState::Success?"true":"false")+",\"networks\":["+scanOptions+"]}";
    server.send(200,"application/json; charset=utf-8",body);
  });
  server.on("/scan",HTTP_POST,[](){
    if(!portalPost())return;
    if(testingNetwork()||portalState==PortalState::Success||portalState==PortalState::Cancel){server.send(409,"text/plain","Teste em andamento");return;}
    beginScan();server.send(202,"text/plain","OK");
  });
  server.on("/save",HTTP_POST,[](){
    if(!portalPost())return;
    if(testingNetwork()||portalState==PortalState::Success||portalState==PortalState::Cancel){server.send(409,"text/plain","Aguarde a tentativa atual");return;}
    String ssid=server.arg("ssid"),password=server.arg("password");
    bool validHex=true;if(password.length()==64)for(unsigned i=0;i<64;++i)if(!isxdigit((unsigned char)password[i]))validHex=false;
    if(!ssid.length()||ssid.length()>32||password.length()>64||!validHex||(password.length()&&password.length()<8)){
      server.send(400,"text/plain; charset=utf-8","Nome ou senha Wi-Fi inválidos (senha WPA: 8 a 63 caracteres ou 64 hexadecimais).");return;
    }
    recovering=false;candidate={ssid,password};portalState=PortalState::Queued;portalAt=millis();
    portalMessage="Rede recebida. Preparando conexão...";
    Serial.printf("PORTAL: teste solicitado para %s\n",ssid.c_str());
    server.send(202,"text/plain","OK");
  });
  server.on("/cancel",HTTP_POST,[](){
    if(!portalPost())return;
    if(portalState==PortalState::Success||recovering||portalState==PortalState::Cancel){server.send(409,"text/plain","Recuperacao em andamento ou rede ja confirmada");return;}
    candidate={};portalState=PortalState::Cancel;portalAt=millis();portalMessage="Cancelado. Buscando redes salvas...";
    Serial.println("PORTAL: cancelamento solicitado");
    server.send(202,"text/plain","OK");
  });
  server.onNotFound([](){if(portalClient()){server.sendHeader("Location","http://192.168.4.1/",true);server.send(302,"text/plain","");}});
}
void startPortal(){
  if(portalActive)return;
  previousSSID=WiFi.status()==WL_CONNECTED?WiFi.SSID():lastWorkingSSID;
  WiFi.disconnect(false,false);WiFi.mode(WIFI_AP_STA);WiFi.setAutoReconnect(false);delay(100);
  if(!WiFi.softAP(DEVICE_AP_SSID,DEVICE_SETUP_PIN,1,false,4)){Serial.println("ERRO WIFI AP: softAP falhou");return;}
  portalActive=true;serverOnline=false;scanScope="";recovering=false;portalState=PortalState::Idle;candidate={};portalNonce=randomEventKey();
  portalMessage="Escolha a rede ou informe seu nome exato. Atualize a lista se necessário.";
  scanOptions="";scanRunning=false;
  dns.start(53,"*",WiFi.softAPIP());server.begin();beginScan();
  Serial.printf("MODO WIFI: %s | IP %s\n",DEVICE_AP_SSID,WiFi.softAPIP().toString().c_str());
}
void closePortal(){
  dns.stop();server.stop();WiFi.softAPdisconnect(false);WiFi.mode(WIFI_STA);portalActive=false;
  scanRunning=false;WiFi.scanDelete();candidate={};recovering=false;lastHeartbeat=0;lastWifiAttempt=0;
  Serial.println("PORTAL: encerrado");
}
void nextRecovery(){
  WiFi.disconnect(false,false);candidate={};
  if(recoveryIndex>=recoveryCount){
    recovering=false;portalState=PortalState::Failed;
    portalMessage="Nenhuma rede salva conseguiu acessar a plataforma. O portal permanece aberto para configurar outra rede.";
    Serial.println("RECUPERACAO: nenhuma rede validada");
    return;
  }
  candidate=networks[recoveryOrder[recoveryIndex++]];
  portalState=PortalState::Queued;portalAt=millis();
  portalMessage="Recuperando rede salva "+String(recoveryIndex)+"/"+String(recoveryCount)+": "+candidate.ssid;
  Serial.printf("RECUPERACAO: tentando %s (%u/%u)\n",candidate.ssid.c_str(),recoveryIndex,recoveryCount);
}
void beginRecovery(){
  recovering=true;recoveryCount=0;recoveryIndex=0;
  for(uint8_t i=0;i<MAX_NETWORKS;++i)if(networks[i].ssid.length()&&networks[i].ssid==previousSSID)recoveryOrder[recoveryCount++]=i;
  for(uint8_t i=0;i<MAX_NETWORKS;++i)if(networks[i].ssid.length()&&networks[i].ssid!=previousSSID)recoveryOrder[recoveryCount++]=i;
  nextRecovery();
}
void failPortal(const String&msg){
  const int reason=disconnectReason.load();
  Serial.printf("PORTAL: falha %s (reason %d)\n",msg.c_str(),reason);
  if(recovering){nextRecovery();return;}
  WiFi.disconnect(false,false);candidate={};portalState=PortalState::Failed;portalMessage=msg;
}
void maintainPortal(){
  if(!portalActive)return;
  dns.processNextRequest();server.handleClient();pollScan();
  uint32_t now=millis();
  if(portalState==PortalState::Cancel&&!scanRunning&&now-portalAt>=700){
    beginRecovery();return;
  }
  if(portalState==PortalState::Success&&now-portalAt>=25000){closePortal();return;}
  if(portalState==PortalState::Queued&&!scanRunning&&now-portalAt>=500){
    WiFi.disconnect(false,false);disconnectReason.store(0);
    WiFi.begin(candidate.ssid.c_str(),candidate.password.c_str());
    portalState=PortalState::Joining;portalAt=millis();joinAttemptAt=portalAt;portalMessage=recovering?String("Tentando rede salva: ")+candidate.ssid:String("Conectando à rede selecionada (até 45 segundos)...");
    Serial.println("PORTAL: iniciando associacao Wi-Fi");
    return; // Never compare an earlier millis() against a new state timestamp.
  }
  if(portalState==PortalState::Joining){
    if(WiFi.status()==WL_CONNECTED&&WiFi.SSID()==candidate.ssid&&WiFi.localIP()!=IPAddress(0,0,0,0)){
      portalState=PortalState::Checking;portalAt=millis();portalProbeAt=0;
      portalMessage="Wi-Fi conectado. Validando internet e servidor...";
      configTime(0,0,"pool.ntp.org","time.google.com");ntpStarted=true;
      Serial.printf("PORTAL: associado, IP %s\n",WiFi.localIP().toString().c_str());
      return; // Checking starts on the next loop tick.
    }else if(now-portalAt>=(recovering?18000UL:45000UL)){
      int reason=disconnectReason.load();
      if(reason==201)failPortal("Rede não encontrada. Ative o Acesso Pessoal, confira o nome e tente novamente.");
      else if(reason==210||reason==211||reason==212)failPortal("Rede indisponível ou incompatível. Confira sinal e Maximizar Compatibilidade.");
      else if(reason==202||reason==15||reason==204)failPortal("Autenticação falhou. Confira a senha e a compatibilidade da rede.");
      else failPortal("Não foi possível conectar. Confira a senha, sinal e nome da rede e tente novamente.");
    }else if(now-joinAttemptAt>=10000&&WiFi.status()!=WL_CONNECTED){
      joinAttemptAt=now;
      Serial.printf("PORTAL: repetindo associacao, status %d, motivo %d\n",(int)WiFi.status(),disconnectReason.load());
      WiFi.disconnect(false,false);delay(100);
      WiFi.begin(candidate.ssid.c_str(),candidate.password.c_str());
      portalMessage=recovering?String("Tentando novamente: ")+candidate.ssid:String("Tentando novamente. Mantenha a rede disponível...");
    }
  }
  if(portalState==PortalState::Checking){
    if(WiFi.status()!=WL_CONNECTED){failPortal("A conexão Wi-Fi caiu durante a validação.");return;}
    if(now-portalAt>=(recovering?25000UL:45000UL)){failPortal("Wi-Fi conectado, mas não foi possível validar o acesso à plataforma. Confira a internet.");return;}
    if(time(nullptr)>=1700000000&&(!portalProbeAt||now-portalProbeAt>=5000)){
      portalProbeAt=now;String answer;
      String body=String("{\"action\":\"heartbeat\",\"firmware_version\":\"")+FIRMWARE_VERSION+"\",\"wifi_ssid\":\""+jsonEscape(WiFi.SSID())+"\",\"wifi_rssi\":"+String(WiFi.RSSI())+",\"setup_mode\":false"+diagnosticJson()+"}";
      int status=securePost(body,answer);
      Serial.printf("PORTAL: validacao HTTPS %d\n",status);
      if(status>=200&&status<300){
        if(!recovering&&!saveNetwork(candidate.ssid,candidate.password)){failPortal("Conexão validada, mas não foi possível salvar a rede. Tente novamente.");return;}
        lastWorkingSSID=WiFi.SSID();candidate={};serverOnline=true;wifiFailures=0;authConfigError=false;
        portalState=PortalState::Success;portalAt=millis();
        portalMessage=recovering?String("Conexão recuperada: ")+lastWorkingSSID+". Pode fechar esta página.":String("Conectado à internet e à plataforma! Nova rede salva. Pode fechar esta página.");
        Serial.println(recovering?"RECUPERACAO: rede validada":"PORTAL: rede validada e salva");
        recovering=false;
      }else if(status==401||status==403){failPortal("Wi-Fi conectado, mas o servidor rejeitou a credencial do kit. Contate o suporte.");}
    }
  }
}
void maintainSetupButton(){
  // Fallback for an unlikely task allocation failure.
  static uint32_t since=0;
  static bool tracking=false,fired=false;
  if(!buttonTaskReady){
    if(digitalRead(SETUP_BUTTON)==LOW){
      if(!tracking){since=millis();tracking=true;}
      if(!fired&&millis()-since>=SETUP_HOLD_MS){setupRequested.store(true);fired=true;}
    }else{tracking=false;fired=false;}
  }
  handleSetupRequest();
}
void maintainWifi(){
  if(portalActive||handleSetupRequest())return;
  if(WiFi.status()==WL_CONNECTED){
    if(!ntpStarted){configTime(0,0,"pool.ntp.org","time.google.com");ntpStarted=true;}
    return;
  }
  if(portalActive)return;
  const unsigned long now=millis();
  if(lastWifiAttempt&&now-lastWifiAttempt<WIFI_RETRY_MS)return;
  lastWifiAttempt=now;
  if(tryKnownNetworks())return;
  if(handleSetupRequest())return;
  if(++wifiFailures>=2)startPortal();
}
// One NVS blob is committed before acknowledging a scan locally.
struct StoredScan {char uid[21];char key[33];char scope[74];};
struct StoredQueue {uint32_t version;uint8_t count;StoredScan events[QUEUE_CAPACITY];};
bool validScope(const String&v){
  if(v.length()!=38&&v.length()!=73)return false;
  if(v[36]!=':')return false;
  for(unsigned i=0;i<v.length();++i)if(i!=36&&!isxdigit((unsigned char)v[i])&&v[i]!='-')return false;
  return v.length()!=38||v[37]=='-';
}
bool persistQueue(uint8_t head,uint8_t count){
  StoredQueue blob={};blob.version=1;blob.count=count;
  for(uint8_t i=0;i<count;++i){
    const auto &e=queue[(head+i)%QUEUE_CAPACITY];
    e.uid.toCharArray(blob.events[i].uid,sizeof(blob.events[i].uid));
    e.key.toCharArray(blob.events[i].key,sizeof(blob.events[i].key));
    e.scope.toCharArray(blob.events[i].scope,sizeof(blob.events[i].scope));
  }
  Preferences q;if(!q.begin("taro-queue",false))return false;
  bool ok=q.putBytes("events", &blob,sizeof(blob))==sizeof(blob);q.end();return ok;
}
void loadQueue(){
  Preferences q;if(!q.begin("taro-queue",false)){queueStorageFault=true;return;}
  size_t size=q.getBytesLength("events");
  if(!size){q.end();return;}
  StoredQueue blob={};
  bool ok=size==sizeof(blob)&&q.getBytes("events",&blob,sizeof(blob))==sizeof(blob);
  q.end();
  if(!ok||blob.version!=1||blob.count>QUEUE_CAPACITY){queueStorageFault=true;Serial.println("FILA NFC: armazenamento invalido; preservado");return;}
  for(uint8_t i=0;i<blob.count;++i){
    auto &e=blob.events[i];e.uid[20]=0;e.key[32]=0;e.scope[73]=0;
    String uid=e.uid,key=e.key,scope=e.scope;
    bool valid=(uid.length()==8||uid.length()==14||uid.length()==20)&&key.length()==32&&validScope(scope);
    for(unsigned j=0;j<uid.length();++j)valid=valid&&isxdigit((unsigned char)uid[j]);
    for(unsigned j=0;j<key.length();++j)valid=valid&&isxdigit((unsigned char)key[j]);
    if(!valid){queueStorageFault=true;return;}
    queue[i]={uid,key,scope};
  }
  queueHead=0;queueCount=blob.count;
  Serial.printf("FILA NFC: %u eventos restaurados\n",queueCount);
}
bool enqueue(const String&uid){
  if(queueStorageFault||queueScopeBlocked||!validScope(scanScope)){Serial.println("FILA NFC: contexto ou armazenamento indisponivel");return false;}
  if(queueCount==QUEUE_CAPACITY){Serial.println("FILA NFC CHEIA");return false;}
  queue[(queueHead+queueCount)%QUEUE_CAPACITY]={uid,randomEventKey(),scanScope};
  if(!persistQueue(queueHead,queueCount+1)){queueStorageFault=true;Serial.println("FILA NFC: falha de persistencia");return false;}
  ++queueCount;return true;
}
int securePost(const String&body,String&answer,String* scope){
  WiFiClientSecure tls;tls.setCACert(NFC_CA_ROOTS);tls.setTimeout(8);tls.setHandshakeTimeout(8);
  HTTPClient http;http.setConnectTimeout(5000);http.setTimeout(8000);
  if(!http.begin(tls,NFC_INGEST_URL))return -1;
  http.addHeader("Content-Type","application/json");
  http.addHeader("Authorization",String("Bearer ")+NFC_READER_TOKEN);
  http.addHeader("x-reader-id",NFC_READER_ID);
  const char* keys[]={"x-taro-scope"};
  if(scope)http.collectHeaders(keys,1);
  const int status=http.POST(body);
  if(scope)*scope=http.header("x-taro-scope");
  answer=http.getString();http.end();return status;
}
void sendHeartbeat(){
  if(WiFi.status()!=WL_CONNECTED){serverOnline=false;return;}
  const unsigned long now=millis();
  if(lastHeartbeat&&now-lastHeartbeat<HEARTBEAT_MS)return;
  lastHeartbeat=now;
  String answer;
  const String body=String("{\"action\":\"heartbeat\",\"firmware_version\":\"")+FIRMWARE_VERSION+"\",\"wifi_ssid\":\""+jsonEscape(WiFi.SSID())+"\",\"wifi_rssi\":"+String(WiFi.RSSI())+",\"setup_mode\":"+(portalActive?"true":"false")+diagnosticJson()+"}";
  String freshScope;const int status=securePost(body,answer,&freshScope);
  if(status>=200&&status<300)scanScope=validScope(freshScope)?freshScope:String();
  serverOnline=status>=200&&status<300;
  if(serverOnline)Serial.println("STATUS ONLINE ENVIADO");
  else Serial.printf("HEARTBEAT HTTP %d\n",status);
}
void sendOldest(){
  if(!queueCount||queueStorageFault||queueScopeBlocked||!validScope(scanScope)||WiFi.status()!=WL_CONNECTED||authConfigError||time(nullptr)<1700000000)return;
  if(queue[queueHead].scope!=scanScope){queueScopeBlocked=true;Serial.println("FILA NFC: contexto mudou; eventos preservados e bloqueados");return;}
  const unsigned long now=millis();
  if(lastPostAttempt&&now-lastPostAttempt<POST_RETRY_MS)return;
  lastPostAttempt=now;
  const ScanEvent&scan=queue[queueHead];
  String answer;
  const String body=String("{\"action\":\"queued_scan_v1\",\"queued_uid_hex\":\"")+scan.uid+"\",\"event_key\":\""+scan.key+"\",\"queue_scope\":\""+scan.scope+"\"}";
  const int status=securePost(body,answer);
  if(status>=200&&status<300){Serial.println("NFC ENVIADO");const uint8_t next=(queueHead+1)%QUEUE_CAPACITY;
    if(!persistQueue(next,queueCount-1)){queueStorageFault=true;return;}
    queueHead=next;--queueCount;}
  else if(status==409){queueScopeBlocked=true;Serial.println("FILA NFC: conflito de contexto; evento preservado");}
  else if(status==400||status==401||status==403){Serial.printf("ERRO NFC %d\n",status);authConfigError=true;}
  else Serial.printf("NFC REENVIO PENDENTE: HTTP %d\n",status);
}
void maintainSensor(bool force=false){
  const uint32_t now=millis();
  if(!force&&now-lastSensorProbe<(readerReady?30000:10000))return;
  if(!force&&readerReady&&latched)return;
  lastSensorProbe=now;
  if(!readerReady||force)nfc.begin();
  uint32_t version=nfc.getFirmwareVersion();
  if(!version){Serial.println(readerReady||force?"PN532 NAO ENCONTRADO":"PN532: nova tentativa sem resposta");readerReady=false;return;}
  if(!readerReady){
    readerReady=nfc.SAMConfig();
    Serial.println(readerReady?"PN532 RECUPERADO":"PN532 SAM falhou");
  }
}
void scanNfc(){
  if(!readerReady)return;
  uint8_t uid[10]={0},len=0;
  const bool seen=nfc.readPassiveTargetID(PN532_MIFARE_ISO14443A,uid,&len,160);
  if(seen&&(len==4||len==7||len==10)){
    const String value=uidHex(uid,len);absentPolls=0;
    if(!latched||currentUid!=value){Serial.println("NFC: etiqueta detectada");enqueue(value);latched=true;currentUid=value;}
  }else{
    if(absentPolls<ABSENT_POLLS_TO_REARM)++absentPolls;
    if(absentPolls>=ABSENT_POLLS_TO_REARM){latched=false;currentUid="";}
  }
}
void setup(){
  Serial.begin(115200);delay(600);
  Serial.printf("TARO LEITURAS | %s | FW %s\n",KIT_CODE,FIRMWARE_VERSION);
  WiFi.persistent(false);WiFi.setAutoReconnect(false);
  if(STATUS_LED_PIN>=0){pinMode(STATUS_LED_PIN,OUTPUT);maintainLed();}
  WiFi.onEvent([](arduino_event_id_t,arduino_event_info_t info){disconnectReason.store(info.wifi_sta_disconnected.reason);},ARDUINO_EVENT_WIFI_STA_DISCONNECTED);
  pinMode(SETUP_BUTTON,INPUT_PULLUP);
  buttonTaskReady=xTaskCreate(watchSetupButton,"setup-button",3072,nullptr,2,nullptr)==pdPASS;
  if(!buttonTaskReady)Serial.println("BOOT: tarefa indisponivel; usando monitor no loop");
  configurePortalRoutes();loadNetworks();loadQueue();
  SPI.begin(18,19,23,PN532_SS);maintainSensor(true);
  if(handleSetupRequest())return;
  if(tryKnownNetworks()){
    if(!handleSetupRequest())Serial.println("MODO NORMAL: Wi-Fi conhecido conectado");
  }else if(!handleSetupRequest())startPortal();
}
void loop(){
  otaBootHealth(serverOnline&&validScope(scanScope),readerReady,!queueStorageFault&&!queueScopeBlocked);
  maintainLed();maintainSetupButton();maintainPortal();maintainWifi();
  if(handleSetupRequest()||portalActive){delay(20);return;}
  sendHeartbeat();
  if(handleSetupRequest()){delay(20);return;}
  maintainSensor();scanNfc();
  if(handleSetupRequest()){delay(20);return;}
  sendOldest();
#ifdef TARO_OTA_ENABLED
  static uint32_t lastOta=0;
  if(serverOnline&&readerReady&&!queueCount&&!queueStorageFault&&!queueScopeBlocked&&validScope(scanScope)&&scanScope.endsWith(":-")&&millis()>60000&&millis()-lastOta>=300000){
    lastOta=millis();otaCheckAndInstall();
  }
#endif
  delay(20);
}
