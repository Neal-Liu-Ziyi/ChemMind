"""Read the reviewed grouped laboratory export without flattening its provenance.

Only the two experiment tables contain observations. The original-field table is
an index of source cells, not another collection of experiments. Units come from
explicit percent formats or a verified original template section, never the
numerical magnitude of a yield.
"""
import hashlib
import json
import math
import re
from collections import defaultdict
from pathlib import Path

from openpyxl.utils import column_index_from_string, get_column_letter

VERSION = 'chemistry-grouped-v1'
ROW_VERSION = 'chemistry-final-v1'
TABLE_SHEETS = ('同原料条件', '单条记录')
HEADERS = [
    '原料组', '组内记录数', '反应体系', '实验编号／井号', '溶剂', '催化剂',
    '配体／磷酸¹', '添加剂／氧化剂¹', '碱', '反应方式／光照',
    '光色／波长／照射位置', '温度', '时间（原值）', '产率（原值）', '谱图标记',
    '底物 1（原值）', '底物 2（原值）', '底物 3（原值）', '催化剂当量',
    '配体／磷酸当量', '碱当量', '添加剂当量', '反应量级（原值）', '体积（原值）',
    '条件编号', '来源工作表', '原表行号', '来源文件', '核对说明',
]
RAW_HEADERS = ['反应体系', '实验编号／井号', '来源工作表', '原表行号',
               '原单元格', '原表头', '原值', '来源文件']
CONDITION_COLUMNS = {
    'solvent': 5, 'catalyst': 6, 'ligand': 7, 'additive': 8, 'base': 9,
    'light': 10, 'wavelength': 11, 'temperature': 12, 'time': 13,
    'catalystEquivalents': 19, 'ligandEquivalents': 20, 'baseEquivalents': 21,
    'additiveEquivalents': 22, 'reactionScale': 23, 'volume': 24,
    'conditionCode': 25,
}
# These names identify the original templates already reviewed in
# profiles/chemistry-final-v1.json. A renamed or unknown source is not inferred.
REVIEWED_SOURCES = {
    '磺酰叠氮产率总结新1.xlsx': 'azide',
    '汇总.xlsx': 'chloride',
}


def clean(value):
    return str(value).strip() if value is not None else ''


def json_text(value):
    return json.dumps(value, ensure_ascii=False, default=str, allow_nan=False)


def recognizes(book):
    return bool(set(TABLE_SHEETS) & set(book.sheetnames))


def _header(sheet, expected):
    values = [c.value for c in next(sheet.iter_rows(min_row=3, max_row=3))]
    while values and values[-1] is None:
        values.pop()
    if values != expected:
        raise ValueError(f'{sheet.title} 第 3 行不符合已核对的分组工作簿表头；未跳过数据。')


def _positive_integer(value):
    return isinstance(value, int) and not isinstance(value, bool) and value > 0


def _raw_index(book, formula_book):
    index = defaultdict(list)
    for cells, formulas in zip(book['原字段'].iter_rows(min_row=4),
                               formula_book['原字段'].iter_rows(min_row=4)):
        values = [c.value for c in cells]
        if not any(v is not None for v in values):
            continue
        if len(values) < 8 or not _positive_integer(values[3]):
            raise ValueError(f'原字段第 {cells[0].row} 行缺少有效的原表行号。')
        address = clean(values[4])
        match = re.fullmatch(r'([A-Z]{1,3})([1-9]\d*)', address)
        if not match or int(match[2]) != values[3]:
            raise ValueError(f'原字段第 {cells[0].row} 行的原单元格与行号不一致。')
        key = (clean(values[7]), clean(values[2]), values[3], clean(values[1]))
        item = {'cell': address, 'header': values[5], 'value': values[6],
                'numberFormat': cells[6].number_format,
                'indexSheet': '原字段', 'indexRow': cells[0].row,
                'formula': formulas[6].value if formulas[6].data_type == 'f' else None}
        if any(x['cell'] == address for x in index[key]):
            raise ValueError(f'原字段重复定义来源单元格：{key[0]} / {key[1]} / {address}。')
        index[key].append(item)
    return index


def _profile(source_file, source_sheet, source_row, family, profiles):
    if REVIEWED_SOURCES.get(Path(source_file).name) != family:
        return None
    options = [p for p in profiles if p['family'] == family and p['sourceSheet'] == source_sheet]
    if family == 'azide':
        # The section suffix is the reviewed original header row, not a yield
        # cutoff or a condition selected using its measured response.
        options = [p for p in options if int(p['section'].split(':')[1]) < source_row]
        return max(options, key=lambda p: int(p['section'].split(':')[1])) if options else None
    return options[0] if len(options) == 1 else None


