"""Read data tables without running workbook formulae or guessing scientific columns."""
import base64
import csv
import io
import json
import sys
import zipfile
from datetime import date, datetime


def parse(payload):
    raw = base64.b64decode(payload['base64'], validate=True)
    if not raw or len(raw) > 10_000_000:
        raise ValueError('文件需小于 10 MB。')
    name = payload['filename'].lower()
    header_row = int(payload.get('headerRow', 1))
    if not 1 <= header_row <= 100:
        raise ValueError('表头行需要介于 1–100。')
    sheets = []
    catalog = []
    if name.endswith('.xlsx'):
        from openpyxl import load_workbook
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            if sum(x.file_size for x in archive.infolist()) > 64_000_000:
                raise ValueError('工作簿解压后过大。')
        book = load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
        if len(book.sheetnames) > 1000:
            raise ValueError('工作簿超过 1000 个工作表。')
        selected = payload.get('sheet') or book.sheetnames[0]
        if selected not in book.sheetnames:
            raise ValueError('所选工作表不存在。')
        for sheet in book:
            catalog.append({'sheet': sheet.title, 'count': None, 'rows': [], 'previewed': False})
            if sheet.title != selected:
                continue
            if (sheet.max_row or 0) > 20100 or (sheet.max_column or 0) > 100:
                raise ValueError('工作表超过 20000 行或 100 列。')
            cells = []
            for row in sheet.iter_rows(values_only=True):
                if len(cells) >= 20100 or len(row) > 100:
                    raise ValueError('工作表超过 20000 行或 100 列。')
                cells.append(row)
            sheets.append((sheet.title, cells))
        book.close()
    elif name.endswith(('.csv', '.tsv')):
        text = raw.decode('utf-8-sig')
        sheets = [('Data', list(csv.reader(io.StringIO(text), delimiter='\t' if name.endswith('.tsv') else ',')))]
    else:
        raise ValueError('支持 CSV、TSV 和 XLSX。')
    output = []
    for title, cells in sheets:
        cells = cells[header_row-1:]
        if not cells:
            continue
        headers = [str(v).strip() if v is not None else '' for v in cells[0]]
        while headers and not headers[-1] and all(len(r) < len(headers) or r[len(headers)-1] is None for r in cells[1:]):
            headers.pop()
        if not headers or any(not h for h in headers) or len(set(headers)) != len(headers):
            output.append({'sheet': title, 'error': '表头含空白或重复名称，请选择正确表头行后重试。', 'rows': [], 'previewed': True})
            continue
        rows = []
        for line in cells[1:]:
            if all(v is None or v == '' for v in line):
                continue
            if len(line) > len(headers) and any(v is not None and v != '' for v in line[len(headers):]):
                raise ValueError('存在超出表头的非空列，未截断数据。')
            row = {}
            for index, header in enumerate(headers):
                value = line[index] if index < len(line) else None
                row[header] = value.isoformat() if isinstance(value, (date, datetime)) else value
            rows.append(row)
        if len(rows) > 20000 or len(headers) > 100:
            raise ValueError('超过 20000 行或 100 列。')
        output.append({'sheet': title, 'columns': headers, 'rows': rows, 'count': len(rows), 'previewed': True,
                       'notes': ['公式仅使用文件内缓存值；缺少缓存时为空，不执行或补算公式。'] if name.endswith('.xlsx') else []})
    if catalog:
        parsed = {sheet['sheet']: sheet for sheet in output}
        output = [parsed.get(sheet['sheet'], sheet) for sheet in catalog]
    return {'sheets': output}


try:
    print(json.dumps(parse(json.load(sys.stdin)), ensure_ascii=False, allow_nan=False))
except Exception as exc:
    print(json.dumps({'error': str(exc)}, ensure_ascii=False))
    sys.exit(1)
