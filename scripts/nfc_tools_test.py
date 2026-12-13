import tempfile,unittest,subprocess,os
from pathlib import Path
from provision_nfc_kit import validate,write_config
from sign_nfc_release import sign,verify
READER='11111111-2222-3333-4444-555555555555'
URL='https://example.supabase.co/functions/v1/nfc-ingest'
class NfcTools(unittest.TestCase):
    def data(self):return {'schema':1,'firmware_values':{'KIT_CODE':'KIT-12345678','DEVICE_AP_SSID':'TaroKit-345678','DEVICE_SETUP_PIN':'87654321','NFC_READER_ID':READER,'NFC_READER_TOKEN':'0'*64,'NFC_INGEST_URL':URL}}
    def test_provision(self):
        with tempfile.TemporaryDirectory() as td:
            p=Path(td)/'device_config.h';v=validate(self.data(),URL);write_config(v,p,'V0.4.0')
            self.assertEqual(p.stat().st_mode&0o777,0o600)
            with self.assertRaises(FileExistsError):write_config(v,p,'V0.4.0')
    def test_bad_bundle(self):
        d=self.data();d['firmware_values']['DEVICE_AP_SSID']='TaroKit-AAAAAA'
        with self.assertRaises(ValueError):validate(d,URL)
        with self.assertRaises(ValueError):validate(self.data(),'https://other.supabase.co/functions/v1/nfc-ingest')
    def test_signature(self):
        with tempfile.TemporaryDirectory() as td:
            td=Path(td);key=td/'key';pub=td/'pub';img=td/'img';man=td/'manifest'
            subprocess.run(['openssl','ecparam','-name','prime256v1','-genkey','-noout','-out',str(key)],check=True)
            key.chmod(0o600)
            subprocess.run(['openssl','pkey','-in',str(key),'-pubout','-out',str(pub)],check=True)
            img.write_bytes(b'test firmware');sign(READER,400,img,key,man);verify(READER,400,img,pub,man)
            with self.assertRaises(ValueError):verify(READER,399,img,pub,man)
            with self.assertRaises(ValueError):verify('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',400,img,pub,man)
            img.write_bytes(b'tampered firmware')
            with self.assertRaises(ValueError):verify(READER,400,img,pub,man)
            img.write_bytes(b'test firmware');raw=man.read_bytes();man.write_bytes(raw[:-3]+f'{int(raw[-3:-1],16)^1:02x}\n'.encode())
            with self.assertRaises(subprocess.CalledProcessError):verify(READER,400,img,pub,man)
if __name__=='__main__':unittest.main()
