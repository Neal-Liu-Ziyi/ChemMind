"""Make explicit OOXML test cases from the artifact-authored workbook.

Used for cell encodings the authoring tool coerces (notably zoned ISO text),
and malformed/ambiguous file inputs. No formulas are evaluated here.
"""
import io
import copy
import json
import sys
import zipfile
import xml.etree.ElementTree as ET

NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
ET.register_namespace('', NS)
tag = lambda name: '{' + NS + '}' + name
request = json.load(sys.stdin)
with zipfile.ZipFile(request['path']) as source:
    parts = {name: source.read(name) for name in source.namelist()}
for part, changes in request.get('sheets', {}).items():
    xml = ET.fromstring(parts[part])
    for address, specification in changes.get('cells', {}).items():
        cell = xml.find(f".//{tag('c')}[@r='{address}']")
        if cell is None:
            raise ValueError('Fixture cell does not exist: ' + address)
        for child in list(cell):
            cell.remove(child)
        cell.set('t', specification.get('type', 'inlineStr'))
        if specification.get('styleFrom'):
            reference = xml.find(f".//{tag('c')}[@r='{specification['styleFrom']}']")
            cell.set('s', reference.get('s', '0'))
        if specification.get('numberFormat'):
            styles = ET.fromstring(parts['xl/styles.xml'])
            formats = styles.find(tag('numFmts'))
            if formats is None:
                formats = ET.Element(tag('numFmts')); styles.insert(0, formats)
            number = max([163] + [int(f.get('numFmtId')) for f in formats]) + 1
            ET.SubElement(formats, tag('numFmt'), {'numFmtId': str(number), 'formatCode': specification['numberFormat']})
            formats.set('count', str(len(formats)))
            records = styles.find(tag('cellXfs'))
            record = copy.deepcopy(records[int(cell.get('s', '0'))])
            record.set('numFmtId', str(number)); record.set('applyNumberFormat', '1')
            cell.set('s', str(len(records))); records.append(record); records.set('count', str(len(records)))
            parts['xl/styles.xml'] = ET.tostring(styles, encoding='utf-8', xml_declaration=True)
        if cell.get('t') == 'inlineStr':
            ET.SubElement(ET.SubElement(cell, tag('is')), tag('t')).text = str(specification['value'])
        else:
            ET.SubElement(cell, tag('v')).text = str(specification['value'])
    for row in changes.get('hiddenRows', []):
        xml.find(f".//{tag('row')}[@r='{row}']").set('hidden', '1')
    if changes.get('merge'):
        ET.SubElement(ET.SubElement(xml, tag('mergeCells'), {'count': '1'}), tag('mergeCell'), {'ref': changes['merge']})
    parts[part] = ET.tostring(xml, encoding='utf-8', xml_declaration=True)
if request.get('hiddenSheets'):
    xml = ET.fromstring(parts['xl/workbook.xml'])
    for sheet in xml.find(tag('sheets')):
        if sheet.get('name') in request['hiddenSheets']:
            sheet.set('state', 'hidden')
    parts['xl/workbook.xml'] = ET.tostring(xml, encoding='utf-8', xml_declaration=True)
if request.get('extraPart'):
    parts[request['extraPart']] = b'fixture'
target = io.BytesIO()
with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED) as output:
    for name, content in parts.items():
        output.writestr(name, content)
sys.stdout.buffer.write(target.getvalue())
