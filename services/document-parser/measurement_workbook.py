"""Bounded, read-only XLSX result-table extraction. Never evaluates formulas."""
import datetime
from decimal import Decimal
import json
import os
from pathlib import Path
import posixpath
import re
import sys
import zipfile
os.environ['OPENPYXL_LXML'] = 'False'
os.environ['OPENPYXL_DEFUSEDXML'] = 'True'
from defusedxml.ElementTree import fromstring
from openpyxl import load_workbook
from openpyxl.utils.cell import coordinate_to_tuple, range_boundaries

if Path(sys.prefix).name != 'autoresearch' or sys.version_info[:2] != (3, 11):
    raise SystemExit('Use the shared autoresearch Python 3.11 runtime')
NS = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
RID = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'
NUMERIC = {'value', 'limit_of_detection', 'uncertainty'}

def percent_format(code, value):
    # Select Excel's positive/negative/zero section. Literal percent signs do
    # not scale values; conditional sections need manual interpretation.
    code = re.sub(r'"[^"]*"|\\.', '', str(code))
    if '%' in code and re.search(r'\[[<>=]', code):
        raise ValueError('含条件百分比格式，请核对后转为普通数值。')
    sections = code.split(';')
    index = 1 if value < 0 and len(sections) > 1 else 2 if value == 0 and len(sections) > 2 else 0
    return '%' in re.sub(r'\[[^]]*\]', '', sections[index])