def _numeric(value):
    if isinstance(value, bool):
        return None
    text = clean(value)
    if not re.fullmatch(r'[+-]?(?:\d+(?:\.\d*)?|\.\d+)%?', text):
        return None
    number = float(text.rstrip('%'))
    return number if math.isfinite(number) else None


def _percent_format(number_format):
    # Quoted/escaped percent signs are literal display text, not Excel's
    # percentage scaling operator (e.g. 0"%" must not multiply a value by 100).
    stripped = re.sub(r'"[^"]*"|\\.|\[[^\]]*\]', '', number_format)
    return '%' in stripped


def _yield(value, number_format, formula, profile, original_fields, original_row, experiment):
    text, unit, basis, reason = clean(value), 'unknown', '', ''
    original = None
    if profile:
        address = f'{profile["yieldColumn"]}{original_row}'
        original = next((x for x in original_fields if x['cell'] == address), None)
        identity = next((x for x in original_fields if x['cell'] == f'{profile["idColumn"]}{original_row}'), None)
        col_index = column_index_from_string(profile['yieldColumn']) - 1
        expected_header = profile['header'][col_index]
        if not original or clean(original['header']).casefold() != clean(expected_header).casefold():
            reason = 'reviewed-source-yield-cell-missing-or-mismatched'
        elif not identity or clean(identity['value']) != experiment:
            reason = 'reviewed-source-experiment-id-mismatch'
        elif clean(original['value']) != text:
            reason = 'grouped-yield-differs-from-original'
        else:
            unit, basis = profile['unit'], f'reviewed-profile:{profile["section"]}'
    if formula or (original and original['formula']):
        # Cached results remain in raw fields, but are not treated as a newly
        # verified measurement. This parser never evaluates workbook formulas.
        reason = 'yield-formula-needs-review'
    if not reason:
        if text.endswith('%'):
            unit, basis = 'percent', 'explicit-percent-text'
        elif _percent_format(number_format):
            if unit == 'percent':
                reason = 'percent-format-conflicts-with-reviewed-unit'
            else:
                unit, basis = 'fraction', 'excel-percent-format'
    numeric = _numeric(value)
    if numeric is None:
        reason = reason or 'yield-is-missing-or-qualified-text'
    elif unit == 'unknown':
        reason = reason or 'yield-unit-unverified'
    result = numeric * 100 if numeric is not None and unit == 'fraction' and not text.endswith('%') else numeric
    if result is not None and not 0 <= result <= 100:
        reason = reason or 'yield-outside-0-100-percent'
    return {
        'yieldRaw': text, 'yieldUnit': unit, 'yieldUnitBasis': basis,
        'yieldPercent': round(result, 6) if result is not None and not reason else None,
        'yieldStatus': 'needs-review' if reason else 'recorded', 'yieldReviewReason': reason,
        'originalYieldCell': original['cell'] if original else '',
        'originalYieldRaw': clean(original['value']) if original else '',
        'yieldMethod': 'NMR' if original and clean(original['header']).casefold() == 'nmr-yield' else 'source-unspecified',
    }


