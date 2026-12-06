#!/usr/bin/env python3
"""Send one synthetic NFC scan to a homologation nfc-ingest function."""
import argparse, os, secrets, sys
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
import json

parser = argparse.ArgumentParser()
parser.add_argument('--uid', required=True, dest='uid')
parser.add_argument('--event-key', dest='event_key')
args = parser.parse_args()
reader = os.environ.get('NFC_READER_ID', '')
token = os.environ.get('NFC_READER_TOKEN', '')
endpoint = os.environ.get('NFC_INGEST_URL', '')
if not reader or not token or not endpoint:
    sys.exit('Defina NFC_READER_ID, NFC_READER_TOKEN e NFC_INGEST_URL.')
uid = args.uid.upper()
if len(uid) not in (8, 14, 20) or any(c not in '0123456789ABCDEF' for c in uid):
    sys.exit('UID deve ter 8, 14 ou 20 caracteres hexadecimais.')
event_key = (args.event_key or secrets.token_hex(16)).upper()
if len(event_key) != 32 or any(c not in '0123456789ABCDEF' for c in event_key):
    sys.exit('event-key deve ter 32 caracteres hexadecimais.')
body = json.dumps({'uid_hex': uid, 'event_key': event_key}).encode()
request = Request(endpoint, data=body, method='POST', headers={
    'Authorization': f'Bearer {token}', 'x-reader-id': reader, 'Content-Type': 'application/json'})
try:
    with urlopen(request, timeout=15) as response:
        print(response.status, response.read().decode())
except HTTPError as error:
    print(error.code, error.read().decode(), file=sys.stderr)
    sys.exit(1)
except URLError as error:
    sys.exit(f'Falha de rede: {error.reason}')
