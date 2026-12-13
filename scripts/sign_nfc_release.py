#!/usr/bin/env python3
"""Assina/verifica uma imagem individual. Nunca publica binarios ou chaves."""
import argparse, hashlib, os, re, subprocess, tempfile
from pathlib import Path
UUID=r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"
def canonical(reader,seq,image):
    if not re.fullmatch(UUID,reader) or not 0<seq<2**31: raise ValueError("Identificacao/versao invalida")
    size=image.stat().st_size
    if not 0<size<=1310720: raise ValueError("Imagem excede particao OTA")
    return f"TARO-OTA-1\n{reader}\n{seq}\n{size}\n{hashlib.sha256(image.read_bytes()).hexdigest()}\n".encode()
def run_crypto(args):
    subprocess.run(["openssl",*args],check=True,stdout=subprocess.DEVNULL)
def sign(reader,seq,image,key,out):
    if key.stat().st_mode & 0o077: raise ValueError("Chave privada deve ter permissao 0600")
    body=canonical(reader,seq,image)
    with tempfile.TemporaryDirectory() as td:
        msg=Path(td)/"manifest";sig=Path(td)/"sig";msg.write_bytes(body)
        run_crypto(["dgst","-sha256","-sign",str(key),"-out",str(sig),str(msg)])
        fd=os.open(out,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,"wb") as f:f.write(body+sig.read_bytes().hex().encode()+b"\n")
def verify(reader,seq,image,key,manifest):
    raw=manifest.read_bytes()
    body=canonical(reader,seq,image)
    if not raw.startswith(body): raise ValueError("Manifesto diverge da imagem ou leitor")
    suffix=raw[len(body):]
    if not re.fullmatch(rb"[0-9a-f]{16,160}\n",suffix) or len(suffix.strip())%2: raise ValueError("Assinatura invalida")
    with tempfile.TemporaryDirectory() as td:
        msg=Path(td)/"manifest";sig=Path(td)/"sig";msg.write_bytes(body);sig.write_bytes(bytes.fromhex(suffix.decode()))
        run_crypto(["dgst","-sha256","-verify",str(key),"-signature",str(sig),str(msg)])
def main():
    a=argparse.ArgumentParser(description=__doc__);a.add_argument("action",choices=["sign","verify"])
    a.add_argument("--reader",required=True);a.add_argument("--seq",type=int,required=True);a.add_argument("--image",type=Path,required=True);a.add_argument("--key",type=Path,required=True);a.add_argument("--manifest",type=Path,required=True);v=a.parse_args()
    try:
        (sign if v.action=="sign" else verify)(v.reader,v.seq,v.image,v.key,v.manifest)
        print("Operacao criptografica concluida.")
    except (OSError,ValueError,subprocess.CalledProcessError):
        print("Operacao bloqueada: arquivo, assinatura, leitor ou versao invalida.")
        return 2
    return 0
if __name__=="__main__":raise SystemExit(main())
