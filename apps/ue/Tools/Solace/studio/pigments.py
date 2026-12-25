"""Materialize the studio texture inputs from canonical pigments, preserving edits."""
import json,shutil
from pathlib import Path
root=Path(__file__).resolve().parents[1]
table=json.loads((root/'studio/pigments.json').read_text())
for target,source in table.items():
    dst=root/target
    if dst.is_file():continue
    dst.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(root/source,dst)
print('Pigment inputs',len(table))

