"""Upload and verify the reviewed gallery for one or more devices. Preserve unmatched assets."""
from hashlib import md5
import sys
import time
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from listing import LANGS, ROOT, VERSION, call, drafts, relation, save

DISPLAYS = {'iphone': 'APP_IPHONE_61', 'ipad': 'APP_IPAD_PRO_3GEN_129', 'mac': 'APP_DESKTOP', 'vision': 'APP_APPLE_VISION_PRO'}


def state(asset):
    return (asset['attributes'].get('assetDeliveryState') or {}).get('state')


def transfer(file, parent, asset):
    content = file.read_bytes()
    checksum = md5(content).hexdigest()
    if asset and state(asset) in {'COMPLETE', 'UPLOAD_COMPLETE'}:
        if asset['attributes']['sourceFileChecksum'] != checksum:
            raise ValueError('Different image already in the store for '+str(file))
        return checksum
    if not asset:
        asset = save('appScreenshots', dict(fileName=file.name, fileSize=len(content)),
                     appScreenshotSet=relation('appScreenshotSets', parent))
    if state(asset) == 'FAILED' or not asset['attributes']['uploadOperations']:
        raise RuntimeError(file.name, asset['attributes']['assetDeliveryState'])
    for operation in asset['attributes']['uploadOperations']:
        uri = urlsplit(operation['url'])
        if uri.scheme != 'https' or uri.username or uri.password or operation['method'] != 'PUT':
            raise ValueError('Unexpected upload destination')
        headers = {h['name']: h['value'] for h in operation['requestHeaders']}
        start = operation['offset']
        chunk = content[start:start+operation['length']]
        try:
            with urlopen(Request(operation['url'], method='PUT', headers=headers, data=chunk), timeout=80):
                pass
        except OSError as error:
            raise RuntimeError('Could not transfer '+file.name, type(error).__name__) from None
    save('appScreenshots', dict(uploaded=True, sourceFileChecksum=checksum), asset)
    return checksum


def upload(locale, device, localization):
    folder = ROOT / 'apple/build/store' / (LANGS[locale]+'-'+device)
    files = sorted(folder.glob('*.jpg'))
    if [f.name for f in files] != ['1-square.jpg', '2-puzzle.jpg', '3-lamp.jpg', '4-lesson.jpg', '5-review.jpg']:
        raise ValueError('Incomplete gallery in '+str(folder))
    sets = call('appStoreVersionLocalizations/'+localization+'/appScreenshotSets')
    display = DISPLAYS[device]
    existing = next((s for s in sets if s['attributes']['screenshotDisplayType'] == display), None)
    if not existing:
        existing = save('appScreenshotSets', dict(screenshotDisplayType=display),
                        appStoreVersionLocalization=relation('appStoreVersionLocalizations', localization))
    path = 'appScreenshotSets/'+existing['id']+'/appScreenshots'
    rows = call(path)
    if [a['attributes']['fileName'] for a in rows] != [f.name for f in files[:len(rows)]]:
        raise ValueError('Unexpected order or extra images')
    expected = []
    for i, file in enumerate(files):
        expected.append(transfer(file, existing['id'], rows[i] if i < len(rows) else None))
        print(folder.name, file.name, flush=True)
    for _ in range(60):
        rows = call(path)
        for row in rows:
            if state(row) == 'FAILED':
                raise ValueError(row['attributes']['assetDeliveryState'])
        if len(rows) == len(files) and all(state(r) == 'COMPLETE' for r in rows):
            if [r['attributes']['sourceFileChecksum'] for r in rows] != expected:
                raise ValueError('Check the order and contents of '+str(folder))
            print(folder.name, 'verified', flush=True)
            return
        time.sleep(4)
    raise TimeoutError('Apple is still processing '+str(folder))


if __name__ == '__main__':
    devices = sys.argv[1:] or ['iphone', 'ipad', 'mac']
    if 'vision' in devices and devices != ['vision']:
        raise ValueError('Run vision separately')
    _, versions = drafts(spatial=devices == ['vision'])
    for device in devices:
        v = versions[{'mac': 'MAC_OS', 'vision': 'VISION_OS'}.get(device, 'IOS')]
        if v['attributes']['versionString'] != VERSION:
            raise ValueError('The version does not match package.json')
        for loc in call('appStoreVersions/'+v['id']+'/appStoreVersionLocalizations', {'limit': 50}):
            if loc['attributes']['locale'] in LANGS:
                upload(loc['attributes']['locale'], device, loc['id'])
