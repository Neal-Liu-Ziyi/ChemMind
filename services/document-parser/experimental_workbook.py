"""Read reviewed segmented laboratory summaries; retain every source record.

No spectroscopy interpretation, product prediction, formula execution or remote calls.
"""
import base64
import hashlib
import io
import importlib.util
import json
import re
import sys
import zipfile
from pathlib import Path
from openpyxl import load_workbook
from openpyxl.utils import column_index_from_string, get_column_letter
from rdkit import Chem, RDLogger

RDLogger.DisableLog('rdApp.error')
PROFILES = json.loads((Path(__file__).parent / 'profiles/chemistry-final-v1.json').read_text())
VERSION = 'chemistry-final-v1'


def clean(value):
    return str(value).strip() if value is not None else ''


def structure(value):
    text = clean(value)
    if not text or not isinstance(value, str) or len(text) > 3000:
        return ''
    mol = Chem.MolFromSmiles(text)
    return Chem.MolToSmiles(mol) if mol else ''


def parse(payload):
    raw = base64.b64decode(payload['base64'], validate=True)
    if not raw or len(raw) > 10_000_000:
        raise ValueError('实验工作簿需小于 10 MB。')
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        if sum(x.file_size for x in archive.infolist()) > 64_000_000:
            raise ValueError('工作簿解压后过大。')
    book = load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
    formula_book = load_workbook(io.BytesIO(raw), read_only=True, data_only=False)
    records, ignored = [], []
    file_hash = hashlib.sha256(raw).hexdigest()
    for sheet in book:
        if (sheet.max_row or 0) > 20000 or (sheet.max_column or 0) > 100:
            raise ValueError('工作表超过 20000 行或 100 列。')
    # Resolve a sibling by its trusted absolute path: the API launches Python
    # with -I, so its script directory is intentionally absent from sys.path.
    grouped_spec = importlib.util.spec_from_file_location(
        'grouped_experimental_workbook', Path(__file__).with_name('grouped_experimental_workbook.py'))
    grouped = importlib.util.module_from_spec(grouped_spec)
    grouped_spec.loader.exec_module(grouped)
    if grouped.recognizes(book):
        try:
            return grouped.parse_grouped(book, formula_book, payload, file_hash, PROFILES, structure)
        finally:
            book.close()
            formula_book.close()
    for sheet in book:
        if (sheet.max_row or 0) > 20000 or (sheet.max_column or 0) > 100:
            raise ValueError('工作表超过 20000 行或 100 列。')
        profile = None
        header_row = None
        for number, (cells, formula_cells) in enumerate(zip(sheet, formula_book[sheet.title]), 1):
            values = [c.value for c in cells]
            trimmed = values[:]
            while trimmed and trimmed[-1] is None:
                trimmed.pop()
            if not trimmed:
                continue
            match = next((p for p in PROFILES if p['header'] == trimmed and p['sourceSheet'] == sheet.title), None)
            if match:
                profile, header_row = match, number
                continue
            if any(clean(v).lower() in ['yield', '产率', 'nmr-yield'] for v in values):
                raise ValueError(f'{sheet.title} 第 {number} 行的表头尚未适配，请核对模板；未跳过数据。')
            if not profile:
                raise ValueError(f'{sheet.title} 第 {number} 行无法识别，请使用已核对的最终实验汇总模板。')

            def get(col):
                return None if not col or col == '-' else values[column_index_from_string(col)-1]

            experiment = clean(get(profile['idColumn']))
            if not re.match(r'^(CFC\d|PL\d|W\d)', experiment, re.I):
                raise ValueError(f'{sheet.title} 第 {number} 行缺少可识别的实验编号；未静默丢弃。')
            raw_yield = get(profile['yieldColumn'])
            text = clean(raw_yield)
            unit = profile['unit']
            valid_numeric = re.fullmatch(r'[+-]?(?:\d+(?:\.\d*)?|\.\d+)%?', text)
            value = float(text.rstrip('%')) if valid_numeric else None
            if value is not None and unit == 'fraction' and not text.endswith('%'):
                value *= 100
            status = 'recorded' if value is not None and 0 <= value <= 100 else 'needs-review'
            if status != 'recorded':
                value = None
            ident = re.search(r'PL(\d+).*?W(\d+)', experiment, re.I)
            # Bare well IDs are resolved only with the source plate, not global W numbers.
            plate = f'PL{ident[1]}' if ident else re.match(r'PL\d+', sheet.title, re.I).group() if re.match(r'PL\d+', sheet.title, re.I) else ''
            well = ident[2] if ident else re.fullmatch(r'W(\d+)', experiment, re.I)[1] if re.fullmatch(r'W(\d+)', experiment, re.I) else ''
            source_id = hashlib.sha256(f'{file_hash}:{sheet.title}:{number}'.encode()).hexdigest()[:24]
            sources = {get_column_letter(i): v for i, v in enumerate(values, 1) if v is not None}
            formulas = {get_column_letter(i): c.value for i, c in enumerate(formula_cells, 1) if c.data_type == 'f'}
            row = dict(recordId=source_id, experimentId=experiment, identity=f'{profile["family"]}:{plate}:W{well}',
                       family=profile['family'], plate=plate, section=profile['section'], sourceFile=payload['filename'],
                       sourceHash=file_hash, sourceSheet=sheet.title, sourceRow=number, headerRow=header_row,
                       yieldCell=f'{profile["yieldColumn"]}{number}', yieldRaw=text, yieldUnit=unit,
                       yieldPercent=round(value, 6) if value is not None else None, yieldStatus=status,
                       yieldMethod='NMR' if 'nmr-yield' in [clean(v).lower() for v in profile['header']] else 'source-unspecified',
                       spectrum=clean(values[column_index_from_string(profile['yieldColumn'])]) if len(values) > column_index_from_string(profile['yieldColumn']) else '',
                       mappingNote=profile['mappingNote'], rawCells=json.dumps(sources, ensure_ascii=False, default=str),
                       rawFormulas=json.dumps(formulas, ensure_ascii=False, default=str),
                       conditionCompleteness='partial', duplicateStatus='', productStatus='needs-confirmation')
            for field, col in profile['conditionColumns'].items():
                row[field] = clean(get(col))
            for i in range(3):
                col = profile['substrateColumns'][i] if len(profile['substrateColumns']) > i else ''
                row[f'substrate{i+1}Raw'] = clean(get(col))
                row[f'substrate{i+1}Smiles'] = structure(get(col))
            product_values = [get(c) for c in profile['productColumns'] if get(c) is not None]
            product_smiles = list(dict.fromkeys(filter(None, (structure(v) for v in product_values))))
            row['productRaw'] = json.dumps(product_values, ensure_ascii=False, default=str)
            row['productSmiles'] = product_smiles[0] if len(product_smiles) == 1 else ''
            if row['productSmiles']:
                row['productStatus'] = 'source-structure-unconfirmed'
            row['schemaVersion'] = VERSION
            records.append(row)
    if not records or len(records) > 20000:
        raise ValueError('未识别到实验记录，或记录数超过上限。')
    identities = {}
    for row in records:
        identities.setdefault(row['identity'], []).append(row)
    for group in identities.values():
        if len(group) > 1:
            for row in group:
                row['duplicateStatus'] = 'identity-needs-review'
    book.close()
    formula_book.close()
    return {'rows': records, 'provenance': {'kind': 'experimental-results', 'schemaVersion': VERSION,
            'filename': payload['filename'], 'fileHash': file_hash, 'ignored': ignored,
            'notes': ['仅使用这份上传文件；不混入推荐方案或其他历史汇总。',
                      '产率按已核对区段的 percent/fraction 规则换算为 0–100；原值与单元格保留。',
                      '纯谱不是分离收率证明；产物结构需研究人员确认。',
                      '所有原始行保留；不确定值和重复编号不纳入默认比较。']}}


if __name__ == '__main__':
    try:
        print(json.dumps(parse(json.load(sys.stdin)), ensure_ascii=False, allow_nan=False))
    except Exception as exc:
        print(json.dumps({'error': str(exc)}, ensure_ascii=False))
        sys.exit(1)
