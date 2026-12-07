#include <Arduino.h>
#include <SPI.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <time.h>
#include <Adafruit_PN532.h>
#include "device_config.h"
#include "ca_roots.h"

constexpr int PN532_SS = 5;
constexpr uint32_t WIFI_RETRY_MS = 12000;
constexpr uint32_t POST_RETRY_MS = 2500;
constexpr uint8_t ABSENT_POLLS_TO_REARM = 3;
constexpr uint8_t QUEUE_CAPACITY = 12;
Adafruit_PN532 nfc(PN532_SS, &SPI);

struct ScanEvent { String uid; String key; };
ScanEvent queue[QUEUE_CAPACITY];
uint8_t queueHead = 0, queueCount = 0, absentPolls = 0;
String currentUid;
bool latched = false, readerReady = false, authConfigError = false, ntpStarted = false;
unsigned long lastWifiAttempt = 0, lastPostAttempt = 0;

String uidHex(const uint8_t *data, uint8_t len) {
  String out;
  for (uint8_t i = 0; i < len; ++i) { if (data[i] < 16) out += '0'; out += String(data[i], HEX); }
  out.toUpperCase(); return out;
}

String randomEventKey() {
  char out[33];
  for (int i = 0; i < 4; ++i) snprintf(out + i * 8, 9, "%08lx", (unsigned long)esp_random());
  out[32] = '\0'; return String(out);
}

void enqueue(const String &uid) {
  if (queueCount == QUEUE_CAPACITY) { Serial.println("FILA CHEIA"); return; }
  queue[(queueHead + queueCount) % QUEUE_CAPACITY] = {uid, randomEventKey()};
  ++queueCount;
}

void maintainWifi() {
  if (WiFi.status() == WL_CONNECTED) {
    if (!ntpStarted) { configTime(0, 0, "pool.ntp.org", "time.google.com"); ntpStarted = true; Serial.println("WIFI OK: horario sincronizando"); }
    return;
  }
  const unsigned long now = millis();
  if (lastWifiAttempt && now - lastWifiAttempt < WIFI_RETRY_MS) return;
  lastWifiAttempt = now; WiFi.disconnect(); WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
}

void sendOldest() {
  if (!queueCount || WiFi.status() != WL_CONNECTED || authConfigError || time(nullptr) < 1700000000) return;
  const unsigned long now = millis();
  if (lastPostAttempt && now - lastPostAttempt < POST_RETRY_MS) return;
  lastPostAttempt = now;
  WiFiClientSecure tls; tls.setCACert(NFC_CA_ROOTS); tls.setTimeout(8);
  HTTPClient http; http.setTimeout(8000);
  if (!http.begin(tls, NFC_INGEST_URL)) return;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("Authorization", String("Bearer ") + NFC_READER_TOKEN);
  http.addHeader("x-reader-id", NFC_READER_ID);
  const ScanEvent &scan = queue[queueHead];
  String body = String("{\"uid_hex\":\"") + scan.uid + "\",\"event_key\":\"" + scan.key + "\"}";
  const int status = http.POST(body); const String answer = http.getString(); http.end();
  if (status >= 200 && status < 300) {
    Serial.printf("NFC ENVIADO: UID %s, HTTP %d\n", scan.uid.c_str(), status);
    queueHead = (queueHead + 1) % QUEUE_CAPACITY; --queueCount;
  }
  else if (status == 400 || status == 401 || status == 403) {
    Serial.printf("ERRO NFC %d: %s\n", status, answer.c_str());
    authConfigError = true;
  } else {
    Serial.printf("NFC REENVIO PENDENTE: HTTP %d\n", status);
  }
}

void scanNfc() {
  if (!readerReady) return;
  uint8_t uid[10] = {0}, len = 0;
  const bool seen = nfc.readPassiveTargetID(PN532_MIFARE_ISO14443A, uid, &len, 160);
  if (seen && (len == 4 || len == 7 || len == 10)) {
    const String value = uidHex(uid, len); absentPolls = 0;
    if (!latched || currentUid != value) {
      Serial.printf("NFC UID DETECTADO: %s\n", value.c_str());
      enqueue(value); latched = true; currentUid = value;
    }
  } else {
    if (absentPolls < ABSENT_POLLS_TO_REARM) ++absentPolls;
    if (absentPolls >= ABSENT_POLLS_TO_REARM) { latched = false; currentUid = ""; }
  }
}

void setup() {
  Serial.begin(115200); delay(700); Serial.println("TARO LEITURAS | NFC | ESP32 PN532 SPI");
  SPI.begin(18, 19, 23, PN532_SS); nfc.begin();
  const uint32_t version = nfc.getFirmwareVersion();
  if (!version) Serial.println("PN532 NAO ENCONTRADO: desligue e confira SPI/pinagem");
  else { Serial.printf("PN532 OK: fw %02x.%02x\n", (unsigned)((version >> 16) & 0xff), (unsigned)((version >> 8) & 0xff)); readerReady = nfc.SAMConfig(); }
  maintainWifi();
}

void loop() { maintainWifi(); scanNfc(); sendOldest(); delay(120); }
