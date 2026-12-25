from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from quay import *
import coast,shore,quayside,sunlight
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
finish('Harbour',int(args[0]) if args else 1024,int(args[1]) if len(args)>1 else 8)

