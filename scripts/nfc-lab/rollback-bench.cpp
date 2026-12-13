// Disposable bench only. No Wi-Fi, production credentials, or eFuse writes.
#include <Arduino.h>
#include "ota_client.h"
#ifndef FAIL_IMAGE
#define FAIL_IMAGE 0
#endif
static void state(const char* label,const esp_partition_t* p){
  esp_ota_img_states_t value=ESP_OTA_IMG_UNDEFINED;
  esp_err_t e=esp_ota_get_state_partition(p,&value);
  Serial.printf("RB %s slot=%s state=%d err=%d\n",label,p?p->label:"none",(int)value,(int)e);
}
void setup(){
  Serial.begin(115200);delay(500);
  const esp_partition_t* running=esp_ota_get_running_partition();
  state(FAIL_IMAGE?"FAIL_BOOT":"GOOD_BOOT",running);
  if(FAIL_IMAGE){Serial.println("RB deliberate restart before health confirmation");delay(1500);ESP.restart();}
  otaBootHealth(true,true,true); // Synthetic health inputs only.
  state("AFTER_HEALTH",running);
  const esp_partition_t* other=esp_partition_find_first(ESP_PARTITION_TYPE_APP,ESP_PARTITION_SUBTYPE_APP_OTA_1,nullptr);
  state("OTHER_SLOT",other);
  Serial.println("RB GOOD_READY");
}
void loop(){
  if(Serial.available()){
    char cmd=Serial.read();
    const esp_partition_t* target=nullptr;
    if(cmd=='S')target=esp_ota_get_running_partition();
    if(cmd=='F')target=esp_partition_find_first(ESP_PARTITION_TYPE_APP,ESP_PARTITION_SUBTYPE_APP_OTA_1,nullptr);
    if(target){
      esp_err_t err=esp_ota_set_boot_partition(target);
      Serial.printf("RB select %s result=%d\n",target->label,(int)err);
      if(err==ESP_OK){delay(200);ESP.restart();}
    }
  }
  delay(20);
}
