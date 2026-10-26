"""Read-only, bounded procurement-table extraction; never executes formulas."""
import csv
import io
import json
import re
import sys
import zipfile
from pathlib import Path

def extract(request):
    filename = Path(request['path'])
    if filename.stat().st_size > 10 * 1024 * 1024:
        raise ValueError('文件不能超过 10 MB')
    suffix = filename.suffix.lower()
    tables = []
    if suffix in ('.csv', '.tsv'):
        raw = filename.read_bytes()
        try:
            text = raw.decode('utf-8-sig')
        except UnicodeDecodeError:
            text = raw.decode('gb18030')
        rows = list(csv.reader(io.StringIO(text), delimiter='\t' if suffix == '.tsv' else ','))
        tables.append({'sheet': filename.name, 'rows': rows})
    elif suffix == '.xlsx':
        from openpyxl import load_workbook
        with zipfile.ZipFile(filename) as z:
            entries = z.infolist()
            if len(entries) > 2000 or sum(e.file_size for e in entries) > 50 * 1024 * 1024:
                raise ValueError('工作簿展开后过大')
            if any('vbaproject' in e.filename.lower() for e in entries):
                raise ValueError('请上传不含宏的 XLSX')
            for e in entries:
                if e.filename.endswith(('.xml', '.rels')):
                    content = z.read(e)
                    if b'<!ENTITY' in content or b'<!DOCTYPE' in content:
                        raise ValueError('不支持此 XML 内容')
        w = load_workbook(filename, read_only=True, data_only=False, keep_links=False)
        try:
            if len(w.worksheets) > 32:
                raise ValueError('请将采购表拆分至不超过 32 个工作表')
            for sheet in w:
                if sheet.max_row and sheet.max_row > 2001 or sheet.max_column and sheet.max_column > 40:
                    raise ValueError('单表不能超过 2000 条记录或 40 列；请删除多余格式区域后重试')
                rows = []
                for row in sheet.iter_rows():
                    values = []
                    for c in row:
                        v = c.value
                        if c.data_type in ('f', 'e'):
                            v = '[需核对公式或错误值]'
                        elif hasattr(v, 'isoformat'):
                            v = v.isoformat()[:10]
                        elif isinstance(v, (int, float)) and '%' in c.number_format:
                            v = f'{100*v:g}%'
                        values.append('' if v is None else str(v))
                    rows.append(values)
                tables.append({'sheet': sheet.title, 'rows': rows})
        finally:
            w.close()
    elif suffix == '.pdf':
        from pypdf import PdfReader
        pdf = PdfReader(filename)
        if pdf.is_encrypted:
            raise ValueError('请上传未加密的报价 PDF')
        if len(pdf.pages) > 30:
            raise ValueError('报价 PDF 请控制在 30 页以内')
        for n, page in enumerate(pdf.pages, 1):
            text = page.extract_text(extraction_mode='layout') or ''
            if len(text) > 500000:
                raise ValueError('PDF 页面文本过大')
            rows = [re.split(r'\s{2,}', line.strip()) for line in text.splitlines() if line.strip()]
            if rows:
                tables.append({'sheet': f'page {n}', 'rows': rows})
        if not tables:
            raise ValueError('PDF 未识别出表格；请上传 Excel/CSV 或将扫描件转为可复制表格')
    else:
        raise ValueError('支持 CSV、TSV、XLSX 和有文本表格的 PDF')
    if sum(len(t['rows']) for t in tables) > 2001:
        raise ValueError('一次导入最多 2000 条记录，请拆分文件')
    return {'tables': tables}

if __name__ == '__main__':
    try:
        print(json.dumps(extract(json.load(sys.stdin)), ensure_ascii=False))
    except Exception as e:
        print(json.dumps({'error': str(e)}, ensure_ascii=False))
        sys.exit(1)
