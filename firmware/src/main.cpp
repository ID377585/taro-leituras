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
constexpr uint32_t HEARTBEAT_MS=10000;
constexpr uint32_t SETUP_HOLD_MS=4000;
constexpr uint8_t ABSENT_POLLS_TO_REARM=3;
constexpr uint8_t QUEUE_CAPACITY=12;
constexpr uint8_t MAX_NETWORKS=5;

Adafruit_PN532 nfc(PN532_SS,&SPI);
Preferences prefs;
bool pendingNetwork=false;
DNSServer dns;
WebServer server(80);

struct ScanEvent{String uid;String key;};
struct KnownNetwork{String ssid;String password;};
ScanEvent queue[QUEUE_CAPACITY];
KnownNetwork networks[MAX_NETWORKS];

uint8_t queueHead=0,queueCount=0,absentPolls=0,wifiFailures=0;
String currentUid;
bool latched=false,readerReady=false,authConfigError=false,ntpStarted=false,portalActive=false;
unsigned long lastWifiAttempt=0,lastPostAttempt=0,lastHeartbeat=0;
std::atomic<bool> setupRequested{false};
bool buttonTaskReady=false;
std::atomic<int> disconnectReason{0};
String previousSSID,lastWorkingSSID,portalNonce,portalMessage,scanOptions;
KnownNetwork candidate;
enum class PortalState {Idle,Queued,Joining,Checking,Success,Failed,Cancel};
PortalState portalState=PortalState::Idle;
uint32_t portalAt=0,portalProbeAt=0,lastSensorProbe=0,joinAttemptAt=0;
bool scanRunning=false,serverOnline=false,recovering=false;
uint8_t recoveryOrder[MAX_NETWORKS],recoveryCount=0,recoveryIndex=0;
int securePost(const String&,String&);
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
  return String(R"HTML(<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tarô Leituras | Wi-Fi</title><style>*{box-sizing:border-box}body{font:16px/1.45 system-ui,-apple-system,sans-serif;background:radial-gradient(ellipse at 0% 100%,#d9c4e6 0,transparent 38%),radial-gradient(ellipse at 100% 100%,#e3cce8 0,transparent 38%),#f8f1eb;color:#38243c;margin:0;padding:20px 12px;min-height:100vh}main{max-width:640px;margin:auto;background:#fffaf6;padding:0 28px 24px;border:1px solid #c6a36a;border-radius:26px;box-shadow:0 12px 35px #4b294529;overflow:hidden}main:before{content:"✧  Tarô Leituras  ✧";display:block;text-align:center;font: bold 26px Georgia,serif;color:#f4dfae;background:linear-gradient(120deg,#39203f,#593053);margin:0 -28px 22px;padding:23px 12px;border-bottom:2px solid #c6a36a}h1{font:bold clamp(27px,5vw,39px)/1.15 Georgia,serif;text-align:center;color:#49244d;margin:12px 0 18px}p{margin:12px 0}label{display:block;margin-top:18px;font:bold 19px Georgia,serif;color:#49244d}label:before{content:"✧";color:#a77a38;margin-right:8px}select,input,button{width:100%;box-sizing:border-box;margin-top:8px;padding:12px;border:1px solid #b9a5bd;border-radius:11px;font:inherit;min-height:46px;color:#38243c;background:#fffdfb}button{background:linear-gradient(120deg,#422348,#5c3156);color:#fff4de;border:1px solid #b88e4f;cursor:pointer;font-weight:700;box-shadow:0 3px 8px #4b29451a}button.secondary{background:#eee4ef;color:#59365c;border-color:#b9a5bd;box-shadow:none}button:disabled{opacity:.5;cursor:default}#state{padding:14px;background:#e8ede4;color:#304b37;border-radius:12px;white-space:pre-wrap;border-left:3px solid #9cae90}small{display:block;margin-top:16px;line-height:1.5;color:#67566b}input:focus,select:focus,button:focus-visible{outline:2px solid #9665a5;outline-offset:2px}#save{margin-top:18px}#cancel{margin-top:12px}@media(max-width:420px){body{padding:10px}main{padding:0 18px 20px;border-radius:20px}main:before{margin:0 -18px 18px;font-size:23px}}</style></head><body><main><h1>Configurar Wi-Fi</h1><p>Escolha ou digite a rede. No iPhone, mantenha Acesso Pessoal aberto e Maximizar Compatibilidade ativado. Use outro aparelho para acessar este portal.</p><p id="state" role="status" aria-live="polite">Procurando redes...</p><form id="form"><label for="ssid">Redes disponíveis</label><select id="ssid"><option value="">Selecione uma rede</option></select><button type="button" class="secondary" id="refresh">Atualizar redes</button><label for="manual">Ou nome exato da rede</label><input id="manual" maxlength="32" autocapitalize="none" autocomplete="off"><label for="password">Senha Wi-Fi</label><input id="password" type="password" maxlength="64" autocomplete="off"><button id="save">Testar e conectar</button></form><button class="secondary" id="cancel">Cancelar e voltar à rede anterior</button><small>O kit só salva a nova rede depois de confirmar o acesso à plataforma. A rede de configuração pode mudar de canal; reconecte a ela se necessário. Após sucesso, ela fecha automaticamente.</small></main><script>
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
  portalActive=true;serverOnline=false;recovering=false;portalState=PortalState::Idle;candidate={};portalNonce=randomEventKey();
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
      String body=String("{\"action\":\"heartbeat\",\"firmware_version\":\"")+FIRMWARE_VERSION+"\",\"wifi_ssid\":\""+jsonEscape(WiFi.SSID())+"\",\"wifi_rssi\":"+String(WiFi.RSSI())+",\"setup_mode\":false}";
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
void enqueue(const String&uid){
  if(queueCount==QUEUE_CAPACITY){Serial.println("FILA NFC CHEIA");return;}
  queue[(queueHead+queueCount)%QUEUE_CAPACITY]={uid,randomEventKey()};++queueCount;
}
int securePost(const String&body,String&answer){
  WiFiClientSecure tls;tls.setCACert(NFC_CA_ROOTS);tls.setTimeout(8);tls.setHandshakeTimeout(8);
  HTTPClient http;http.setConnectTimeout(5000);http.setTimeout(8000);
  if(!http.begin(tls,NFC_INGEST_URL))return -1;
  http.addHeader("Content-Type","application/json");
  http.addHeader("Authorization",String("Bearer ")+NFC_READER_TOKEN);
  http.addHeader("x-reader-id",NFC_READER_ID);
  const int status=http.POST(body);answer=http.getString();http.end();return status;
}
void sendHeartbeat(){
  if(WiFi.status()!=WL_CONNECTED){serverOnline=false;return;}
  const unsigned long now=millis();
  if(lastHeartbeat&&now-lastHeartbeat<HEARTBEAT_MS)return;
  lastHeartbeat=now;
  String answer;
  const String body=String("{\"action\":\"heartbeat\",\"firmware_version\":\"")+FIRMWARE_VERSION+"\",\"wifi_ssid\":\""+jsonEscape(WiFi.SSID())+"\",\"wifi_rssi\":"+String(WiFi.RSSI())+",\"setup_mode\":"+(portalActive?"true":"false")+",\"sensor_ready\":"+(readerReady?"true":"false")+"}";
  const int status=securePost(body,answer);
  serverOnline=status>=200&&status<300;
  if(serverOnline)Serial.println("STATUS ONLINE ENVIADO");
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
    if(!latched||currentUid!=value){Serial.printf("NFC UID: %s\n",value.c_str());enqueue(value);latched=true;currentUid=value;}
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
  configurePortalRoutes();loadNetworks();
  SPI.begin(18,19,23,PN532_SS);maintainSensor(true);
  if(handleSetupRequest())return;
  if(tryKnownNetworks()){
    if(!handleSetupRequest())Serial.println("MODO NORMAL: Wi-Fi conhecido conectado");
  }else if(!handleSetupRequest())startPortal();
}
void loop(){
  maintainLed();maintainSetupButton();maintainPortal();maintainWifi();
  if(handleSetupRequest()||portalActive){delay(20);return;}
  sendHeartbeat();
  if(handleSetupRequest()){delay(20);return;}
  maintainSensor();scanNfc();
  if(handleSetupRequest()){delay(20);return;}
  sendOldest();delay(20);
}
