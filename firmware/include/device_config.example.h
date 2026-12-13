#pragma once

#define KIT_CODE "KIT-XXXXXXXX"
#define DEVICE_AP_SSID "TaroKit-XXXXXX"
#define DEVICE_SETUP_PIN "12345678"
#define NFC_READER_ID "00000000-0000-0000-0000-000000000000"
#define NFC_READER_TOKEN "CHANGE_ME_64_HEX"
#define NFC_INGEST_URL "https://YOUR_PROJECT.supabase.co/functions/v1/nfc-ingest"
#define FIRMWARE_VERSION "V0.3.5"

// Set -1 for boards without an onboard status LED.
#define STATUS_LED_PIN 2
#define STATUS_LED_ACTIVE_HIGH 1