def parse_grouped(book, formula_book, payload, file_hash, profiles, structure):
    required = set(TABLE_SHEETS) | {'原字段'}
    if not required.issubset(book.sheetnames):
        raise ValueError('分组工作簿需同时包含同原料条件、单条记录与原字段三个工作表。')
    allowed = required | {'原料组索引', '来源说明'}
    if set(book.sheetnames) - allowed:
        raise ValueError('分组工作簿包含未识别的工作表；请先核对，未静默跳过。')
    for name in TABLE_SHEETS:
        _header(book[name], HEADERS)
    _header(book['原字段'], RAW_HEADERS)
    originals = _raw_index(book, formula_book)
    records = []
    for name in TABLE_SHEETS:
        for cells, formulas in zip(book[name].iter_rows(min_row=4), formula_book[name].iter_rows(min_row=4)):
            values = [c.value for c in cells]
            if not any(v is not None for v in values):
                continue
            number = cells[0].row
            if len(values) != len(HEADERS):
                raise ValueError(f'{name} 第 {number} 行的列数不符合已核对模板。')
            group, reaction, experiment = clean(values[0]), clean(values[2]), clean(values[3])
            family = 'azide' if reaction.startswith('磺酰叠氮') else 'chloride' if reaction == '磺酰氯' else ''
            source_sheet, source_row, source_file = clean(values[25]), values[26], clean(values[27])
            if not family or not group or not re.match(r'^(CFC\d|PL\d|W\d)', experiment, re.I):
                raise ValueError(f'{name} 第 {number} 行缺少已识别的反应体系、原料组或实验编号。')
            if not source_file or not source_sheet or not _positive_integer(source_row):
                raise ValueError(f'{name} 第 {number} 行缺少原始来源文件、工作表或行号。')
            ident = re.search(r'PL(\d+).*?W(\d+)', experiment, re.I)
            sheet_plate = re.match(r'PL\d+', source_sheet, re.I)
            bare_well = re.fullmatch(r'W(\d+)', experiment, re.I)
            plate = f'PL{ident[1]}' if ident else sheet_plate[0].upper() if sheet_plate else ''
            well = ident[2] if ident else bare_well[1] if bare_well else ''
            if not plate or not well:
                raise ValueError(f'{name} 第 {number} 行的井号无法与来源实验板对应。')
            original_fields = originals.get((source_file, source_sheet, source_row, experiment), [])
            profile = _profile(source_file, source_sheet, source_row, family, profiles)
            section = profile['section'] if profile else f'{family}:unreviewed:{source_file}:{source_sheet}'
            raw_cells = {get_column_letter(i): v for i, v in enumerate(values, 1) if v is not None}
            raw_formulas = {get_column_letter(i): c.value for i, c in enumerate(formulas, 1) if c.data_type == 'f'}
            row = {
                'recordId': hashlib.sha256(f'{file_hash}:{name}:{number}'.encode()).hexdigest()[:24],
                'experimentId': experiment, 'identity': f'{family}:{plate}:W{int(well)}',
                'family': family, 'plate': plate, 'section': f'{section}:{plate}',
                'substrateGroup': group, 'reactionSystem': reaction,
                'sourceFile': payload['filename'], 'sourceHash': file_hash, 'sourceSheet': name,
                'sourceRow': number, 'headerRow': 3, 'yieldCell': f'N{number}',
                'originalSourceFile': source_file, 'originalSourceSheet': source_sheet,
                'originalSourceRow': source_row, 'originalSection': profile['section'] if profile else '',
                'originalRawFields': json_text(original_fields),
                'rawCells': json_text(raw_cells), 'rawFormulas': json_text(raw_formulas),
                'yieldNumberFormat': cells[13].number_format,
                'spectrum': clean(values[14]), 'mappingNote': clean(values[28]),
                'conditionCompleteness': 'partial', 'duplicateStatus': '',
                'productStatus': 'needs-confirmation', 'productRaw': '[]', 'productSmiles': '',
                'schemaVersion': ROW_VERSION, 'importSchemaVersion': VERSION,
            }
            row.update(_yield(values[13], cells[13].number_format, formulas[13].data_type == 'f',
                              profile, original_fields, source_row, experiment))
            for field, col in CONDITION_COLUMNS.items():
                row[field] = clean(values[col - 1])
            for i in range(3):
                row[f'substrate{i + 1}Raw'] = clean(values[15 + i])
                row[f'substrate{i + 1}Smiles'] = structure(values[15 + i])
            records.append(row)
    if not records or len(records) > 20000:
        raise ValueError('未识别到实验记录，或记录数超过上限。')
    identities = defaultdict(list)
    for row in records:
        identities[row['identity']].append(row)
    for group in identities.values():
        if len(group) > 1:
            for row in group:
                row['duplicateStatus'] = 'identity-needs-review'
    return {'rows': records, 'provenance': {
        'kind': 'experimental-results', 'schemaVersion': VERSION, 'rowSchemaVersion': ROW_VERSION,
        'filename': payload['filename'], 'fileHash': file_hash, 'ignored': [],
        'sourceTables': list(TABLE_SHEETS), 'originalFieldCount': sum(map(len, originals.values())),
        'notes': ['只从同原料条件和单条记录读取实验；原字段用于追溯，不重复计数。',
                  '按原始来源区段的已核对单位或明确百分比格式换算；不按数值大小猜测单位。',
                  '所有原始行保留；不确定值、公式值、单位待核和重复编号不纳入默认比较。',
                  '来源缺失条件不从相邻记录补齐；同原料不意味着其他条件均相同。',
                  '历史实验数据不代表平台曾经提出这些实验。'],
    }}