def extract(request):
    filename = Path(request['path'])
    if filename.stat().st_size > 25 * 1024 * 1024:
        raise ValueError('Excel 原文件超过 25 MB。')
    with zipfile.ZipFile(filename) as archive:
        entries = archive.infolist()
        if len(entries) > 2000 or len({e.filename for e in entries}) != len(entries) or sum(e.file_size for e in entries) > 64 * 1024 * 1024:
            raise ValueError('Excel 解压内容超出支持范围。')
        if any(e.file_size > 16 * 1024 * 1024 or e.flag_bits & 1 or e.filename.startswith('/') or '..' in e.filename.split('/') for e in entries):
            raise ValueError('Excel 文件结构不受支持。')
        if any('vbaproject' in e.filename.lower() for e in entries):
            raise ValueError('含宏的工作簿不自动预填，请导出无宏 XLSX 或 CSV。')
        for e in entries:
            if e.filename.endswith(('.xml', '.rels')):
                content = archive.read(e)
                if b'<!DOCTYPE' in content or b'<!ENTITY' in content:
                    raise ValueError('Excel XML 包含不支持的声明。')
        book_xml = fromstring(archive.read('xl/workbook.xml'))
        relationships = {r.attrib['Id']: r.attrib for r in fromstring(archive.read('xl/_rels/workbook.xml.rels'))}
        parts = {}
        for s in book_xml.findall('s:sheets/s:sheet', NS):
            relation = relationships.get(s.attrib.get(RID), {})
            if relation.get('TargetMode') == 'External' or not relation.get('Type', '').endswith('/worksheet'):
                continue
            target = relation.get('Target', '')
            parts[s.attrib['name']] = target.lstrip('/') if target.startswith('/') else posixpath.normpath('xl/' + target)
        workbook = load_workbook(filename, read_only=True, data_only=False, keep_links=False)
        try:
            if len(workbook.worksheets) > 32:
                raise ValueError('Excel 工作表超过 32 个。')
            sheets, headers_by_sheet = [], {}
            for sheet in workbook.worksheets:
                matches = []
                for number, row in enumerate(sheet.iter_rows(min_row=1, max_row=25, max_col=40), 1):
                    values = [str(c.value).strip() if c.value is not None and c.data_type != 'f' else '' for c in row]
                    if set(request['requiredColumns']).issubset(values):
                        matches.append((number, values))
                eligible = len(matches) == 1
                if eligible:
                    header_row, headers = matches[0]
                    while headers and not headers[-1]:
                        headers.pop()
                    eligible = len(set(headers)) == len(headers) and all(headers)
                    if eligible:
                        headers_by_sheet[sheet.title] = (header_row, headers)
                sheets.append({'name': sheet.title, 'hidden': sheet.sheet_state != 'visible', 'eligible': bool(eligible)})
            selected = request.get('sheet')
            if selected is None:
                choices = [s['name'] for s in sheets if s['eligible'] and not s['hidden']]
                if len(choices) != 1:
                    return {'sheets': sheets, 'selectedSheet': None, 'requiresSheetSelection': True, 'errors': [] if any(s['eligible'] for s in sheets) else ['前 25 行未找到唯一的结果模板列名。'], 'rows': []}
                selected = choices[0]
            if selected not in headers_by_sheet or selected not in parts:
                raise ValueError('所选工作表没有唯一且有效的结果模板表头。')
            header_row, headers = headers_by_sheet[selected]
            sheet = workbook[selected]
            xml = fromstring(archive.read(parts[selected]))
            cells = {c.attrib['r']: c for c in xml.findall('s:sheetData/s:row/s:c', NS) if c.find('s:v', NS) is not None or c.find('s:is', NS) is not None or c.find('s:f', NS) is not None}
            positions = [coordinate_to_tuple(address) for address in cells]
            last_row = max((r for r, c in positions), default=header_row)
            if last_row > header_row + 10000 or any(c > 40 for r, c in positions):
                raise ValueError('工作表有效数据超过 10000 行或 40 列。')
            for merged in xml.findall('s:mergeCells/s:mergeCell', NS):
                left, top, right, bottom = range_boundaries(merged.attrib['ref'])
                if bottom >= header_row and top <= last_row and left <= len(headers):
                    raise ValueError('结果表区域存在合并单元格，请展开为一行一条记录。')
            styles = fromstring(archive.read('xl/styles.xml')) if 'xl/styles.xml' in archive.namelist() else None
            dxfs = styles.findall('s:dxfs/s:dxf', NS) if styles is not None else []
            conditional = []
            for cf in xml.findall('s:conditionalFormatting', NS):
                if any(rule.attrib.get('dxfId', '').isdigit() and int(rule.attrib['dxfId']) < len(dxfs) and dxfs[int(rule.attrib['dxfId'])].find('s:numFmt', NS) is not None for rule in cf):
                    conditional.extend(range_boundaries(ref) for ref in cf.attrib['sqref'].split())
            hidden_rows = {int(row.attrib['r']) for row in xml.findall('s:sheetData/s:row', NS) if row.attrib.get('hidden') == '1'}
            output = []
            for number, row in enumerate(sheet.iter_rows(min_row=header_row + 1, max_row=last_row, max_col=40), header_row + 1):
                if not any(c.value is not None for c in row):
                    continue
                issues, warnings, values = [], [], []
                if any(c.value is not None for c in row[len(headers):]):
                    issues.append(f'{selected} 第 {number} 行在表头之外还有数据。')
                unit_cell = row[headers.index('unit')]
                unit = str(unit_cell.value or '').strip()
                converted = False
                for name, cell in zip(headers, row):
                    value = cell.value
                    location = f'{selected}!{cell.coordinate}' if value is not None else f'{selected} 第 {number} 行 {name}'
                    if value is None:
                        values.append('')
                    elif cell.data_type == 'f':
                        issues.append(f'{location} 是公式；未使用缓存值，请核对后粘贴为值或手工填写。'); values.append('')
                    elif cell.data_type == 'e' or isinstance(value, bool):
                        issues.append(f'{location} 是错误值或布尔值，不能自动解释。'); values.append('')
                    elif isinstance(value, (datetime.datetime, datetime.date, datetime.time)):
                        values.append(value.isoformat())
                        if name == 'observed_at':
                            warnings.append(f'{location} 是无时区的 Excel 日期／时间，请在观察时间补充日期及明确时区后再登记。')
                        else:
                            issues.append(f'{location} 的日期类型与该列含义不符。')
                    elif isinstance(value, (int, float)):
                        if name not in NUMERIC:
                            issues.append(f'{location} 需要文本，不能从数值猜测身份、单位或前导零。'); values.append(str(value)); continue
                        raw = cells.get(cell.coordinate)
                        raw_value = raw.findtext('s:v', default=str(value), namespaces=NS) if raw is not None else str(value)
                        numeric = Decimal(raw_value)
                        if not numeric.is_finite():
                            issues.append(f'{location} 不是有限数值。'); values.append(''); continue
                        if any(left <= cell.column <= right and top <= number <= bottom for left, top, right, bottom in conditional):
                            issues.append(f'{location} 含条件数值格式，请核对后转为普通数值。')
                        try:
                            percentage = percent_format(cell.number_format, numeric)
                        except ValueError as error:
                            issues.append(f'{location} {error}'); percentage = False
                        if percentage:
                            if unit == '%':
                                numeric *= 100; converted = True
                                warnings.append(f'{location}：Excel 保存值 {raw_value} 按百分比格式及 unit=% 换算为 {numeric} %。')
                            elif unit not in ('fraction', '1'):
                                issues.append(f'{location} 使用百分比格式，请在 unit 列明确填写 %、fraction 或 1。')
                        values.append(str(numeric))
                    else:
                        values.append(str(value))
                    if len(values[-1]) > 8000:
                        raise ValueError(f'{location} 内容超过 8000 字符。')
                if number in hidden_rows:
                    warnings.append(f'{selected} 第 {number} 行原本隐藏，已按原始记录读取，请核对。')
                output.append({'row': number, 'values': values, 'issues': issues, 'warnings': warnings, 'source': {'sheet': selected, 'headerRow': header_row, 'percentConverted': converted}})
            return {'sheets': sheets, 'selectedSheet': selected, 'requiresSheetSelection': False, 'headers': headers, 'rows': output, 'errors': []}
        finally:
            workbook.close()

try:
    result = extract(json.load(sys.stdin))
    encoded = json.dumps(result, ensure_ascii=False).encode('utf-8')
    if len(encoded) > 12 * 1024 * 1024:
        raise ValueError('工作表解析结果过大，请拆分结果表。')
    print(encoded.decode('utf-8'))
except (ValueError, KeyError, zipfile.BadZipFile, OSError) as error:
    print(json.dumps({'error': str(error)}, ensure_ascii=False))
    raise SystemExit(1)
