"""Download a synthetic release from the disposable local NFC lab; compare bytes.
The fixed test reader and dummy token must already exist in the lab.
"""
from pathlib import Path
import hashlib,sys,urllib.request,urllib.error
base='http://127.0.0.1:56431/functions/v1/nfc-firmware?'
headers={'Authorization':'Bearer '+'a'*64,'x-reader-id':'30000000-0000-4000-8000-000000000001'}
def call(query,expected=200):
    try:
        with urllib.request.urlopen(urllib.request.Request(base+query,headers=headers),timeout=20) as r:
            status,body=r.status,r.read()
    except urllib.error.HTTPError as e:
        status,body=e.code,e.read()
    assert status==expected,(query,expected,status)
    return body
image=Path(sys.argv[1]).read_bytes()
manifest=call('artifact=manifest').decode().splitlines()
seq=manifest[2]
assert int(manifest[3])==len(image) and hashlib.sha256(image).hexdigest()==manifest[4]
for suffix,status in [('offset=-1&length=32',400),('offset=0&length=32769',416),('offset=1310720&length=1',416)]:
    call('artifact=chunk&sequence='+seq+'&'+suffix,status)
call('artifact=chunk&sequence='+str(int(seq)-1)+'&offset=0&length=1',409)
download=bytearray()
for offset in range(0,len(image),32768):
    length=min(32768,len(image)-offset)
    data=call(f'artifact=chunk&sequence={seq}&offset={offset}&length={length}')
    assert len(data)==length
    download.extend(data)
assert bytes(download)==image
print('PASS chunk boundaries and complete image:',len(download),'bytes')
