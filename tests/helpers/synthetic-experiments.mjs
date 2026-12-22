import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {DEFAULT_PYTHON_EXECUTABLE} from '@auto-r/agent';

export function syntheticExperiments(){
 const profiles=fileURLToPath(new URL('../../services/document-parser/profiles/chemistry-final-v1.json',import.meta.url));
 const script=`import json,io,sys
from openpyxl import Workbook
profiles=json.load(open(sys.argv[1]))
book=Workbook()
sheet=book.active
sheet.title="Sheet1"
for section,plate,count in [("azide:52",91,25),("azide:122",92,4)]:
    profile=next(p for p in profiles if p["section"]==section)
    sheet.append(profile["header"])
    for i in range(count):
        row=str(sheet.max_row+1)
        sheet["A"+row]=f"PL{plate}-W{i+1}"
        for col,smiles in zip(profile["substrateColumns"],["CC","CO","CN"]):
            sheet[col+row]=smiles
        sheet[profile["yieldColumn"]+row]="review" if i==24 else i/100
        for field,value in zip(["solvent","catalyst","ligand"],[i%4,i//12,(i//4)%3]):
            sheet[profile["conditionColumns"][field]+row]=field+str(value)
        if profile["productColumns"]:
            sheet[profile["productColumns"][0]+row]="CCO"
stream=io.BytesIO()
book.save(stream)
sys.stdout.buffer.write(stream.getvalue())`;
 const buffer=execFileSync(process.env.AUTO_R_PYTHON_EXECUTABLE||DEFAULT_PYTHON_EXECUTABLE,['-I','-c',script,profiles]);
 return {filename:'synthetic-screen.xlsx',base64:buffer.toString('base64')};
}
