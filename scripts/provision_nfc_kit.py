#!/usr/bin/env python3
"""Importa o pacote individual do painel; nao imprime credenciais."""
import argparse, json, os, re, subprocess, tempfile, shutil, sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
FIELDS={
    "KIT_CODE":r"KIT-[0-9A-F]{8}", "DEVICE_AP_SSID":r"TaroKit-[0-9A-F]{6}",
    "DEVICE_SETUP_PIN":r"[0-9]{8}", "NFC_READER_ID":r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}",
    "NFC_READER_TOKEN":r"[0-9a-fA-F]{64}", "NFC_INGEST_URL":r"https://[a-z0-9-]+\.supabase\.co/functions/v1/nfc-ingest",
}
def validate(data, expected_url):
    if data.get("schema")!=1 or not isinstance(data.get("firmware_values"),dict): raise ValueError("Formato invalido")
    v=data["firmware_values"]
    if set(v)!=set(FIELDS): raise ValueError("Campos inesperados ou ausentes")
    for k,pat in FIELDS.items():
        if not isinstance(v[k],str) or not re.fullmatch(pat,v[k]): raise ValueError("Campo invalido: "+k)
    if v["NFC_INGEST_URL"]!=expected_url: raise ValueError("Servidor nao autorizado")
    if v["DEVICE_AP_SSID"]!="TaroKit-"+v["KIT_CODE"][-6:]: raise ValueError("Rede e kit divergentes")
    return v
def write_config(v,target,version):
    target.parent.mkdir(parents=True,exist_ok=True)
    if target.exists(): raise FileExistsError("Configuracao ja existe; preserve o arquivo anterior antes de trocar de kit")
    fd,tmp=tempfile.mkstemp(prefix=".provision-",dir=target.parent)
    try:
        os.fchmod(fd,0o600)
        with os.fdopen(fd,"w") as f:
            f.write("#pragma once\n"+ "".join(f"#define {k} {json.dumps(val)}\n" for k,val in v.items())+f'#define FIRMWARE_VERSION "{version}"\n')
            f.flush();os.fsync(f.fileno())
        os.link(tmp,target)
    finally: os.unlink(tmp)
def main():
    a=argparse.ArgumentParser(description=__doc__)
    a.add_argument("bundle",type=Path);a.add_argument("--expected-url",required=True)
    a.add_argument("--check",action="store_true");a.add_argument("--flash-port")
    args=a.parse_args()
    if args.check and args.flash_port:a.error("--check e --flash-port sao exclusivos")
    try:
        if args.bundle.is_symlink() or not args.bundle.is_file(): raise ValueError("Arquivo privado regular exigido")
        if args.bundle.stat().st_size>4096: raise ValueError("Pacote grande demais")
        os.chmod(args.bundle,0o600)
        v=validate(json.loads(args.bundle.read_text()),args.expected_url)
        if not args.check:
            example=(ROOT/"firmware/include/device_config.example.h").read_text()
            version=re.search(r'^#define FIRMWARE_VERSION "([A-Za-z0-9.]+)"$',example,re.M).group(1)
            write_config(v,ROOT/"firmware/include/device_config.h",version)
        print("Pacote individual validado. Nenhuma credencial exibida.")
        if args.flash_port:
            port=Path(args.flash_port)
            if not sys.stdin.isatty() or not port.exists() or not re.fullmatch(r"/dev/(?:cu\.(?:usbserial|usbmodem|SLAB_USBtoUART|wchusbserial)[A-Za-z0-9._-]*|ttyUSB[0-9]+|ttyACM[0-9]+)",str(port)):
                raise ValueError("Porta ou terminal invalido")
            if input("Confira o kit fisico. Digite o codigo do kit para gravar: ").strip()!=v["KIT_CODE"]:return 2
            pio=shutil.which("pio") or str(Path.home()/".platformio/penv/bin/pio")
            return subprocess.run([pio,"run","-d",str(ROOT/"firmware"),"-t","upload","--upload-port",str(port)],check=False).returncode
    except (ValueError,OSError,KeyError,AttributeError,TypeError):
        print("Provisionamento bloqueado: pacote invalido, servidor divergente ou arquivo existente.")
        return 2
    return 0
if __name__=="__main__": raise SystemExit(main())
