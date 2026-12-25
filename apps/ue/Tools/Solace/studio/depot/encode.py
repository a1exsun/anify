"""Encode UE sky maps with straight alpha and foreground-colour padding."""
import numpy as np
from scipy.ndimage import distance_transform_edt
from PIL import Image
from pathlib import Path
import sys
src=Path(__file__).resolve().parent
dst=src.parents[1]/'Models'/sys.argv[1]
dst.mkdir(exist_ok=True)
a=Image.open(src/'DepotFar.png').transpose(Image.Transpose.FLIP_LEFT_RIGHT)
b=Image.open(src/'DepotNear.png').transpose(Image.Transpose.FLIP_LEFT_RIGHT)
print('sky coverage',a.getextrema()[-1])
print('near coverage',b.getextrema()[-1])
if min(a.getextrema()[-1])<250:
    rgb=np.array(a)
    print('unfilled sky fraction',np.mean(rgb[:,:,3]<250))
    if np.mean(rgb[:,:,3]<250)>.0005:raise ValueError('gaps')
near=np.array(b)
alpha=near[:,:,3]
mask=(alpha<12)
idx=distance_transform_edt(mask,return_distances=False,return_indices=True)
near[mask,:3]=near[idx[0,mask],idx[1,mask],:3]
Image.fromarray(near).save(dst/'T_SolaceS9Depot.png')
a.convert('RGB').save(dst/'T_SolaceS9Hills.png')
print(dst)

