#!/usr/bin/env python3
"""Configuracao segura e upload manual do leitor NFC (ESP32/PN532) no MacBook.

Nao imprime senhas ou token. Nunca faz upload sem pedido explicito --flash.
Requer token ja cadastrado no Supabase (arquivo local protegido).
"""
from __future__ import annotations

import argparse
import getpass
import glob
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
FIRMWARE = ROOT / "firmware"
INCLUDE = FIRMWARE / "include"
DEVICE_CONFIG = INCLUDE / "device_config.h"
CA_CONFIG = INCLUDE / "ca_roots.h"
TOKEN_FILE = Path.home() / ".config/taro-leituras/nfc/esp32_reader_token"

READER_ID = "5e4fd9ed-5bc8-48c5-9462-735c3fa9f91e"
INGEST_URL = "https://ziuhdmelctbausanmrjl.supabase.co/functions/v1/nfc-ingest"
PORT_PATTERNS = (
    "/dev/cu.usbserial*", "/dev/cu.usbmodem*", "/dev/cu.SLAB_USBtoUART*",
    "/dev/cu.wchusbserial*", "/dev/cu.*UART*",
)


def ports() -> list[str]:
    return sorted({name for pattern in PORT_PATTERNS for name in glob.glob(pattern)})


def pio_bin() -> str | None:
    installed = shutil.which("pio")
    fallback = Path.home() / ".platformio/penv/bin/pio"
    return installed or (str(fallback) if fallback.is_file() else None)


def config_state() -> tuple[bool, list[str]]:
    issues: list[str] = []
    if not TOKEN_FILE.is_file():
        issues.append("token local do leitor nao encontrado")
    if not DEVICE_CONFIG.is_file():
        issues.append("device_config.h nao encontrado; execute --configure")
    else:
        c = DEVICE_CONFIG.read_text(encoding="utf-8")
        if any(marker in c for marker in ("CHANGE_ME", "YOUR_PROJECT", "00000000-0000-0000-0000-000000000000")):
            issues.append("device_config.h contem valores de exemplo")
        for key in ("WIFI_SSID", "WIFI_PASSWORD", "NFC_READER_ID", "NFC_READER_TOKEN", "NFC_INGEST_URL"):
            if not re.search(r"^#define\s+" + key + r"\s+", c, re.M):
                issues.append("campo ausente: " + key)
        if f'#define NFC_READER_ID "{READER_ID}"' not in c:
            issues.append("reader_id nao corresponde ao leitor cadastrado")
    if not CA_CONFIG.is_file() or "BEGIN CERTIFICATE" not in CA_CONFIG.read_text(encoding="utf-8"):
        issues.append("ca_roots.h sem certificado CA validado")
    if pio_bin() is None:
        issues.append("PlatformIO nao instalado")
    return not issues, issues


def write_private_config(ssid: str, password: str, token: str) -> None:
    values = {
        "WIFI_SSID": ssid,
        "WIFI_PASSWORD": password,
        "NFC_READER_ID": READER_ID,
        "NFC_READER_TOKEN": token,
        "NFC_INGEST_URL": INGEST_URL,
    }
    contents = "#pragma once\n// Gerado localmente: NAO adicionar ao GitHub.\n"
    for key, value in values.items():
        contents += f"#define {key} {json.dumps(value, ensure_ascii=True)}\n"
    INCLUDE.mkdir(parents=True, exist_ok=True)
    # Escrita atomica, permissão apenas para o usuario local.
    fd, temporary = tempfile.mkstemp(prefix=".device_config_", suffix=".h", dir=INCLUDE)
    try:
        os.chmod(temporary, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(contents)
            f.flush()
            os.fsync(f.fileno())
        os.replace(temporary, DEVICE_CONFIG)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def configure() -> int:
    if not sys.stdin.isatty():
        print("Execute --configure num terminal interativo; nao cole suas senhas no chat.")
        return 2
    if not TOKEN_FILE.is_file():
        print("Token local nao encontrado. Cadastre o leitor no painel /nfc primeiro.")
        return 2
    token = TOKEN_FILE.read_text(encoding="utf-8").strip()
    if re.fullmatch(r"[0-9a-fA-F]{64}", token) is None:
        print("Formato invalido do token local. Configure novamente o leitor.")
        return 2

    ssid = input("Nome da rede Wi-Fi 2,4 GHz (SSID): ").strip()
    password = getpass.getpass("Senha da rede Wi-Fi (nao sera exibida): ")
    if not ssid or any(c in ssid for c in "\r\n\x00") or any(c in password for c in "\r\n\x00"):
        print("Wi-Fi invalido; nenhum arquivo alterado.")
        return 2
    write_private_config(ssid, password, token)
    print("Configuracao local salva. Senha e token nao foram mostrados.")
    return check()


def check() -> int:
    ok, issues = config_state()
    all_ports = ports()
    print("Leitor:", READER_ID)
    print("Firmware:", "configurado" if ok else "incompleto")
    print("Porta serial ESP32:", ", ".join(all_ports) if all_ports else "nao detectada")
    for issue in issues:
        print("Pendente:", issue)
    if not all_ports:
        print("Pendente: conectar ESP32 ao USB para fazer upload")
    if ok and all_ports:
        print("Pre-requisitos de software detectados; confirme alimentacao e fiacao do PN532 antes do upload.")
    return 0 if ok and all_ports else 2


def flash(port: str | None) -> int:
    ok, issues = config_state()
    if not ok:
        for issue in issues:
            print("Bloqueado:", issue)
        return 2
    found_ports = ports()
    selected = port or (found_ports[0] if len(found_ports) == 1 else None)
    if not selected or selected not in found_ports:
        print("Porta USB ausente ou ambigua. Use --port /dev/cu.usbserial...")
        return 2
    print("Confirme fisicamente o modo SPI, tensao VCC e pinagem antes da gravacao.")
    confirm = input("Digite GRAVAR para iniciar o upload: ").strip()
    if confirm != "GRAVAR":
        print("Upload cancelado.")
        return 2
    command = [pio_bin(), "run", "-d", str(FIRMWARE), "-e", "esp32dev", "-t", "upload", "--upload-port", selected]
    return subprocess.run(command, check=False).returncode


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--check", action="store_true", help="verificar pendencias; nao grava nada")
    action.add_argument("--configure", action="store_true", help="pedir Wi-Fi localmente e gerar device_config.h")
    action.add_argument("--flash", action="store_true", help="gravar ESP32 somente apos confirmacao")
    parser.add_argument("--port", help="porta serial USB especifica para --flash")
    args = parser.parse_args()
    if args.check:
        return check()
    if args.configure:
        return configure()
    return flash(args.port)


if __name__ == "__main__":
    raise SystemExit(main())
