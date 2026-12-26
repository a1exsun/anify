"""Encode the rendered window views as UE sky maps with straight alpha and foreground-colour padding."""
import numpy as np
from scipy.ndimage import distance_transform_edt
from PIL import Image
from pathlib import Path
src=Path(__file__).resolve().parent
for tag,far,near in (('Harbour','Far','Near'),('Depot','S9Hills','S9Depot')):
    a,b=[Image.open(src/tag.lower()/(tag+part+'.png')) for part in ('Far','Near')]
    if tag=='Depot':a,b=[im.transpose(Image.Transpose.FLIP_LEFT_RIGHT) for im in (a,b)]
    gaps=np.mean(np.array(a)[:,:,3]<250)
    if gaps>.0005:raise ValueError(f'{tag}: unfilled sky fraction {gaps}')
    rgba=np.array(b)
    mask=rgba[:,:,3]<12
    idx=distance_transform_edt(mask,return_distances=False,return_indices=True)
    rgba[mask,:3]=rgba[idx[0,mask],idx[1,mask],:3]
    dst=src.parent/'Models'/tag
    Image.fromarray(rgba).save(dst/f'T_Solace{near}.png')
    a.convert('RGB').save(dst/f'T_Solace{far}.png')
    print(dst)
